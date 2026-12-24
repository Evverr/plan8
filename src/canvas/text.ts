import { itemWeight, type Item, type ListKind } from '../model/types';
import { drawnLinks, type TextRun } from '../model/textLinks';
import { LINE_HEIGHT, MIND_PAD_Y } from './mindMetrics';
import { taskSize } from './task';
import { FOLD_FS, FOLD_H, FOLD_ICON, FOLD_PAD, FOLD_RIGHT, FOLD_TITLE_GAP, FOLD_TITLE_MAX } from '../model/frame';

export const DEFAULT_FONT = 'inter';
export const FONT_SIZES: readonly number[] = [10, 12, 13, 14, 16, 18, 20, 24, 36, 48, 64, 96, 128];
export const FONT_FAMILY = 'Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
export { LINE_HEIGHT, MIND_PAD_Y };

/** Fonts for text on the board, all with Cyrillic, served locally. */
export const FONTS: Record<string, { label: string; css: string }> = {
  inter: { label: 'Inter', css: FONT_FAMILY },
  onest: { label: 'Onest', css: 'Onest, system-ui, sans-serif' },
  montserrat: { label: 'Montserrat', css: 'Montserrat, system-ui, sans-serif' },
  shantell: { label: 'Shantell Sans', css: '"Shantell Sans", cursive' },
  nunito: { label: 'Nunito', css: 'Nunito, system-ui, sans-serif' },
  serif: { label: 'PT Serif', css: '"PT Serif", Georgia, serif' },
  mono: { label: 'JetBrains Mono', css: '"JetBrains Mono", ui-monospace, monospace' },
  hand: { label: 'Caveat', css: 'Caveat, cursive' },
  unbounded: { label: 'Unbounded', css: 'Unbounded, system-ui, sans-serif' },
};

export interface FontStyle { weight?: number; family?: string; italic?: boolean; runs?: TextRun[]; lineHeight?: number }

export const font = (size: number, weight = 500, family: string = DEFAULT_FONT, italic = false): string =>
  `${italic ? 'italic ' : ''}${weight} ${size}px ${FONTS[family]?.css ?? FONT_FAMILY}`;

export const fontOf = (it: Item): FontStyle => ({
  weight: itemWeight(it), family: it.ff, italic: it.fi,
  ...(it.type === 'text' && it.lh != null && { lineHeight: it.lh }),
  ...(it.type === 'text' && it.rs?.length && { runs: drawnLinks(it.text ?? '', it.ls, it.rs) }),
});

/** Measure the same fragments as the canvas paints, including when a word straddles styles. */
export function lineWidth(ctx: CanvasRenderingContext2D, line: string, start: number, size: number, style: FontStyle) {
  if (!style.runs?.length) return ctx.measureText(line).width;
  const base = ctx.font;
  let w = 0, at = 0;
  for (const run of style.runs) {
    if (run.e <= start) continue;
    if (run.s >= start + line.length) break;
    const s = Math.max(0, run.s - start), e = Math.min(line.length, run.e - start);
    if (at < s) w += ctx.measureText(line.slice(at, s)).width;
    ctx.font = font(run.fs ?? size, run.b ? 700 : style.weight, run.ff ?? style.family, run.i || style.italic);
    w += ctx.measureText(line.slice(s, e)).width;
    ctx.font = base;
    at = e;
  }
  return w + ctx.measureText(line.slice(at)).width;
}

/** The text as drawn: in a list, each paragraph starts with a bullet or its number. */
export function withList(text: string, list?: ListKind): string {
  if (!list) return text;
  return text.split('\n').map((p, i) => (list === 'bullet' ? '•  ' : `${i + 1}. `) + p).join('\n');
}

type Measure = (s: string, start: number) => number;

