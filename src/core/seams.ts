/** 接缝对齐纯几何:两个区域的排布相位沿接缝方向的错位与校正。不依赖 paper,可单测。 */

export interface Pt {
  x: number;
  y: number;
}

/** 接缝折线的主方向(单位向量,首->尾按弧长加权) */
export function seamDirection(points: Pt[]): Pt {
  let dx = 0;
  let dy = 0;
  for (let i = 1; i < points.length; i++) {
    dx += points[i].x - points[i - 1].x;
    dy += points[i].y - points[i - 1].y;
  }
  const len = Math.hypot(dx, dy);
  if (len < 1e-9) return { x: 1, y: 0 };
  return { x: dx / len, y: dy / len };
}

/** 相位:偏移量投影到接缝方向 */
export function phaseAlong(offset: Pt, dir: Pt): number {
  return offset.x * dir.x + offset.y * dir.y;
}

/** 把相位差折回 [-spacing/2, spacing/2) */
export function wrapPhase(phase: number, spacing: number): number {
  if (spacing <= 0) return 0;
  let p = phase % spacing;
  if (p >= spacing / 2) p -= spacing;
  if (p < -spacing / 2) p += spacing;
  return p;
}

/**
 * 错位量:区域 B 的排布相对区域 A 沿接缝方向错开了多少。
 * offsetA/offsetB 是两区域当前的网格相位偏移(px)。
 */
export function misalignment(offsetA: Pt, offsetB: Pt, dir: Pt, spacing: number): number {
  return wrapPhase(phaseAlong(offsetB, dir) - phaseAlong(offsetA, dir), spacing);
}

/**
 * 自动校正量:应施加到 B 的偏移上(沿接缝方向)使两区域对齐。
 * 即把 B 的相位拉回与 A 同相。
 */
export function autoCorrection(offsetA: Pt, offsetB: Pt, dir: Pt, spacing: number): number {
  return -misalignment(offsetA, offsetB, dir, spacing);
}

/** 校正后的残余错位 */
export function residual(
  offsetA: Pt,
  offsetB: Pt,
  dir: Pt,
  spacing: number,
  correction: number,
): number {
  const b: Pt = { x: offsetB.x + dir.x * correction, y: offsetB.y + dir.y * correction };
  return misalignment(offsetA, b, dir, spacing);
}
