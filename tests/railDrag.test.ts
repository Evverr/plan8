import { describe, expect, it } from 'vitest';
import { railDropTarget, railHasArea, type RailDropZone } from '../src/ui/panels/railDrag';

const rect = (left: number, top: number, right: number, bottom: number) => ({ left, top, right, bottom });
const zones: RailDropZone[] = [
  {
    side: 'left',
    rect: rect(0, 80, 72, 480),
    items: [
      { id: 'select', rect: rect(20, 110, 52, 142) },
      { id: 'text', rect: rect(20, 180, 52, 212) },
    ],
  },
  {
    side: 'right',
    rect: rect(928, 80, 1000, 480),
    items: [
      { id: 'search', rect: rect(948, 140, 980, 172) },
      { id: 'layers', rect: rect(948, 220, 980, 252) },
    ],
  },
];

describe('cross-rail drop target', () => {
  it('chooses the item after the insertion line in the right rail', () => {
    expect(railDropTarget({ x: 980, y: 220 }, zones)).toEqual({ side: 'right', beforeId: 'layers' });
  });

  it('appends after the last item near the bottom of a rail', () => {
    expect(railDropTarget({ x: 999, y: 470 }, zones)).toEqual({ side: 'right', beforeId: null });
  });

  it('supports moving back to the left rail', () => {
    expect(railDropTarget({ x: 1, y: 120 }, zones)).toEqual({ side: 'left', beforeId: 'select' });
  });

  it('does not invent a hidden right rail target', () => {
    expect(railDropTarget({ x: 980, y: 220 }, zones.filter((zone) => zone.side === 'left'))).toBeNull();
  });

  it('returns null outside every visible rail', () => {
    expect(railDropTarget({ x: 500, y: 300 }, zones)).toBeNull();
  });

  it('accepts the measured area of a fixed-position rail', () => {
    expect(railHasArea(rect(0, 80, 72, 480))).toBe(true);
    expect(railHasArea(rect(0, 80, 0, 480))).toBe(false);
  });
});