/** Breaks text into lines no wider than maxWidth, splitting words that do not fit on their own. */
export function wrapText(text: string, maxWidth: number, measure: Measure): string[] {
  const lines: string[] = [];
  let start = 0;
  for (const para of text.split('\n')) {
    let line = '';
    // Spaces are their own tokens; a hyphenated word may break after its hyphen.
    const tokens = para.split(/(\s+)/).flatMap((t) => (/^\s+$/.test(t) ? [t] : afterHyphens(t))).filter(Boolean);
    for (const tok of tokens) {
      if (measure((line + tok).trimEnd(), start) <= maxWidth) { line += tok; continue; }
      start += line.length;
      if (/^\s+$/.test(tok)) { lines.push(line.trimEnd()); line = ''; start += tok.length; continue; }
      if (line.trim()) lines.push(line.trimEnd());
      line = '';
      for (const ch of tok) {
        if (line && measure(line + ch, start) > maxWidth) { lines.push(line); start += line.length; line = ''; }
        line += ch;
      }
    }
    lines.push(line.trimEnd());
    start += line.length + 1;
  }
  return lines;
}

export interface TextLayout {
  lines: string[]; size: number; lineHeight: number;
  /** Only text with local font sizes needs separate metrics for each wrapped line. */
  rows?: { size: number; height: number; width: number; baseline: number }[];
}

export const layoutHeight = (layout: TextLayout) =>
  layout.rows?.reduce((sum, row) => sum + row.height, 0) ?? layout.lines.length * layout.lineHeight;

const arrowSize = (size: number, width: number, height: number) => Math.min(size * .55, height * .6, width * .3);
export const arrowInset = (arrow: number) => arrow * .23;

/** Distances from the bottom right in local units. Leave the corner itself for manual resizing. */
export function onTextArrow(dx: number, dy: number, size: number, width: number, height: number) {
  const a = arrowSize(size, width, height), inset = arrowInset(a);
  return Math.min(dx, dy) >= inset / 2 && Math.max(dx, dy) <= a * 1.6;
}

/** Selection adds a corner arrow, but never reveals another row. Keep the full layout for editing. */
export function textBoxOverflow(layout: TextLayout, width: number, height: number, selected = false) {
  if (layoutHeight(layout) <= height + 0.01) return null;
  let count = 0, used = 0;
  for (; count < layout.lines.length; count++) {
    const next = used + (layout.rows?.[count].height ?? layout.lineHeight);
    if (next > height + 0.01) break;
    used = next;
  }
  const arrow = selected ? arrowSize(layout.size, width, height) : 0;
  const gap = arrow * 1.6;
  return { count, arrow, reserve: height - used < gap ? gap : 0 };
}

const graphemes = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter() : null;

/** Shorten only the painted prefix. The ellipsis itself carries no link or style from hidden text. */
export function fitTextEnd(line: string, available: number, measure: (text: string) => number) {
  if (measure(line) <= available) return line;
  const parts = graphemes ? Array.from(graphemes.segment(line), part => part.segment) : Array.from(line);
  let lo = 0, hi = parts.length;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (measure(parts.slice(0, mid).join('')) <= available) lo = mid;
    else hi = mid;
  }
  return parts.slice(0, lo).join('').trimEnd();
}

/** A word split after each hyphen ("north-east" → "north-", "east"), so a line can break there.
 *  (Not a lookbehind in a regex: Safari before 16.4 can't read one, and the whole script fails.) */
const afterHyphens = (w: string): string[] => w.match(/[^-]*-|[^-]+$/g) ?? [w];

/**
 * Lays text out in a box, shrinking the font until it fits (how stickers behave in Miro).
 * Pass maxHeight = Infinity to never shrink.
 */
