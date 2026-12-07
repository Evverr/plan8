import { gridStep } from '../canvas/gridStep';
import type { GridKind } from '../labs/boardGrid';
import { arcBetween, bendAt, turn, type Point, type Rect } from '../canvas/geometry';

export type SmartShape =
  | { kind: 'line' | 'arc'; a: Point; b: Point; bend: number; wings?: number }
  | { kind: 'corner'; a: Point; tip: Point; b: Point }
  | { kind: 'arrow'; a: Point; b: Point }
  | { kind: 'polygon'; corners: Point[] }
  | { kind: 'ellipse'; box: Rect; rot: number };

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const cross = (a: Point, b: Point, p: Point) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
const length = (ps: Point[]) => ps.reduce((sum, p, i) => sum + (i ? distance(ps[i - 1], p) : 0), 0);
const origin = { x: 0, y: 0 };

// Equal distances give slow corners and fast sides the same weight, and bound the cost of fitting.
function samples(ps: Point[], total: number): Point[] {
  const out = [ps[0]];
  let walked = 0;
  for (let i = 1; i < ps.length; i++) {
    const a = ps[i - 1], b = ps[i], d = distance(a, b);
    if (!d) continue;
    while (out.length < 96 && total * out.length / 96 <= walked + d) {
      const t = (total * out.length / 96 - walked) / d;
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    }
    walked += d;
  }
  return [...out, ps[ps.length - 1]];
}

function box(ps: Point[]): Rect {
  const xs = ps.map(p => p.x), ys = ps.map(p => p.y);
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

function projection(p: Point, a: Point, b: Point) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return { x: a.x + t * dx, y: a.y + t * dy };
}

function segmentDistance(p: Point, a: Point, b: Point) {
  return distance(p, projection(p, a, b));
}

// Level nearly horizontal/vertical sides, then attract them only to nearby
// visible guides. Use the same distance on screen at every zoom.
export function snapSides(points: Point[], kind: GridKind, zoom: number): Point[] {
  const step = gridStep(kind, zoom);
  const out = points.map(p => ({ ...p }));
  const bounds = box(points);
  const tolerance = Math.min(7 / zoom, step * .42, Math.max(bounds.w, bounds.h) * .09);
  // Move regular polygons as a whole so snapping never distorts the angles.
  const shift = { x: 0, y: 0 };
  for (let i = 0; i < (points.length === 2 ? 1 : points.length); i++) {
    const j = (i + 1) % points.length, a = points[i], b = points[j];
    const dx = Math.abs(a.x - b.x), dy = Math.abs(a.y - b.y);
    if (Math.min(dx, dy) > Math.max(dx, dy) * .16) continue;
    const axis = dx < dy ? 'x' : 'y';
    const mid = (a[axis] + b[axis]) / 2;
    const guide = step && !(kind === 'ruled' && axis === 'x') ? Math.round(mid / step) * step : mid;
    if (points.length >= 5) {
      const delta = guide - mid;
      if (Math.min(dx, dy) < 1e-6 && Math.abs(delta) <= tolerance &&
          (!shift[axis] || Math.abs(delta) < Math.abs(shift[axis]))) shift[axis] = delta;
    } else out[i][axis] = out[j][axis] = Math.abs(guide - mid) <= tolerance ? guide : mid;
  }
  if (points.length >= 5) return points.map(p => ({ x: p.x + shift.x, y: p.y + shift.y }));
  // A recognized square stays square even if only some sides found a guide.
  if (points.length === 4 && Math.abs(bounds.w - bounds.h) < .001 && out[0].y === out[1].y) {
    const snapped = box(out);
    if (Math.abs(snapped.w - snapped.h) > .001) {
      const side = Math.abs(snapped.w - bounds.w) < Math.abs(snapped.h - bounds.h) ? snapped.h : snapped.w;
      for (const axis of ['x', 'y'] as const) {
        const end = axis === 'x' ? 1 : 3;
        const anchor = out[0][axis] !== points[0][axis] ? out[0][axis] : out[end][axis] - side;
        for (let i = 0; i < 4; i++) out[i][axis] = points[i][axis] === points[0][axis] ? anchor : anchor + side;
      }
    }
  }
  return out;
}

