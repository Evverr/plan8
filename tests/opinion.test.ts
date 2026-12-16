import { describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import { coveredAt, fromLocal, hitItem } from '../src/canvas/geometry';
import type { Peer, Scene } from '../src/canvas/renderer';
import { unseen } from '../src/editor/frames';
import type { Editor } from '../src/editor/editor';
import { interfaceText, setLocale } from '../src/i18n/english';
import { defaultLabOn, myId, SETTINGS_LABS } from '../src/labs/labs';
import { drawOpinion, newOpinion, opinionMarkers, pressOpinion, releaseOpinion, type OpinionDrag } from '../src/labs/opinion';
import { opinionLayout, opinionPoint, opinionPosition, traySlot } from '../src/labs/opinionLayout';
import { observeOpinions } from '../src/labs/opinionProfile';
import { Board } from '../src/model/board';
import { STRONG_SWATCHES, type Item } from '../src/model/types';

const scale: Item = { type: 'rect', id: 'test', x: 50, y: 30, z: 1, ...newOpinion() };
const me = { participantId: 'me', color: '#55ACFB', name: 'Евгений Петров' };
const guest: Peer = { ...me, participantId: 'other', name: 'Ма', id: 42, cursor: null, selection: [] };
const key = (id: string) => 'opinion:' + id;

describe('Opinion', () => {
  it('is enabled and can be turned off', () => {
    expect(defaultLabOn('opinion')).toBe(true);
    expect(SETTINGS_LABS.find(l => l.id === 'opinion')?.hint).toContain('шкалу');
  });
  it('shows a dropped scale even if the backing rectangle has no fill, outline or text', () => {
    const dropped = { ...scale, sc: 'none' };
    expect(unseen(dropped)).toBe(false);
    expect(unseen({ ...dropped, opinion: undefined })).toBe(true);
  });
  it('hits only the two panels even when turned', () => {
    const it = { ...scale, rot: 30 };
    const hit = (x: number, y: number) => hitItem([it], fromLocal(it, { x, y }), 1);
    expect(hit(100, 75)).toBe(it);
    expect(hit(540, 250)).toBe(it);
    expect(hit(100, 250)).toBeNull();
    expect(hit(540, 205)).toBeNull();
    const below = { ...scale, id: 'below', opinion: undefined };
    expect(coveredAt([below, scale], below, { x: 100, y: 250 })).toBe(false);
    expect(coveredAt([below, scale], below, { x: 540, y: 250 })).toBe(true);
  });
  it('maps the full gradient to normalized coordinates even on a non-uniform resize', () => {
    for (const it of [scale, { ...scale, w: 450 }, { ...scale, h: 500 }]) {
      const { k, band } = opinionLayout(it);
      const p = opinionPoint(band, 15 * k, { x: .15, y: .72 });
      const value = opinionPosition(band, 15 * k, p);
      expect(value.x).toBeCloseTo(.15);
      expect(value.y).toBeCloseTo(.72);
      expect(opinionPosition(band, 15 * k, band)).toEqual({ x: 0, y: 0 });
      expect(opinionPosition(band, 15 * k, { x: band.x + band.w, y: band.y + band.h })).toEqual({ x: 1, y: 1 });
    }
  });
  it('deduplicates browser tabs and uses distinct strong colors and initials', () => {
    const all = opinionMarkers(scale, me, [guest, { ...guest, id: 56 }]);
    expect(all).toHaveLength(2);
    expect(new Set(all.map(m => m.color)).size).toBe(2);
    expect(all.map(m => m.initials)).toEqual(['ЕП', 'М']);
    for (const m of all) expect(STRONG_SWATCHES.map(([, color]) => color)).toContain(m.color);
  });
  it('keeps the circles in the tray separate for both small and large groups', () => {
    const { tray } = opinionLayout(scale);
    for (const count of [1, 7, 8, 9, 36]) {
      const spots = Array.from({ length: count }, (_, i) => traySlot(tray, i, count));
      for (const a of spots) for (const b of spots) {
        if (a !== b) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(a.r + b.r);
      }
    }
  });
  it('only advertises a profile while there are scales on the board', () => {
    vi.stubGlobal('window', new EventTarget());
    try {
      const board = new Board(), publish = vi.fn();
      const stop = observeOpinions(board.doc, publish);
      board.add({ ...scale, id: 'ordinary', opinion: undefined });
      expect(publish).not.toHaveBeenCalled();
      board.add(scale);
      expect(publish).toHaveBeenCalledWith({ participantId: myId() });
      board.update(scale.id, { x: 300 });
      board.add({ ...scale, id: 'copy' });
      board.remove([scale.id]);
      expect(publish).toHaveBeenCalledTimes(1);
      board.remove(['copy']);
      expect(publish.mock.calls.at(-1)).toEqual([]);
      stop();
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it('draws the two panels and a six-stop scale with translated captions and initials', () => {
    const addColorStop = vi.fn(), roundRect = vi.fn(), fillText = vi.fn();
    const ctx = {
      save() {}, restore() {}, clip() {}, fill() {}, beginPath() {}, arc() {},
      createLinearGradient: () => ({ addColorStop }), roundRect, fillText,
    } as unknown as CanvasRenderingContext2D;
    const scene = { theme: { dark: false }, cam: { z: 1 }, dpr: 1, peers: [], opinionMe: me } as unknown as Scene;
    drawOpinion(ctx, scale, scene);
    expect(roundRect.mock.calls).toEqual([[50, 30, 969, 156, 12], [428, 225, 213, 113, 12], [63, 85, 943, 66, 10]]);
    expect(addColorStop).toHaveBeenCalledTimes(6);
    expect(fillText.mock.calls.map(a => a[0])).toEqual(['Ваше мнение. Расположите кружок', 'Очень плохо', 'Плохо', 'Нормально', 'Хорошо', 'Отлично']);
    vi.stubGlobal('document', { documentElement: {} });
    try {
      setLocale('en');
      expect(interfaceText('Юзерпики')).toBe('Profile pictures');
      expect(interfaceText('Мнение')).toBe('Opinion');
      fillText.mockClear();
      drawOpinion(ctx, { ...scale, opinionAvatars: true, opinionQuestion: 'Мой вопрос' }, scene);
      expect(fillText.mock.calls.map(a => a[0])).toEqual(['Мой вопрос', 'Very bad', 'Bad', 'Okay', 'Good', 'Great', 'ЕП']);
    } finally {
      setLocale('ru');
      vi.unstubAllGlobals();
    }
  });
  it('grabs only the local circle and preserves its offset on a rotated scale', () => {
    const board = new Board(), rotated = { ...scale, rot: 45 };
    board.add(rotated);
    const editor = { board, cam: { z: 1 }, presence: { me, peers: () => [guest] }, setSelection: vi.fn(), setCursor: vi.fn() } as unknown as Editor;
    const circles = opinionMarkers(rotated, { ...me, participantId: myId() }, [guest]);
    const other = circles.find(c => c.id === 'other')!, own = circles.find(c => c.id === myId())!;
    expect(pressOpinion(editor, rotated, fromLocal(rotated, other))).toBe(false);
    expect(pressOpinion(editor, rotated, fromLocal(rotated, { x: own.x + 8, y: own.y }))).toBe(true);
    releaseOpinion(editor, rotated, editor.gesture as OpinionDrag, fromLocal(rotated, { x: 542.5, y: 118 }));
    const vote = board.items.get(scale.id)?.get(key(myId())) as { x: number; y: number };
    expect(vote.x).toBeCloseTo(.5);
    expect(vote.y).toBeCloseTo(.5);
  });
  it('merges simultaneous answers, keeps offline votes and undoes only the local return', () => {
    const a = new Board(), b = new Board();
    a.add(scale);
    Y.applyUpdate(b.doc, Y.encodeStateAsUpdate(a.doc));
    const editor = { board: a, cam: { z: 1 }, presence: { me, peers: () => [guest] } } as unknown as Editor;
    const start = { x: 534, y: 282 }, g: OpinionDrag = { type: 'opinionDrag', id: scale.id, offset: { x: 0, y: 0 }, start, at: start };
    releaseOpinion(editor, scale, g, { x: 400, y: 100 });
    b.update(scale.id, { [key('other')]: { x: .8, y: .7, color: guest.color, initials: 'М' } });
    Y.applyUpdate(a.doc, Y.encodeStateAsUpdate(b.doc));
    Y.applyUpdate(b.doc, Y.encodeStateAsUpdate(a.doc));
    expect(a.get(scale.id)).toEqual(b.get(scale.id));
    const markers = () => opinionMarkers(a.get(scale.id)!, { ...me, participantId: myId() }, []);
    expect(markers().map(m => m.y).sort((a,b) => a-b)).toEqual([100, 125.2]);
    releaseOpinion(editor, a.get(scale.id)!, g, { x: -1, y: -1 });
    expect(a.get(scale.id)).toEqual(b.get(scale.id));
    releaseOpinion(editor, a.get(scale.id)!, g, { x: 500, y: 260 });
    expect(a.items.get(scale.id)?.has(key(myId()))).toBe(false);
    expect(a.items.get(scale.id)?.has(key('other'))).toBe(true);
    a.undo();
    expect(a.get(scale.id)).toEqual(b.get(scale.id));
  });
});
