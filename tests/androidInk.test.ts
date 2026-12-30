import { afterAll, expect, it, vi } from 'vitest';
import { Editor } from '../src/editor/editor';
import { endGesture, moveGesture, type Gesture } from '../src/editor/gestures';
import { appendStylusPoint } from '../src/editor/stylusInk';
import { markPaths } from '../src/labs/docMarks';
import { Board } from '../src/model/board';

vi.hoisted(() => vi.stubGlobal('location', { search: '' }));
vi.mock('../src/offline', () => ({ offlineApp: true }));
afterAll(() => vi.unstubAllGlobals());

it('appends only new Android pen samples and restarts the preview on a viewport or stroke change', () => {
  const ed = new Editor(new Board());
  const layer = { width: 1200, height: 800 };
  const clearRect = vi.fn(), lineTo = vi.fn(), moveTo = vi.fn();
  const inkCtx = new Proxy({ canvas: layer, clearRect, lineTo, moveTo }, {
    get: (target, key) => Reflect.get(target, key) ?? (() => {}),
  });
  Object.assign(ed, { canvas: { ...layer }, inkCtx, theme: { dark: false } });
  const pts = Array.from({ length: 500 }, (_, i) => ({ x: i, y: 80 }));
  ed.gesture = { type: 'draw', tool: 'pen', pts };
  const paint = () => ed['renderInkPreview']();
  paint();
  expect(clearRect).toHaveBeenCalledOnce();
  lineTo.mockClear();
  pts.push({ x: 501, y: 82 });
  paint();
  expect(moveTo).toHaveBeenLastCalledWith(499, 80);
  expect(lineTo.mock.calls).toEqual([[501, 82]]);
  expect(clearRect).toHaveBeenCalledOnce();
  ed.cam.z = 2;
  paint();
  expect(clearRect).toHaveBeenCalledTimes(2);
  ed.gesture = { type: 'draw', tool: 'pen', pts: pts.slice(0, 2) };
  paint();
  expect(clearRect).toHaveBeenCalledTimes(3);
  ed.pens.pen.presets[0].op = 0.5;
  paint();
  paint();
  expect(clearRect).toHaveBeenCalledTimes(5);
  ed.gesture = null;
  paint();
  expect(clearRect).toHaveBeenCalledTimes(6);
  expect(inkCtx.canvas).toHaveProperty('hidden', true);
  ed.board.doc.destroy();
});

it('interpolates a sparse pen arc through the real samples, without rounding a reversal', () => {
  const pts = [{x: 0, y: 0}], b = {x: 30, y: 0}, c = {x: 54, y: 18};
  const a = appendStylusPoint(pts, undefined, b, 1);
  const prev = appendStylusPoint(pts, a, c, 1);
  expect(pts[1]).toEqual(b);
  expect(pts.at(-1)).toEqual(c);
  expect(pts.length).toBeGreaterThan(3);
  expect(pts.slice(2, -1).every(p => p.x > b.x && p.x < c.x && p.y >= 0 && p.y < (p.x-b.x)*.75)).toBe(true);
  const count = pts.length;
  appendStylusPoint(pts, prev, b, 1);
  expect(pts.length).toBe(count+1);
});

it('keeps a drawing in place on a bad stylus lift and across the bottom page margin', () => {
  const ed = new Editor(new Board());
  ed.cam = { x: 0, y: 0, z: .58 };
  ed.board.add(ed.newItem('page', 550, 90, { id: 'sheet', text: '' }));
  ed.setTool('pen');
  ed.canvas = { getBoundingClientRect: () => ({left: 0, top: 0}) } as HTMLCanvasElement;
  const stroke = (xy: number[][], [clientX,clientY] = xy.at(-1)!) => {
    const pts = xy.map(([x,y]) => ed.toWorld(x,y));
    endGesture(ed, { type:'draw', tool:'pen', pts },
      { type:'pointerup', pointerType:'pen', clientX, clientY } as PointerEvent);
  };
  stroke([[450,225],[520,130],[590,225]]);
  const block = () => ed.board.get(ed.docDrawingId!)!;
  const before = block().docInk![0];
  stroke([[540,289],[568,263],[635,252]], [0,0]);
  expect(block().docInk![0]).toEqual(before);
  const end = block().docInk![1].pts;
  expect((block().x + end.at(-2)!) * .58).toBeCloseTo(635);
  expect((block().y + end.at(-1)!) * .58).toBeCloseTo(252);
  stroke([[417,550],[562,634],[682,691]]);
  expect(block().docInk).toHaveLength(2);
  const mark = markPaths(ed.board.get('sheet')!)[0];
  expect(mark.pts.at(-1)!.y * .58).toBeCloseTo(691);
  ed.board.doc.destroy();
});