export function headReach(a: Point, b: Point, zoom: number): number {
  const d = distance(a, b);
  return Math.min(d * .72, Math.max(80 / zoom, d * .46));
}

// One bit per side of the shaft. A wing must reach back from the tip
// and out to the side. Count each separately so two pen lifts also work.
export function headWings(ps: Point[], a: Point, b: Point, zoom: number): number {
  const d = distance(a, b), reach = headReach(a, b, zoom);
  if (d * zoom < 12 || ps.length < 2 || ps.some(p => distance(p, b) > reach)) return 0;
  const minWing = Math.max(8 / zoom, Math.min(d * .055, 13 / zoom));
  const tolerance = Math.min(reach * .48, Math.max(12 / zoom, d * .1));
  let near = false, wings = 0;
  for (let i = 0; i < ps.length; i++) {
    const p = ps[i];
    if (segmentDistance(b, ps[i - 1] ?? p, p) <= tolerance) near = true;
    const back = ((p.x - b.x) * (a.x - b.x) + (p.y - b.y) * (a.y - b.y)) / d;
    const side = cross(a, b, p) / d;
    const radius = distance(p, b);
    if (radius >= minWing && back > radius * .16 && Math.abs(side) > Math.max(2.5 / zoom, radius * .1))
      wings |= side < 0 ? 1 : 2;
  }
  return near ? wings : 0;
}

export function matchesHead(ps: Point[], a: Point, b: Point, zoom: number): boolean {
  return headWings(ps, a, b, zoom) === 3;
}

function arrowStroke(ps: Point[], zoom: number): SmartShape | null {
  const a = ps[0];
  let tip = 0;
  for (let i = 1; i < ps.length; i++)
    if (distance(a, ps[i]) > distance(a, ps[tip])) tip = i;
  // A rough second wing can overshoot the tip. Look for the first reversal
  // of a straight shaft before relying on the farthest point.
  const span = distance(a, ps[tip]);
  for (let i = 25; i < tip; i++) {
    const b = ps[i], shaft = distance(a, b);
    if (shaft < span * .76 || distance(a, ps[i + 1]) >= shaft) continue;
    if (ps.slice(0, i).some(p => segmentDistance(p, a, b) > shaft * .07)) continue;
    if (matchesHead(ps.slice(i), a, b, zoom)) return { kind: 'arrow', a, b };
  }
  const b = ps[tip], d = distance(a, b);
  if (tip < 25 || tip === ps.length - 1) return null;
  if (ps.slice(0, tip).some(p => segmentDistance(p, a, b) > d * .09)) return null;
  const tail = ps.slice(tip), wings = headWings(tail, a, b, zoom);
  if (wings === 3) return { kind: 'arrow', a, b };
  // Ignore small hooks. Keep one substantial wing briefly in case a second follows.
  const extent = Math.max(...tail.map(p => distance(p, b)));
  if (extent <= Math.max(10 / zoom, d * .13) || (wings && extent <= d * .36))
    return { kind: 'line', a, b, bend: 0, wings };
  return null;
}

function symmetricCorner(a: Point, tip: Point, b: Point): SmartShape {
  const radius = (distance(a, tip) + distance(b, tip)) / 2;
  const end = (p: Point) => {
    const scale = radius / distance(p, tip);
    return { x: tip.x + (p.x - tip.x) * scale, y: tip.y + (p.y - tip.y) * scale };
  };
  return { kind: 'corner', a: end(a), tip, b: end(b) };
}

