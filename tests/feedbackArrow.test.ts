import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { inkNodes } from '../src/canvas/geometry';
import { strokeInk, type Theme } from '../src/canvas/renderer';
import { Editor } from '../src/editor/editor';
import { endGesture, moveGesture, type Gesture } from '../src/editor/gestures';
import { interfaceText, setLocale } from '../src/i18n/english';
import { Board } from '../src/model/board';
import { cardLayout } from '../src/model/card';
import { feedbackPort, feedbackView } from '../src/labs/feedbackArrow';
import { calloutPlacement } from '../src/labs/feedbackCamera';
import { feedbackSpan, taperedArrow } from '../src/labs/taperedArrow';
import type { Item } from '../src/model/types';

vi.hoisted(() => vi.stubGlobal('location', { search: '' }));
beforeEach(() => { vi.stubGlobal('location', { search: '' }); });
afterEach(() => vi.unstubAllGlobals());

function calloutBoard() {
  const board = new Board(), editor = new Editor(board);
  const card = editor.newCard({x: 200, y: 200}, cardLayout('', '#FFFFFF'));
  const line: Item = { id: 'arrow', type: 'ink', x: 350, y: 180, w: 200, h: 40, iw: 200, pts: [0,20,200,20],
    z: 1, shapeLine: 'arrow', feedbackCard: card.id, color: '#E9393F', fo: .85 };
  board.add(card);
  board.add(line);
  editor.syncNow();
  return { board, editor, card, line };
}

describe('callout camera', () => {
  const view = { left: 20, top: 10, width: 1000, height: 600 };
  const card = { left: 100, top: 150, width: 364, height: 195 };
  const rail = { left: 945, top: 130, width: 60, height: 330 };

  it('leaves a clear card alone even beside a short panel', () => {
    const min = vi.fn(() => .08);
    expect(calloutPlacement({ ...card, left: 650, top: 12, height: 110 }, view, [rail], min)).toBeUndefined();
    expect(min).not.toHaveBeenCalled();
  });

  it('clears the right and lower panels in the same move without zooming', () => {
    const bottom = { left: 450, top: 540, width: 500, height: 56 };
    expect(calloutPlacement({ ...card, left: 660, top: 398 }, view, [rail, bottom], () => .1))
      .toMatchObject({ left: 569, top: 333, scale: 1 });
  });

  it('uses free space beside a floating toolbar instead of reserving the full row', () => {
    const toolbar = { left: 100, top: 100, width: 350, height: 64 };
    expect(calloutPlacement({ ...card, left: 440, top: 62 }, view, [toolbar], () => 1))
      .toMatchObject({ left: 462, top: 62, scale: 1 });
  });

  it('fits a large card with the smallest zoom change and respects a locked scale', () => {
    const large = { ...card, width: 1200, height: 600 };
    const fit = calloutPlacement(large, view, [rail], () => .08)!;
    expect(fit.width).toBeCloseTo(945 - 20 - 24, 0);
    expect(fit.left + fit.width).toBeLessThanOrEqual(945 - 12);
    expect(calloutPlacement(large, view, [rail], () => 1)).toMatchObject({left:20, scale:1});
  });
});

