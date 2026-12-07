import { starRound } from '../canvas/geometry';
import { isLocked, labOn } from '../labs/labs';
import { penWidth, restyleLine, withPenWidth } from '../labs/paths';
import { frameStrokeOpacity } from '../model/frame';
import { fillOpacity, mindFillKey, mindFillPatch, mindStrokeKey } from '../model/mind';
import { DEFAULTS, fillable, HAS_FONT, MARKER_OPACITY, STROKABLE, strokable, type Item, type Link } from '../model/types';
import { readJSON, writeJSON } from '../storage';
import type { Editor } from './editor';

const KEY = 'planx-style-clipboard';
type Paint = { color?: string; opacity?: number };
interface Style {
  fromShape?: boolean;
  fill?: Paint;
  stroke?: Paint;
  vertical?: Paint;
  text?: Pick<Item, 'tc' | 'to' | 'mk' | 'mo'>;
  opacity?: number;
  radius?: number;
  width?: number;
  shapeDash?: boolean;
  line?: Pick<Link, 'dash' | 'heads'>;
}

// A missing group leaves the destination alone. An unset field inside a group restores its default.
const isShape = (i: Item) => STROKABLE.includes(i.type) && !i.hd && !i.code && !i.form && !i.poll;
const isLine = (i: Item) => i.type === 'ink' && !!i.sharp;
const rounded = (i: Item) => i.type === 'image' || i.type === 'polygon' || (i.type === 'rect' && !i.hd);
const tinted = (i: Item) => i.type === 'icon' || i.type === 'ink' || i.hd;
const textColors = (i: Item) => !i.hd && (HAS_FONT.includes(i.type) || i.type === 'task');
const outline = (i: Item) => !i.hd && !i.kb && (strokable(i) || i.type === 'mind' || i.type === 'table');
const supported = (i: Item) => !i.code && !i.form && !i.poll &&
  (fillable(i) || HAS_FONT.includes(i.type) || tinted(i) || i.type === 'image' || i.type === 'emoji');

function fromItem(editor: Editor, i: Item): Style {
  const get = (id: string) => editor.board.get(id);
  const s: Style = { fromShape: isShape(i) };
  if (tinted(i)) s.stroke = { color: i.color ?? (i.hd ? 'blue' : 'ink'), opacity: i.fo ?? (i.hl ? MARKER_OPACITY : 1) };
  else if (fillable(i)) {
    const color = i.type === 'mind' ? mindFillKey(i, get) : i.color ?? DEFAULTS[i.type].color;
    s.fill = { color, opacity: fillOpacity(i) };
  }
  if (outline(i)) {
    const color = i.type === 'mind' ? mindStrokeKey(i, get) : i.type === 'frame' ? i.sc ?? i.color ?? 'gray' : i.sc;
    s.stroke = { color, opacity: i.type === 'frame' ? frameStrokeOpacity(i) : i.so };
  }
  if (i.type === 'table') s.vertical = { color: i.vc, opacity: i.vo };
  if (textColors(i)) s.text = { tc: i.tc, to: i.to, mk: i.mk, mo: i.mo };
  if (i.type === 'image' || i.type === 'emoji') s.opacity = i.fo ?? 1;
  if (rounded(i)) s.radius = i.rad ?? (i.type === 'rect' ? 8 : i.shape === 'star' ? starRound(i) : 0);
  if (i.type === 'ink' || i.smartShape) s.width = penWidth(i);
  if (isShape(i)) { s.width = i.sw ?? 2; s.shapeDash = !!i.inkDash; }
  if (isLine(i)) {
    const heads = i.smartArrow ? 'end' : i.inkHeads;
    s.line = { dash: i.inkDash, heads: heads === 'end' ? undefined : heads ?? 'none' };
  }
  return s;
}

function fromLink(l: Link): Style {
  return { stroke: { color: l.color, opacity: l.lo }, width: l.lw ?? 1.7, line: { dash: l.dash, heads: l.heads } };
}

function visiblePaint(s: Style) {
  if (s.stroke && s.stroke.color !== 'none') return s.stroke;
  if (s.fill && s.fill.color !== 'none') return s.fill;
  return undefined;
}

