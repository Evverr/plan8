import { RECT_CORNER } from '../canvas/geometry';
import { cornerCount, FILLS, INK_COLORS, isShape, STROKE_COLORS, type DashPattern, type Item, type Link } from '../model/types';
import { dashValue } from './dashPattern';
import { isLocked } from './labs';
import { inkLineEnds, linkHeads, tipPercent, type LineEnds } from './lineTips';
import { penWidth } from './paths';
import { geometryControl } from './shapeGeometry';

// Compare both local dimensions with the clicked shape, never with the last match.
const close = (base: number, value: number) => Math.abs(value - base) <= base * .03 + 1e-8;

function samePoints(a?: number[], b?: number[]) {
  return a === b || (!!a && !!b && a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < .001));
}

function sameShape(a: Item, b: Item) {
  if (a.type !== b.type || !close(a.w,b.w) || !close(a.h,b.h)) return false;
  if (a.type === 'ellipse') return true;
  if (a.type === 'rect') return (a.rad ?? RECT_CORNER) === (b.rad ?? RECT_CORNER);
  if (a.shape !== b.shape || cornerCount(a) !== cornerCount(b) || (a.rad ?? 0) !== (b.rad ?? 0)) return false;
  if (a.shape) return geometryControl(a)?.value === geometryControl(b)?.value;
  // Pen paths and compound symbols from a conversion have no catalogue key.
  return samePoints(a.vx,b.vx) && samePoints(a.vh,b.vh)
    && a.vectorParts?.length === b.vectorParts?.length
    && (a.vectorParts ?? []).every(({ paint, xy }, i) => {
      const part = b.vectorParts![i];
      return paint === part.paint && samePoints(xy,part.xy);
    });
}

function fill(it: Item) {
  if (it.fo === 0 || it.color === 'none') return null;
  const color = it.color ?? 'blue';
  return (FILLS[color] ?? color).toLowerCase();
}

function stroke(it: Item) {
  if (it.so === 0 || it.sc === 'none') return null;
  if (!it.sc || it.sc === 'gray') return it.color === 'none' ? 'ink' : 'gray';
  return (STROKE_COLORS[it.sc] || it.sc).toLowerCase();
}

function sameDashes(a: DashPattern, b: DashPattern) {
  return dashValue(a, 'dashLength') === dashValue(b, 'dashLength') && dashValue(a, 'dashGap') === dashValue(b, 'dashGap');
}

function samePaint(a: Item, b: Item) {
  const color = fill(a), line = stroke(a);
  if (color !== fill(b) || (color && (a.fo ?? 1) !== (b.fo ?? 1)) || line !== stroke(b)) return false;
  if (!line) return true;
  if ((a.so ?? 1) !== (b.so ?? 1) || (a.sw ?? 2) !== (b.sw ?? 2) || !!a.inkDash !== !!b.inkDash) return false;
  return !a.inkDash || sameDashes(a,b);
}

// An unset active tip is an open arrow. Ignore saved settings on disabled ends.
function tips(line: LineEnds) {
  const { start, end, startTip, endTip, tipScale } = linkHeads(line);
  return {
    a: start ? startTip ?? 'open' : null,
    b: end ? endTip ?? 'open' : null,
    size: start || end ? tipPercent(tipScale) : 0,
  };
}

function sameTips(first: LineEnds, second: LineEnds) {
  const x = tips(first), y = tips(second);
  return x.size === y.size && ((x.a === y.a && x.b === y.b) || (x.a === y.b && x.b === y.a));
}

function lineColor(key: string, ink = false) {
  const color = ink ? INK_COLORS[key] : STROKE_COLORS[key];
  return (color || key).toLowerCase();
}

/** Compare the configured connector type and width at 100%, independent of the
 * current zoom, attached objects, intermediate points and direction of travel. */
export function similarLinkIds(sample: Link, shown: Link[], get: (id: string) => Item | undefined): string[] {
  if (sample.mind && isLocked(get(sample.mind))) return [];
  const color = lineColor(sample.color ?? 'gray');
  const ids = [sample.id];
  for (const link of shown) {
    if (link.id === sample.id || (link.mind && isLocked(get(link.mind)))) continue;
    if (link.style !== sample.style || (link.lw ?? 1.7) !== (sample.lw ?? 1.7)
      || (link.lo ?? 1) !== (sample.lo ?? 1) || lineColor(link.color ?? 'gray') !== color
      || !!link.dash !== !!sample.dash || (link.dash && !sameDashes(sample,link))
      || !sameTips(sample,link)) continue;
    ids.push(link.id);
  }
  return ids;
}

// Standalone lines use the pen's width and endpoint defaults. A filled tapered
// arrow is a separate tool with no independent width, dashes or tip settings.
function inkType(it: Item) {
  if (it.shapeLine === 'arrow') return 'tapered';
  if (it.inkStyle) return it.inkStyle;
  if (it.bends?.some(Boolean)) return 'arc';
  if (it.ph?.length) return 'curve';
  return !it.smartArrow && (it.pts?.length ?? 0) > 4 ? 'polyline' : 'straight';
}
const inkTips = (it: Item): LineEnds => it.smartArrow ? {} : inkLineEnds(it);

function sameInk(a: Item, b: Item) {
  if (inkType(a) !== inkType(b) || (a.fo ?? 1) !== (b.fo ?? 1)
    || lineColor(a.color ?? 'ink', true) !== lineColor(b.color ?? 'ink', true)) return false;
  if (a.shapeLine === 'arrow') return true;
  return Math.abs(penWidth(a) - penWidth(b)) < 1e-6 && !!a.inkDash === !!b.inkDash
    && (!a.inkDash || sameDashes(a,b)) && sameTips(inkTips(a),inkTips(b));
}

const isStandaloneLine = (it: Item) => it.type === 'ink' && !!(it.sharp || it.shapeLine);

/** Shown includes offscreen items, but excludes hidden layers and folded contents.
 * Group membership is deliberately ignored, including the column of a step number. */
export function similarShapeIds(sample: Item, shown: Item[]): string[] {
  const line = isStandaloneLine(sample);
  const eligible = (it: Item) => (line ? isStandaloneLine(it) : isShape(it)) && !it.pt && !it.host && !it.tie && !it.inDoc && !it.hid && !isLocked(it);
  if (!eligible(sample)) return [];
  const frames = new Map(shown.filter(it => it.members?.length).map(it => [it.id, it]));
  const blocked = new Set<string>();
  for (const frame of frames.values()) if (isLocked(frame)) blocked.add(frame.id);
  for (const id of blocked) for (const child of frames.get(id)?.members ?? []) blocked.add(child);
  if (blocked.has(sample.id)) return [];
  const ids = [sample.id];
  for (const it of shown) {
    if (it.id === sample.id || blocked.has(it.id) || !eligible(it)) continue;
    if (line ? sameInk(sample,it) : sameShape(sample,it) && samePaint(sample,it)) ids.push(it.id);
  }
  return ids;
}
