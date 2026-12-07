/** 检查面板:选中区域的排布参数(疏密/缩放/旋转/镜像/偏移/转角)+ 颜色(全局联动与本区域覆盖)。 */
import { MirrorMode, REGION_KIND_LABELS } from '../model/types';
import { ctx } from '../context';

const CSS = `
  :host { display: block; height: 100%; overflow-y: auto; padding: 10px; box-sizing: border-box; }
  h3 { margin: 12px 0 6px; font-size: 12px; color: #9aa4b5; font-weight: 600; }
  h3:first-child { margin-top: 0; }
  .row { display: flex; align-items: center; gap: 8px; margin: 6px 0; font-size: 12px; color: #c8d0dd; }
  .row label { width: 64px; flex: none; color: #9aa4b5; }
  .row output { width: 40px; text-align: right; color: #7dd3fc; }
  input[type=range] { flex: 1; min-width: 0; }
  input[type=number] { width: 64px; background: #232833; color: #d5dce8; border: 1px solid #3a4354;
    border-radius: 4px; padding: 2px 6px; }
  input[type=color] { width: 28px; height: 22px; border: none; background: none; padding: 0; cursor: pointer; }
  select { background: #2a3140; color: #d5dce8; border: 1px solid #3a4354; border-radius: 4px;
    padding: 2px 6px; font-size: 12px; }
  .color-row { display: flex; align-items: center; gap: 6px; margin: 4px 0; font-size: 12px; color: #c8d0dd; }
  .color-row .role { flex: 1; }
  .reset { background: none; border: none; color: #7c8698; cursor: pointer; font-size: 11px; }
  .reset:hover { color: #ffb454; }
  .empty { color: #667; font-size: 12px; }
  .title { font-size: 13px; color: #e8edf5; font-weight: 600; }
  button.del { margin-top: 10px; background: #3a2530; color: #ff9a9a; border: 1px solid #5a3540;
    border-radius: 5px; padding: 4px 10px; font-size: 12px; cursor: pointer; }
`;

