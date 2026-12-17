import { describe, expect, it } from 'vitest';
import type { Item, Link } from '../src/model/types';
import { planInstanceSync, syncOps } from '../src/model/components';
import { copiesOf } from '../src/editor/copies';
import { boundsOf, hitItem, instanceBounds } from '../src/canvas/geometry';

const item = (id: string, x: number, y: number, extra: Partial<Item> = {}): Item => ({ id, type: 'sticky', x, y, w: 100, h: 100, z: 1, ...extra });
/** The board after the ops, as items by id. */
const apply = (items: Item[], links: Link[] = []) => {
  const ops = syncOps(items, links), by = new Map(items.map((i) => [i.id, { ...i }]));
  ops.add.forEach((i) => by.set(i.id, i));
  ops.change.forEach((p, id) => { const it = by.get(id)! as unknown as Record<string, unknown>; for (const [k, v] of Object.entries(p)) { if (v === undefined) delete it[k]; else it[k] = v; } });
  ops.remove.forEach((id) => by.delete(id));
  return { by, ops };
};

describe('components and their instances', () => {
  const comp = item('c', 0, 0, { type: 'frame', w: 300, h: 200, comp: true, members: ['a', 'b'], text: 'Кнопка' });
  const a = item('a', 20, 20, { text: 'Привет', color: 'yellow' }), b = item('b', 150, 20, { type: 'rect' });
  const inst = item('i', 500, 100, { type: 'frame', w: 10, h: 10, inst: 'c', members: [] });

  it('uses the frame edge for a hidden title in the selection, component and its instances', () => {
    const frame = item('a', 20, 60, { type: 'frame', text: 'Project', members: [], hideFrameTitle: true });
    const side = { ...b, y: 60 };
    const source = { x: 20, y: 60, w: 230, h: 100 };
    expect(boundsOf([frame, side])).toEqual(source);
    expect(hitItem([frame], { x: 40, y: 48 }, 1)).toBeNull();
    const { by } = apply([comp, frame, side, inst]);
    const all = [...by.values()];
    expect(instanceBounds(comp, all)).toEqual(source);
    expect(instanceBounds(by.get('i')!, all)).toEqual({ ...source, x: 520, y: 160 });

    const restored = apply(all.map(i => i.id === 'a' ? { ...i, hideFrameTitle: undefined } : i)).by;
    expect(instanceBounds(comp, [...restored.values()])).toEqual({ ...source, y: 30, h: 130 });
    expect(instanceBounds(restored.get('i')!, [...restored.values()])).toEqual({ ...source, x: 520, y: 130, h: 130 });
  });

  it('keeps groups local to each instance and pins the group ahead of its members', () => {
    const inner = { point: 0, size: 'fixed' as const };
    const pinned = (size: 'fixed' | 'scale') => {
      const groupPins = { pair: { point: 8, size } };
      const src = [{ ...comp, groupPins }, ...[a,b].map(i => ({ ...i, gp:['pair','nested'], constraints: inner }))];
      const first = apply([...src, { ...inst, grow:{w:230,h:100} }, { ...inst, id:'j' }]);
      expect(first.by.get('i~a')?.gp).toEqual(['i~pair','i~nested']);
      expect(first.by.get('i~b')?.gp).toEqual(first.by.get('i~a')?.gp);
      expect(first.by.get('j~a')?.gp).toEqual(['j~pair','j~nested']);
      expect(apply([...first.by.values()]).ops.change.size).toBe(0);
      return first.by;
    };
    const fixed = pinned('fixed');
    expect(fixed.get('i~a')).toMatchObject({ x:750, y:220, w:100, h:100 });
    expect(fixed.get('i~b')).toMatchObject({ x:880, y:220, w:100, h:100 });
    const scaled = pinned('scale');
    expect(scaled.get('i~a')).toMatchObject({ x:520, y:120, w:200, h:200 });
    expect(scaled.get('i~b')).toMatchObject({ x:780, y:120, w:200, h:200 });
    expect(scaled.get('a')?.constraints).toEqual(inner);
  });

  it('hugs nested artwork in the original and copy without the inner padding or title', () => {
    const parent = item('parent', 460, 80, { type: 'frame', comp: true, w: 380, h: 260, members: ['i'] });
    const copy = item('copy', 960, 80, { type: 'frame', inst: 'parent', members: [] });
    const first = apply([comp, a, b, inst]);
    const { by } = apply([...first.by.values(), parent, copy]);
    const all = [...by.values()], visible = all.filter(i => i.host === 'copy' || i.id === 'copy');
    expect(instanceBounds(parent, all)).toEqual({ x: 520, y: 120, w: 230, h: 100 });
    expect(instanceBounds(by.get('copy')!, visible)).toEqual({ x: 1020, y: 120, w: 230, h: 100 });
    expect(hitItem(visible, { x: 1005, y: 150 }, 1)).toBeNull();
    expect(instanceBounds({ ...parent, air: true }, all)).toMatchObject({ x: 460, y: 80, w: 380, h: 260 });
  });

  it('moves a whole nested component as one fixed child by default, or scales it on request', () => {
    const parent = item('parent', 460, 80, { type: 'frame', comp: true, w: 380, h: 260, members: ['i'] });
    const copy = item('copy', 960, 80, { type: 'frame', inst: 'parent', members: [], grow: { w: 230, h: 100 } });
    const nested = (constraints?: Item['constraints']) => {
      const first = apply([comp, a, b, { ...inst, constraints }]);
      return apply([...first.by.values(), parent, copy]).by;
    };
    const fixed = nested();
    expect(fixed.get('copy~i~a')).toMatchObject({ x: 1135, y: 170, w: 100, h: 100 });
    expect(fixed.get('copy~i~b')).toMatchObject({ x: 1265, y: 170, w: 100, h: 100 });
    const corner = nested({ point: 8, size: 'fixed' });
    expect(corner.get('copy~i~b')).toMatchObject({ x: 1380, y: 220, w: 100, h: 100 });
    const scaled = nested({ point: 0, size: 'scale' });
    expect(scaled.get('copy~i')).toMatchObject({ x: 1020, y: 120, w: 460, h: 200 });
    expect(scaled.get('copy~i~b')).toMatchObject({ x: 1280, y: 120, w: 200, h: 200 });
  });

  it('uses visible nested bounds for pinned children when stretching the parent', () => {
    const parent = item('parent', 460, 80, { type: 'frame', comp: true, w: 380, h: 260, members: ['i'] });
    const copy = item('copy', 960, 80, { type: 'frame', inst: 'parent', members: [], grow: { w: 60, h: 20 } });
    const first = apply([comp, { ...a, constraints: { point: 0, size: 'fixed' } }, b, inst]);
    const { by } = apply([...first.by.values(), parent, copy]);
    expect(instanceBounds(by.get('copy')!, [...by.values()])).toEqual({ x: 1020, y: 120, w: 290, h: 120 });
  });

  it('pins each corner, edge and centre and scales only the children set to scale', () => {
    for (let point = 0; point < 9; point++) {
      const fixed = { ...a, constraints: { point, size: 'fixed' as const } };
      const scaled = { ...b, constraints: { point, size: 'scale' as const } };
      const result = apply([comp, fixed, scaled, { ...inst, grow: { w: 230, h: 50 } }]);
      const x = (point % 3) / 2, y = Math.floor(point / 3) / 2;
      expect(result.by.get('i~a')).toMatchObject({ x: 520 + 230 * x, y: 120 + 50 * y, w: 100, h: 100 });
      expect(result.by.get('i~b')).toMatchObject({ x: 650 + 130 * x, y: 120, w: 200, h: 150 });
      expect(result.by.get('i')?.constraintBox).toEqual({ x: 20, y: 20, w: 460, h: 150 });
      expect(syncOps([...result.by.values()], []).change.size).toBe(0);
    }
  });

  it('withholds an oscillating layout before sending it, while another instance still updates', () => {
    const label = { ...a, type: 'text' as const, autoWidth: true };
    const { by } = apply([comp, label, b, inst, { ...inst, id: 'j' }]);
    Object.assign(by.get('i~a')!, { text: 'local', ovr: ['text'] });
    Object.assign(by.get('j~b')!, { x: -99 });
    let calls = 0;
    const passes = planInstanceSync([...by.values()], [], undefined, false, () => ({ w: ++calls % 2 ? 120 : 150, h: 20 }));
    expect(calls).toBe(4);
    expect(passes.flatMap(p => [...p.change.keys()])).toEqual(['j~b']);
    expect(by.get('i~a')!.w).toBe(100);
  });

  it('sizes each free label from its own text and keeps boxed text constrained', () => {
    const label = { ...a, type: 'text' as const, autoWidth: true, ta: 'right' as const };
    const box = { ...b, type: 'text' as const, tb: true };
    const { by } = apply([comp, label, box, inst]);
    for (const id of ['i~a', 'i~b']) by.set(id, { ...by.get(id)!, text: 'Longer label', ovr: ['text'] });
    const measure = (i: Item) => ({ w: i.text!.length * 20, h: 24 });
    const ops = syncOps([...by.values()], [], undefined, false, measure);
    expect(ops.change.get('i~a')).toMatchObject({ x: 380, w: 240, h: 24 });
    expect(ops.change.get('i~b')?.w).toBeUndefined();
    Object.assign(by.get('i~a')!, ops.change.get('i~a'));
    expect(syncOps([...by.values()], [], undefined, false, measure).change.size).toBe(0);
    by.get('i~a')!.text = 'Hi';
    expect(syncOps([...by.values()], [], undefined, false, measure).change.get('i~a')).toMatchObject({ x: 580, w: 40 });
  });

  it('fits an edited label at its pinned edge unless the width was set manually', () => {
    const label = { ...a, type: 'text' as const, autoWidth: true, constraints: { size: 'scale' as const, point: 5 } };
    const { by } = apply([comp, label, b, inst]);
    const copy = by.get('i~a')!;
    Object.assign(copy, { text: 'Longer', ovr: ['text'] });
    const sync = () => Object.assign(copy, syncOps([...by.values()], [], undefined, false, () => ({ w: 180, h: 24 })).change.get(copy.id));
    expect(sync()).toMatchObject({ x: 440, y: 158, w: 180, h: 24 });
    Object.assign(copy, { localGeometry: { w: 150 }, ovr: ['text', 'localGeometry'] });
    expect(sync()).toMatchObject({ w: 150, autoWidth: undefined });
    delete copy.localGeometry;
    by.set('a', { ...label, autoWidth: undefined });
    expect(sync()).toMatchObject({ w: 100, autoWidth: undefined });
  });

  it('keeps an object independent when its template changes or disappears', () => {
    const { by } = apply([{ ...comp, obj: true }, a, b, inst]);
    const obj = by.get('i')!;
    expect(obj.inst).toBe('@object');
    const children = [by.get('i~a')!, by.get('i~b')!];
    const moved = apply([{ ...obj, x: 600 }, ...children, { ...a, text: 'Changed' }]);
    expect(moved.by.get('i~a')).toMatchObject({ text: a.text, x: 620 });
    expect(moved.by.get('i')?.inst).toBe('@object');
  });

  it('an instance gets a copy of all in its component, as far from it as the instance is', () => {
    const { by } = apply([comp, a, b, inst]);
    expect(by.get('i')).toMatchObject({ w: 300, h: 200, text: 'Кнопка', members: ['i~a', 'i~b'] });
    expect(by.get('i~a')).toMatchObject({ x: 520, y: 120, text: 'Привет', from: 'a', host: 'i' });
    expect(by.get('i~b')).toMatchObject({ x: 650, y: 120, type: 'rect' });
  });

  it('in step, nothing to do', () => {
    const { by } = apply([comp, a, b, inst]);
    const ops = syncOps([...by.values()], []);
    expect(ops.add.length + ops.change.size + ops.remove.length).toBe(0);
  });

  it('a change to the component reaches the copies, but not what was changed on a copy', () => {
    const { by } = apply([comp, a, b, inst]);
    by.set('i~a', { ...by.get('i~a')!, text: 'Своё', ovr: ['text'] });
    const after = apply([...by.values()].map((i) => (i.id === 'a' ? { ...i, text: 'Новое', color: 'pink', x: 30 } : i))).by;
    expect(after.get('i~a')).toMatchObject({ text: 'Своё', color: 'pink', x: 530 });
  });

  it('what\'s taken out of the component goes from its instances, what\'s put in comes', () => {
    const { by } = apply([comp, a, b, inst]);
    const c2 = { ...comp, members: ['a', 'n'] }, n = item('n', 40, 120);
    const after = apply([...by.values()].filter((i) => i.id !== 'c').concat([c2, n])).by;
    expect(after.has('i~b')).toBe(false);
    expect(after.get('i~n')).toMatchObject({ x: 540, y: 220 });
    expect(after.get('i')?.members).toEqual(['i~a', 'i~n']);
  });

  it('a mind map\'s branches and the links inside come along, pointing at the copies', () => {
    const r = item('r', 20, 20, { type: 'mind' }), k = item('k', 150, 20, { type: 'mind', parent: 'r' });
    const c2 = { ...comp, members: ['r'] }, l: Link = { id: 'L', from: 'r', to: 'k' };
    const { by, ops } = apply([c2, r, k, inst], [l]);
    expect(by.get('i~k')).toMatchObject({ parent: 'i~r', x: 650 });
    expect(ops.addLinks).toEqual([{ id: 'i~L', from: 'i~r', to: 'i~k' }]);
  });

  it('with its component gone, an instance is left an ordinary frame', () => {
    const { by } = apply([comp, a, b, inst]);
    const after = apply([...by.values()].filter((i) => i.id !== 'c')).by;
    expect(after.get('i')?.inst).toBeUndefined();
    expect(after.get('i~a')?.host).toBeUndefined();
  });

  it('an instance\'s copies go with it', () => {
    const { by } = apply([comp, a, b, inst]);
    const after = apply([...by.values()].filter((i) => i.id !== 'i')).by;
    expect([...after.keys()].sort()).toEqual(['a', 'b', 'c']);
  });

  it('an instance put inside its own component makes no copies of itself', () => {
    const c2 = { ...comp, members: ['a', 'i'] };
    const { by } = apply([c2, a, inst]);
    expect([...by.keys()].filter((k) => k.includes('~'))).toEqual([]);
  });

  it('a folded component\'s instances keep its size unfolded', () => {
    const folded = { ...comp, w: 200, h: 72, fold: { w: 300, h: 200 } };
    expect(apply([folded, a, b, inst]).by.get('i')).toMatchObject({ w: 300, h: 200 });
  });

  it('a detached instance\'s copies of links stay, its own now', () => {
    const r = item('r', 20, 20), k = item('k', 150, 20), c2 = { ...comp, members: ['r', 'k'] }, l: Link = { id: 'L', from: 'r', to: 'k' };
    const { by, ops } = apply([c2, r, k, inst], [l]);
    const loose = [...by.values()].map((i) => (i.id === 'i' ? { ...i, inst: undefined } : i.host ? { ...i, host: undefined, from: undefined } : i));
    expect(syncOps(loose, [l, ...ops.addLinks]).removeLinks).toEqual([]);
  });
});

