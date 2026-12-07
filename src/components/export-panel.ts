/** 导出面板:导出整套 SVG 贴图 + 单元清单(含接缝对齐记录),并显示当前接缝状态。 */
import { exportProject } from '../export/exporter';
import { ctx } from '../context';

const CSS = `
  :host { display: block; padding: 10px; }
  h3 { margin: 0 0 8px; font-size: 12px; color: #9aa4b5; font-weight: 600; }
  button { background: #14532d; color: #d5f5e0; border: 1px solid #22c55e; border-radius: 5px;
    padding: 6px 14px; font-size: 13px; cursor: pointer; }
  button:hover { background: #166534; }
  .seams { margin-top: 8px; font-size: 12px; }
  .seam { display: flex; gap: 6px; align-items: center; margin: 3px 0; color: #c8d0dd; }
  .dot { width: 8px; height: 8px; border-radius: 50%; flex: none; }
  .ok { background: #4ade80; }
  .bad { background: #ff5a5a; }
  .na { color: #667; font-size: 12px; }
`;

export class ExportPanel extends HTMLElement {
  private root: ShadowRoot;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: 'open' });
  }

  connectedCallback(): void {
    const rerender = () => this.render();
    ctx.store.on('seams', rerender);
    ctx.store.on('fill', rerender);
    ctx.store.on('regions', rerender);
    this.render();
  }

  private render(): void {
    const store = ctx.store;
    const infos = ctx.engine?.getSeamInfos() ?? [];
    const nameOf = (id: string) => store.getRegion(id)?.name ?? id;

    let seamHtml = '';
    if (store.project.seams.length === 0) {
      seamHtml = `<div class="na">暂无接缝(添加幡帐/莲座预设即自带接缝)</div>`;
    } else {
      for (const s of store.project.seams) {
        const info = infos.find((i) => i.seamId === s.id);
        const ok = info ? info.aligned : true;
        const detail = info
          ? `残余 ${info.residual.toFixed(1)}px${info.manualCorrection !== 0 ? `,手动 ${info.manualCorrection.toFixed(1)}` : ''}`
          : '待赋单元';
        seamHtml += `<div class="seam">
          <span class="dot ${ok ? 'ok' : 'bad'}"></span>
          <span>${nameOf(s.regionA)} ↔ ${nameOf(s.regionB)}</span>
          <span style="color:#7c8698">${detail}</span>
        </div>`;
      }
    }

    this.root.innerHTML = `
      <style>${CSS}</style>
      <h3>导出</h3>
      <button id="export">导出贴图 + 清单(zip)</button>
      <div class="seams">${seamHtml}</div>
    `;

    this.root.querySelector('#export')?.addEventListener('click', () => {
      if (!ctx.engine) return;
      if (ctx.store.project.regions.length === 0) return;
      exportProject(ctx.store.project, ctx.engine);
    });
  }
}

customElements.define('export-panel', ExportPanel);
