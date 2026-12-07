/** 主画布引擎:底稿管理、圈样、区域渲染调度、命中测试、缩略图与导出。 */
import paper from 'paper';
import { PatternUnit, Project, Region, UnitCategory } from '../model/types';
import { collectColors, computeSeamOffsets, renderRegion, SeamInfo } from './render';

export const CANVAS_W = 1400;
export const CANVAS_H = 1000;

export class Engine {
  readonly scope: paper.PaperScope;
  private artworkLayer!: paper.Layer;
  private regionLayer!: paper.Layer;
  private overlayLayer!: paper.Layer;
  private boundaryItems = new Map<string, paper.Path>();
  private seamInfos: SeamInfo[] = [];
  /** 离屏复用 scope(缩略图/导出/文字单元)。paper.js 的模块级 paper 单例会跟随
   *  最近 new 的 PaperScope,所以用完必须 activate() 主 scope 复位。 */
  private tempScope: paper.PaperScope | null = null;

  constructor(private canvas: HTMLCanvasElement) {
    this.scope = new paper.PaperScope();
    this.scope.setup(canvas);
    this.scope.view.viewSize = new this.scope.Size(CANVAS_W, CANVAS_H);
    this.artworkLayer = new this.scope.Layer();
    this.regionLayer = new this.scope.Layer();
    this.overlayLayer = new this.scope.Layer();
    this.scope.activate();
  }

  /** 取离屏 scope 并激活;调用方用完须调 restore() */
  private borrowTempScope(width: number, height: number): paper.PaperScope {
    if (!this.tempScope) {
      this.tempScope = new paper.PaperScope();
      const c = document.createElement('canvas');
      this.tempScope.setup(c);
    }
    this.tempScope.activate();
    const view = this.tempScope.view;
    view.viewSize = new this.tempScope.Size(width, height);
    (view.element as HTMLCanvasElement).width = width;
    (view.element as HTMLCanvasElement).height = height;
    this.tempScope.project.clear();
    new this.tempScope.Layer();
    return this.tempScope;
  }

  /** 离屏操作结束后复位到主 scope */
  private restore(): void {
    this.scope.activate();
  }

  /** 在覆盖层画草图(圈样选框、画区域折线预览) */
  showDraft(points: { x: number; y: number }[], close = false): void {
    this.overlayLayer.activate();
    // 清掉旧草图(保留接缝线:重画它们)
    for (const c of [...this.overlayLayer.children]) {
      if (c.data.draft) c.remove();
    }
    if (points.length > 0) {
      const path = new this.scope.Path();
      path.data.draft = true;
      for (const p of points) path.add(new this.scope.Point(p.x, p.y));
      path.closed = close;
      path.strokeColor = new paper.Color('#ffb454');
      path.strokeWidth = 1.5;
      path.dashArray = [4, 4];
      for (const p of points) {
        const dot = new this.scope.Path.Circle(new this.scope.Point(p.x, p.y), 3);
        dot.fillColor = new paper.Color('#ffb454');
        dot.data.draft = true;
      }
    }
    this.scope.view.update();
    this.regionLayer.activate();
  }

  /** 由 SVG pathData 构建纹样单元 item(文字字形用),原点归一 */
  buildPathItem(
    pathData: string,
    weight: number,
    color: string,
  ): { itemJSON: unknown; width: number; height: number } {
    const scope = this.borrowTempScope(8, 8);
    const P = scope as any;
    const item: paper.Item = new P.CompoundPath();
    (item as any).pathData = pathData;
    (item as paper.Path).fillColor = new paper.Color(color);
    if (weight > 0) {
      (item as paper.Path).strokeColor = new paper.Color(color);
      (item as paper.Path).strokeWidth = weight;
      (item as paper.Path).strokeJoin = 'round';
      (item as paper.Path).strokeCap = 'round';
    }
    const b = item.bounds;
    item.translate(new P.Point(-b.center.x, -b.center.y));
    const itemJSON = item.exportJSON();
    const result = {
      itemJSON,
      width: Math.max(1, b.width + weight),
      height: Math.max(1, b.height + weight),
    };
    this.restore();
    return result;
  }

