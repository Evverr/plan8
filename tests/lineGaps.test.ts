import { describe, expect, it } from 'vitest';
import { crossings, insetLink, lineGaps, spacedLink } from '../src/labs/lineGaps';
import { bezierPoint, center, linkShape, freeMiddle, hitLink, pathAt, projectPath, type Bezier } from '../src/canvas/geometry';
import type { Item, Link } from '../src/model/types';
import { Board } from '../src/model/board';
import { copiesOf } from '../src/editor/copies';

const view = { x: -100, y: -100, w: 200, h: 200 };
const path = (id: string, ...points: number[][]) => ({ id, pts: points.map(([x, y]) => ({ x, y })), width: 2 });
const horizontal = path('h', [-20, 0], [20, 0]), vertical = path('v', [0, -20], [0, 20]);
const link: Link = { id: 'v', from: 'a', to: 'b' };
const pen: Item = { id: 'p', type: 'ink', sharp: true, x: -20, y: -1, z: 1, w: 40, h: 2, pts: [0, 1, 40, 1] };

describe('objects anchored to an intact route', () => {
  it.each(['straight', 'arc', 'elbow'] as const)('preserves a %s route across edits, copies and removal', style => {
    const b = new Board(), get = (id: string) => b.get(id);
    const rect = (id: string, x: number, y: number): Item => ({ id, x, y, type: 'rect', w: 40, h: 30, z: 0 });
    b.add(rect('a', 0, 0));
    b.add(rect('b', 500, 200));
    b.add({ ...rect('label', 0, 0), joint: true, fo: 0 });
    const original: Link = { ...link, style, heads: 'both', noGaps: true, via: [{ x: 220, y: 70 }, { x: 220, y: 210 }] };
    b.addLink(original);
    const before = linkShape(original, get)!;
    b.updateLink(link.id, { inserts: [{ id: 'label', t: .5 }] });
    const l = b.getLink(link.id)!, shape = linkShape(l, get)!;
    expect(shape.pts).toEqual(before.pts);
    expect(center(get('label')!)).toEqual(pathAt(shape.pts, .5).p);
    expect(hitLink([l], get, center(get('label')!), 1)).toBeNull();
    expect(freeMiddle(shape, 12)).not.toEqual(center(get('label')!));
    expect(lineGaps(b.list(), get, [l], [shape], { x: 0, y: 0, w: 800, h: 800 }, 1, 2, null).get(l.id)).toHaveLength(1);
    b.update('b', { y: 500 });
    expect(projectPath(linkShape(l, get)!.pts, center(get('label')!))).toBeCloseTo(.5);
    const copy = copiesOf(b.list(), [l], 100, 3);
    expect(copy.links[0].inserts?.[0].id).toBe(copy.map.get('label'));
    const last = center(get('label')!);
    b.remove([l.id]);
    expect(center(get('label')!)).toEqual(last);
    expect(get('label')!.joint).toBeUndefined();
    b.undo();
    b.remove(['label']);
    expect(b.getLink(l.id)).toMatchObject(original);
    expect(b.getLink(l.id)?.inserts).toBeUndefined();
  });
});

