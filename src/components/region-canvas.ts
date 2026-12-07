/** 主画布组件:底稿圈样、区域选择、拖放赋单元、画自定义区域、接缝拖拽校正。 */
import { CANVAS_H, CANVAS_W, Engine } from '../core/engine';
import { bannerPreset, haloPreset, lotusPreset } from '../core/presets';
import { seamDirection } from '../core/seams';
import { SAMPLE_ARTWORK_SVG } from '../assets/sampleArtwork';
import { UnitCategory } from '../model/types';
import { ctx } from '../context';

type Mode = 'select' | 'capture' | 'draw';

const CSS = `
  :host { display: flex; flex-direction: column; height: 100%; min-height: 0; }
  .bar { display: flex; gap: 6px; padding: 6px 8px; background: #1d222c; align-items: center;
         flex-wrap: wrap; border-bottom: 1px solid #2c3340; }
  button, select { background: #2a3140; color: #d5dce8; border: 1px solid #3a4354;
         border-radius: 5px; padding: 4px 10px; font-size: 12px; cursor: pointer; }
  button:hover { border-color: #4ac6ff; }
  button.active { background: #14532d; border-color: #22c55e; }
  .sep { width: 1px; height: 18px; background: #3a4354; }
  .hint { color: #7c8698; font-size: 12px; padding: 2px 8px; }
  .wrap { flex: 1; min-height: 0; display: flex; align-items: center; justify-content: center;
          background: #171b23; overflow: hidden; }
  canvas { max-width: 100%; max-height: 100%; background: #20242e; touch-action: none; }
  label { color: #9aa4b5; font-size: 12px; }
`;

export class RegionCanvas extends HTMLElement {
  private root: ShadowRoot;
  private engine!: Engine;
  private canvas!: HTMLCanvasElement;
  private mode: Mode = 'select';
  private captureCategory: UnitCategory = 'statue';