  /** 客户端坐标 -> 画布逻辑坐标 */
  toCanvas(clientX: number, clientY: number): paper.Point {
    const rect = this.canvas.getBoundingClientRect();
    return new this.scope.Point(
      ((clientX - rect.left) / rect.width) * CANVAS_W,
      ((clientY - rect.top) / rect.height) * CANVAS_H,
    );
  }

  // ---- 底稿(圈样来源) ----

  importArtwork(svg: string): boolean {
    this.artworkLayer.activate();
    this.artworkLayer.removeChildren();
    const item = this.scope.project.importSVG(svg, { expandShapes: true });
    if (!item) return false;
    // 适配画布,留边距
    const margin = 60;
    const b = item.bounds;
    const scale = Math.min(
      (CANVAS_W - margin * 2) / b.width,
      (CANVAS_H - margin * 2) / b.height,
      1.5,
    );
    item.scale(scale);
    item.position = new this.scope.Point(CANVAS_W / 2, CANVAS_H / 2);
    item.locked = true;
    return true;
  }

  clearArtwork(): void {
    this.artworkLayer.removeChildren();
  }

  get hasArtwork(): boolean {
    return this.artworkLayer.children.length > 0;
  }

  // ---- 圈样:框选底稿上的一块,存成单元 ----

  captureRect(
    rect: { x: number; y: number; width: number; height: number },
    name: string,
    category: UnitCategory,
  ): Omit<PatternUnit, 'id'> | null {
    this.scope.activate();
    const r = new this.scope.Rectangle(rect.x, rect.y, rect.width, rect.height);
    const picked: paper.Item[] = [];
    for (const child of [...this.artworkLayer.children]) {
      this.collectIntersecting(child, r, picked);
    }
    if (picked.length === 0) return null;

    // 克隆叶子项并带上其在底稿中的全局变换(否则缩放/平移会丢)
    const clones = picked.map((i) => {
      const c = i.clone();
      c.matrix = i.globalMatrix;
      return c;
    });
    const group = new this.scope.Group(clones);
    // 用选框裁切,让单元边缘整齐
    const clip = new this.scope.Path.Rectangle(r);
    (clip as any).clipMask = true;
    const clipped = new this.scope.Group([clip, group]);

    const bounds = clipped.bounds;
    // 原点归一到包围盒中心
    clipped.translate(
      new this.scope.Point(-bounds.center.x, -bounds.center.y),
    );

    const colors = collectColors(clipped);
    const baseColors: Record<string, string> = {};
    const colorMap: Record<string, string> = {};
    colors.forEach((c, i) => {
      const role = `颜色${i + 1}`;
      baseColors[role] = c;
      colorMap[role] = c;
    });

    const itemJSON = clipped.exportJSON();
    clip.remove();
    clipped.remove();
    group.remove();

    return {
      name,
      category,
      itemJSON,
      colors: colorMap,
      baseColors,
      width: Math.max(1, bounds.width),
      height: Math.max(1, bounds.height),
      createdFrom: 'capture',
    };
  }

  private collectIntersecting(item: paper.Item, r: paper.Rectangle, out: paper.Item[]): void {
    if (item.children && item.children.length > 0) {
      for (const c of [...item.children]) this.collectIntersecting(c, r, out);
      return;
    }
    if (item.bounds.intersects(r)) out.push(item);
  }

  // ---- 区域渲染 ----