export function layoutText(
  ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxHeight: number, size: number, style: FontStyle = {},
): TextLayout {
  const spacing = style.lineHeight ?? LINE_HEIGHT;
  let s = size;
  for (;;) {
    ctx.font = font(s, style.weight, style.family, style.italic);
    const lines = wrapText(text, maxWidth, (t, start) => lineWidth(ctx, t, start, s, style));
    const lh = s * spacing;
    const runs = style.runs;
    if (maxHeight === Infinity && runs?.some(run => run.fs)) {
      const base = ctx.font;
      let from = 0;
      const rows = lines.map(line => {
        const at = text.indexOf(line, from);
        from = at + line.length;
        const largest = runs.reduce((n, r) => r.fs && r.s < from && r.e > at ? Math.max(n, r.fs) : n, s);
        const height = largest * spacing;
        ctx.font = font(largest, style.weight, style.family, style.italic);
        const fm = ctx.measureText('Hg');
        const baseline = (height + fm.fontBoundingBoxAscent - fm.fontBoundingBoxDescent) / 2;
        ctx.font = base;
        return { size: largest, height, baseline, width: lineWidth(ctx, line, at, s, style) };
      });
      return { lines, size: s, lineHeight: lh, rows };
    }
    // In a fixed box, shrink rather than split a word across lines.
    const wordTooWide = maxHeight !== Infinity &&
      text.split(/\s+/).flatMap(afterHyphens).some((w) => ctx.measureText(w).width > maxWidth);
    if ((lines.length * lh <= maxHeight && !wordTooWide) || s <= 7) return { lines, size: s, lineHeight: lh };
    s = Math.max(7, Math.floor(s * 0.9));
  }
}

let measureCtx: CanvasRenderingContext2D | null = null;

/** The size a text comes out at in a fixed box (a sticker's, a shape's): its own, smaller as it fills it (see layoutText). */
export function fittedSize(text: string, width: number, height: number, size: number, style: FontStyle = {}): number {
  if (typeof document === 'undefined') return size;
  measureCtx ??= document.createElement('canvas').getContext('2d');
  return measureCtx ? layoutText(measureCtx, text || ' ', width, height, size, style).size : size;
}

/** Height a text item needs at its width, used to keep its box in step with its content. */
export function measureTextHeight(text: string, width: number, size: number, style: FontStyle = {}): number {
  return Math.ceil(textBlockHeight(text, width, size, style));
}

/** How tall the lines of a text are at a width, exactly (as the canvas lays them out). */
export function textBlockHeight(text: string, width: number, size: number, style: FontStyle = {}): number {
  if (typeof document === 'undefined') return size * (style.lineHeight ?? LINE_HEIGHT);
  measureCtx ??= document.createElement('canvas').getContext('2d');
  if (!measureCtx) return size * (style.lineHeight ?? LINE_HEIGHT);
  return layoutHeight(layoutText(measureCtx, text || ' ', width, Infinity, size, style));
}

/** Height a text item needs with its own font, size and list, optionally with other text or width. */
export const itemTextHeight = (it: Item, text = it.text ?? '', width = it.w): number =>
  measureTextHeight(withList(text || ' ', it.ls), width, it.fs ?? 20, fontOf(it));


export const FREE_TEXT = { autoWidth: true, w: 24 };

export function naturalTextSize(it: Item, text = it.text ?? '') {
  if (typeof document !== 'undefined') measureCtx ??= document.createElement('canvas').getContext('2d');
  if (!measureCtx) return { w: it.w, h: it.h };
  const st = fontOf(it);
  measureCtx.font = font(it.fs ?? 20, st.weight, st.family, st.italic);
  let w = FREE_TEXT.w;
  let start = 0;
  for (const line of withList(text, it.ls).split('\n')) {
    w = Math.max(w, Math.ceil(lineWidth(measureCtx, line, start, it.fs ?? 20, st)) + 6);
    start += line.length + 1;
  }
  return { w, h: itemTextHeight(it, text, w) };
}

/** After editing, drop the caret space and keep the line breaks visible on the board. */
export function textContentSize(it: Item) {
  if (typeof document !== 'undefined') measureCtx ??= document.createElement('canvas').getContext('2d');
  if (!measureCtx) return { w: it.w, h: it.h };
  const text = withList(it.text ?? '', it.ls), st = fontOf(it);
  const layout = layoutText(measureCtx, text, it.autoWidth ? Infinity : it.w, Infinity, it.fs ?? 20, st);
  let width = 1, from = 0;
  for (const [i, line] of layout.lines.entries()) {
    const at = text.indexOf(line, from);
    width = Math.max(width, layout.rows?.[i].width ?? lineWidth(measureCtx, line, at, layout.size, st));
    from = at + line.length;
  }
  return { w: Math.ceil(width), h: Math.ceil(layoutHeight(layout)) };
}

