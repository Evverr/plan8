import { starRound } from '../canvas/geometry';
import { isLocked, labOn } from '../labs/labs';
import { syncFeedbackStroke } from '../labs/feedbackArrow';
import { penWidth, restyleLine, withPenWidth } from '../labs/paths';
import { frameStrokeKey, frameStrokeOpacity } from '../model/frame';
import { retainedBranchInk, fillOpacity, displayedMindFill, paintMindFill, displayedMindStroke } from '../model/mind';
import { alignOf, DEFAULTS, fillable, HAS_FONT, isOrdinaryFrame, isShape, MARKER_OPACITY, strokable, type Item, type Link } from '../model/types';
import { shadowSettings } from '../labs/shapeShadow';
import { readJSON, writeJSON } from '../storage';
import type { Editor } from './editor';

const KEY = 'planx-style-clipboard';
type Paint = { color?: string; opacity?: number };
const fontKeys = ['fs', 'fw', 'ff', 'fi', 'fu', 'fx', 'ta', 'va', 'ls'] as const;
const imageKeys = ['sc', 'so', 'sw', 'shadow', 'shadowBlur', 'shadowX', 'shadowY', 'shadowColor', 'shadowOpacity', 'adaptToDark'] as const;
interface Style {
  fromMind?: boolean;
  fromCard?: boolean;
  frame?: Pick<Item, 'frameContrast' | 'frameExactFill' | 'rad'>;
  image?: Pick<Item, typeof imageKeys[number]>;
  font?: Pick<Item, typeof fontKeys[number]>;
  fromShape?: boolean;
  fill?: Paint;
  stroke?: Paint;
  vertical?: Paint;
  text?: Pick<Item, 'tc' | 'to' | 'mk' | 'mo'>;
  opacity?: number;
  radius?: number;
  width?: number;
  shapeDash?: boolean;
  // Only the shared radius is a style. Individual bends belong to the route.
  elbowRadius?: Link['elbowRadius'] | null;
  dashLength?: number;
  dashGap?: number;
  shadow?: ReturnType<typeof shadowSettings> | false;
  line?: Pick<Link, 'dash' | 'heads' | 'noGaps' | 'startTip' | 'endTip' | 'tipScale'>;
  // Only connectors have a route and an automatic, zoom-dependent stroke width.
  connector?: Pick<Link, 'style' | 'lw' | 'scaleWithZoom'>;
}

// A missing group leaves the destination alone. An unset field inside a group restores its default.
const isLine = (i: Item) => i.type === 'ink' && !!i.sharp;
const isPicture = (i: Item) => i.type === 'image' && !i.doodle;
const rounded = (i: Item) => i.type === 'image' || i.type === 'polygon' || (i.type === 'rect' && !i.hd);
const tinted = (i: Item) => i.type === 'formula' || i.type === 'icon' || i.type === 'ink' || i.hd;
const textColors = (i: Item) => !i.hd && (HAS_FONT.includes(i.type) || i.type === 'task');
const outline = (i: Item) => !i.hd && !i.kb && (strokable(i) || i.type === 'mind' || i.type === 'table');
const supported = (i: Item) => !i.code && !i.form && !i.poll && !i.webObject && !i.opinion && !i.todo &&
  (fillable(i) || HAS_FONT.includes(i.type) || tinted(i) || i.type === 'image' || i.type === 'emoji');