function itemPatch(i: Item, s: Style): Partial<Item> {
  const p: Partial<Item> = {};
  if (tinted(i)) {
    const paint = visiblePaint(s);
    if (paint) { p.color = paint.color; p.fo = paint.opacity ?? 1; }
  } else if (fillable(i) && s.fill?.color && !(['task', 'sticky'].includes(i.type) && s.fill.color === 'none')) {
    Object.assign(p, i.type === 'mind' ? mindFillPatch(i, s.fill.color) : { color: s.fill.color });
    if (i.type !== 'task') p.fo = s.fill.opacity;
  }
  if (isShape(i) && s.width !== undefined) {
    p.sw = s.width;
    if (s.line || s.shapeDash !== undefined) p.inkDash = (s.line?.dash ?? s.shapeDash) || undefined;
  }
  if (outline(i) && s.stroke) {
    p.sc = s.stroke.color ?? (i.type === 'frame' ? 'gray' : undefined);
    p.so = s.stroke.opacity;
    if (i.type === 'table') { p.vc = s.vertical?.color; p.vo = s.vertical?.opacity; }
  }
  if (textColors(i) && s.text) {
    p.tc = s.text.tc; p.to = s.text.to; p.mk = s.text.mk; p.mo = s.text.mo;
  }
  if (s.opacity !== undefined && (tinted(i) || (fillable(i) && i.type !== 'task'))) p.fo = s.opacity;
  if (rounded(i) && s.radius !== undefined) p.rad = s.radius;
  if (i.type === 'image' || i.type === 'emoji') {
    const opacity = s.opacity ?? s.fill?.opacity ?? (s.stroke ? s.stroke.opacity ?? 1 : undefined);
    if (opacity !== undefined) p.fo = opacity;
  }
  return p;
}

export function styleActions(editor: Editor) {
  const extended = labOn('extendedStylePaste');
  const items = editor.selectedItems().filter(i => isLine(i) || (extended ? supported(i) : isShape(i)));
  const links = editor.selectedLinks();
  if (!items.length && !links.length) return null;
  const copy = editor.selection.size === 1 ? () => {
    writeJSON(KEY, items.length ? fromItem(editor, items[0]) : fromLink(links[0]));
  } : undefined;
  const s = readJSON<Style>(KEY);
  if (!s) return { copy, paste: undefined };

  const targets = items.filter(i => (extended || s.fromShape || isLine(i) || (s.line && isShape(i))) && !isLocked(i)).map(i => {
    if (!isLine(i)) return { i, patch: itemPatch(i, s) };
    const patch: Partial<Item> = {};
    if (s.stroke && s.stroke.color !== 'none') {
      patch.color = s.stroke.color ?? 'gray';
      patch.fo = s.stroke.opacity ?? 1;
    }
    if (s.shapeDash !== undefined) patch.inkDash = s.shapeDash || undefined;
    if (s.line) {
      patch.inkDash = s.line.dash;
      patch.inkHeads = s.line.heads === 'none' ? undefined : s.line.heads ?? 'end';
    }
    return { i, patch };
  })
    .filter(({ patch }) => Object.keys(patch).length > 0);
  const paint = s.stroke?.color === 'none' ? undefined : s.stroke;
  if (!targets.length && !(links.length && paint)) return { copy, paste: undefined };

  const paste = () => editor.board.transact(() => {
    for (const { i, patch } of targets) {
      if (isLine(i) && s.line) Object.assign(patch, restyleLine(i, s.width ?? 1.7));
      else if (isLine(i) && s.width !== undefined) Object.assign(patch, withPenWidth(i, s.width));
      else if (!isLine(i) && i.type === 'ink' && s.width !== undefined && penWidth(i) !== s.width) {
        // Keep the path in place when its bounding box grows with the stroke.
        if (i.sharp && i.pts?.length) Object.assign(patch, withPenWidth(i, s.width));
        else patch.sw = s.width * (i.iw || i.w || 1) / (i.w || 1);
      }
      editor.board.update(i.id, patch);
    }
    if (paint) for (const l of links) {
      editor.board.updateLink(l.id, {
        color: paint.color,
        lo: paint.opacity,
        ...(s.width !== undefined && { lw: s.width }),
        ...(s.shapeDash !== undefined && { dash: s.shapeDash || undefined }),
        ...(s.line && { dash: s.line.dash, heads: s.line.heads }),
      });
    }
  });
  return { copy, paste };
}
