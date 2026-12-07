/** 纹样单元库:按造像/幡帐/法器/文字/自定义分类,可拖拽到区域,可删除。 */
import { CATEGORY_LABELS, UnitCategory } from '../model/types';
import { ctx } from '../context';

const CATEGORIES: UnitCategory[] = ['statue', 'banner', 'implement', 'text', 'custom'];

const CSS = `
  :host { display: block; height: 100%; overflow-y: auto; }
  h3 { margin: 10px 8px 4px; font-size: 12px; color: #9aa4b5; font-weight: 600; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(72px, 1fr)); gap: 6px; padding: 0 8px; }
  .card { background: #232833; border: 1px solid #333b4a; border-radius: 6px; padding: 4px;
          cursor: grab; text-align: center; position: relative; }
  .card:hover { border-color: #4ac6ff; }
  .card svg { width: 100%; height: 56px; }
  .name { font-size: 11px; color: #c8d0dd; overflow: hidden; text-overflow: ellipsis;
          white-space: nowrap; margin-top: 2px; }
  .del { position: absolute; top: 2px; right: 4px; color: #667; background: none; border: none;
         cursor: pointer; font-size: 12px; display: none; }
  .card:hover .del { display: block; }
  .del:hover { color: #ff5a5a; }
  .empty { color: #556; font-size: 12px; padding: 4px 8px; }
`;

export class UnitLibrary extends HTMLElement {
  private root: ShadowRoot;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: 'open' });
  }

  connectedCallback(): void {
    ctx.store.on('units', () => this.render());
    // 引擎就绪后也重画一次(缩略图依赖引擎)
    window.addEventListener('engine-ready', () => this.render());
    this.render();
  }

  private render(): void {
    const units = ctx.store.project.units;
    let html = `<style>${CSS}</style>`;
    for (const cat of CATEGORIES) {
      const list = units.filter((u) => u.category === cat);
      html += `<h3>${CATEGORY_LABELS[cat]}(${list.length})</h3>`;
      if (list.length === 0) {
        html += `<div class="empty">—</div>`;
        continue;
      }
      html += `<div class="grid">`;
      for (const u of list) {
        const thumb = ctx.engine ? ctx.engine.makeThumbnail(u) : '';
        html += `<div class="card" draggable="true" data-id="${u.id}" title="拖到画布区域上使用">
          <button class="del" data-del="${u.id}" title="删除">×</button>
          ${thumb}
          <div class="name">${escapeHtml(u.name)}</div>
        </div>`;
      }
      html += `</div>`;
    }
    this.root.innerHTML = html;

    this.root.querySelectorAll('.card').forEach((card) => {
      card.addEventListener('dragstart', (e) => {
        const id = (card as HTMLElement).dataset.id!;
        (e as DragEvent).dataTransfer?.setData('text/unit-id', id);
      });
    });
    this.root.querySelectorAll('[data-del]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        ctx.store.removeUnit((btn as HTMLElement).dataset.del!);
      });
    });
  }
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}

customElements.define('unit-library', UnitLibrary);
