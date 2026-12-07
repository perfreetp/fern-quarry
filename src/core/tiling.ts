/** 平铺排布纯几何:疏密 -> 间距/大小,网格点生成,镜像交替。不依赖 paper,可单测。 */

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export type MirrorMode = 'none' | 'alt-rows' | 'alt-cols' | 'both';

export interface TilingOptions {
  unitWidth: number;
  unitHeight: number;
  density: number;
  scale: number;
  /** 网格旋转角(度) */
  rotation: number;
  offsetX: number;
  offsetY: number;
  mirror: MirrorMode;
  bounds: Bounds;
}

export interface TilePlacement {
  x: number;
  y: number;
  row: number;
  col: number;
  /** 该实例是否镜像 */
  mirrorX: boolean;
  mirrorY: boolean;
  /** 实例缩放(疏密联动大小) */
  scale: number;
}

/** 疏密 -> 单元实例缩放:密度大开得略大,密度小略小 */
export function scaleForDensity(density: number, scale: number): number {
  const d = Math.min(3, Math.max(0.2, density));
  return scale * Math.pow(d, 0.5);
}

/** 疏密 -> 网格间距:密度大间距小。基础留缝 25%,间距按基础尺寸算,保证单调递减 */
export function spacingForDensity(unitSize: number, density: number, scale: number): number {
  const d = Math.min(3, Math.max(0.2, density));
  const gap = 0.25 / d;
  return unitSize * scale * (1 + gap);
}

const DEG = Math.PI / 180;

/**
 * 生成覆盖 bounds 的网格点(含旋转与相位偏移)。
 * 在旋转后的坐标系里,先把 bounds 反向旋转得到需要覆盖的范围,逐行逐列铺点,再旋转回去。
 */
export function tilePositions(opts: TilingOptions): TilePlacement[] {
  const sx = spacingForDensity(opts.unitWidth, opts.density, opts.scale);
  const sy = spacingForDensity(opts.unitHeight, opts.density, opts.scale);
  if (sx <= 0 || sy <= 0) return [];

  const cx = (opts.bounds.minX + opts.bounds.maxX) / 2;
  const cy = (opts.bounds.minY + opts.bounds.maxY) / 2;
  const halfW = (opts.bounds.maxX - opts.bounds.minX) / 2;
  const halfH = (opts.bounds.maxY - opts.bounds.minY) / 2;
  // 旋转后需要覆盖的半径:包围盒对角线一半
  const reach = Math.hypot(halfW, halfH);

  const a = opts.rotation * DEG;
  const cos = Math.cos(a);
  const sin = Math.sin(a);

  const s = scaleForDensity(opts.density, opts.scale);
  const out: TilePlacement[] = [];

  const cols = Math.ceil((reach * 2) / sx) + 1;
  const rows = Math.ceil((reach * 2) / sy) + 1;

  for (let r = -rows; r <= rows; r++) {
    for (let c = -cols; c <= cols; c++) {
      // 网格局部坐标(含相位偏移)
      const lx = c * sx + opts.offsetX;
      const ly = r * sy + opts.offsetY;
      // 旋转并平移到画布
      const x = cx + lx * cos - ly * sin;
      const y = cy + lx * sin + ly * cos;
      // 只保留落在扩展包围盒内的点(裁切交给 clip path)
      if (x < opts.bounds.minX - sx || x > opts.bounds.maxX + sx) continue;
      if (y < opts.bounds.minY - sy || y > opts.bounds.maxY + sy) continue;

      const mirrorX =
        opts.mirror === 'alt-cols' || opts.mirror === 'both' ? Math.abs(c) % 2 === 1 : false;
      const mirrorY =
        opts.mirror === 'alt-rows' || opts.mirror === 'both' ? Math.abs(r) % 2 === 1 : false;

      out.push({ x, y, row: r, col: c, mirrorX, mirrorY, scale: s });
    }
  }
  return out;
}

/** 边界折线的凸角点(用于转角补样):返回角点与角平分线方向角 */
export interface CornerInfo {
  x: number;
  y: number;
  /** 角平分线朝向(度,指向区域外侧) */
  bisectorDeg: number;
}

/** 从闭合多边形点列提取凸角(内角 < 150°)。points 需按边界顺序。 */
export function convexCorners(
  points: { x: number; y: number }[],
  angleThresholdDeg = 150,
): CornerInfo[] {
  const n = points.length;
  if (n < 3) return [];
  // 面积符号判断绕向
  let area = 0;
  for (let i = 0; i < n; i++) {
    const p = points[i];
    const q = points[(i + 1) % n];
    area += p.x * q.y - q.x * p.y;
  }
  const ccw = area > 0;

  const corners: CornerInfo[] = [];
  for (let i = 0; i < n; i++) {
    const prev = points[(i - 1 + n) % n];
    const cur = points[i];
    const next = points[(i + 1) % n];
    const v1 = { x: cur.x - prev.x, y: cur.y - prev.y };
    const v2 = { x: next.x - cur.x, y: next.y - cur.y };
    const a1 = Math.atan2(v1.y, v1.x);
    const a2 = Math.atan2(v2.y, v2.x);
    let turn = a2 - a1;
    while (turn > Math.PI) turn -= 2 * Math.PI;
    while (turn < -Math.PI) turn += 2 * Math.PI;
    // 凸角:转向与绕向一致
    const convex = ccw ? turn > 0 : turn < 0;
    const interior = Math.PI - Math.abs(turn);
    if (!convex || interior >= angleThresholdDeg * DEG) continue;
    // 外角平分线方向:两邻边单位向量之和的反方向
    const l1 = Math.hypot(v1.x, v1.y) || 1;
    const l2 = Math.hypot(v2.x, v2.y) || 1;
    const bx = -(v1.x / l1) + v2.x / l2;
    const by = -(v1.y / l1) + v2.y / l2;
    const bl = Math.hypot(bx, by);
    if (bl < 1e-6) continue;
    // bisector 指向多边形内侧;外侧取反
    corners.push({
      x: cur.x,
      y: cur.y,
      bisectorDeg: (Math.atan2(-by, -bx) / DEG + 360) % 360,
    });
  }
  return corners;
}
