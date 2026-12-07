import { describe, expect, it } from 'vitest';
import {
  convexCorners,
  scaleForDensity,
  spacingForDensity,
  tilePositions,
} from '../src/core/tiling';

const bounds = { minX: 0, minY: 0, maxX: 200, maxY: 100 };

describe('spacing/scale 随疏密变化', () => {
  it('密度大 -> 间距小、尺寸大', () => {
    expect(spacingForDensity(20, 2, 1)).toBeLessThan(spacingForDensity(20, 0.5, 1));
    expect(scaleForDensity(2, 1)).toBeGreaterThan(scaleForDensity(0.5, 1));
  });
  it('密度为 1 时缩放恒等', () => {
    expect(scaleForDensity(1, 1.5)).toBeCloseTo(1.5);
  });
});

describe('tilePositions', () => {
  it('覆盖包围盒且行列数随密度增加', () => {
    const sparse = tilePositions({
      unitWidth: 20, unitHeight: 20, density: 0.5, scale: 1,
      rotation: 0, offsetX: 0, offsetY: 0, mirror: 'none', bounds,
    });
    const dense = tilePositions({
      unitWidth: 20, unitHeight: 20, density: 2, scale: 1,
      rotation: 0, offsetX: 0, offsetY: 0, mirror: 'none', bounds,
    });
    expect(sparse.length).toBeGreaterThan(0);
    expect(dense.length).toBeGreaterThan(sparse.length);
  });

  it('相位偏移整体平移网格', () => {
    const a = tilePositions({
      unitWidth: 20, unitHeight: 20, density: 1, scale: 1,
      rotation: 0, offsetX: 0, offsetY: 0, mirror: 'none', bounds,
    });
    const b = tilePositions({
      unitWidth: 20, unitHeight: 20, density: 1, scale: 1,
      rotation: 0, offsetX: 5, offsetY: 0, mirror: 'none', bounds,
    });
    // 找到共有点对,差值应为 5
    const pa = a.find((t) => t.row === 0 && t.col === 0)!;
    const pb = b.find((t) => t.row === 0 && t.col === 0)!;
    expect(pb.x - pa.x).toBeCloseTo(5);
    expect(pb.y - pa.y).toBeCloseTo(0);
  });

  it('旋转 90° 后网格点随之旋转', () => {
    const pts = tilePositions({
      unitWidth: 20, unitHeight: 20, density: 1, scale: 1,
      rotation: 90, offsetX: 0, offsetY: 0, mirror: 'none', bounds,
    });
    const p = pts.find((t) => t.row === 0 && t.col === 1)!;
    // col=1 在旋转 90° 后应位于中心正下方
    expect(p.x).toBeCloseTo(100, 0);
    expect(p.y).toBeGreaterThan(50);
  });

  it('镜像交替:alt-cols 时奇数列镜像', () => {
    const pts = tilePositions({
      unitWidth: 20, unitHeight: 20, density: 1, scale: 1,
      rotation: 0, offsetX: 0, offsetY: 0, mirror: 'alt-cols', bounds,
    });
    expect(pts.find((t) => t.col === 0)!.mirrorX).toBe(false);
    expect(pts.find((t) => t.col === 1)!.mirrorX).toBe(true);
    expect(pts.find((t) => t.col === 2)!.mirrorX).toBe(false);
  });
});

describe('convexCorners', () => {
  it('矩形找出 4 个凸角,角平分线朝外', () => {
    const rect = [
      { x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 },
    ];
    const corners = convexCorners(rect);
    expect(corners).toHaveLength(4);
    const c00 = corners.find((c) => c.x === 0 && c.y === 0)!;
    // 左上角的外角平分线应指向左上(225°)
    expect(c00.bisectorDeg).toBeCloseTo(225, 0);
  });
  it('接近共线的点不产生角点', () => {
    // 矩形一条边上有个几乎共线的中间点:应只有 4 个角,(50,99) 不算
    const bent = [
      { x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 50, y: 99 }, { x: 0, y: 100 },
    ];
    const corners = convexCorners(bent);
    expect(corners).toHaveLength(4);
    expect(corners.find((c) => c.x === 50 && c.y === 99)).toBeUndefined();
  });
});