describe('callouts', () => {
  it('outlines both arrows on the outside and keeps the callout edge fixed on zoom', () => {
    const { line, card } = calloutBoard();
    const theme = { tones: { accents: 1 } } as Theme;
    const zoomed = feedbackView([line, card], [line], 2).shown[0];
    for (const arrow of [{ ...line, feedbackCard: undefined }, line, zoomed]) {
      const painted: unknown[] = [];
      const ctx = {
        save() {}, restore() {}, beginPath() {}, lineTo() {}, closePath() {}, rect() {},
        clip(rule: string) { painted.push(rule); },
        fill() { painted.push(ctx.globalAlpha); },
        stroke() { painted.push(ctx.strokeStyle, ctx.globalAlpha, ctx.lineWidth); },
      } as unknown as CanvasRenderingContext2D;
      strokeInk(ctx, {pts: taperedArrow({x:0,y:0}, {x:200,y:0}), color:'#E9393F', width:0, op:.85, hl:false}, theme, undefined, arrow);
      expect(painted).toEqual([.85, 'evenodd', '#FFFFFF', .9, arrow === zoomed ? 1.5 : 3]);
    }
  });

  it('keeps standalone arrow fill, explicit grey edge and 100% opacity independent', () => {
    const { board, editor, line } = calloutBoard();
    board.update(line.id, {feedbackCard: undefined});
    editor.setSelection([line.id]);
    editor.setStroke('gray');
    editor.opacityTargets = ['stroke'];
    editor.setSelectionOpacity(1);
    expect(board.get(line.id)).toMatchObject({sc:'gray', so:1, color:'#E9393F', fo:.85});
    editor.setStroke('none');
    editor.setOpacity('stroke', .65);
    expect(board.get(line.id)?.sc).toBeUndefined();
    expect(board.get(line.id)?.so).toBe(.65);
  });

  it('labels the shared colour in both languages', () => {
    const label = 'Стрелка и обводка (с Shift — вместе)';
    expect(interfaceText(label)).toBe(label);
    vi.stubGlobal('document', { documentElement: {} });
    try {
      setLocale('en');
      expect(interfaceText(label)).toBe('Arrow and stroke (with Shift — together)');
      expect(interfaceText('Цвет обводки light-green')).toBe('Stroke color light-green');
    } finally {
      setLocale('ru');
    }
  });

  it('keeps the panel away after dragging the shaft, including on a selected arrow', () => {
    const { board, editor, card, line } = calloutBoard();
    editor.setSelection([line.id]);
    const g: Gesture = { type: 'drag', id: line.id, start: {x: 440, y: 200}, orig: editor.dragSet(board.list()), moved: false, dbl: false };
    const event = {} as PointerEvent;
    const drag = (y: number) => moveGesture(editor, g, event, {x:440, y}, {x:440, y});
    drag(201);
    expect(editor.nudged).toBe(false);
    drag(250);
    endGesture(editor, g, event);
    expect(editor.nudged).toBe(true);
    expect(board.get(card.id)?.y).toBe(card.y + 50);
    expect(board.get(line.id)?.y).toBe(line.y + 50);
  });

  it('colours the arrow from the selected card without touching its fill', () => {
    const { board, editor, card, line } = calloutBoard();
    editor.setSelection([card.id]);
    const shape = editor.cardParts(board.get(card.id))!.shape;
    board.update(shape.id, { so: .6, fo: .7 });
    editor.setInkColor('light-green', [editor.feedbackView().cards.get(card.id)!]);
    expect(board.get(line.id)).toMatchObject({color: 'light-green', fo: .85});
    expect(board.get(shape.id)).toMatchObject({sc: '#D6F5D7', so: .6, color: '#FFFFFF', fo: .7});
  });

  it('routes to all eight sides and corners with 12 pixels under the card', () => {
    for (let i = 0; i < 8; i++) {
      const angle = i * Math.PI / 4;
      for (const offset of [-.38, 0, .38]) {
        const a = angle + offset;
        const port = feedbackPort({ x: Math.cos(a), y: Math.sin(a) }, { w: 364, h: 195 });
        expect(port.x).toBeCloseTo(Math.round(Math.cos(angle)) * 170);
        expect(port.y).toBeCloseTo(Math.round(Math.sin(angle)) * 85.5);
      }
    }
  });

  it('keeps the head size for short and long strokes', () => {
    const tip = { x: 0, y: 0 };
    for (const length of [0, 1, 100, 900]) {
      const { tail, scale } = feedbackSpan({ x: -length, y: 0 }, tip);
      const arrow = taperedArrow(tail, tip, scale);
      expect(Math.max(...arrow.map(p => p.y))).toBeCloseTo(18.7, 0);
      expect(Math.max(...arrow.map(p => p.x))).toBeCloseTo(0);
      expect(tail.x).toBeLessThanOrEqual(-52);
    }
  });

  it('projects the whole pair about its tip without changing the shared items', () => {
    const line: Item = { id: 'l', type: 'ink', x: 130, y: 90, w: 200, h: 40, iw: 200, pts: [0,20,200,20], z: 1, shapeLine: 'arrow', feedbackCard: 'c' };
    const card: Item = { id: 'c', type: 'frame', x: -250, y: 0, w: 404, h: 235, z: 2 };
    const text: Item = { id: 't', host: 'c', type: 'text', x: -200, y: 40, w: 277, h: 150, z: 3, fs: 18 };
    const other = { ...text, id: 'other', host: undefined };
    const items = [line, card, text, other], before = JSON.stringify(items);
    for (const z of [.1, .5, 1, 2, 8]) {
      const [a, b, t, o] = feedbackView(items, [line], z).shown;
      const [tail, tip] = inkNodes(a);
      expect(tip.p).toEqual({ x: 330, y: 110 });
      expect((tip.p.x - tail.p.x) * z).toBeCloseTo(200);
      expect((tip.p.x - b.x) * z).toBeCloseTo(580);
      expect(b.w * z).toBeCloseTo(404);
      expect((t.y - b.y) * z).toBeCloseTo(40);
      expect(t.fs! * z).toBeCloseTo(18);
      expect(o).toBe(other);
    }
    expect(JSON.stringify(items)).toBe(before);
  });
});