function fromItem(editor: Pick<Editor, 'board'>, i: Item, text = i): Style {
  const get = (id: string) => editor.board.get(id);
  const s: Style = { fromShape: isShape(i), fromMind: i.type === 'mind' };
  if (tinted(i)) s.stroke = { color: i.color ?? (i.hd ? 'blue' : 'ink'), opacity: i.fo ?? (i.hl ? MARKER_OPACITY : 1) };
  else if (fillable(i)) {
    const color = i.type === 'mind' ? displayedMindFill(i, get) : i.color ?? DEFAULTS[i.type].color;
    s.fill = { color, opacity: fillOpacity(i) };
  }
  if (outline(i)) {
    const color = i.type === 'mind' ? displayedMindStroke(i, get) : i.type === 'frame' ? frameStrokeKey(i) : i.sc;
    s.stroke = { color, opacity: i.type === 'frame' ? frameStrokeOpacity(i) : i.so };
  }
  if (isOrdinaryFrame(i)) s.frame = { frameContrast: i.frameContrast, frameExactFill: i.frameExactFill, rad: i.rad };
  if (i.type === 'table') s.vertical = { color: i.vc, opacity: i.vo };
  if (textColors(text)) s.text = { tc: text.tc, to: text.to, mk: text.mk, mo: text.mo };
  if (isShape(i)) {
    if (labOn('shapeShadow')) s.shadow = i.shadow ? shadowSettings(i) : false;
    s.fromCard = text !== i;
    s.font = Object.fromEntries(fontKeys.map(k => [k, text[k]]));
    s.font.ta = alignOf(text);
    s.font.fs = text.fs ?? DEFAULTS[text.type].fs;
  }
  if (isPicture(i)) s.image = Object.fromEntries(imageKeys.map(k => [k, i[k]]));
  if (i.type === 'image' || i.type === 'emoji') s.opacity = i.fo ?? 1;
  if (rounded(i)) s.radius = i.rad ?? (i.type === 'rect' ? 8 : i.shape === 'star' ? starRound(i) : 0);
  if ((i.type === 'ink' && i.shapeLine !== 'arrow') || i.smartShape) s.width = penWidth(i);
  if (isShape(i)) { s.width = i.sw ?? 2; s.shapeDash = !!i.inkDash; }
  if (isShape(i) || isLine(i)) { s.dashLength = i.dashLength; s.dashGap = i.dashGap; }
  if (isLine(i)) {
    if (i.inkStyle === 'elbow') s.elbowRadius = i.elbowRadius ?? null;
    const heads = i.smartArrow ? 'end' : i.inkHeads;
    s.line = { dash: i.inkDash, heads: heads === 'end' ? undefined : heads ?? 'none', noGaps: i.noGaps, startTip: i.startTip, endTip: i.endTip, tipScale: i.tipScale };
  }
  return s;
}

function fromLink(l: Link): Style {
  return {
    stroke: { color: l.color, opacity: l.lo }, width: l.lw ?? 1.7,
    dashLength: l.dashLength, dashGap: l.dashGap,
    elbowRadius: l.style === 'elbow' ? l.elbowRadius ?? null : undefined,
    line: { dash: l.dash, heads: l.heads, noGaps: l.noGaps, startTip: l.startTip, endTip: l.endTip, tipScale: l.tipScale },
    connector: { style: l.style, lw: l.lw, scaleWithZoom: !!l.scaleWithZoom },
  };
}

function visiblePaint(s: Style) {
  if (s.stroke && s.stroke.color !== 'none') return s.stroke;
  if (s.fill && s.fill.color !== 'none') return s.fill;
  return undefined;
}

