/** 数据模型:纹样单元、区域、接缝、工程 */

export type UnitCategory = 'statue' | 'banner' | 'implement' | 'text' | 'custom';

export const CATEGORY_LABELS: Record<UnitCategory, string> = {
  statue: '造像',
  banner: '幡帐',
  implement: '法器',
  text: '文字',
  custom: '自定义',
};

/** 纹样单元:从造像衣纹 / 法器装饰圈取,或由文字字形生成 */
export interface PatternUnit {
  id: string;
  name: string;
  category: UnitCategory;
  /** paper.Item 的 exportJSON 结果,原点已归一到包围盒中心 */
  itemJSON: unknown;
  /** 颜色角色:roleId -> 当前颜色(css)。原始颜色存在 baseColors */
  colors: Record<string, string>;
  /** 角色 -> 圈取时的原始颜色(用于渲染时定位替换) */
  baseColors: Record<string, string>;
  /** 单元在 scale=1 时的包围盒尺寸 */
  width: number;
  height: number;
  createdFrom: 'capture' | 'text' | 'builtin';
}

export type RegionKind = 'banner' | 'halo' | 'lotus' | 'border' | 'custom';

export const REGION_KIND_LABELS: Record<RegionKind, string> = {
  banner: '幡帐',
  halo: '背光',
  lotus: '莲座',
  border: '缘边',
  custom: '自定义',
};

export type MirrorMode = 'none' | 'alt-rows' | 'alt-cols' | 'both';

export interface FillParams {
  /** 疏密 0.2..3,1 为默认 */
  density: number;
  /** 额外缩放 */
  scale: number;
  /** 排布旋转角(度) */
  rotation: number;
  mirror: MirrorMode;
  /** 网格相位偏移(px),接缝对齐会改写 */
  offsetX: number;
  offsetY: number;
  /** 边角处自动补转角纹样 */
  cornerFill: boolean;
  /** 本区域的颜色覆盖:roleId -> 颜色 */
  colorOverrides: Record<string, string>;
}

export interface Region {
  id: string;
  name: string;
  kind: RegionKind;
  /** 区域边界,SVG path d,画布坐标 */
  boundaryD: string;
  unitId: string | null;
  fill: FillParams;
}

export interface Seam {
  id: string;
  regionA: string;
  regionB: string;
  /** 共享边折线,画布坐标 */
  points: { x: number; y: number }[];
  /** 自动对齐算出的校正量(px,沿接缝方向,施加到 regionB) */
  autoCorrection: number;
  /** 用户拖接缝线的手动校正量 */
  manualCorrection: number;
  /** 校正前的错位量(导出清单用) */
  misalignment: number;
}

export interface Project {
  units: PatternUnit[];
  regions: Region[];
  seams: Seam[];
}

export function defaultFill(): FillParams {
  return {
    density: 1,
    scale: 1,
    rotation: 0,
    mirror: 'none',
    offsetX: 0,
    offsetY: 0,
    cornerFill: true,
    colorOverrides: {},
  };
}

let seq = 0;
export function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${(seq++).toString(36)}`;
}
