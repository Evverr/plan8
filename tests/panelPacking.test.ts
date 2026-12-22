import { expect, it } from 'vitest';
import { packPanels, type Wish } from '../src/ui/panels/packing';

const panels: Wish[] = [
  { id: 'board', side: 'bottom', at: 217, inset: 0, thickness: 42, lengths: [99, 148, 208] },
  { id: 'zoom', side: 'bottom', at: 832, inset: 0, thickness: 42, lengths: [103, 173, 208] },
  { id: 'tools', side: 'left', at: 'center', inset: 0, thickness: 44, lengths: [86, 220, 486, 638] },
  { id: 'extra', side: 'right', at: 'center', inset: 0, thickness: 44, lengths: [86, 162, 314] },
];

function check(items: Wish[], width: number, height: number, corner?: { width: number; height: number }) {
  const slots = packPanels(items, width, height, corner);
  const boxes = items.map(p => {
    const { at, length, inset } = slots[p.id];
    expect(p.lengths).toContain(length);
    const horizontal = p.side === 'top' || p.side === 'bottom';
    const w = horizontal ? length : p.thickness, h = horizontal ? p.thickness : length;
    const x = horizontal ? at : p.side === 'left' ? inset : width - inset - w;
    const y = horizontal ? (p.side === 'top' ? inset : height - inset - h) : at;
    expect(x >= 0 && y >= 0 && x + w <= width && y + h <= height).toBe(true);
    if (corner) expect(x >= corner.width || y >= corner.height).toBe(true);
    return { x, y, w, h };
  });
  boxes.forEach((a, i) => boxes.slice(i + 1).forEach(b => {
    expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y).toBe(true);
  }));
  return slots;
}

it('leaves the window controls clear on both edges without changing saved positions', () => {
  const corner = { width: 92, height: 74 };
  const items: Wish[] = [
    { ...panels[0], side: 'top', at: 'start', inset: 12, preferStart: true },
    panels[1], { ...panels[2], at: 12 }, panels[3],
  ];
  expect(check(items, 1200, 800, corner).board.at).toBe(corner.width);
  expect(check(items, 1200, 800).board.at).toBe(12);
  for (const [width, height] of [[480, 340], [320, 230], [240, 200]]) {
    check(items, width, height, corner);
    check([{ ...items[0], side: 'bottom' }, { ...items[1], side: 'top', at: 0 }, ...items.slice(2)], width, height, corner);
  }
  expect(check(panels, 1200, 800, corner)).toEqual(check(panels, 1200, 800));
});

it('restores both manually shortened bars after shrinking through a two-row layout', () => {
  const original = check(panels, 1200, 800);
  expect(original.board).toMatchObject({ at: 217, length: 208 });
  expect(original.zoom).toMatchObject({ at: 832, length: 208 });
  for (const [w, h] of [[720, 500], [390, 360], [280, 240], [180, 170], [390, 360]]) check(panels, w, h);
  expect(check(panels, 1200, 800)).toEqual(original);
});

it('keeps adjacent rails clear of each other and both bars at every corner', () => {
  for (const side of ['left', 'right'] as const) for (const edge of ['top', 'bottom'] as const) {
    const items = panels.map((p, i) => i < 2 ? { ...p, side: edge } : { ...p, side, at: i === 2 ? 40 : 480 });
    for (const height of [800, 320, 210, 800]) check(items, 480, height);
  }
});

it('keeps the preferred top-left corner and restores the rail when height returns', () => {
  const basic: Wish[] = [
    { id: 'topbar', side: 'top', at: 'start', inset: 12, thickness: 52, lengths: [160, 466], preferStart: true },
    { id: 'rail', side: 'left', at: 'center', inset: 12, thickness: 54, lengths: [100, 530, 757] },
  ];
  const tall = check(basic, 1200, 1100);
  expect(tall.rail.length).toBe(757);
  const short = check(basic, 1200, 800);
  expect(short.topbar.at).toBe(12);
  expect(short.rail.length).toBe(530);
  expect(short.rail.at).toBeGreaterThanOrEqual(76);
  expect(check(basic, 1200, 1100)).toEqual(tall);
  expect(check(basic, 1200, 150).topbar.at).toBeGreaterThan(12);
});
