export type Side = 'top' | 'bottom' | 'left' | 'right';
export type Wish = { id: string; side: Side; inset: number; thickness: number; at: number | 'start' | 'end' | 'center'; lengths: number[]; preferStart?: boolean };
export type Slot = { at: number; length: number; inset: number };
type Plan = { cost: number; slots: Record<string, Slot> };
const horizontal = (p: Wish) => p.side === 'top' || p.side === 'bottom';
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, hi));
const target = (p: Wish, size: number, length: number) => typeof p.at === 'number' ? p.at :
  p.at === 'center' ? Math.round((size - length) / 2) : p.at === 'end' ? size - 12 - length : 12;

// At most two panels run along an edge. Compare actual button breakpoints, including
// the ellipsis. Their order comes from the requested anchors, never the preceding frame.
function row(items: Wish[], size: number, lo: number, hi: number, gap: number): Plan | undefined {
  const order = (p: Wish) => p.at === 'end' ? Number.MAX_VALUE : p.at === 'start' ? -1 : target(p, size, 0);
  const [a, b] = items.slice().sort((p, q) => order(p) - order(q) || p.id.localeCompare(q.id));
  if (!a) return { cost: 0, slots: {} };
  let best: Plan | undefined;
  const loss = (p: Wish, n: number, x: number) =>
    Math.abs(x - target(p, size, n)) + 0.85 * (Math.max(...p.lengths) - n);
  for (const n of a.lengths) for (const m of b ? b.lengths : [0]) {
    const step = n + (b ? gap : 0);
    if (step + m > hi - lo) continue;
    const x = clamp(target(a, size, n), lo, hi - step - m);
    const y = b ? clamp(target(b, size, m), x + step, hi - m) : 0;
    const cost = loss(a, n, x) + (b ? loss(b, m, y) : 0);
    if (best && best.cost <= cost) continue;
    const slots: Plan['slots'] = { [a.id]: { at: x, length: n, inset: a.inset } };
    if (b) slots[b.id] = { at: y, length: m, inset: b.inset };
    best = { cost, slots };
  }
  return best;
}

export function packPanels(items: Wish[], width: number, height: number, corner?: { width: number; height: number }): Plan['slots'] {
  const sides: Side[] = ['top', 'bottom', 'left', 'right'];
  const preferred = items.find(p => p.preferStart);
  const groups = sides.map(side => items.filter(p => p.side === side));
  const depth = groups.map(g => Math.max(0, ...g.map(p => p.inset + p.thickness)));
  // Each corner belongs either to its horizontal or to its vertical edge.
  // Only four possible intervals per edge, shared across the 16 assignments.
  for (const gap of [12, 0]) {
    if (depth[0] + depth[1] + gap > height || depth[2] + depth[3] + gap > width) continue;
    const options = groups.map((g, i) => {
      const size = i < 2 ? width : height, j = i < 2 ? 2 : 0;
      const pad = gap ? Math.min(12, ...g.map(p => p.inset)) : 0;
      // A reserved top-left corner belongs to neither edge.
      const start = corner && i === 0 ? corner.width : corner && i === 2 ? corner.height : 0;
      return [0, 1, 2, 3].map(bits => row(g, size,
        Math.max(start, bits & 1 && depth[j] ? depth[j] + gap : pad),
        size - (bits & 2 && depth[j + 1] ? depth[j + 1] + gap : pad), gap));
    });
    // Keep the top bar at its requested position before comparing how many buttons fit.
    // If even a collapsed rail cannot fit below it, keep the collision-free fallback.
    let best: Plan | undefined;
    let leastShift = Infinity;
    for (let mask = 0; mask < 16; mask++) {
      const indices = [mask & 3, mask >> 2, 3 - ((mask & 1) | ((mask >> 1) & 2)), 3 - (((mask >> 1) & 1) | ((mask >> 2) & 2))];
      const rows = options.map((o, i) => o[indices[i]]);
      if (!rows.every((r): r is Plan => !!r)) continue;
      const cost = rows.reduce((sum, r) => sum + r.cost, 0);
      let shift = 0;
      if (preferred) {
        const slot = rows[sides.indexOf(preferred.side)].slots[preferred.id];
        const size = horizontal(preferred) ? width : height;
        shift = Math.abs(slot.at - target(preferred, size, slot.length));
      }
      if (!best || shift < leastShift || (shift === leastShift && cost < best.cost)) {
        leastShift = shift;
        best = { cost, slots: Object.assign({}, ...rows.map(r => r.slots)) };
      }
    }
    if (best) return best.slots;
  }
  // Even the shortest panels cannot share their requested edges. Try a second
  // row/column, allowing touching edges before accepting any overlap.
  const boxes: { x: number; y: number; w: number; h: number }[] = [];
  if (corner) boxes.push({ x: 0, y: 0, w: corner.width, h: corner.height });
  const slots: Plan['slots'] = {};
  function place(rest: Wish[]): boolean {
    if (!rest.length) return true;
    for (const p of rest) {
      const n = Math.min(...p.lengths), hor = horizontal(p), w = hor ? n : p.thickness, h = hor ? p.thickness : n;
      const at = target(p, hor ? width : height, n);
      const x0 = hor ? at : p.side === 'left' ? 0 : width - w, y0 = hor ? p.side === 'top' ? 0 : height - h : at;
      const xs = [0, width - w, ...boxes.flatMap(b => [b.x + b.w, b.x - w])];
      const ys = [0, height - h, ...boxes.flatMap(b => [b.y + b.h, b.y - h])];
      const distance = ({ x, y }: { x: number; y: number }) => Math.abs(x - x0) + Math.abs(y - y0);
      for (const { x, y } of xs.flatMap(x => ys.map(y => ({ x, y }))).sort((a, b) => distance(a) - distance(b))) {
        if (x < 0 || y < 0 || x + w > width || y + h > height || boxes.some(b => x < b.x + b.w && x + w > b.x && y < b.y + b.h && y + h > b.y)) continue;
        boxes.push({ x, y, w, h });
        slots[p.id] = { at: hor ? x : y, length: n, inset: hor ? p.side === 'top' ? y : height - y - h : p.side === 'left' ? x : width - x - w };
        if (place(rest.filter(q => q !== p))) return true;
        boxes.pop();
      }
    }
    return false;
  }
  if (place(items)) return slots;
  for (const p of items) {
    const size = horizontal(p) ? width : height, length = Math.min(...p.lengths);
    slots[p.id] = { at: clamp(target(p, size, length), 0, size - length), length, inset: 0 };
  }
  return slots;
}
