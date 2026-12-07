/** 文字面板:输入幡帐文字,字形轮廓转纹样单元;调字距与笔画粗细。 */
import { fontLoaded, fontName, loadFontFile, textToUnits } from '../text/glyphs';
import { ctx } from '../context';

const CSS = `
  :host { display: block; padding: 10px; }
  h3 { margin: 0 0 8px; font-size: 12px; color: #9aa4b5; font-weight: 600; }
  .row { display: flex; align-items: center; gap: 8px; margin: 6px 0; font-size: 12px; color: #c8d0dd; }
  .row label { width: 56px; flex: none; color: #9aa4b5; }
  input[type=text] { flex: 1; min-width: 0; background: #232833; color: #e8edf5;
    border: 1px solid #3a4354; border-radius: 5px; padding: 5px 8px; font-size: 14px; }
  input[type=range] { flex: 1; min-width: 0; }
  input[type=color] { width: 28px; height: 22px; border: none; background: none; padding: 0; }
  output { width: 36px; text-align: right; color: #7dd3fc; }
  button { background: #2a3140; color: #d5dce8; border: 1px solid #3a4354; border-radius: 5px;
    padding: 5px 12px; font-size: 12px; cursor: pointer; }
  button:hover { border-color: #4ac6ff; }
  .status { font-size: 11px; color: #7c8698; }
  .status.ok { color: #4ade80; }
  .status.bad { color: #ff9a9a; }
`;

export class TextPanel extends HTMLElement {
  private root: ShadowRoot;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: 'open' });
  }

  connectedCallback(): void {
    window.addEventListener('font-status', () => this.render());
    this.render();
  }

  private render(): void {
    const loaded = fontLoaded();
    this.root.innerHTML = `
      <style>${CSS}</style>
      <h3>幡帐文字 → 纹样单元</h3>
      <div class="row">
        <input type="text" id="txt" placeholder="输入文字,如:南无阿弥陀佛" value="南无阿弥陀佛">
        <input type="color" id="color" value="#c8a24a" title="颜色">
      </div>
      <div class="row"><label>字距</label>
        <input type="range" id="tracking" min="-0.2" max="1" step="0.02" value="0.1"><output>0.1</output>
      </div>
      <div class="row"><label>笔画粗细</label>
        <input type="range" id="weight" min="0" max="8" step="0.5" value="0"><output>0</output>
      </div>
      <div class="row">
        <button id="gen" ${loaded ? '' : 'disabled'}>生成文字单元</button>
        <label style="width:auto">换字体 <input type="file" id="font-file" accept=".ttf,.otf,.woff" style="display:none"></label>
        <span class="status ${loaded ? 'ok' : 'bad'}" id="st">
          ${loaded ? `字体:${fontName()}` : '内置字体未载入,可手动选择字体文件'}
        </span>
      </div>
    `;

    this.root.querySelectorAll<HTMLInputElement>('input[type=range]').forEach((inp) => {
      inp.addEventListener('input', () => {
        inp.parentElement!.querySelector('output')!.textContent = inp.value;
      });
    });

    this.root.querySelector('#gen')?.addEventListener('click', () => {
      const text = this.root.querySelector<HTMLInputElement>('#txt')!.value.trim();
      if (!text || !ctx.engine) return;
      const tracking = parseFloat(this.root.querySelector<HTMLInputElement>('#tracking')!.value);
      const weight = parseFloat(this.root.querySelector<HTMLInputElement>('#weight')!.value);
      const color = this.root.querySelector<HTMLInputElement>('#color')!.value;
      const units = textToUnits(
        text,
        { size: 80, tracking, weight, color },
        (d, w, c) => ctx.engine!.buildPathItem(d, w, c),
      );
      for (const u of units) ctx.store.addUnit(u);
      const st = this.root.querySelector('#st');
      if (st) st.textContent = `已生成 ${units.length} 个文字单元,见左侧「文字」分类`;
    });

    this.root.querySelector('#font-file')?.addEventListener('change', async (e) => {
      const f = (e.target as HTMLInputElement).files?.[0];
      if (!f) return;
      const ok = await loadFontFile(f);
      window.dispatchEvent(new Event('font-status'));
      if (!ok) {
        const st = this.root.querySelector('#st');
        if (st) st.textContent = '字体解析失败';
      }
    });
  }
}

customElements.define('text-panel', TextPanel);