function cornerStroke(ps: Point[], size: number, smooth: SmartShape | null): SmartShape | null {
  const a = ps[0], b = ps[ps.length-1];
  let index = 0, far = 0;
  for (let i = 1; i < ps.length-1; i++) {
    const d = segmentDistance(ps[i], a, b);
    if (d > far) { far = d; index = i; }
  }
  const tip = ps[index], u = distance(a, tip), v = distance(b, tip);
  if (far < size * .11 || Math.min(u, v) < size * .15 || length(ps) > (u+v)*1.22) return null;
  // A rounded arc departs from both chords along their full length.
  let error = 0;
  for (let i = 0; i < ps.length; i++) {
    const d = i < index ? segmentDistance(ps[i], a, tip) : segmentDistance(ps[i], tip, b);
    if (d > size * .105) return null;
    error += d*d;
  }
  if (Math.sqrt(error / ps.length) > Math.min(size * .046, far * .21)) return null;
  if (smooth?.kind === 'arc') {
    const arc = arcBetween(a, b, smooth.bend);
    if (arc && ps.reduce((sum,p) => sum + (distance(p, arc) - arc.radius) ** 2, 0) < error) return null;
  }
  // Only a distinct turn of at least 60° makes a corner (interior angle ≤120°).
  const cosine = ((a.x - tip.x) * (b.x - tip.x) + (a.y - tip.y) * (b.y - tip.y)) / (u * v);
  if (cosine < -.5 - 1e-8)
    return smooth?.kind === 'arc' ? smooth : { kind: 'arc', a, b, bend: bendAt(a, b, tip, 0) };
  const axis = Math.abs(a.x-tip.x) < u*.2 && Math.abs(b.y-tip.y) < v*.2 ? { x:a.x, y:b.y }
    : Math.abs(a.y-tip.y) < u*.2 && Math.abs(b.x-tip.x) < v*.2 ? { x:b.x, y:a.y } : null;
  if (axis) return symmetricCorner(a, axis, b);
  // Snap a nearly perpendicular turn even when both legs are tilted.
  if (Math.abs(cross(a,tip,b)) > .95*u*v) {
    const c = { x:(a.x+b.x)/2, y:(a.y+b.y)/2 }, k = distance(a,b)/(2*distance(c,tip));
    return symmetricCorner(a, { x:c.x+(tip.x-c.x)*k, y:c.y+(tip.y-c.y)*k }, b);
  }
  return symmetricCorner(a, tip, b);
}

// Fit a circle constrained to both endpoints. Its centre lies on the perpendicular bisector.
// A signed sagitta preserves major arcs (more than a semicircle) in the native pen format.
function openStroke(ps: Point[], size: number, total: number): SmartShape | null {
  const a = ps[0], b = ps[ps.length - 1], chord = distance(a, b);
  if (chord < size * .06) return null;
  if (total < chord * 1.32 && ps.every(p => segmentDistance(p, a, b) < size * .11)
    && ps.reduce((sum, p) => sum + segmentDistance(p, a, b) ** 2, 0) < ps.length * (size * .05) ** 2)
    return { kind: 'line', a, b, bend: 0 };
  let numerator = 0, denominator = 0;
  for (const p of ps) {
    const h = cross(a, b, p) / chord;
    numerator += h * ((p.x - a.x) * (p.x - b.x) + (p.y - a.y) * (p.y - b.y));
    denominator += 2 * h * h;
  }
  if (!denominator) return null;
  const offset = numerator / denominator, radius = Math.hypot(chord / 2, offset);
  const side = Math.sign(cross(a, b, ps[48]));
  const bend = 2 * (offset + side * radius) / chord;
  const arc = arcBetween(a, b, bend);
  if (!arc || Math.abs(bend) < .06 || Math.abs(Math.abs(arc.sweep) * radius - total) > total * .26) return null;
  let error = 0;
  for (let i = 0; i < ps.length; i++) {
    const angle = arc.start + arc.sweep * i / (ps.length - 1);
    const d = distance(ps[i], { x: arc.x + radius * Math.cos(angle), y: arc.y + radius * Math.sin(angle) });
    if (d > size * .17) return null;
    error += d * d;
  }
  return Math.sqrt(error / ps.length) < size * .08 ? { kind: 'arc', a, b, bend } : null;
}

