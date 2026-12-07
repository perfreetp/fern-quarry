/** 幡帐文字:opentype.js 取字形轮廓,转成纹样单元数据。 */
import opentype from 'opentype.js';
import { PatternUnit } from '../model/types';

let font: opentype.Font | null = null;

export async function loadBuiltinFont(url: string): Promise<boolean> {
  try {
    const buf = await (await fetch(url)).arrayBuffer();
    font = opentype.parse(buf);
    return true;
  } catch {
    font = null;
    return false;
  }
}

export async function loadFontFile(file: File): Promise<boolean> {
  try {
    const buf = await file.arrayBuffer();
    font = opentype.parse(buf);
    return true;
  } catch {
    return false;
  }
}

export function fontLoaded(): boolean {
  return font !== null;
}

export function fontName(): string {
  return font ? `${font.names.fontFamily.en} ${font.names.fontSubfamily.en}` : '';
}

export interface TextUnitOptions {
  /** 字号(单元高度,px) */
  size: number;
  /** 字距:额外间距,字号的比例(-0.2..1) */
  tracking: number;
  /** 笔画加粗(px,描边实现,0 为原样) */
  weight: number;
  color: string;
}

/**
 * 文本 -> 每个字一个单元 + 整行一个组合单元。
 * 返回可直接 store.addUnit 的数据(不含 id)。
 */
export function textToUnits(
  text: string,
  opts: TextUnitOptions,
  makeItem: (pathData: string, weight: number, color: string) => {
    itemJSON: unknown;
    width: number;
    height: number;
  },
): Omit<PatternUnit, 'id'>[] {
  if (!font) return [];
  const chars = [...text].filter((c) => c.trim().length > 0);
  const out: Omit<PatternUnit, 'id'>[] = [];
  const scale = opts.size / font.unitsPerEm;

  const charDatas: { d: string; advance: number }[] = [];
  for (const ch of chars) {
    const glyph = font.charToGlyph(ch);
    const path = glyph.getPath(0, 0, opts.size);
    const d = path.toPathData(2);
    const advance = (glyph.advanceWidth ?? font.unitsPerEm) * scale;
    charDatas.push({ d, advance });

    const item = makeItem(d, opts.weight, opts.color);
    out.push({
      name: `字·${ch}`,
      category: 'text',
      itemJSON: item.itemJSON,
      colors: { 颜色1: opts.color },
      baseColors: { 颜色1: opts.color },
      width: Math.max(1, item.width),
      height: Math.max(1, item.height),
      createdFrom: 'text',
    });
  }

  // 整行组合单元:字距在此生效
  if (charDatas.length > 1) {
    const trackingPx = opts.size * opts.tracking;
    const lineD: string[] = [];
    let x = 0;
    for (const c of charDatas) {
      lineD.push(translatePathData(c.d, x, 0));
      x += c.advance + trackingPx;
    }
    const item = makeItem(lineD.join(' '), opts.weight, opts.color);
    out.push({
      name: `文·${chars.join('')}`,
      category: 'text',
      itemJSON: item.itemJSON,
      colors: { 颜色1: opts.color },
      baseColors: { 颜色1: opts.color },
      width: Math.max(1, item.width),
      height: Math.max(1, item.height),
      createdFrom: 'text',
    });
  }

  return out;
}

/** 平移 SVG path data(字形轮廓只含 M/L/C/Q/Z 绝对指令,opentype 输出即如此) */
function translatePathData(d: string, dx: number, dy: number): string {
  const tokens = d.match(/[MLCQZmlcqz]|-?\d*\.?\d+(?:e-?\d+)?/g);
  if (!tokens) return d;
  const out: string[] = [];
  let i = 0;
  let cmd = '';
  const num = () => parseFloat(tokens[i++]);
  while (i < tokens.length) {
    const t = tokens[i];
    if (/[MLCQZmlcqz]/.test(t)) {
      cmd = t.toUpperCase();
      i++;
      if (cmd === 'Z') {
        out.push('Z');
        continue;
      }
    }
    if (cmd === 'M' || cmd === 'L') {
      out.push(`${cmd} ${(num() + dx).toFixed(2)} ${(num() + dy).toFixed(2)}`);
    } else if (cmd === 'C') {
      const v = [num() + dx, num() + dy, num() + dx, num() + dy, num() + dx, num() + dy];
      out.push(`C ${v.map((n) => n.toFixed(2)).join(' ')}`);
    } else if (cmd === 'Q') {
      const v = [num() + dx, num() + dy, num() + dx, num() + dy];
      out.push(`Q ${v.map((n) => n.toFixed(2)).join(' ')}`);
    } else {
      i++;
    }
  }
  return out.join(' ');
}
