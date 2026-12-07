/** 导出:每个区域一张 SVG 贴图 + 单元清单/接缝对齐 JSON,打包 zip 下载。 */
import { Engine } from '../core/engine';
import { Project } from '../model/types';
import { downloadBlob, zipStore, ZipFile } from './zip';

export function buildManifest(project: Project, engine: Engine): object {
  const infos = engine.getSeamInfos();
  return {
    generator: 'motif-studio/0.1',
    exportedAt: new Date().toISOString(),
    units: project.units.map((u) => ({
      id: u.id,
      name: u.name,
      category: u.category,
      width: u.width,
      height: u.height,
      colors: u.colors,
      createdFrom: u.createdFrom,
    })),
    regions: project.regions.map((r) => ({
      id: r.id,
      name: r.name,
      kind: r.kind,
      unitId: r.unitId,
      fill: r.fill,
      textureFile: `textures/${sanitize(r.name)}.svg`,
    })),
    seams: infos.map((i) => ({
      seamId: i.seamId,
      regions: [i.regionA, i.regionB],
      spacing: round2(i.spacing),
      misalignmentBefore: round2(i.misalignment),
      autoCorrection: round2(i.autoCorrection),
      manualCorrection: round2(i.manualCorrection),
      residual: round2(i.residual),
      aligned: i.aligned,
    })),
  };
}

export function exportProject(project: Project, engine: Engine): void {
  const files: ZipFile[] = [];
  const enc = new TextEncoder();

  for (const region of project.regions) {
    const svg = engine.exportRegionSVG(project, region);
    if (svg) files.push({ name: `textures/${sanitize(region.name)}.svg`, data: enc.encode(svg) });
  }

  const manifest = buildManifest(project, engine);
  files.push({ name: 'manifest.json', data: enc.encode(JSON.stringify(manifest, null, 2)) });

  const blob = zipStore(files);
  downloadBlob(blob, `motif-export-${Date.now()}.zip`);
}

function sanitize(name: string): string {
  return name.replace(/[\\/:*?"<>|\s]+/g, '_');
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
