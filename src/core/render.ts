/**
 * Paper.js 渲染:把纹样单元按区域边界裁切排布。
 * 渲染函数接收 scope,主画布与离屏导出共用同一套逻辑。
 */
import paper from 'paper';
import { FillParams, PatternUnit, Project, Region } from '../model/types';
import { convexCorners, tilePositions } from './tiling';
import { autoCorrection, phaseAlong, seamDirection, wrapPhase } from './seams';
import { spacingForDensity } from './tiling';

export interface Pt {
  x: number;
  y: number;
}

/** 一条接缝的计算结果(渲染与导出清单共用) */
export interface SeamInfo {
  seamId: string;
  regionA: string;
  regionB: string;
  spacing: number;
  misalignment: number;
  autoCorrection: number;
  manualCorrection: number;
  residual: number;
  aligned: boolean;
}

const ALIGN_TOLERANCE = 0.5; // px

/** 接缝方向的网格间距(网格旋转后与接缝方向投影) */
function spacingAlongSeam(unit: PatternUnit, fill: FillParams, dir: Pt): number {
  const sx = spacingForDensity(unit.width, fill.density, fill.scale);
  const sy = spacingForDensity(unit.height, fill.density, fill.scale);
  const seamAngle = Math.atan2(dir.y, dir.x);
  const rel = seamAngle - (fill.rotation * Math.PI) / 180;
  return sx * Math.abs(Math.cos(rel)) + sy * Math.abs(Math.sin(rel));
}

/**
 * 计算所有接缝的错位/校正,以及每个区域因接缝得到的有效偏移。
 * 校正在渲染时施加,不回写 fill.offset,避免累积误差。
 */
export function computeSeamOffsets(project: Project): {
  offsets: Map<string, Pt>;
  infos: SeamInfo[];
} {
  const offsets = new Map<string, Pt>();
  const infos: SeamInfo[] = [];

  for (const seam of project.seams) {
    const regionA = project.regions.find((r) => r.id === seam.regionA);
    const regionB = project.regions.find((r) => r.id === seam.regionB);
    if (!regionA || !regionB) continue;
    const unitB = project.units.find((u) => u.id === regionB.unitId);
    if (!unitB) continue;

    const dir = seamDirection(seam.points);
    const spacing = spacingAlongSeam(unitB, regionB.fill, dir);
    if (spacing <= 0) continue;

    const phaseA = phaseAlong({ x: regionA.fill.offsetX, y: regionA.fill.offsetY }, dir);
    const phaseB = phaseAlong({ x: regionB.fill.offsetX, y: regionB.fill.offsetY }, dir);
    const mis = wrapPhase(phaseB - phaseA, spacing);
    const auto = autoCorrection(
      { x: regionA.fill.offsetX, y: regionA.fill.offsetY },
      { x: regionB.fill.offsetX, y: regionB.fill.offsetY },
      dir,
      spacing,
    );
    const applied = auto + seam.manualCorrection;
    const res = wrapPhase(mis + applied, spacing);

    seam.misalignment = mis;
    seam.autoCorrection = auto;

    const prev = offsets.get(regionB.id) ?? { x: 0, y: 0 };
    offsets.set(regionB.id, {
      x: prev.x + dir.x * applied,
      y: prev.y + dir.y * applied,
    });

    infos.push({
      seamId: seam.id,
      regionA: regionA.id,
      regionB: regionB.id,
      spacing,
      misalignment: mis,
      autoCorrection: auto,
      manualCorrection: seam.manualCorrection,
      residual: res,
      aligned: Math.abs(res) <= ALIGN_TOLERANCE,
    });
  }
  return { offsets, infos };
}

/** 收集 item 树里出现的填充/描边颜色(css hex),去重 */
export function collectColors(item: paper.Item): string[] {
  const seen = new Set<string>();
  const walk = (it: paper.Item) => {
    const f = (it as paper.Path).fillColor;
    const s = (it as paper.Path).strokeColor;
    if (f) seen.add(f.toCSS(true));
    if (s) seen.add(s.toCSS(true));
    it.children?.forEach(walk);
  };
  walk(item);
  return [...seen];
}