describe('copies of instances', () => {
  const comp = item('c', 0, 0, { type: 'frame', w: 300, h: 200, comp: true, members: ['a'], text: 'Кнопка' });
  const a = item('a', 20, 20, { text: 'Привет', color: 'yellow' });
  const inst = item('i', 500, 100, { type: 'frame', w: 300, h: 200, inst: 'c', members: ['i~a'] });
  const copy = item('i~a', 520, 120, { text: 'Привет', color: 'blue', from: 'a', host: 'i', ovr: ['color'] });

  it('a copied instance keeps what was changed in it, under its new id, and sync leaves it be', () => {
    const { items, map } = copiesOf([inst, copy], [], 30, 5);
    const ni = map.get('i')!, nc = items.find((x) => x.id !== ni)!;
    expect(nc.id).toBe(`${ni}~a`);
    expect(nc).toMatchObject({ host: ni, from: 'a', ovr: ['color'], color: 'blue', x: 550 });
    expect(items.find((x) => x.id === ni)!.members).toEqual([`${ni}~a`]);
    const { ops } = apply([comp, a, inst, copy, ...items]);
    expect(ops.add).toEqual([]);
    expect(ops.remove).toEqual([]);
    expect(ops.change.get(nc.id)?.color).toBeUndefined();
  });

  it('a copy taken without its instance becomes an item of its own', () => {
    const [it] = copiesOf([copy], [], 30, 5).items;
    expect(it.id).not.toContain('~');
    expect(it.host ?? it.from ?? it.ovr).toBeUndefined();
    expect(apply([comp, a, inst, copy, it]).ops.remove).toEqual([]);
  });
});

