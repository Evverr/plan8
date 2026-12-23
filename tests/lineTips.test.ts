import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { Board } from '../src/model/board';
import { barAngle, chooseTip, linkHeads, relinkTips, tipPercent } from '../src/labs/lineTips';
import { labOn, SETTINGS_LABS } from '../src/labs/labs';

const link = { id: 'ab', from: 'a', to: 'b' };
describe('line endings', () => {
  it('syncs and undoes scaling on just the selected connector', () => {
    const a = new Board(), b = new Board();
    for (const id of ['a','b']) a.add({ id, type:'rect', x:10, y:10, w:50, h:50, z:1 });
    a.addLink({ ...link, lw:4, endTip:'triangle', tipScale:140 });
    a.addLink({ ...link, id: 'other' });
    const original = a.getLink(link.id), other = a.getLink('other');
    a.updateLink(link.id, { scaleWithZoom: true });
    Y.applyUpdate(b.doc, Y.encodeStateAsUpdate(a.doc));
    expect(b.getLink(link.id)).toEqual({ ...original, scaleWithZoom: true });
    expect(b.getLink('other')).toEqual(other);
    a.undo();
    expect(a.getLink(link.id)).toEqual(original);
    a.redo();
    expect(a.getLink(link.id)?.scaleWithZoom).toBe(true);
  });

  it('preserves the legacy board setting only for existing lines with no override', () => {
    const board = new Board();
    for (const id of ['a','b']) board.add({ id, type:'rect', x:10, y:10, w:50, h:50, z:1 });
    board.addLink(link);
    board.addLink({ ...link, id:'other' });
    board.meta.set('scaleLines', true);
    expect(board.getLink(link.id)?.scaleWithZoom).toBe(true);
    board.updateLink(link.id, { scaleWithZoom: false });
    board.addLink({ ...link, id:'new' });
    expect(board.getLink(link.id)?.scaleWithZoom).toBe(false);
    expect(board.getLink('other')?.scaleWithZoom).toBe(true);
    expect(board.getLink('new')?.scaleWithZoom).toBe(false);
  });

  it('uses the attached edge before the gap, including implicit sides, but leaves free ends alone', () => {
    const box = { id: 'a', type: 'rect', x: 0, y: 0, w: 160, h: 80, z: 1 } as const;
    expect(barAngle(box, { x: 0, y: 70 })).toBe(0);
    expect(barAngle(box, { x: 150, y: 80 })).toBe(Math.PI / 2);
    expect(barAngle(box, { x: 0, y: 0 }, 'left')).toBe(0);
    expect(barAngle({ ...box, rot: 30 }, { x: 0, y: 0 }, 'top')).toBeCloseTo(2 * Math.PI / 3);
    expect(barAngle({ ...box, pt: true }, { x: 0, y: 0 }, 'top')).toBeUndefined();
  });

  it('keeps the default open arrow and the independent start arrow', () => {
    expect(labOn('lineTips')).toBe(true);
    expect(SETTINGS_LABS.some(l => l.id === 'lineTips')).toBe(false);
    expect(chooseTip({ ...link, heads: 'none' }, 'dot', 'end')).toEqual({ heads: undefined, endTip: 'dot' });
    expect(chooseTip({ ...link, heads: 'start' }, 'ring', 'end')).toEqual({ heads: 'both', endTip: 'ring' });
    expect(chooseTip({ ...link, heads: 'both' }, undefined, 'end')).toEqual({ heads: 'start', endTip: undefined });
    expect([undefined, 1, 50, 125, 200, 300].map(tipPercent)).toEqual([100, 50, 50, 125, 200, 200]);
  });

  it('enables just the edited side and remembers each shape even when hidden', () => {
    expect(linkHeads(link)).toMatchObject({ start: false, end: true });
    const first = { ...link, endTip: 'dot' as const, ...chooseTip({ ...link, heads: 'none' }, 'bar', 'start') };
    expect(linkHeads(first)).toMatchObject({ start: true, end: false, startTip: 'bar', endTip: 'dot' });
    const both = { ...first, ...chooseTip(first, 'triangle', 'end') };
    expect(linkHeads(both)).toMatchObject({ start: true, end: true, startTip: 'bar', endTip: 'triangle' });
    expect(chooseTip(both, undefined, 'start')).toEqual({ startTip: undefined, heads: 'both' });
    expect(chooseTip(link, 'ring', 'start')).toEqual({ startTip: 'ring', heads: 'both' });
  });

  it('toggles each end independently, including the default open arrow', () => {
    const plain = { ...link, ...chooseTip(link, undefined, 'end') };
    expect(plain.heads).toBe('none');
    const first = { ...plain, ...chooseTip(plain, 'ring', 'start') };
    const both = { ...first, ...chooseTip(first, undefined, 'end') };
    expect(both.heads).toBe('both');
    const last = { ...both, ...chooseTip(both, 'ring', 'start') };
    expect(linkHeads(last)).toMatchObject({ start: false, end: true });
    expect(chooseTip(last, 'ring', 'start').heads).toBe('both');
  });

  it('keeps two different shapes attached during reversal and follows the dragged end with a single head', () => {
    const styled = { ...link, startTip: 'triangle', endTip: 'bar', tipScale: 135 } as const;
    expect(relinkTips({ ...styled, heads: 'both' }, true)).toEqual({ startTip: 'bar', endTip: 'triangle' });
    expect(relinkTips({ ...styled, heads: 'both' }, false)).toEqual({});
    expect(relinkTips(styled, true)).toEqual({});
    expect(relinkTips({ ...styled, heads: 'start' }, false)).toEqual({ heads: undefined, startTip: 'bar', endTip: 'triangle' });
  });

  it('merges a change of shape and scale made on different clients without changing the stroke', () => {
    const a = new Board(), b = new Board();
    for (const id of ['a', 'b']) a.add({ id, type: 'rect', x: 10, y: 10, w: 50, h: 50, z: 1 });
    a.addLink({ ...link, lw: 4, noGaps: true, endTip: 'triangle', tipScale: 140 });
    Y.applyUpdate(b.doc, Y.encodeStateAsUpdate(a.doc));
    expect(b.getLink('ab')).toMatchObject({ endTip: 'triangle', tipScale: 140 });
    a.updateLink('ab', { endTip: 'bar' });
    b.updateLink('ab', { heads: 'both', startTip: 'ring', tipScale: 175 });
    Y.applyUpdate(a.doc, Y.encodeStateAsUpdate(b.doc));
    Y.applyUpdate(b.doc, Y.encodeStateAsUpdate(a.doc));
    expect(a.getLink('ab')).toEqual(b.getLink('ab'));
    expect(b.getLink('ab')).toMatchObject({ lw: 4, noGaps: true, heads: 'both', startTip: 'ring', endTip: 'bar', tipScale: 175 });
    b.updateLink('ab', { startTip: undefined, endTip: undefined, tipScale: undefined });
    expect(b.getLink('ab')).not.toHaveProperty('startTip');
    expect(b.getLink('ab')).not.toHaveProperty('endTip');
    expect(b.getLink('ab')).not.toHaveProperty('tipScale');
  });
});
