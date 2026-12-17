import { expect, it } from 'vitest';
import type { Item } from '../src/model/types';
import { parameters, sharedGroups, sharedValue } from '../src/labs/sharedParams';

const item = (id: string, type: Item['type'], data: Partial<Item> = {}): Item =>
  ({ id, type, x: 0, y: 0, w: 100, h: 100, z: 0, ...data });
const group = (it: Item) => ({ targets: [it], keys: parameters(it, () => undefined) });
const common = (...items: Item[]) => sharedGroups(items.map(it => [group(it)]));

it('intersects supported parameters, independently of their current values or order', () => {
  const rect = item('r', 'rect', { rad: 12, color: 'blue' });
  const frame = item('f', 'frame', { rad: 8, color: 'red' });
  for (const objects of [[rect, frame], [frame, rect]]) {
    const [row] = common(...objects);
    expect(row.keys).toEqual(new Set(['fill', 'stroke', 'rounding', 'shadow']));
    expect(sharedValue(row.targets, t => t.rad)).toBeUndefined();
    expect(sharedValue(row.targets, t => t.w)).toBe(100);
  }
});

it('only offers a control if every object can use it', () => {
  const rect = item('r', 'rect');
  expect(common(rect, item('e', 'ellipse'))[0].keys.has('rounding')).toBe(false);
  expect(common(rect, item('s', 'sticky'))[0].keys).toEqual(new Set(['fill']));
  expect(common(rect, item('t', 'text', { text: 'X' }))).toEqual([]);
  expect(common(item('p', 'page'), item('f', 'frame'))[0].keys).toEqual(new Set(['format']));
  expect(sharedGroups([[group(rect)], []])).toEqual([]);
});

it('matches like parts of separate instances and keeps one target per object', () => {
  const card = (id: string) => [group(item(id, 'rect')), group(item(id + '-name', 'text', { text: id }))];
  const rows = sharedGroups([card('a'), card('b')]);
  expect(rows.find(row => row.keys.has('text'))?.targets.map(t => t.id)).toEqual(['a-name', 'b-name']);
  expect(rows.find(row => row.keys.has('fill'))?.targets.map(t => t.id)).toEqual(['a', 'b']);
});

it('does not mix the ray count of a star with the corner count of a shape', () => {
  const [row] = common(item('a','polygon',{ shape:'star' }), item('b','polygon',{ shape:'triangle' }));
  expect(row.keys.has('rays')).toBe(false);
  expect(row.keys.has('corners')).toBe(false);
  expect(row.keys.has('rounding')).toBe(true);
});