// A circle can be approximated closely by six chords. Check that the turn
// actually happens near each vertex instead of accumulating along the side.
function turnAt(a: Point, b: Point, c: Point): number {
  return Math.atan2(cross(a, b, c), (b.x-a.x)*(c.x-b.x) + (b.y-a.y)*(c.y-b.y));
}

function distinctCorners(ps: Point[], ends: number[]): boolean {
  let sharp = 0;
  for (const i of ends) {
    const at = (d: number) => ps[(i + d + ps.length) % ps.length];
    const near = Math.abs(turnAt(at(-4), at(0), at(4)));
    const broad = Math.abs(turnAt(at(-8), at(0), at(8)));
    if (near > .42 && near > broad * .66) sharp++;
  }
  return sharp >= ends.length - 1;
}

// Fit a regular outline in the orientation of the drawn tips. A pentagram
// and a traced star share the same editable ten-vertex result.
function regularOutline(corners: Point[]): Point[] | null {
  const n = corners.length;
  const turns = corners.map((p,i) => turnAt(corners[(i+n-1)%n], p, corners[(i+1)%n]));
  const winding = Math.round(turns.reduce((a,b) => a+b,0) / (2*Math.PI));
  const crossing = n === 5 && Math.abs(winding) === 2;
  let tips = corners;
  if (n === 10) {
    if (Math.abs(winding) !== 1 || turns.some((t,i) => t * turns[(i+1)%n] >= 0)) return null;
    tips = corners.filter((_,i) => turns[i]*winding > 0);
  } else if ((!crossing && Math.abs(winding) !== 1) || turns.some(t => t*winding <= 0)) return null;
  const star = crossing || n === 10;
  const count = tips.length, step = winding * 2*Math.PI/count;
  const c = tips.reduce((sum,p) => ({x:sum.x+p.x/count, y:sum.y+p.y/count}), { ...origin });
  const aligned = tips.map((p,i) => turn(p,c,-i*step));
  const x = aligned.reduce((s,p) => s+p.x-c.x,0)/count;
  const y = aligned.reduce((s,p) => s+p.y-c.y,0)/count;
  const radius = Math.hypot(x,y);
  if (!radius || aligned.some(p => Math.hypot(p.x-c.x-x,p.y-c.y-y) > radius*.34)) return null;
  let angle = Math.atan2(y,x);
  const increment = Math.PI/(count === 6 ? 6 : 10), upright = Math.round(angle/increment)*increment;
  if (Math.abs(angle-upright) < .115) angle = upright;
  const vertices = star ? 10 : count;
  return Array.from({length:vertices}, (_,i) => {
    const t = angle + i*2*Math.PI/vertices, r = star && i%2 ? radius*.45 : radius;
    return { x:c.x+r*Math.cos(t), y:c.y+r*Math.sin(t) };
  });
}

function diamond(ps: Point[]): Point[] | null {
  const [a,b,c,d] = ps, u = distance(a,c), v = distance(b,d);
  if (!u || !v || Math.hypot(a.x+c.x-b.x-d.x,a.y+c.y-b.y-d.y) > Math.max(u,v)*.23) return null;
  const x = (a.x+b.x+c.x+d.x)/4, y = (a.y+b.y+c.y+d.y)/4;
  const first = Math.atan2(a.y-c.y,a.x-c.x), second = Math.atan2(b.y-d.y,b.x-d.x);
  const sign = Math.sign(Math.sin(second-first));
  const deviation = second-first-sign*Math.PI/2;
  const error = Math.atan2(Math.sin(deviation), Math.cos(deviation));
  if (Math.abs(error) > .31) return null;
  let angle = first + error/2;
  const axis = Math.round(angle/(Math.PI/2))*Math.PI/2;
  // Near-square boxes with diagonal axes are handled by the rectangle fit.
  if (Math.abs(angle-axis) < .2) angle = axis;
  else if (Math.min(u,v) > .8*Math.max(u,v)) return null;
  return [u,v,u,v].map((span,i) => ({
    x:x+span/2*Math.cos(angle+i*Math.PI/2), y:y+span/2*Math.sin(angle+i*Math.PI/2),
  }));
}