// Measure the old visual lines in the new style, before the new size can wrap them.
export function widthForTextStyle(before: Item, after: Item, text = before.text ?? ''): number {
  if (typeof document === 'undefined' || !text) return before.w;
  measureCtx ??= document.createElement('canvas').getContext('2d');
  if (!measureCtx) return before.w;
  const listed = withList(text, before.ls);
  const { lines } = layoutText(measureCtx, listed, before.w, Infinity, before.fs ?? 20, fontOf(before));
  const st = fontOf(after);
  measureCtx.font = font(after.fs ?? 20, st.weight, st.family, st.italic);
  let w = 1, from = 0;
  for (const line of lines) {
    const at = listed.indexOf(line, from);
    const width = lineWidth(measureCtx, line, at, after.fs ?? 20, st);
    from = at + line.length;
    w = Math.max(w, width);
  }
  return Math.ceil(w);
}

// Keep a line label centred as it grows in either direction.
export function lineLabelBox(it: Item, text: string) {
  const { w, h } = naturalTextSize(it, text);
  return { w, h, x: it.x + (it.w - w) / 2, y: it.y + (it.h - h) / 2 };
}

/** Narrowest a mind map node gets (it grows as wide as its text, lines breaking only where it's typed so). */
const MIND_MIN_W = 48;

/** A mind map node's size: as wide as its longest line, as tall as its lines, plus padding. */
/** A mind map node's height for its text at its width now, with `pad` above and below it. */
export function mindHeight(it: Item, pad = MIND_PAD_Y): number {
  const root = !it.parent, fs = it.fs ?? 16, padX = root ? 32 : 16, tall = root ? 4 / 3 : 1;
  return Math.round((measureTextHeight(it.text || ' ', Math.max(1, it.w - padX * 2), fs, fontOf(it)) + pad * 2) * tall);
}

export function mindSize(it: Item, text = it.text ?? ''): { w: number; h: number } {
  // 8 above and below the text, 16 to each side; the central topic a third taller and with twice the
  // room to each side.
  const root = !it.parent, fs = it.fs ?? 16, st = fontOf(it), pad = MIND_PAD_Y, padX = root ? 32 : 16, tall = root ? 4 / 3 : 1;
  if (typeof document === 'undefined') return { w: 160, h: (Math.ceil(fs * LINE_HEIGHT) + pad * 2) * tall };
  measureCtx ??= document.createElement('canvas').getContext('2d');
  if (!measureCtx) return { w: 160, h: (Math.ceil(fs * LINE_HEIGHT) + pad * 2) * tall };
  measureCtx.font = font(fs, st.weight, st.family, st.italic);
  const widest = Math.max(...(text || ' ').split('\n').map((l) => measureCtx!.measureText(l).width));
  const inner = Math.ceil(Math.max(MIND_MIN_W, widest + 2));
  return { w: inner + padX * 2, h: Math.round((measureTextHeight(text || ' ', inner, fs, st) + pad * 2) * tall) };
}

/** A folded frame's size for its title: the title, then its two buttons. */
export function foldedSize(title: string): { w: number; h: number } {
  measureCtx ??= typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
  let tw = title.length * 10;
  if (measureCtx) { measureCtx.font = font(FOLD_FS, 500); tw = measureCtx.measureText(title).width; }
  return { w: Math.ceil(FOLD_PAD + Math.min(FOLD_TITLE_MAX, tw) + FOLD_TITLE_GAP + FOLD_ICON + FOLD_RIGHT), h: FOLD_H };
}

/** Height a text item or task needs for its text; other items have none to fit. */
export const fitHeight = (it: Item, text = it.text ?? '', width = it.w): number | null =>
  // (A text drawn as a box as tall as it's set: «Текст рамкой», src/labs.)
  it.type === 'text' ? (it.tb ? it.h : itemTextHeight(it, text, width)) : it.type === 'task' ? taskSize({ ...it, text }, width).h : null;
