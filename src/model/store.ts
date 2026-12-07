/** 工程状态:单一数据源,变更发事件,UI 订阅重绘。 */

import {
  defaultFill,
  FillParams,
  PatternUnit,
  Project,
  Region,
  Seam,
  uid,
} from './types';

export type StoreEvent =
  | 'units' // 单元库变化(增删、改色)
  | 'regions' // 区域结构变化(增删、换单元)
  | 'fill' // 某区域排布参数变化
  | 'seams'
  | 'selection'
  | 'artwork';

type Listener = (payload?: unknown) => void;

export class Store {
  project: Project = { units: [], regions: [], seams: [] };
  selectedRegionId: string | null = null;
  /** 底稿(圈样来源 artwork)是否已加载 */
  hasArtwork = false;

  private listeners = new Map<StoreEvent, Set<Listener>>();

  on(event: StoreEvent, fn: Listener): () => void {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event)!.add(fn);
    return () => this.listeners.get(event)!.delete(fn);
  }

  emit(event: StoreEvent, payload?: unknown): void {
    this.listeners.get(event)?.forEach((fn) => fn(payload));
  }

  // ---- 单元 ----

  addUnit(unit: Omit<PatternUnit, 'id'> & { id?: string }): PatternUnit {
    const u: PatternUnit = { ...unit, id: unit.id ?? uid('unit') };
    this.project.units.push(u);
    this.emit('units');
    return u;
  }

  removeUnit(id: string): void {
    this.project.units = this.project.units.filter((u) => u.id !== id);
    for (const r of this.project.regions) {
      if (r.unitId === id) r.unitId = null;
    }
    this.emit('units');
    this.emit('regions');
  }

  getUnit(id: string | null): PatternUnit | undefined {
    return this.project.units.find((u) => u.id === id);
  }

  /** 改单元某角色颜色:所有引用区域联动(功能点 7) */
  setUnitColor(unitId: string, role: string, color: string): void {
    const u = this.getUnit(unitId);
    if (!u) return;
    u.colors[role] = color;
    this.emit('units');
    this.emit('fill'); // 触发所有引用区域重渲染
  }

  // ---- 区域 ----

  addRegion(partial: Omit<Region, 'id' | 'fill'> & { fill?: Partial<FillParams> }): Region {
    const r: Region = {
      ...partial,
      id: uid('region'),
      fill: { ...defaultFill(), ...(partial.fill ?? {}) },
    };
    this.project.regions.push(r);
    this.emit('regions');
    return r;
  }

  removeRegion(id: string): void {
    this.project.regions = this.project.regions.filter((r) => r.id !== id);
    this.project.seams = this.project.seams.filter(
      (s) => s.regionA !== id && s.regionB !== id,
    );
    if (this.selectedRegionId === id) this.selectedRegionId = null;
    this.emit('regions');
    this.emit('seams');
  }

  getRegion(id: string | null): Region | undefined {
    return this.project.regions.find((r) => r.id === id);
  }

  setRegionUnit(regionId: string, unitId: string): void {
    const r = this.getRegion(regionId);
    if (!r) return;
    r.unitId = unitId;
    r.fill.colorOverrides = {};
    this.emit('regions');
  }

  updateFill(regionId: string, patch: Partial<FillParams>): void {
    const r = this.getRegion(regionId);
    if (!r) return;
    Object.assign(r.fill, patch);
    this.emit('fill', regionId);
  }

  select(id: string | null): void {
    this.selectedRegionId = id;
    this.emit('selection');
  }

  // ---- 接缝 ----

  addSeam(regionA: string, regionB: string, points: { x: number; y: number }[]): Seam {
    const s: Seam = {
      id: uid('seam'),
      regionA,
      regionB,
      points,
      autoCorrection: 0,
      manualCorrection: 0,
      misalignment: 0,
    };
    this.project.seams.push(s);
    this.emit('seams');
    return s;
  }

  setSeamManualCorrection(seamId: string, correction: number): void {
    const s = this.project.seams.find((x) => x.id === seamId);
    if (!s) return;
    s.manualCorrection = correction;
    this.emit('seams');
    this.emit('fill');
  }
}

export const store = new Store();