function itemPatch(editor: Pick<Editor, 'board'>, i: Item, s: Style): Partial<Item> {
  const p: Partial<Item> = {};
  if (isOrdinaryFrame(i) && s.frame) {
    // An empty group resets the palette row and rounding to the frame defaults.
    p.frameContrast = s.frame.frameContrast;
    p.frameExactFill = s.frame.frameExactFill;
    p.rad = s.frame.rad;
  }
  if (isPicture(i) && s.image) {
    // Restore defaults omitted by JSON, including a picture with no outline or shadow.
    for (const key of imageKeys) Object.assign(p, { [key]: s.image[key] });
  }
  if (tinted(i)) {
    const paint = visiblePaint(s);
    if (paint) { p.color = paint.color; p.fo = paint.opacity ?? 1; }
  } else if (fillable(i) && s.fill?.color && !(['task', 'sticky'].includes(i.type) && s.fill.color === 'none')) {
    Object.assign(p, i.type === 'mind' ? paintMindFill(i, s.fill.color, id => editor.board.get(id)) : { color: s.fill.color });
    if (i.type !== 'task') p.fo = s.fill.opacity;
  }
  if (isShape(i) && s.shadow !== undefined && labOn('shapeShadow')) {
    p.shadow = s.shadow ? true : undefined;
    if (s.shadow) Object.assign(p, s.shadow);
  }
  if (isShape(i) && s.width !== undefined) {
    p.sw = s.width;
    if (s.line || s.shapeDash !== undefined) {
      p.inkDash = (s.line?.dash ?? s.shapeDash) || undefined;
      p.dashLength = s.dashLength;
      p.dashGap = s.dashGap;
    }
  }
  if (outline(i) && s.stroke) {
    p.sc = s.stroke.color ?? (i.type === 'frame' ? 'gray' : undefined);
    if (i.type === 'mind') p.manualMindStroke = !!p.sc;
    p.so = s.stroke.opacity;
    if (i.type === 'table') { p.vc = s.vertical?.color; p.vo = s.vertical?.opacity; }
  }
  if (textColors(i) && s.text) {
    p.tc = s.text.tc; p.to = s.text.to;
    if (!s.fromMind && i.type !== 'mind') { p.mk = s.text.mk; p.mo = s.text.mo; }
  }
  if (i.type === 'mind' && (s.fill || s.stroke)) {
    const get = (id: string) => editor.board.get(id);
    p.mindBranchInk = retainedBranchInk(i, p, get);
  }
  if (s.opacity !== undefined && (tinted(i) || (fillable(i) && i.type !== 'task'))) p.fo = s.opacity;
  if (rounded(i) && s.radius !== undefined) p.rad = s.radius;
  if (i.type === 'image' || i.type === 'emoji') {
    const opacity = s.opacity ?? s.fill?.opacity ?? (s.stroke ? s.stroke.opacity ?? 1 : undefined);
    if (opacity !== undefined) p.fo = opacity;
  }
  return p;
}

/** Apply a reference without reading or replacing the user's style clipboard. */
export function referenceStyle(board: Editor['board'], source: Item, target: Item) {
  const patch = itemPatch({ board }, target, fromItem({ board }, source));
  if (textColors(source) && textColors(target) && HAS_FONT.includes(source.type) && HAS_FONT.includes(target.type)) {
    for (const k of fontKeys) Object.assign(patch, { [k]: source[k] });
    patch.fs = source.fs ?? DEFAULTS[source.type].fs;
    patch.ta = alignOf(source);
  }
  if (isShape(source) && isShape(target)) {
    patch.textPaddingX = source.textPaddingX;
    patch.textPaddingY = source.textPaddingY;
  }
  return patch;
}