// Split the two sides of the longest chord at their largest deviations. This works
// even when the stroke starts in the middle of a side instead of at a vertex.
type Fit = { shape: SmartShape; error: number };
function polygonFit(ps: Point[], size: number, raw: Point[]): Fit | null {
  let best: Fit | null = null;
  let ends = [0, 1], longest = 0;
  for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) {
    const d = distance(ps[i], ps[j]);
    if (d > longest) { longest = d; ends = [i, j]; }
  }
  while (ends.length <= 10) {
    let far = 0, at = 0, error = 0;
    for (let i = 0; i < ends.length; i++) {
      const a = ends[i], b = ends[i + 1] ?? ends[0] + ps.length;
      for (let j = a + 1; j < b; j++) {
        const d = segmentDistance(ps[j % ps.length], ps[a], ps[b % ps.length]);
        error += d * d;
        if (d > far) { far = d; at = j % ps.length; }
      }
    }
    if ([3,4,5,6,10].includes(ends.length) && far < size * .19) {
      const corners = refineCorners(ends.map(i => ps[i]), raw, size);
      const perimeter = length([...corners, corners[0]]);
      const rms = Math.sqrt(error / ps.length);
      const singleLoop = Math.abs(perimeter - length(ps)) < perimeter * .28;
      // Compare wobble with the length of an individual side. A rough circle
      // can have strong local turns but rarely has straight stretches between them.
      if (ends.length >= 5 && singleLoop && rms < perimeter / ends.length * .074 && distinctCorners(ps, ends)) {
        const regular = regularOutline(corners);
        if (regular && (!best || rms < best.error * .85))
          best = { shape: { kind: 'polygon', corners: regular }, error: rms * .65 };
      }
      const fitted = ends.length === 3 ? corners : ends.length === 4 ? diamond(corners) ?? rectangle(corners) : null;
      const score = rms + (ends.length === 4 ? .008 * size : 0);
      if (fitted && singleLoop
        && score < size * .084 && (!best || score < best.error))
        best = { shape: { kind: 'polygon', corners: fitted }, error: score };
    }
    if (!far) break;
    ends.push(at);
    ends.sort((a, b) => a - b);
  }
  return best;
}

// Sampling can cut across a sharp corner. Recover the actual tip from the original stroke.
function refineCorners(corners: Point[], raw: Point[], size: number): Point[] {
  return corners.map((p, i) => {
    const a = corners[(i + corners.length - 1) % corners.length], b = corners[(i + 1) % corners.length];
    const reach = Math.min(.09 * size, distance(a, p) / 3, distance(b, p) / 3);
    let tip = p, best = segmentDistance(p, a, b);
    for (const q of raw) {
      if (distance(q, p) > reach) continue;
      const d = segmentDistance(q, a, b);
      if (d > best) { best = d; tip = q; }
    }
    return tip;
  });
}

function rectangle(ps: Point[]): Point[] | null {
  let sin = 0, cos = 0;
  for (let i = 0; i < 4; i++) {
    const a = ps[i], b = ps[(i + 1) % 4], c = ps[(i + 2) % 4];
    if (Math.abs(cross(a, b, c)) < .75 * distance(a, b) * distance(b, c)) return null;
    const angle = Math.atan2(b.y - a.y, b.x - a.x);
    sin += Math.sin(4 * angle); cos += Math.cos(4 * angle);
  }
  let angle = Math.atan2(sin, cos) / 4;
  if (Math.abs(angle) < .16) angle = 0;
  const { x, y, w, h } = box(ps.map(p => turn(p, origin, -angle)));
  const square = Math.abs(w - h) < Math.max(w, h) * .17;
  const dx = square ? (w + h) / 4 : w / 2, dy = square ? dx : h / 2;
  return [[-dx, -dy], [dx, -dy], [dx, dy], [-dx, dy]].map(([u, v]) =>
    turn({ x: x + w / 2 + u, y: y + h / 2 + v }, origin, angle));
}

