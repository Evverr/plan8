import { describe, expect, it } from 'vitest';
import { minZoomFor, SafariTrackpad, wheelMove, zoomedAt } from '../src/editor/camera';

describe('how far out the board zooms', () => {
  it('8% as a rule, further (down to 4%) for a board too big to be seen whole at 8%', () => {
    expect(minZoomFor(null, 1000, 800)).toBe(0.08);
    expect(minZoomFor({ x: 0, y: 0, w: 5000, h: 3000 }, 1000, 800)).toBe(0.08);
    expect(minZoomFor({ x: 0, y: 0, w: 15000, h: 3000 }, 1000, 800)).toBe(0.06);
    expect(minZoomFor({ x: 0, y: 0, w: 100000, h: 3000 }, 1000, 800)).toBe(0.04);
  });
});

describe('what the wheel does', () => {
  const cam = { x: 0, y: 0, z: 1 };
  const turn = (extra: Partial<WheelEvent> & { wheelDeltaY?: number; webkitDirectionInvertedFromDevice?: boolean }) =>
    ({ deltaMode: 0, deltaX: 0, deltaY: 100, metaKey: false, ctrlKey: false, shiftKey: false, ...extra }) as WheelEvent;
  it('zooms by itself and scrolls with Cmd, unless set otherwise', () => {
    expect(wheelMove(turn({}), cam)).toHaveProperty('zoom');
    expect(wheelMove(turn({ metaKey: true }), cam)).toEqual({ pan: [0, 100] });
  });
  it('follows the setting for smooth and accelerated vertical wheels in WebKit', () => {
    for (const deltaY of [-73, -18, 4, 11.5, 65]) {
      const safari = { deltaY, wheelDeltaY: Math.trunc(-3 * deltaY), webkitDirectionInvertedFromDevice: deltaY < 0 };
      const plain = wheelMove(turn(safari), cam);
      expect(plain).toHaveProperty('zoom');
      expect(plain).toEqual(wheelMove(turn({ ...safari, metaKey: true }), cam, true));
      expect(wheelMove(turn(safari), cam, true)).toEqual({ pan: [0, deltaY] });
      expect(wheelMove(turn({ ...safari, metaKey: true }), cam)).toEqual({ pan: [0, deltaY] });
      expect(wheelMove(turn({ ...safari, deltaX: 6 }), cam)).toEqual({ pan: [6, deltaY] });
    }
  });
  it('switches from five points to five percent at 100% without acceleration or pointer drift', () => {
    for (const [z, next, second] of [
      [.2, .25, .3], [.5, .55, .6], [.98, 1.03, 1.0815], [1, 1.05, 1.1025],
      [2, 2.1, 2.205], [3, 3.15, 3.3075],
    ]) {
      const original = { x: 40, y: -60, z };
      const step = (camera: typeof cam, deltaY: number) => {
        const result = wheelMove(turn({ deltaY }), camera);
        if (!('zoom' in result)) throw Error('Expected zoom');
        return zoomedAt(camera, 210, 370, result.zoom);
      };
      const first = step(original, -100);
      expect(first.z).toBeCloseTo(next, 10);
      expect(step(first, -600).z).toBeCloseTo(second, 10);
      expect(step(step(original, 100), -100).z).toBeCloseTo(z, 10);
      const back = step(first, 100);
      expect(back.z).toBeCloseTo(z, 10);
      expect(back.x).toBeCloseTo(original.x, 10);
      expect(back.y).toBeCloseTo(original.y, 10);
    }
  });
  it('uses fractional turns for smooth scrolling with either setting in Safari', () => {
    const input = new SafariTrackpad();
    for (const key of [true, false]) {
      for (const z of [.08, .97, 1, 2]) {
        for (const [deltaY, step] of [[-65, .05], [-40, .05], [-18, .009], [18, -.009], [40, -.05], [65, -.05]]) {
          const event = turn({ deltaY, metaKey: key, wheelDeltaY: -3 * deltaY, webkitDirectionInvertedFromDevice: false });
          const result = wheelMove(event, { ...cam, z }, input.zoomByKey(event, key));
          const expected = z <= 1 ? z + step : step > 0 ? z * (1 + step) : z / (1 - step);
          expect('zoom' in result && z * result.zoom).toBeCloseTo(expected, 8);
        }
      }
    }
  });
  it('keeps Safari trackpad swipes consistent through vertical samples and returns to mouse ticks', () => {
    const input = new SafariTrackpad();
    const move = (timeStamp: number, deltaX: number, deltaY: number, metaKey = false) => {
      const event = turn({ timeStamp, deltaX, deltaY, metaKey, wheelDeltaY: -3 * deltaY, webkitDirectionInvertedFromDevice: true });
      return wheelMove(event, cam, input.zoomByKey(event, false));
    };
    expect(move(0, 3, -10)).toEqual({ pan: [3, -10] });
    expect(move(16, 0, -40)).toEqual({ pan: [0, -40] });
    expect(move(32, 0, -10)).toEqual({ pan: [0, -10] });
    // A long continuous swipe can still have a purely vertical tail.
    for (let t = 48; t < 500; t += 16) expect(move(t, 0, -10)).toEqual({ pan: [0, -10] });
    expect(move(500, 0, -10)).toEqual({ pan: [0, -10] });
    expect(move(520, 0, -10, true)).toHaveProperty('zoom');
    expect(move(920, 0, -40)).toEqual({ zoom: 1.05 });
    expect(move(950, 0, -18)).toHaveProperty('zoom');
    expect(move(980, 0, -18, true)).toEqual({ pan: [0, -18] });
  });
  it('releases a Safari swipe before a smooth wheel even without a full mouse notch', () => {
    for (const setting of [false, true]) {
      for (const cmd of [false, true]) {
        const input = new SafariTrackpad();
        const move = (timeStamp: number, deltaX: number, deltaY: number) => {
          const event = turn({ timeStamp, deltaX, deltaY, metaKey: cmd, wheelDeltaY: -3 * deltaY, webkitDirectionInvertedFromDevice: false });
          return wheelMove(event, cam, input.zoomByKey(event, setting));
        };
        move(0, 3, -9);
        move(16, 0, -5);
        expect(move(220, 0, -18)).toEqual(setting === cmd ? { zoom: 1.009 } : { pan: [0, -18] });
        expect(move(236, 0, 65)).toEqual(setting === cmd ? { zoom: .95 } : { pan: [0, 65] });
      }
    }
  });
  it('switches Safari wheel ticks between plain zoom and Cmd zoom', () => {
    for (const sign of [-1, 1]) {
      for (const ticks of [1, 2]) {
        const deltaY = sign * ticks * 40;
        const safari = { deltaY, wheelDeltaY: -sign * ticks * 120 };
        expect(wheelMove(turn(safari), cam)).toEqual({ zoom: 1 - sign * .05 });
        expect(wheelMove(turn({ ...safari, metaKey: true }), cam)).toEqual({ pan: [0, deltaY] });
        expect(wheelMove(turn(safari), cam, true)).toEqual({ pan: [0, deltaY] });
        expect(wheelMove(turn({ ...safari, metaKey: true }), cam, true)).toEqual({ zoom: 1 - sign * .05 });
      }
    }
  });
  it('keeps smooth vertical Cmd zoom, horizontal scrolling and pinch separate', () => {
    const smooth = { deltaY: 3, wheelDeltaY: -9 };
    expect(wheelMove(turn(smooth), cam)).toEqual({ pan: [0, 3] });
    expect(wheelMove(turn({ deltaX: 1, deltaY: 40, wheelDeltaY: -120 }), cam)).toEqual({ pan: [1, 40] });
    expect(wheelMove(turn({ deltaY: 53, wheelDeltaY: -159 }), cam)).toEqual({ pan: [0, 53] });
    expect(wheelMove(turn({ ...smooth, metaKey: true }), cam, true)).toHaveProperty('zoom');
    expect(wheelMove(turn(smooth), cam, true)).toEqual({ pan: [0, 3] });
    expect(wheelMove(turn({ ...smooth, ctrlKey: true }), cam, true)).toEqual({ zoom: Math.exp(-3 * .004) });
    expect(wheelMove(turn({ deltaX: 40, deltaY: 0, metaKey: true }), cam, true)).toEqual({ pan: [40, 0] });
  });
  it('set to zoom with a key: scrolls by itself, zooms with Cmd or Ctrl alike, a pinch as ever, sideways with Shift', () => {
    expect(wheelMove(turn({}), cam, true)).toEqual({ pan: [0, 100] });
    const cmd = wheelMove(turn({ metaKey: true }), cam, true);
    expect(cmd).toHaveProperty('zoom');
    expect(wheelMove(turn({ ctrlKey: true }), cam, true)).toEqual(cmd);
    expect(wheelMove(turn({ ctrlKey: true, deltaY: 3.5 }), cam, true)).toEqual({ zoom: Math.exp(-3.5 * 0.004) });
    expect(wheelMove(turn({ shiftKey: true }), cam, true)).toEqual({ pan: [100, 0] });
  });
});