it('keeps coalesced pen coordinates with a canvas offset and zoom without reading layout again', () => {
  const ed = new Editor(new Board());
  const render = vi.spyOn(ed, 'requestInkRender');
  ed.cam = { x: 40, y: 10, z: 2 };
  const g: Gesture = { type: 'draw', tool: 'pen', pts: [{ x: 0, y: 0 }] };
  const event = { pointerType: 'pen', clientX: 100, clientY: 60, getCoalescedEvents: () => [
    { clientX: 80, clientY: 40 }, { clientX: 100, clientY: 60 },
  ] } as PointerEvent;
  moveGesture(ed, g, event, { x: 80, y: 50 }, { x: 20, y: 20 });
  expect(render).toHaveBeenCalledWith(true);
  expect(g.pts).toEqual([{ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 20, y: 20 }]);
  ed.board.doc.destroy();
});

it('saves the native curve once in board coordinates and retires the overlay after the board frame', async () => {
  const { beginNativePen } = await import('../src/labs/nativePen');
  const ed = new Editor(new Board());
  ed.cam = { x: 40, y: 10, z: 2 };
  ed.setTool('pen');
  ed.canvas = { getBoundingClientRect: () => ({ left: 20, top: 10 }) } as HTMLCanvasElement;
  const bridge = { begin: vi.fn(() => 7), points: vi.fn(() => '[80,40,90,44,100,60]'), release: vi.fn() };
  const frames: (() => void)[] = [];
  vi.stubGlobal('window', { innerWidth: 800, PlanPen: bridge });
  vi.stubGlobal('requestAnimationFrame', (cb: () => void) => frames.push(cb));
  try {
    const down = { pointerType: 'pen', clientX: 80, clientY: 40 } as PointerEvent;
    vi.spyOn(ed, 'previewInkColor').mockReturnValue('#112233');
    const native = beginNativePen(ed, down);
    expect(bridge.begin).toHaveBeenCalledWith(80, 40, 800, ed.drawStyle('pen').width * 2, 0x112233);
    const g: Gesture = { type: 'draw', tool: 'pen', pts: [{ x: 10, y: 10 }], native };
    const render = vi.spyOn(ed, 'requestInkRender');
    moveGesture(ed, g, down, {x: 65, y: 33}, {x: 12.5, y: 11.5});
    expect(render).not.toHaveBeenCalled();
    endGesture(ed, g, { type: 'pointerup', pointerType: 'pen', clientX: 0, clientY: 0 } as PointerEvent);
    expect(ed.board.list()).toHaveLength(1);
    const item = ed.board.list()[0];
    expect(item.pts!.map((n, i) => n + (i % 2 ? item.y : item.x))).toEqual([10,10,15,12,20,20]);
    expect(bridge.release).not.toHaveBeenCalled();
    frames.splice(0).forEach(cb => cb());
    expect(bridge.release).not.toHaveBeenCalled();
    frames.splice(0).forEach(cb => cb());
    expect(bridge.release).toHaveBeenCalledWith(7, true);
    ed.board.undo();
    expect(ed.board.list()).toHaveLength(0);
  } finally {
    ed.board.doc.destroy();
    vi.unstubAllGlobals();
  }
});

it('hands off ordinary samples on the same frame schedule when native points are unavailable', () => {
  const ed = new Editor(new Board());
  ed.setTool('pen');
  ed.canvas = { getBoundingClientRect: () => ({ left: 0, top: 0 }) } as HTMLCanvasElement;
  const bridge = { begin: () => 9, points: () => '', release: vi.fn() };
  const native = { bridge, id: 9, ...ed.cam, left: 0, top: 0 };
  const pts = [ed.toWorld(20,30), ed.toWorld(60,70)];
  const frames: (() => void)[] = [];
  vi.stubGlobal('requestAnimationFrame', (cb: () => void) => frames.push(cb));
  try {
    endGesture(ed, { type: 'draw', tool: 'pen', pts, native },
      { type: 'pointerup', pointerType: 'pen', clientX: 60, clientY: 70 } as PointerEvent);
    expect(ed.board.list()[0].pts).toHaveLength(4);
    frames.splice(0).forEach(cb => cb());
    expect(bridge.release).not.toHaveBeenCalled();
    frames.splice(0).forEach(cb => cb());
    expect(bridge.release).toHaveBeenCalledWith(9, true);
  } finally {
    ed.board.doc.destroy();
    vi.unstubAllGlobals();
  }
});

it('retires rapid pen strokes independently and cancels a draft immediately', async () => {
  const { releaseNativePen } = await import('../src/labs/nativePen');
  const bridge = { begin: () => 0, points: () => '', release: vi.fn() };
  const pen = { bridge, id: 1, x: 0, y: 0, z: 1, left: 0, top: 0 };
  const frames: (() => void)[] = [];
  const tick = () => frames.splice(0).forEach(cb => cb());
  vi.stubGlobal('requestAnimationFrame', (cb: () => void) => frames.push(cb));
  try {
    releaseNativePen(pen, true);
    tick();
    releaseNativePen({ ...pen, id: 2 }, true);
    releaseNativePen({ ...pen, id: 3 });
    expect(bridge.release.mock.calls).toEqual([[3, false]]);
    tick();
    expect(bridge.release.mock.calls).toEqual([[3, false], [1, true]]);
    tick();
    expect(bridge.release.mock.calls).toEqual([[3, false], [1, true], [2, true]]);
  } finally { vi.unstubAllGlobals(); }
});