describe('gaps at crossings', () => {
  it('shrinks the clearance below 100% without shrinking the crossing stroke', () => {
    for (const [z, clearance] of [[0.05, 0.15], [0.1, 0.3], [0.25, 0.75], [0.5, 1.5], [1, 3], [3, 3]]) {
      const found = crossings([{ ...vertical, born: 2 }, { ...horizontal, born: 1 }], view, z);
      expect([...found.keys()]).toEqual(['h']);
      const [hole] = found.get('h')!;
      expect(hole).toMatchObject({ x: 0, y: 0 });
      expect((hole.halfWidth - vertical.width / 2) * z).toBeCloseTo(clearance);
    }
  });

  it('leaves 3 px on each side of a thick perpendicular line', () => {
    const old = { ...horizontal, width: 14 };
    const gap = crossings([old, { ...vertical, width: 8 }], view, 1).get('h')![0];
    expect(gap).toMatchObject({ ux: 0, uy: 1, halfWidth: 7 });
    expect(gap.halfLength).toBeGreaterThan(7);
  });

  it('keeps both cuts parallel to the newer stroke across different angles and widths', () => {
    for (const slope of [-2, -0.25, 0.5, 1]) {
      for (const width of [2, 6, 12]) {
        const slant = { ...path('d', [-60, -60 * slope], [60, 60 * slope]), width };
        const old = { ...path('h', [-100, 0], [100, 0]), width: 14 };
        const cut = crossings([old, slant], view, 1).get('h')![0];
        expect(cut.uy / cut.ux).toBeCloseTo(slope);
        expect(cut.halfWidth - width / 2).toBeCloseTo(3);
        // Both ends of the clipping rectangle lie beyond the old stroke.
        expect(Math.abs(cut.uy) * cut.halfLength - Math.abs(cut.ux) * cut.halfWidth).toBeGreaterThan(old.width / 2);
      }
    }
  });

  it('keeps the order on old boards and breaks all but the latest at a triple crossing', () => {
    const newest = { ...path('d', [-10, -10], [10, 10]), born: 1 };
    const found = crossings([newest, vertical, horizontal], view, 1);
    expect(found.get('v')).toHaveLength(2);
    expect(found.get('h')).toHaveLength(1);
    expect(found.has('d')).toBe(false);
  });

  it('follows the inner and outer edges of a tight bend through a wide line', () => {
    const pts = Array.from({ length: 61 }, (_, i) => {
      const a = (i - 30) * 0.02;
      return { x: 32 * Math.cos(a), y: 32 * Math.sin(a) };
    });
    const old = { ...path('old', [-20, 0], [60, 0]), width: 16 };
    const arc = { id: 'arc', pts, width: 8 };
    for (const route of [pts, [...pts].reverse()]) {
      const [gap] = crossings([old, { ...arc, pts: route }], view, 1).get('old')!;
      const radii = gap.outline!.map(p => Math.hypot(p.x, p.y));
      expect(Math.min(...radii)).toBeCloseTo(25, 1);
      expect(Math.max(...radii)).toBeCloseTo(39, 1);
      for (const r of radii) expect(Math.abs(r - 32) - arc.width / 2).toBeCloseTo(3, 1);
    }
  });

  it('agrees on simultaneous lines even when peers received them in opposite order', () => {
    for (const lines of [[horizontal, vertical], [vertical, horizontal]]) {
      expect([...crossings(lines.map(l => ({ ...l, born: 10 })), view, 1).keys()]).toEqual(['h']);
    }
  });

  it('ignores end contacts, touching bends, parallel lines and self-crossings', () => {
    for (const other of [
      path('end', [0, -20], [0, 0]), path('start', [0, 0], [0, 20]),
      path('bend', [-10, 10], [0, 0], [10, 10]), path('overlap', [-10, 0], [10, 0]),
      path('self', [-10, 10], [10, 20], [-10, 20], [10, 10]),
    ]) expect(crossings([horizontal, other], view, 1).size).toBe(0);
  });

  it('counts an intersection exactly at a sampled curve vertex once and supports multiple crossings', () => {
    const path1 = path('curve', [-10, -10], [0, 0], [10, 10], [10, -10]);
    expect(crossings([horizontal, path1], view, 1).get('h')?.map(g => g.x)).toEqual([0, 10]);
  });

  it('uses the actual stroke widths when only one connector scales with zoom', () => {
    const links = [{ ...link, id: 'h', lw: 2, born: 1 }, { ...link, lw: 2, born: 2, scaleWithZoom: true }];
    const shapes = [{ ...horizontal, width: 8, lineZ: .25 }, { ...vertical, width: 2, lineZ: 1 }];
    const gap = lineGaps([], () => undefined, links, shapes, view, .25, 1, null).get('h')![0];
    expect(gap.halfWidth).toBe(4);
    expect(gap.halfLength).toBeCloseTo(12);
  });

  it('uses the rounded elbow instead of the hidden sharp corner', () => {
    const elbow = path('v', [-20, 0], [0, 0], [0, 20]);
    const cross = path('other', [-20, 2], [10, 2]);
    const gaps = lineGaps([], () => undefined, [link, { ...link, id: 'other' }], [elbow, cross], view, 1, 2, null);
    expect(gaps.get('v')![0].x).toBeCloseTo(-4, 0);
  });

  it('honours both switches, rotation and visibility, skipping freehand and mind branches', () => {
    const gaps = (p: Partial<Item>, l: Partial<Link> = {}) => lineGaps([{ ...pen, ...p }], () => undefined,
      [{ ...link, ...l }], [vertical], view, 1, 2, null);
    expect(gaps({}).has('p')).toBe(true);
    expect(gaps({ born: 2 }, { born: 1 }).has('v')).toBe(true);
    for (const p of [{ noGaps: true }, { fo: 0 }, { hid: true }, { sharp: false }, { rot: 90 }]) expect(gaps(p).size).toBe(0);
    for (const l of [{ noGaps: true }, { lo: 0 }, { mind: 'b' }]) expect(gaps({}, l).size).toBe(0);
  });

  it('keeps the order after edits and gives a copied line a fresh time', () => {
    const b = new Board();
    b.add(pen);
    const first = b.get('p')!;
    b.update('p', { z: 100, noGaps: true });
    const copy = copiesOf([b.get('p')!], [], 5, 100).items[0];
    b.add(copy);
    expect(b.get('p')!.born).toBe(first.born);
    expect(b.get(copy.id)!.born).toBeGreaterThan(first.born!);
    expect(b.get(copy.id)!.noGaps).toBe(true);
  });
});