function ellipse(ps: Point[]): Fit | null {
  const mean = ps.reduce((c, p) => ({ x: c.x + p.x / ps.length, y: c.y + p.y / ps.length }), { ...origin });
  let xx = 0, yy = 0, xy = 0;
  for (const p of ps) {
    const x = p.x - mean.x, y = p.y - mean.y;
    xx += x * x; yy += y * y; xy += x * y;
  }
  let angle = Math.atan2(2 * xy, xx - yy) / 2;
  if (Math.abs(angle) < .12 || Math.abs(angle) > Math.PI / 2 - .12) angle = 0;
  const local = ps.map(p => turn(p, mean, -angle));
  const { x, y, w, h } = box(local);
  if (Math.min(w, h) < Math.max(w, h) * .12) return null;
  const c = { x: x + w / 2, y: y + h / 2 };
  let error = 0, sweep = 0, travel = 0;
  const angles = local.map(p => {
    const u = 2 * (p.x - c.x) / w, v = 2 * (p.y - c.y) / h;
    error += (Math.hypot(u, v) - 1) ** 2;
    return Math.atan2(v, u);
  });
  for (let i = 0; i < angles.length; i++) {
    const d = angles[(i + 1) % angles.length] - angles[i], step = Math.atan2(Math.sin(d), Math.cos(d));
    sweep += step; travel += Math.abs(step);
  }
  if (Math.sqrt(error / ps.length) > .22 || Math.abs(Math.abs(sweep) - 2 * Math.PI) > .1 || travel > 8.6) return null;
  const center = turn(c, mean, angle), circle = Math.abs(w - h) < Math.max(w, h) * .23;
  const width = circle ? (w + h) / 2 : w, height = circle ? width : h;
  // Compare the radial residual with edge distances in the same board units.
  return { error: Math.sqrt(error / ps.length) * Math.min(w, h) / 2,
    shape: { kind: 'ellipse', rot: circle ? 0 : angle * 180 / Math.PI,
    box: { x: center.x - width / 2, y: center.y - height / 2, w: width, h: height } } };
}

// Find the closest return to the start, including crossings between pointer
// samples. Only trim the last part so repeated loops and open arcs stay intact.
function trimOvershoot(points: Point[], total: number, size: number): Point[] {
  const start = points[0];
  let remaining = 0, best = Math.min(size * .15, distance(start, points[points.length - 1]));
  let stop = -1, end = start;
  for (let i = points.length - 1; i > 0 && remaining < total * .23; i--) {
    const a = points[i - 1], b = points[i], q = projection(start, a, b);
    const d = distance(q, start), tail = remaining + distance(b, q);
    if (d < best && tail <= total * .23 && tail > size * .025) {
      stop = i; end = q; best = d;
    }
    remaining += distance(a, b);
  }
  return stop < 0 ? points : [...points.slice(0, stop), end];
}

// A small false start can displace the first endpoint enough to suggest a bend.
// Recover the shaft only if the rest of the stroke closely follows a straight line.
function straightAfterHook(ps: Point[], size: number): SmartShape | null {
  const b = ps[ps.length - 1];
  let start = 0;
  for (let i = 1; i < ps.length * .16; i++)
    if (distance(ps[i], b) > distance(ps[start], b)) start = i;
  if (!start || distance(ps[start], b) < size * .85) return null;
  const a = ps[start];
  if (ps.slice(start).some(p => segmentDistance(p, a, b) > size * .05)) return null;
  return { kind: 'line', a, b, bend: 0 };
}