  private dragStart: { x: number; y: number } | null = null;
  private dragCur: { x: number; y: number } | null = null;
  private seamDragId: string | null = null;
  private seamDragBase = 0;
  private drawPoints: { x: number; y: number }[] = [];
  private unitSeq = 1;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: 'open' });
  }

  connectedCallback(): void {
    this.root.innerHTML = `
      <style>${CSS}</style>
      <div class="bar">
        <button data-mode="select" class="active">选择</button>
        <button data-mode="capture">圈样</button>
        <button data-mode="draw">画区域</button>
        <select id="cat" title="圈样归类">
          <option value="statue">造像</option>
          <option value="implement">法器</option>
          <option value="banner">幡帐</option>
          <option value="custom">自定义</option>
        </select>
        <span class="sep"></span>
        <button id="preset-banner">+幡帐</button>
        <button id="preset-halo">+背光</button>
        <button id="preset-lotus">+莲座</button>
        <span class="sep"></span>
        <button id="sample">示例底稿</button>
        <label>导入底稿 <input type="file" id="svg-file" accept=".svg" style="display:none"></label>
        <button id="clear-art">清底稿</button>
        <span class="hint" id="hint"></span>
      </div>
      <div class="wrap"><canvas id="cv" width="${CANVAS_W}" height="${CANVAS_H}"></canvas></div>
    `;
    this.canvas = this.root.querySelector('#cv')!;
    this.engine = new Engine(this.canvas);
    ctx.engine = this.engine;
    window.dispatchEvent(new Event('engine-ready'));

    const store = ctx.store;
    const rerender = () => this.engine.render(store.project, store.selectedRegionId);
    store.on('regions', rerender);
    store.on('fill', rerender);
    store.on('seams', rerender);
    store.on('units', rerender);
    store.on('selection', rerender);

    this.bindToolbar();
    this.bindPointer();
    this.setHint('选择模式:点击区域选中;拖动蓝色接缝线校正对齐');
  }

  private bindToolbar(): void {
    const q = <T extends HTMLElement>(sel: string) => this.root.querySelector(sel) as T;

    this.root.querySelectorAll('[data-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.mode = (btn as HTMLElement).dataset.mode as Mode;
        this.root.querySelectorAll('[data-mode]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.drawPoints = [];
        this.engine.showDraft([]);
        this.setHint(
          this.mode === 'capture'
            ? '在底稿上拖出选框,圈取一块纹样存为单元'
            : this.mode === 'draw'
              ? '逐点点击画区域边界,双击闭合'
              : '选择模式:点击区域选中;拖动蓝色接缝线校正对齐',
        );
      });
    });

    q<HTMLSelectElement>('#cat').addEventListener('change', (e) => {
      this.captureCategory = (e.target as HTMLSelectElement).value as UnitCategory;
    });

    q('#preset-banner').addEventListener('click', () => this.addPreset(bannerPreset(700, 480)));
    q('#preset-halo').addEventListener('click', () => this.addPreset(haloPreset(330, 430)));
    q('#preset-lotus').addEventListener('click', () => this.addPreset(lotusPreset(1100, 700)));

    q('#sample').addEventListener('click', () => {
      this.engine.importArtwork(SAMPLE_ARTWORK_SVG);
      ctx.store.hasArtwork = true;
      ctx.store.emit('artwork');
      this.setHint('示例底稿已载入,切到"圈样"模式框选纹样');
    });

    const fileInput = q<HTMLInputElement>('#svg-file');
    fileInput.addEventListener('change', async () => {
      const f = fileInput.files?.[0];
      if (!f) return;
      const text = await f.text();
      if (this.engine.importArtwork(text)) {
        ctx.store.hasArtwork = true;
        ctx.store.emit('artwork');
        this.setHint(`底稿 ${f.name} 已载入`);
      } else {
        this.setHint('SVG 导入失败');
      }
    });

    q('#clear-art').addEventListener('click', () => {
      this.engine.clearArtwork();
      ctx.store.hasArtwork = false;
      ctx.store.emit('artwork');
    });
  }

  private addPreset(preset: ReturnType<typeof bannerPreset>): void {
    const store = ctx.store;
    const ids: string[] = [];
    for (const r of preset.regions) {
      ids.push(store.addRegion(r).id);
    }
    for (const s of preset.seams) {
      store.addSeam(ids[s.a], ids[s.b], s.points);
    }
    store.select(ids[Math.min(1, ids.length - 1)]);
  }

  private bindPointer(): void {
    const cv = this.canvas;
    const store = ctx.store;

    cv.addEventListener('pointerdown', (e) => {
      const pt = this.engine.toCanvas(e.clientX, e.clientY);
      cv.setPointerCapture(e.pointerId);

      if (this.mode === 'draw') {
        this.drawPoints.push({ x: pt.x, y: pt.y });
        this.engine.showDraft(this.drawPoints);
        return;
      }
      if (this.mode === 'capture') {
        this.dragStart = { x: pt.x, y: pt.y };
        this.dragCur = this.dragStart;
        return;
      }
      // select:先查接缝,再查区域
      const seamId = this.engine.hitSeam(pt, store.project);
      if (seamId) {
        this.seamDragId = seamId;
        const seam = store.project.seams.find((s) => s.id === seamId)!;
        this.seamDragBase = seam.manualCorrection;
        this.dragStart = { x: pt.x, y: pt.y };
        this.setHint('拖动接缝线:沿接缝方向校正相邻区域的纹样对齐');
        return;
      }
      const regionId = this.engine.hitRegion(pt, store.project);
      store.select(regionId);
    });

    cv.addEventListener('pointermove', (e) => {
      const pt = this.engine.toCanvas(e.clientX, e.clientY);
      if (this.mode === 'capture' && this.dragStart) {
        this.dragCur = { x: pt.x, y: pt.y };
        const r = normRect(this.dragStart, this.dragCur);
        this.engine.showDraft([
          { x: r.x, y: r.y },
          { x: r.x + r.width, y: r.y },
          { x: r.x + r.width, y: r.y + r.height },
          { x: r.x, y: r.y + r.height },
        ], true);
        return;
      }
      if (this.seamDragId && this.dragStart) {
        const seam = store.project.seams.find((s) => s.id === this.seamDragId)!;
        const dir = seamDirection(seam.points);
        const dx = pt.x - this.dragStart.x;
        const dy = pt.y - this.dragStart.y;
        const proj = dx * dir.x + dy * dir.y;
        store.setSeamManualCorrection(this.seamDragId, this.seamDragBase + proj);
      }
    });

    cv.addEventListener('pointerup', (e) => {
      if (this.mode === 'capture' && this.dragStart && this.dragCur) {
        const r = normRect(this.dragStart, this.dragCur);
        if (r.width > 6 && r.height > 6) {
          const data = this.engine.captureRect(
            r,
            `纹样${this.unitSeq++}`,
            this.captureCategory,
          );
          if (data) {
            ctx.store.addUnit(data);
            this.setHint(`已存为单元「${data.name}」,从左侧库拖到区域上使用`);
          } else {
            this.setHint('选框内没有底稿内容');
          }
        }
        this.engine.showDraft([]);
      }
      this.dragStart = null;
      this.dragCur = null;
      this.seamDragId = null;
      void e;
    });

    cv.addEventListener('dblclick', () => {
      if (this.mode === 'draw' && this.drawPoints.length >= 3) {
        const d =
          `M ${this.drawPoints[0].x} ${this.drawPoints[0].y} ` +
          this.drawPoints.slice(1).map((p) => `L ${p.x} ${p.y}`).join(' ') +
          ' Z';
        const region = ctx.store.addRegion({
          name: `自定义区域${ctx.store.project.regions.length + 1}`,
          kind: 'custom',
          boundaryD: d,
          unitId: null,
        });
        this.drawPoints = [];
        this.engine.showDraft([]);
        ctx.store.select(region.id);
        this.setHint('自定义区域已创建');
      }
    });

    // 从单元库拖入
    cv.addEventListener('dragover', (e) => e.preventDefault());
    cv.addEventListener('drop', (e) => {
      e.preventDefault();
      const unitId = e.dataTransfer?.getData('text/unit-id');
      if (!unitId) return;
      const pt = this.engine.toCanvas(e.clientX, e.clientY);
      const regionId = this.engine.hitRegion(pt, ctx.store.project);
      if (regionId) {
        ctx.store.setRegionUnit(regionId, unitId);
        ctx.store.select(regionId);
        const u = ctx.store.getUnit(unitId);
        this.setHint(`已把「${u?.name}」铺到区域,右侧可调疏密/颜色`);
      } else {
        this.setHint('请把单元拖到某个区域边界内');
      }
    });
  }

  private setHint(text: string): void {
    const el = this.root.querySelector('#hint');
    if (el) el.textContent = text;
  }
}

function normRect(a: { x: number; y: number }, b: { x: number; y: number }) {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(a.x - b.x),
    height: Math.abs(a.y - b.y),
  };
}

customElements.define('region-canvas', RegionCanvas);
