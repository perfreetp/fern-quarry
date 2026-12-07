import { describe, expect, it } from 'vitest';
import { autoCorrection, misalignment, residual, seamDirection, wrapPhase } from '../src/core/seams';

describe('seamDirection', () => {
  it('水平接缝方向为 +x', () => {
    const d = seamDirection([{ x: 0, y: 5 }, { x: 100, y: 5 }]);
    expect(d.x).toBeCloseTo(1);
    expect(d.y).toBeCloseTo(0);
  });
  it('垂直接缝方向为 +y', () => {
    const d = seamDirection([{ x: 3, y: 0 }, { x: 3, y: 50 }]);
    expect(d.x).toBeCloseTo(0);
    expect(d.y).toBeCloseTo(1);
  });
});

describe('wrapPhase', () => {
  it('折回到半间距内', () => {
    expect(wrapPhase(7, 10)).toBeCloseTo(-3);
    expect(wrapPhase(-7, 10)).toBeCloseTo(3);
    expect(wrapPhase(3, 10)).toBeCloseTo(3);
  });
});

describe('错位与校正', () => {
  const dir = { x: 1, y: 0 };
  it('同相时错位为 0', () => {
    expect(misalignment({ x: 10, y: 0 }, { x: 30, y: 0 }, dir, 20)).toBeCloseTo(0);
  });
  it('错开 5px 时错位为 5,校正为 -5', () => {
    const m = misalignment({ x: 0, y: 0 }, { x: 5, y: 0 }, dir, 20);
    expect(m).toBeCloseTo(5);
    expect(autoCorrection({ x: 0, y: 0 }, { x: 5, y: 0 }, dir, 20)).toBeCloseTo(-5);
  });
  it('施加校正后残余为 0', () => {
    const a = { x: 3, y: 0 };
    const b = { x: 14, y: 0 };
    const c = autoCorrection(a, b, dir, 20);
    expect(residual(a, b, dir, 20, c)).toBeCloseTo(0);
  });
  it('手动校正叠加后残余等于手动量', () => {
    const a = { x: 0, y: 0 };
    const b = { x: 6, y: 0 };
    const auto = autoCorrection(a, b, dir, 20);
    const r = residual(a, b, dir, 20, auto + 2);
    expect(Math.abs(r)).toBeCloseTo(2);
  });
  it('垂直接缝:只认 y 方向相位', () => {
    const vdir = { x: 0, y: 1 };
    expect(misalignment({ x: 0, y: 0 }, { x: 99, y: 4 }, vdir, 20)).toBeCloseTo(4);
  });
});