export function recognizeStroke(points: Point[], zoom: number): SmartShape | null {
  const total = length(points);
  if (total * zoom < 10) return null;
  const ps = samples(points, total), { w, h } = box(ps), size = Math.max(w, h);
  if (size * zoom < 8) return null;
  const arrow = arrowStroke(ps, zoom);
  if (arrow) return arrow;
  const contour = trimOvershoot(points, total, size);
  const gap = distance(contour[0], contour[contour.length - 1]);
  if (gap < size * .38 && Math.min(w, h) > size * .1) {
    // Close small gaps and smooth hand tremor before comparing possible shapes.
    const ring = samples([...contour, contour[0]], length(contour) + gap).slice(0, -1);
    const loop = ring.map((p, i) => {
      const a = ring[(i + ring.length - 1) % ring.length], b = ring[(i + 1) % ring.length];
      return { x: (a.x + 2*p.x + b.x)/4, y: (a.y + 2*p.y + b.y)/4 };
    });
    const bounds = box(loop);
    const polygon = polygonFit(loop, Math.max(bounds.w, bounds.h), contour), oval = ellipse(loop);
    if (oval && (!polygon || oval.error < polygon.error)) return oval.shape;
    if (polygon) return polygon.shape;
  }
  const smooth = openStroke(ps, size, length(ps));
  return straightAfterHook(ps, size) ?? cornerStroke(ps, size, smooth) ?? smooth;
}


// Infer missing corners from the four supporting lines. A stroke can supply
// one side or two adjacent sides. Their endpoints need not meet.
function impliedRectangle(strokes: Point[][], zoom: number): Point[] | null {
  if (strokes.length > 4) return null;
  const sides: [Point, Point][] = [];
  for (const ps of strokes) {
    const a = ps[0], b = ps[ps.length - 1];
    let tip = 0, deviation = 0;
    for (let i = 1; i < ps.length - 1; i++) {
      const d = segmentDistance(ps[i], a, b);
      if (d > deviation) { deviation = d; tip = i; }
    }
    const pieces = deviation > Math.max(4 / zoom, distance(a, b) * .15)
      ? [ps.slice(0, tip + 1), ps.slice(tip)] : [ps];
    for (const piece of pieces) {
      const u = piece[0], v = piece[piece.length - 1], span = distance(u, v);
      if (span * zoom < 8 || piece.some(p => segmentDistance(p, u, v) > Math.max(5 / zoom, span * .18))) return null;
      sides.push([u, v]);
    }
  }
  if (sides.length !== 4) return null;
  // Four times the angle treats opposite and perpendicular strokes alike.
  const angles = sides.map(([a, b]) => 4 * Math.atan2(b.y - a.y, b.x - a.x));
  const sum = (fn: (a: number) => number) => angles.reduce((v, a) => v + fn(a), 0);
  const angle = Math.atan2(sum(Math.sin), sum(Math.cos)) / 4;
  const horizontal: number[] = [], vertical: number[] = [];
  const local = sides.map(pair => pair.map(p => turn(p, origin, -angle)));
  for (const [a, b] of local) {
    const dx = Math.abs(b.x - a.x), dy = Math.abs(b.y - a.y);
    if (Math.min(dx, dy) > .38 * Math.max(dx, dy)) return null;
    if (dx > dy) horizontal.push((a.y + b.y) / 2);
    else vertical.push((a.x + b.x) / 2);
  }
  if (horizontal.length !== 2 || vertical.length !== 2) return null;
  const [left, right] = vertical.sort((a, b) => a - b);
  const [top, bottom] = horizontal.sort((a, b) => a - b);
  // Allow gaps and overshoots, but reject a grid of crossing lines or tiny marks.
  for (const [a, b] of local) {
    const flat = Math.abs(b.x - a.x) > Math.abs(b.y - a.y);
    const axis = flat ? 'x' : 'y';
    const lo = flat ? left : top, hi = flat ? right : bottom;
    const span = hi - lo, slack = .43 * span + 4 / zoom;
    if (span * zoom < 12 || Math.abs(a[axis] - b[axis]) < .36 * span ||
        Math.abs(Math.min(a[axis], b[axis]) - lo) > slack ||
        Math.abs(Math.max(a[axis], b[axis]) - hi) > slack) return null;
  }
  return rectangle([{ x: left, y: top }, { x: right, y: top },
    { x: right, y: bottom }, { x: left, y: bottom }].map(p => turn(p, origin, angle)));
}