export function styleActions(editor: Editor) {
  const extended = labOn('extendedStylePaste');
  const items = editor.selectedItems().map(owner => {
    const card = editor.cardParts(owner);
    return { owner, i: card?.shape ?? owner, text: card?.text };
  }).filter(({ i }) => isLine(i) || i.type === 'mind' || isPicture(i) || isOrdinaryFrame(i) || (extended ? supported(i) : isShape(i)));
  const links = editor.selectedLinks();
  if (!items.length && !links.length) return null;
  const copy = editor.selection.size === 1 ? () => {
    writeJSON(KEY, items.length ? fromItem(editor, items[0].i, items[0].text) : fromLink(links[0]));
  } : undefined;
  const s = readJSON<Style>(KEY);
  if (!s) return { copy, paste: undefined };

  const targets = items.filter(({ owner, i }) => {
    if (isLocked(owner)) return false;
    if (extended) return true;
    if (isOrdinaryFrame(i) || s.frame) return isOrdinaryFrame(i) && !!s.frame;
    if (isPicture(i) || s.image) return isPicture(i) && !!s.image;
    return s.fromShape || s.fromMind || isLine(i) || (s.line && isShape(i));
  }).flatMap(({ i, text }) => {
    if (!isLine(i)) {
      const face = itemPatch(editor, i, text ? { ...s, text: undefined } : s);
      const label = text ? itemPatch(editor, text, { text: s.text }) : face;
      if (s.font && (text || (s.fromCard && isShape(i)))) {
        // JSON drops unset fields. Restore them explicitly to clear the previous formatting.
        for (const key of fontKeys) Object.assign(label, { [key]: s.font[key] });
      }
      return text ? [{ i, patch: face }, { i: text, patch: label }] : [{ i, patch: face }];
    }
    const patch: Partial<Item> = {};
    if (s.stroke && s.stroke.color !== 'none') {
      patch.color = s.stroke.color ?? 'gray';
      patch.fo = s.stroke.opacity ?? 1;
    }
    if (s.line || s.shapeDash !== undefined) {
      patch.dashLength = s.dashLength;
      patch.dashGap = s.dashGap;
    }
    if (i.inkStyle === 'elbow' && s.elbowRadius !== undefined) {
      patch.elbowRadius = s.elbowRadius ?? undefined;
      patch.elbowCorners = undefined;
    }
    if (s.shapeDash !== undefined) patch.inkDash = s.shapeDash || undefined;
    if (s.line) {
      patch.inkDash = s.line.dash;
      patch.noGaps = s.line.noGaps;
      patch.startTip = s.line.startTip;
      patch.endTip = s.line.endTip;
      patch.tipScale = s.line.tipScale;
      patch.inkHeads = s.line.heads === 'none' ? undefined : s.line.heads ?? 'end';
    }
    return [{ i, patch }];
  })
    .filter(({ patch }) => Object.keys(patch).length > 0);
  const paint = (s.frame && !extended) || s.stroke?.color === 'none' ? undefined : s.stroke;
  if (!targets.length && !(links.length && paint)) return { copy, paste: undefined };

  const paste = () => editor.board.transact(() => {
    if (paint && links.length) editor.previewLinkStyle();
    for (const { i, patch } of targets) {
      if (isLine(i) && s.line) Object.assign(patch, restyleLine(i, s.width ?? 1.7));
      else if (isLine(i) && s.width !== undefined) Object.assign(patch, withPenWidth(i, s.width));
      else if (!isLine(i) && i.type === 'ink' && i.shapeLine !== 'arrow' && s.width !== undefined && penWidth(i) !== s.width) {
        // Keep the path in place when its bounding box grows with the stroke.
        if (i.sharp && i.pts?.length) Object.assign(patch, withPenWidth(i, s.width));
        else patch.sw = s.width * (i.iw || i.w || 1) / (i.w || 1);
      }
      editor.board.update(i.id, patch);
      if (patch.color) syncFeedbackStroke(editor, i, patch.color);
    }
    if (paint) for (const l of links) {
      if (s.connector && l.style !== s.connector.style) editor.board.setLinkStyle(l.id, s.connector.style);
      editor.board.updateLink(l.id, {
        color: paint.color,
        lo: paint.opacity,
        ...(s.connector ? { lw: s.connector.lw } : s.width !== undefined && { lw: s.width }),
        ...((s.connector ? s.connector.style : l.style) === 'elbow' && s.elbowRadius !== undefined &&
          { elbowRadius: s.elbowRadius ?? undefined, elbowCorners: undefined }),
        ...(s.connector?.scaleWithZoom !== undefined && { scaleWithZoom: s.connector.scaleWithZoom }),
        ...((s.line || s.shapeDash !== undefined) && { dashLength: s.dashLength, dashGap: s.dashGap }),
        ...(s.shapeDash !== undefined && { dash: s.shapeDash || undefined }),
        ...(s.line && { dash: s.line.dash, heads: s.line.heads, noGaps: s.line.noGaps, startTip: s.line.startTip, endTip: s.line.endTip, tipScale: s.line.tipScale }),
      });
    }
  });
  return { copy, paste };
}
