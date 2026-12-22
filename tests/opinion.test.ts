import { describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import { coveredAt, fromLocal, hitItem } from '../src/canvas/geometry';
import type { Peer, Scene } from '../src/canvas/renderer';
import { unseen } from '../src/editor/frames';
import type { Editor } from '../src/editor/editor';
import { interfaceText, setLocale } from '../src/i18n/english';
import { defaultLabOn, myId, SETTINGS_LABS } from '../src/labs/labs';
import { drawOpinion, newOpinion, opinionMarkers, opinionRefillFrame, pressOpinion, releaseOpinion, type OpinionDrag } from '../src/labs/opinion';
import { opinionCircles, opinionLayout, opinionPosition } from '../src/labs/opinionLayout';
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
  it('scatters seven stable, distinct strong colors without depending on attendance', () => {
    const { tray } = opinionLayout(scale);
    const all = opinionMarkers(scale, me, [guest, { ...guest, id: 56 }]);
    expect(all).toEqual(opinionMarkers(scale, me, []));
    expect(all).toHaveLength(7);
    expect(new Set(all.map(m => m.color)).size).toBe(7);
    for (const m of all) {
      expect(STRONG_SWATCHES.map(([, color]) => color)).toContain(m.color);
      expect(Math.abs(m.x - tray.x - tray.w / 2) + m.r).toBeLessThan(tray.w / 2);
      expect(Math.abs(m.y - tray.y - tray.h / 2) + m.r).toBeLessThan(tray.h / 2);
      for (const other of all) if (m !== other) expect(Math.hypot(m.x - other.x, m.y - other.y)).toBeGreaterThan(m.r + other.r);
    }
  });
  it('keeps free positions in the gap, at the scale edge and off the object', () => {
    for (const item of [scale, { ...scale, w: 450 }, { ...scale, h: 500 }]) {
      const { band, tray } = opinionLayout(item);
      for (const pt of [band, { x: tray.x, y: tray.y - 7 }, { x: -51.25, y: 620 }]) {
        const placed = { ...item, [key('circle-0')]: opinionPosition(item, pt) };
        const m = opinionCircles(placed).find(c => c.id === key('circle-0'))!;
        expect(m.x).toBeCloseTo(pt.x);
        expect(m.y).toBeCloseTo(pt.y);
        expect(hitItem([placed], pt, 1)).toBe(placed);
      }
    }
  });
  it('keeps seven sources after an in-tray drag and ignores previously returned copies', () => {
    const board = new Board();
    board.add(scale);
    const before = board.get(scale.id)!;
    expect(before).toEqual({ ...scale, csvCreatedAt: expect.any(String) });
    const [source] = opinionCircles(scale);
    const editor = { board, cam: { z: 1 } } as unknown as Editor;
    const back = { x: source.x - 40, y: source.y - 10 };
    releaseOpinion(editor, before, { type: 'opinionDrag', id: scale.id, circleId: source.id,
      offset: { x: 0, y: 0 }, start: source, at: source }, back);
    expect(board.get(scale.id)).toEqual(before);
    expect(opinionCircles({ ...scale, [key('old')]: opinionPosition(scale, back) })).toEqual(opinionCircles(scale));
  });
  it('retains old per-user positions, offline initials and online photos', () => {
    const item = { ...scale, [key('other')]: { x: .8, y: .7, color: guest.color, initials: 'М' } };
    const offline = opinionMarkers(item, me, []).find(m => m.id === key('other'))!;
    expect(offline.y).toBeCloseTo(125.2);
    expect(offline.initials).toBe('М');
    expect(opinionMarkers(item, me, [{ ...guest, thumbnail: 'photo' }]).find(m => m.id === offline.id)?.thumbnail).toBe('photo');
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
      expect(fillText.mock.calls.map(a => a[0])).toEqual(['Мой вопрос', 'Very bad', 'Bad', 'Okay', 'Good', 'Great', ...Array(7).fill('ЕП')]);
    } finally {
      setLocale('ru');
      vi.unstubAllGlobals();
    }
  });
  it('keeps the hover radius while dragging and leaves the source empty until release', () => {
    const [m] = opinionCircles(scale);
    const arc = vi.fn();
    const ctx = {
      save() {}, restore() {}, clip() {}, fill() {}, beginPath() {}, arc, fillText() {}, roundRect() {},
      createLinearGradient: () => ({ addColorStop() {} }),
    } as unknown as CanvasRenderingContext2D;
    const scene = { theme: { dark: false }, cam: { z: 1 }, dpr: 1, peers: [], opinionMe: me } as unknown as Scene;
    drawOpinion(ctx, scale, { ...scene, hotPlus: 'opinion:test:' + m.id });
    expect(arc.mock.calls.at(-2)?.[2]).toBe(16.5);
    arc.mockClear();
    drawOpinion(ctx, scale, { ...scene, opinionDrag: { type: 'opinionDrag', id: scale.id, circleId: m.id,
      start: m, at: { x: 485, y: 110 }, offset: { x: 0, y: 0 } } });
    expect(arc.mock.calls.at(-2)?.slice(0, 3)).toEqual([485, 110, 16.5]);
    expect(arc.mock.calls).toHaveLength(14);
    expect(arc.mock.calls.some(([x, y]) => x === m.x && y === m.y)).toBe(false);
  });
  it('fades only the released source back in and stops requesting frames when finished', () => {
    const board = new Board(), requestRender = vi.fn();
    board.add(scale);
    const editor = { board, cam: { z: 1 }, requestRender } as unknown as Editor;
    const [source] = opinionCircles(scale);
    const now = vi.spyOn(performance, 'now').mockReturnValue(1000);
    try {
      releaseOpinion(editor, scale, { type: 'opinionDrag', id: scale.id, circleId: source.id,
        start: source, at: source, offset: { x: 0, y: 0 } }, { x: 400, y: 110 });
      const slot = 'opinion:test:' + source.id;
      expect(opinionRefillFrame(editor, 1000)).toEqual(new Map([[slot, 0]]));
      expect(opinionRefillFrame(editor, 1175)?.get(slot)).toBeCloseTo(.5);
      expect(opinionRefillFrame(editor, 1350)?.has(slot)).toBe(false);
      expect(opinionRefillFrame(editor, 1500)).toBeUndefined();
      expect(requestRender).toHaveBeenCalledTimes(2);
    } finally {
      now.mockRestore();
    }
  });
  it('lets one person move multiple circles with avatars and keeps the grab offset when rotated', () => {
    const board = new Board(), rotated = { ...scale, rot: 45, opinionAvatars: true };
    board.add(rotated);
    const editor = { board, cam: { z: 1 }, presence: { me, peers: () => [guest] }, setSelection: vi.fn(), setCursor: vi.fn() } as unknown as Editor;
    const original = opinionCircles(rotated);
    for (const c of original.slice(0, 2)) {
      const item = board.get(scale.id)!;
      expect(pressOpinion(editor, item, fromLocal(item, { x: c.x + 8, y: c.y }))).toBe(true);
      releaseOpinion(editor, item, editor.gesture as OpinionDrag, fromLocal(item, { x: 542.5, y: 118 }));
    }
    const item = board.get(scale.id)!;
    const markers = opinionMarkers(item, { ...me, participantId: myId(), thumbnail: 'me.jpg' }, [guest]);
    for (const m of markers.slice(-2)) {
      expect(m.x).toBeCloseTo(534.5);
      expect(m.y).toBeCloseTo(118);
      expect(m.thumbnail).toBe('me.jpg');
    }
    expect(pressOpinion(editor, item, fromLocal(item, { x: 534.5, y: 118 }))).toBe(true);
    expect((editor.gesture as OpinionDrag).circleId).toBe(markers.at(-1)!.id);
    expect(opinionCircles(item).slice(0, 7)).toEqual(original);
    expect(markers).toHaveLength(9);
  });
  it('merges simultaneous drops and undoes only the local return to the tray', () => {
    const a = new Board(), b = new Board();
    a.add(scale);
    Y.applyUpdate(b.doc, Y.encodeStateAsUpdate(a.doc));
    const [one] = opinionCircles(scale);
    const move = (board: Board, circleId: string, x: number, y: number) => {
      const editor = { board, cam: { z: 1 }, presence: { me } } as unknown as Editor;
      const start = { x: 534, y: 282 };
      releaseOpinion(editor, board.get(scale.id)!, { type: 'opinionDrag', id: scale.id, circleId, offset: { x: 0, y: 0 }, start, at: start }, { x, y });
    };
    move(a, one.id, 400, 100);
    move(b, one.id, 310, 87);
    Y.applyUpdate(a.doc, Y.encodeStateAsUpdate(b.doc));
    Y.applyUpdate(b.doc, Y.encodeStateAsUpdate(a.doc));
    expect(a.get(scale.id)).toEqual(b.get(scale.id));
    const positions = () => opinionCircles(a.get(scale.id)!).slice(-2).map(c => [c.x, c.y]);
    expect(positions()).toEqual(expect.arrayContaining([[400, 100], [310, 87]]));
    const own = opinionCircles(a.get(scale.id)!).find(c => c.x === 400)!;
    move(a, own.id, 500, 260);
    expect(a.items.get(scale.id)?.has(own.id)).toBe(false);
    const remaining = opinionCircles(a.get(scale.id)!);
    expect(remaining).toHaveLength(8);
    expect(remaining.at(-1)).toMatchObject({ x: 310, y: 87 });
    a.undo();
    expect(a.get(scale.id)).toEqual(b.get(scale.id));
  });
});