describe('connector end spacing', () => {
  const boxes: Item[] = ['a', 'b'].map((id, i) => ({ id, type: 'rect', x: i * 120 - 20, y: -10, w: 20, h: 20, z: 1 }));
  const get = (id: string) => boxes.find(i => i.id === id);
  const line = { ...link, lw: 8, style: 'straight' as const };
  const original = linkShape(line, get)!;

  it('shrinks both margins below 100% while accounting for round caps and arrowheads', () => {
    for (const [z, margin] of [[0.25, 4], [0.5, 5.657], [0.75, 6.928], [1, 8], [2, 8]]) {
      for (const heads of ['none', 'both', 'start', undefined] as const) {
        const { pts: [a, b] } = insetLink(original, { ...line, heads }, get, z, 1.7);
        expect(a.x * z - (heads === 'start' || heads === 'both' ? 0 : 4)).toBeCloseTo(margin);
        expect((100 - b.x) * z - (heads === 'none' || heads === 'start' ? 4 : 0)).toBeCloseTo(margin);
      }
    }
    expect(original.pts).toEqual([{ x: 0, y: 0 }, { x: 100, y: 0 }]);
  });

  it('keeps a smaller margin at both objects with crossing gaps switched off', () => {
    for (const [z, margin] of [[0.25, 1], [1, 2], [2, 2]]) {
      for (const heads of ['both', 'none'] as const) {
        const { pts: [a, b] } = insetLink(original, { ...line, heads, noGaps: true }, get, z, 1.7);
        const cap = heads === 'both' ? 0 : 4;
        expect(a.x * z - cap).toBeCloseTo(margin);
        expect((100 - b.x) * z - cap).toBeCloseTo(margin);
      }
    }
  });

  it('leaves free ends where dropped and keeps short links pointing forward', () => {
    const free = insetLink(original, line, id => ({ ...get(id)!, pt: id === 'b' }), 1, 1.7);
    expect(free.pts[1].x).toBe(100);
    const short = insetLink(path('s', [0, 0], [15, 0]), line, get, 1, 1.7);
    expect(short.pts[1].x - short.pts[0].x).toBeGreaterThan(4);
    expect(spacedLink({ ...link, noGaps: true })).toBe(false);
    expect(spacedLink({ ...link, mind: 'b' })).toBe(false);
  });

  it('trims through short segments and leaves the rest of a bent route intact', () => {
    const sh = path('s', [0, 0], [3, 0], [3, 40], [100, 40]);
    const cut = insetLink(sh, { ...line, heads: 'both' }, get, 1, 1.7);
    expect(cut.pts).toEqual([{ x: 3, y: 5 }, { x: 3, y: 40 }, { x: 92, y: 40 }]);
  });

  it('keeps the margin on a zoomed curve with a control point at its tip', () => {
    const curve: Bezier = [{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 800, y: 0 }, { x: 800, y: 0 }];
    const pts = Array.from({ length: 25 }, (_, k) => bezierPoint(curve, k / 24));
    const cut = insetLink({ curve, pts }, line, get, 4, 1.7);
    expect(cut.curve![0].x * 4).toBeCloseTo(12, 1);
    expect((800 - cut.curve![3].x) * 4).toBeCloseTo(8, 1);
  });
});