  render(project: Project, selectedRegionId: string | null): void {
    this.scope.activate();
    this.regionLayer.activate();
    this.regionLayer.removeChildren();
    this.boundaryItems.clear();

    const { offsets, infos } = computeSeamOffsets(project);
    this.seamInfos = infos;

    for (const region of project.regions) {
      const boundary = renderRegion(this.scope, project, region, offsets);
      boundary.data.regionId = region.id;
      this.boundaryItems.set(region.id, boundary);
    }

    // 选中高亮
    if (selectedRegionId) {
      const b = this.boundaryItems.get(selectedRegionId);
      if (b) {
        b.strokeColor = new paper.Color('#ffb454');
        b.strokeWidth = 2.5;
      }
    }

    this.drawSeamOverlay(project);
    this.scope.view.update();
  }

  private drawSeamOverlay(project: Project): void {
    this.overlayLayer.activate();
    this.overlayLayer.removeChildren();
    for (const seam of project.seams) {
      const info = this.seamInfos.find((i) => i.seamId === seam.id);
      const path = new this.scope.Path();
      for (const p of seam.points) path.add(new this.scope.Point(p.x, p.y));
      path.strokeColor = new paper.Color(info && !info.aligned ? '#ff5a5a' : '#4ac6ff');
      path.strokeWidth = 3;
      path.dashArray = [8, 6];
      path.data.seamId = seam.id;
      // 中点手柄
      const mid = seam.points[Math.floor(seam.points.length / 2)];
      const handle = new this.scope.Path.Circle({
        center: new this.scope.Point(mid.x, mid.y),
        radius: 7,
      });
      handle.fillColor = new paper.Color('#4ac6ff');
      handle.data.seamId = seam.id;
    }
    this.regionLayer.activate();
  }

  getSeamInfos(): SeamInfo[] {
    return this.seamInfos;
  }

  // ---- 命中测试 ----

  hitRegion(pt: paper.Point, project: Project): string | null {
    // 后创建的区域在上层,倒序找
    for (let i = project.regions.length - 1; i >= 0; i--) {
      const b = this.boundaryItems.get(project.regions[i].id);
      if (b && b.contains(pt)) return project.regions[i].id;
    }
    return null;
  }

  hitSeam(pt: paper.Point, project: Project): string | null {
    for (const seam of project.seams) {
      for (let i = 1; i < seam.points.length; i++) {
        const a = seam.points[i - 1];
        const b = seam.points[i];
        if (distToSegment(pt, a, b) < 10) return seam.id;
      }
    }
    return null;
  }

  // ---- 缩略图 ----

  makeThumbnail(unit: PatternUnit, size = 72): string {
    const scope = this.borrowTempScope(size, size);
    const item = scope.project.importJSON(unit.itemJSON as string) as paper.Item;
    // importJSON 的根节点是游离的,要手动挂到活动层
    item.addTo(scope.project.activeLayer);
    const b = item.bounds;
    const s = Math.min((size - 8) / b.width, (size - 8) / b.height);
    item.scale(s);
    item.position = new scope.Point(size / 2, size / 2);
    scope.view.update();
    const svg = scope.project.exportSVG({ asString: true }) as string;
    this.restore();
    return svg;
  }

  // ---- 导出单个区域 SVG ----

  exportRegionSVG(project: Project, region: Region): string | null {
    const srcBoundary = this.boundaryItems.get(region.id);
    if (!srcBoundary) return null;
    const b = srcBoundary.bounds;
    const w = Math.max(1, Math.ceil(b.width));
    const h = Math.max(1, Math.ceil(b.height));

    const scope = this.borrowTempScope(w, h);
    const { offsets } = computeSeamOffsets(project);
    renderRegion(scope, project, region, offsets, {
      translate: { x: -b.x, y: -b.y },
      forExport: true,
    });
    scope.view.update();
    const svg = scope.project.exportSVG({ asString: true, precision: 2 }) as string;
    this.restore();
    return svg;
  }
}

function distToSegment(
  p: { x: number; y: number },
  a: { x: number; y: number },
  b: { x: number; y: number },
): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}