/** 按颜色角色重着色:baseColors 定位,overrides 优先,其次单元当前色 */
export function applyColors(
  item: paper.Item,
  unit: PatternUnit,
  overrides: Record<string, string>,
): void {
  const map = new Map<string, string>();
  for (const [role, base] of Object.entries(unit.baseColors)) {
    map.set(base.toLowerCase(), overrides[role] ?? unit.colors[role]);
  }
  const walk = (it: paper.Item) => {
    const p = it as paper.Path;
    if (p.fillColor) {
      const key = p.fillColor.toCSS(true).toLowerCase();
      const target = map.get(key);
      if (target) p.fillColor = new paper.Color(target);
    }
    if (p.strokeColor) {
      const key = p.strokeColor.toCSS(true).toLowerCase();
      const target = map.get(key);
      if (target) p.strokeColor = new paper.Color(target);
    }
    it.children?.forEach(walk);
  };
  walk(item);
}

export interface RenderRegionOptions {
  /** 整体平移(导出时把区域平移到原点) */
  translate?: Pt;
  /** 是否画边界底纹(导出贴图时不画辅助线) */
  forExport?: boolean;
}

/**
 * 把一个区域渲染进指定 scope 的当前 layer:
 * 边界 clip + 网格铺排 + 镜像/旋转 + 颜色覆盖 + 转角补样。
 */
export function renderRegion(
  scope: paper.PaperScope,
  project: Project,
  region: Region,
  seamOffsets: Map<string, Pt>,
  opts: RenderRegionOptions = {},
): paper.Path {
  const P = scope as any;
  const boundary: paper.Path = new P.Path();
  (boundary as any).pathData = region.boundaryD;
  boundary.closed = true;

  if (opts.translate) {
    boundary.translate(new P.Point(opts.translate.x, opts.translate.y));
  }

  // 三层:底色底版(最下)-> 裁切铺排组 -> 轮廓线(最上)
  const bg = boundary.clone();
  bg.fillColor = new paper.Color(opts.forExport ? '#ffffff' : '#2a2f3a');
  bg.strokeColor = null;

  boundary.fillColor = null;
  if (!opts.forExport) {
    boundary.strokeColor = new paper.Color('#5a6272');
    boundary.strokeWidth = 1;
  } else {
    boundary.strokeColor = null;
  }

  const unit = project.units.find((u) => u.id === region.unitId);
  if (!unit) {
    boundary.remove();
    return bg;
  }

  const template: paper.Item = (scope as any).Item.importJSON(unit.itemJSON);
  template.visible = false;

  const clip = boundary.clone();
  (clip as any).clipMask = true;
  const group: paper.Group = new P.Group([clip]);
  group.insertAbove(bg);

  const eff = seamOffsets.get(region.id) ?? { x: 0, y: 0 };
  const offsetX = region.fill.offsetX + eff.x + (opts.translate?.x ?? 0) * 0;
  const offsetY = region.fill.offsetY + eff.y;

  const b = boundary.bounds;
  const tiles = tilePositions({
    unitWidth: unit.width,
    unitHeight: unit.height,
    density: region.fill.density,
    scale: region.fill.scale,
    rotation: region.fill.rotation,
    offsetX,
    offsetY,
    mirror: region.fill.mirror,
    bounds: { minX: b.x, minY: b.y, maxX: b.x + b.width, maxY: b.y + b.height },
  });

  for (const t of tiles) {
    const inst = template.clone();
    inst.visible = true;
    applyColors(inst, unit, region.fill.colorOverrides);
    inst.scale(t.scale * (t.mirrorX ? -1 : 1), t.scale * (t.mirrorY ? -1 : 1));
    inst.rotate(region.fill.rotation);
    inst.position = new P.Point(t.x, t.y);
    group.addChild(inst);
  }

  // 转角补样:边界凸角处按角平分线方向补一个旋转单元
  if (region.fill.cornerFill) {
    const flat = boundary.clone();
    (flat as paper.Path).flatten(6);
    const pts = (flat as paper.Path).segments.map((s: paper.Segment) => ({
      x: s.point.x,
      y: s.point.y,
    }));
    flat.remove();
    for (const corner of convexCorners(pts)) {
      const inst = template.clone();
      inst.visible = true;
      applyColors(inst, unit, region.fill.colorOverrides);
      const s = tiles[0]?.scale ?? 1;
      inst.scale(s * 0.85, s * 0.85);
      inst.rotate(corner.bisectorDeg + 90);
      inst.position = new P.Point(corner.x, corner.y);
      group.addChild(inst);
    }
  }

  template.remove();
  if (!opts.forExport) {
    boundary.bringToFront();
  } else {
    boundary.remove();
  }
  return boundary;
}