/** Join nearby ends in either direction, including sides drawn out of order.
 * Only commit a closed figure. An open chain remains independently editable. */
export function recognizeLoop(strokes: Point[][], zoom: number): SmartShape | null {
  if (strokes.length < 2 || strokes.length > 10) return null;
  const arcs = strokes.every(ps => recognizeStroke(ps, zoom)?.kind === 'arc');
  const corners = arcs ? null : impliedRectangle(strokes, zoom);
  if (corners) return { kind: 'polygon', corners };
  const rest = strokes.slice(1);
  const ordered = [strokes[0]];
  const tolerance = 10 / zoom + Math.min(...strokes.map(length)) * .76;
  while (rest.length) {
    const previous = ordered[ordered.length - 1], tail = previous[previous.length - 1];
    let best = tolerance, index = -1, reverse = false;
    for (let i = 0; i < rest.length; i++) {
      const points = rest[i];
      for (const flip of [false, true]) {
        const gap = distance(tail, points[flip ? points.length - 1 : 0]);
        if (gap < best) { best = gap; index = i; reverse = flip; }
      }
    }
    if (index < 0) return null;
    const next = rest.splice(index, 1)[0].slice();
    if (reverse) next.reverse();
    ordered.push(next);
  }
  const last = ordered[ordered.length - 1];
  if (distance(last[last.length - 1], ordered[0][0]) > tolerance) return null;

  // Extend straight sides to their intersections instead of bridging gaps
  // with extra edges. Reject nearly parallel or implausibly distant corners.
  if (ordered.every(ps => {
    const a = ps[0], b = ps[ps.length - 1];
    return ps.every(p => segmentDistance(p, a, b) <= Math.max(3/zoom, .13*distance(a,b)));
  })) {
    if (ordered.length < 3) return null;
    const tips: Point[] = [];
    for (let i = 0; i < ordered.length; i++) {
      const side = ordered[i], next = ordered[(i+1)%ordered.length];
      const a = side[0], b = side[side.length-1], c = next[0], d = next[next.length-1];
      const u = distance(a,b), v = distance(c,d);
      const det = (b.x-a.x)*(d.y-c.y) - (b.y-a.y)*(d.x-c.x);
      if (!u || !v || Math.abs(det) < .24*u*v) return null;
      const t = cross(c,d,a)/det;
      const tip = { x: a.x + t*(b.x-a.x), y: a.y + t*(b.y-a.y) };
      if (t < .45 || distance(b,tip) > .8*u + 6/zoom || distance(c,tip) > .8*v + 6/zoom) return null;
      tips.push(tip);
    }
    const fitted = recognizeStroke([...tips, tips[0]], zoom);
    return fitted?.kind === 'polygon' ? fitted : null;
  }
  // Fit the actual arcs without introducing straight chords across the gaps.
  const curve = ordered.flatMap(ps => samples(ps, length(ps)));
  const oval = ellipse(curve);
  if (oval && oval.shape.kind === 'ellipse' &&
      oval.error < .065*Math.min(oval.shape.box.w, oval.shape.box.h) &&
      arcs) return oval.shape;
  const chain = ordered.flat();
  chain.push(chain[0]);
  if (ordered.reduce((sum, ps) => sum + length(ps), 0) < .68*length(chain)) return null;
  const shape = recognizeStroke(chain, zoom);
  return shape?.kind === 'polygon' || shape?.kind === 'ellipse' ? shape : null;
}
