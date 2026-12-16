import { describe, expect, it } from 'vitest';
import { minZoomFor, wheelMove } from '../src/editor/camera';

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
  it('switches Safari wheel ticks between plain zoom and Cmd zoom', () => {
    for (const sign of [-1, 1]) {
      for (const ticks of [1, 2]) {
        const deltaY = sign * ticks * 40;
        const safari = { deltaY, wheelDeltaY: -sign * ticks * 120 };
        expect(wheelMove(turn(safari), cam)).toEqual({ zoom: 1 - sign * .03 });
        expect(wheelMove(turn({ ...safari, metaKey: true }), cam)).toEqual({ pan: [0, deltaY] });
        expect(wheelMove(turn(safari), cam, true)).toEqual({ pan: [0, deltaY] });
        expect(wheelMove(turn({ ...safari, metaKey: true }), cam, true)).toEqual({ zoom: 1 - sign * .03 });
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