export class InspectorPanel extends HTMLElement {
  private root: ShadowRoot;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: 'open' });
  }

  connectedCallback(): void {
    const rerender = () => this.render();
    ctx.store.on('selection', rerender);
    ctx.store.on('regions', rerender);
    ctx.store.on('units', rerender);
    this.render();
  }

  private render(): void {
    const store = ctx.store;
    const region = store.getRegion(store.selectedRegionId);
    if (!region) {
      this.root.innerHTML = `<style>${CSS}</style><div class="empty">未选中区域。<br>点击画布中的区域,或先添加幡帐/背光/莲座。</div>`;
      return;
    }
    const f = region.fill;
    const unit = store.getUnit(region.unitId);

    const slider = (label: string, key: string, min: number, max: number, step: number, val: number) => `
      <div class="row"><label>${label}</label>
        <input type="range" data-k="${key}" min="${min}" max="${max}" step="${step}" value="${val}">
        <output>${Number(val.toFixed(2))}</output>
      </div>`;

    let html = `<style>${CSS}</style>
      <div class="title">${region.name} <span style="color:#7c8698;font-weight:400">(${REGION_KIND_LABELS[region.kind]})</span></div>
      <h3>排布</h3>
      ${slider('疏密', 'density', 0.2, 3, 0.05, f.density)}
      ${slider('缩放', 'scale', 0.3, 3, 0.05, f.scale)}
      ${slider('旋转', 'rotation', 0, 360, 1, f.rotation)}
      <div class="row"><label>镜像</label>
        <select data-k="mirror">
          <option value="none" ${f.mirror === 'none' ? 'selected' : ''}>无</option>
          <option value="alt-rows" ${f.mirror === 'alt-rows' ? 'selected' : ''}>隔行镜像</option>
          <option value="alt-cols" ${f.mirror === 'alt-cols' ? 'selected' : ''}>隔列镜像</option>
          <option value="both" ${f.mirror === 'both' ? 'selected' : ''}>行+列</option>
        </select>
      </div>
      <div class="row"><label>偏移 X/Y</label>
        <input type="number" data-k="offsetX" value="${Math.round(f.offsetX)}">
        <input type="number" data-k="offsetY" value="${Math.round(f.offsetY)}">
      </div>
      <div class="row"><label>转角补样</label>
        <input type="checkbox" data-k="cornerFill" ${f.cornerFill ? 'checked' : ''}>
      </div>`;

    if (unit) {
      html += `<h3>单元颜色(改此处,所有区域联动)</h3>`;
      for (const [role, color] of Object.entries(unit.colors)) {
        html += `<div class="color-row"><span class="role">${role}</span>
          <input type="color" data-unit-color="${role}" value="${toHex(color)}"></div>`;
      }
      html += `<h3>本区域颜色覆盖</h3>`;
      for (const [role] of Object.entries(unit.colors)) {
        const cur = f.colorOverrides[role];
        html += `<div class="color-row"><span class="role">${role}</span>
          <input type="color" data-override="${role}" value="${toHex(cur ?? unit.colors[role])}">
          ${cur ? `<button class="reset" data-reset="${role}">跟随单元</button>` : '<span style="color:#556;font-size:11px">跟随单元</span>'}
        </div>`;
      }
    } else {
      html += `<h3>单元</h3><div class="empty">尚未赋单元:从左侧库拖一个到该区域。</div>`;
    }

    html += `<button class="del" id="del-region">删除此区域</button>`;
    this.root.innerHTML = html;
    this.bind(region.id);
  }

  private bind(regionId: string): void {
    const store = ctx.store;
    this.root.querySelectorAll<HTMLInputElement>('input[type=range]').forEach((inp) => {
      inp.addEventListener('input', () => {
        const key = inp.dataset.k!;
        store.updateFill(regionId, { [key]: parseFloat(inp.value) });
        const out = inp.parentElement?.querySelector('output');
        if (out) out.textContent = inp.value;
      });
    });
    this.root.querySelectorAll<HTMLInputElement>('input[type=number]').forEach((inp) => {
      inp.addEventListener('change', () => {
        store.updateFill(regionId, { [inp.dataset.k!]: parseFloat(inp.value) || 0 });
      });
    });
    this.root.querySelector<HTMLSelectElement>('select[data-k=mirror]')?.addEventListener('change', (e) => {
      store.updateFill(regionId, { mirror: (e.target as HTMLSelectElement).value as MirrorMode });
    });
    this.root.querySelector<HTMLInputElement>('input[data-k=cornerFill]')?.addEventListener('change', (e) => {
      store.updateFill(regionId, { cornerFill: (e.target as HTMLInputElement).checked });
    });
    this.root.querySelectorAll<HTMLInputElement>('input[data-unit-color]').forEach((inp) => {
      inp.addEventListener('input', () => {
        const region = store.getRegion(regionId);
        if (region?.unitId) store.setUnitColor(region.unitId, inp.dataset.unitColor!, inp.value);
      });
    });
    this.root.querySelectorAll<HTMLInputElement>('input[data-override]').forEach((inp) => {
      inp.addEventListener('input', () => {
        const region = store.getRegion(regionId);
        if (!region) return;
        const overrides = { ...region.fill.colorOverrides, [inp.dataset.override!]: inp.value };
        store.updateFill(regionId, { colorOverrides: overrides });
      });
    });
    this.root.querySelectorAll<HTMLElement>('[data-reset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const region = store.getRegion(regionId);
        if (!region) return;
        const overrides = { ...region.fill.colorOverrides };
        delete overrides[btn.dataset.reset!];
        store.updateFill(regionId, { colorOverrides: overrides });
        this.render();
      });
    });
    this.root.querySelector('#del-region')?.addEventListener('click', () => {
      ctx.store.removeRegion(regionId);
    });
  }
}

function toHex(color: string): string {
  if (/^#[0-9a-fA-F]{6}$/.test(color)) return color;
  if (/^#[0-9a-fA-F]{3}$/.test(color)) {
    return '#' + color.slice(1).split('').map((c) => c + c).join('');
  }
  return '#c8a24a';
}

customElements.define('inspector-panel', InspectorPanel);
