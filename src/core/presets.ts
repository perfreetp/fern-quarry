/** 区域预设:幡帐(主幅+左右缘,含接缝)、背光、莲座。返回可直接入 store 的结构。 */
import { Region, Seam } from '../model/types';

export interface PresetResult {
  regions: (Omit<Region, 'id' | 'fill'>)[];
  /** index 指向 regions 数组 */
  seams: (Omit<Seam, 'id' | 'regionA' | 'regionB'> & { a: number; b: number })[];
}

function rectD(x: number, y: number, w: number, h: number): string {
  return `M ${x} ${y} L ${x + w} ${y} L ${x + w} ${y + h} L ${x} ${y + h} Z`;
}

/** 幡帐:主幅 + 左右缘边,两条垂直接缝 */
export function bannerPreset(cx: number, cy: number): PresetResult {
  const bodyW = 320;
  const bodyH = 560;
  const edgeW = 70;
  const x0 = cx - bodyW / 2 - edgeW;
  const y0 = cy - bodyH / 2;
  return {
    regions: [
      { name: '幡帐·左缘', kind: 'border', boundaryD: rectD(x0, y0, edgeW, bodyH), unitId: null },
      { name: '幡帐·主幅', kind: 'banner', boundaryD: rectD(x0 + edgeW, y0, bodyW, bodyH), unitId: null },
      { name: '幡帐·右缘', kind: 'border', boundaryD: rectD(x0 + edgeW + bodyW, y0, edgeW, bodyH), unitId: null },
    ],
    seams: [
      {
        a: 1, b: 0,
        points: [
          { x: x0 + edgeW, y: y0 },
          { x: x0 + edgeW, y: y0 + bodyH },
        ],
        autoCorrection: 0, manualCorrection: 0, misalignment: 0,
      },
      {
        a: 1, b: 2,
        points: [
          { x: x0 + edgeW + bodyW, y: y0 },
          { x: x0 + edgeW + bodyW, y: y0 + bodyH },
        ],
        autoCorrection: 0, manualCorrection: 0, misalignment: 0,
      },
    ],
  };
}

/** 背光:尖拱(火焰形)轮廓,贝塞尔近似 */
export function haloPreset(cx: number, cy: number): PresetResult {
  const w = 300;
  const h = 460;
  const x0 = cx - w / 2;
  const y0 = cy - h / 2;
  // 圆底 + 尖顶的拱形
  const d = [
    `M ${cx} ${y0}`,
    `C ${x0 + w * 0.9} ${y0 + h * 0.12}, ${x0 + w} ${y0 + h * 0.35}, ${x0 + w} ${y0 + h * 0.62}`,
    `C ${x0 + w} ${y0 + h * 0.9}, ${cx} ${y0 + h}, ${cx} ${y0 + h}`,
    `C ${cx} ${y0 + h}, ${x0} ${y0 + h * 0.9}, ${x0} ${y0 + h * 0.62}`,
    `C ${x0} ${y0 + h * 0.35}, ${x0 + w * 0.1} ${y0 + h * 0.12}, ${cx} ${y0}`,
    'Z',
  ].join(' ');
  return {
    regions: [{ name: '背光', kind: 'halo', boundaryD: d, unitId: null }],
    seams: [],
  };
}

/** 莲座:上下两枋,中间一条水平接缝 */
export function lotusPreset(cx: number, cy: number): PresetResult {
  const topW = 380;
  const botW = 460;
  const tierH = 90;
  const y0 = cy - tierH;
  const trap = (yc: number, wTop: number, wBot: number, h: number) =>
    `M ${cx - wTop / 2} ${yc} L ${cx + wTop / 2} ${yc} L ${cx + wBot / 2} ${yc + h} L ${cx - wBot / 2} ${yc + h} Z`;
  return {
    regions: [
      { name: '莲座·上枋', kind: 'lotus', boundaryD: trap(y0, topW, botW, tierH), unitId: null },
      { name: '莲座·下枋', kind: 'lotus', boundaryD: trap(y0 + tierH, botW, topW * 0.9, tierH), unitId: null },
    ],
    seams: [
      {
        a: 0, b: 1,
        points: [
          { x: cx - botW / 2, y: y0 + tierH },
          { x: cx + botW / 2, y: y0 + tierH },
        ],
        autoCorrection: 0, manualCorrection: 0, misalignment: 0,
      },
    ],
  };
}