describe('a stretched instance', () => {
  // A card 300×200 with a background over all of it, a badge in the top right corner, a title in the
  // middle of the top and a button in the bottom left.
  const comp = item('c', 0, 0, { type: 'frame', w: 300, h: 200, comp: true, members: ['bg', 'badge', 'title', 'btn'] });
  const bg = item('bg', 0, 0, { type: 'rect', w: 300, h: 200 });
  const badge = item('badge', 260, 10, { type: 'emoji', w: 30, h: 30 });
  const title = item('title', 100, 10, { type: 'text', w: 100, h: 30, ta: 'center' });
  const btn = item('btn', 10, 160, { type: 'rect', w: 80, h: 30 });
  const inst = item('i', 1000, 0, { type: 'frame', w: 300, h: 200, inst: 'c', members: [], grow: { w: 100, h: 60 } });

  it('stretches what takes most of it, and keeps the rest to their corners and sides', () => {
    const { by } = apply([comp, bg, badge, title, btn, inst]);
    const at = (id: string) => { const c = by.get(`i~${id}`)!; return [c.x - 1000, c.y, c.w, c.h]; };
    expect(at('bg')).toEqual([0, 0, 400, 260]);
    expect(at('badge')).toEqual([360, 10, 30, 30]);
    expect(at('title')).toEqual([150, 10, 100, 30]);
    expect(at('btn')).toEqual([10, 220, 80, 30]);
    expect([by.get('i')!.w, by.get('i')!.h]).toEqual([400, 260]);
  });

  it('stretches wide text and a wide bar across only, keeps narrow text to the side it is aligned to', () => {
    const note = item('note', 20, 20, { type: 'text', w: 220, h: 20 }), bar = item('bar', 10, 120, { type: 'rect', w: 280, h: 20 });
    const tag = item('tag', 150, 60, { type: 'text', w: 60, h: 20 });
    const c = { ...comp, members: ['bg', 'note', 'bar', 'tag'] };
    const ops = syncOps([c, bg, note, bar, tag, inst], [], (it) => (it.type === 'text' ? Math.ceil(4400 / it.w) : null));
    const at = (id: string) => { const x = ops.add.find((i) => i.id === `i~${id}`)!; return [x.x - 1000, x.y, x.w, x.h]; };
    expect(at('note')).toEqual([20, 20, 320, 14]);
    expect(at('bar')).toEqual([10, 150, 380, 20]);
    expect(at('tag')).toEqual([150, 90, 60, 20]);
  });

  it('grows what is about half of it in step, text drawn as a box as a rectangle', () => {
    // As wide as it all, a little under half as tall, at the top; a box of text the same at the bottom.
    const top = item('top', 0, 0, { type: 'rect', w: 300, h: 90 }), low = item('low', 0, 110, { type: 'text', tb: true, w: 300, h: 90 });
    const c = { ...comp, members: ['top', 'low'] };
    const ops = syncOps([c, top, low, inst], [], (it) => it.h);
    const at = (id: string) => { const x = ops.add.find((i) => i.id === `i~${id}`)!; return [x.x - 1000, x.y, x.w, x.h]; };
    // 200 tall grown to 260: 1.3 times.
    expect(at('top')).toEqual([0, 0, 400, 117]);
    expect(at('low')).toEqual([0, 143, 400, 117]);
  });

  it('keeps what is not rubber as big as in the component: a sticker over most of it, kept to its side', () => {
    const note = item('note', 0, 0, { type: 'sticky', w: 200, h: 200 });
    const c = { ...comp, members: ['note'] };
    const ops = syncOps([c, note, inst], [], (it) => it.h);
    const x = ops.add.find((i) => i.id === 'i~note')!;
    // (All of the box: its middle in the middle third, half the grown each way.)
    expect([x.x - 1000, x.y, x.w, x.h]).toEqual([50, 30, 200, 200]);
  });

  it('text that wraps anew as the instance is stretched takes the text just under it along', () => {
    const head = item('head', 20, 20, { type: 'text', w: 220, h: 40 }), sub = item('sub', 20, 70, { type: 'text', w: 100, h: 20 });
    const far = item('far', 20, 150, { type: 'text', w: 100, h: 20 });
    const c = { ...comp, members: ['head', 'sub', 'far'] };
    // Twice as wide as needed for two lines: one line, 20 tall.
    const ops = syncOps([c, head, sub, far, inst], [], (it) => (it.id.endsWith('head') ? 20 : it.h), true);
    const y = (id: string) => ops.add.find((i) => i.id === `i~${id}`)!.y;
    // In the middle third: down by half the 60 grown, and up by the 20 the heading lost.
    expect(y('sub')).toBe(70 + 30 - 20);
    // Too far under to go along: just to the bottom with the instance.
    expect(y('far')).toBe(150 + 60);
  });
});
