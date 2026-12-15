import { describe, expect, it } from 'vitest';
import { railPopupPlacement, type RailAnchor } from '../src/ui/panels/railPopup';

const anchor = (rail: RailAnchor['rail']): RailAnchor => ({
  rail,
  button: { left: rail.left + 16, right: rail.right - 16, top: 180, bottom: 210, width: 30, height: 30 },
});

describe('rail popup placement', () => {
  it('keeps the standard gap on the board side of a left rail', () => {
    expect(railPopupPlacement(anchor({ left: 12, right: 74, top: 80, bottom: 500, width: 62, height: 420 }), 1200)).toEqual({
      side: 'left',
      left: 86,
      right: 'auto',
    });
  });

  it('keeps a saved right offset while the viewport is resized', () => {
    const old = anchor({ left: 1144, right: 1188, top: 80, bottom: 500, width: 44, height: 420 });
    expect(railPopupPlacement({ ...old, viewportWidth: 1200 }, 320)).toEqual({ side: 'right', left: 'auto', right: 68 });
  });

  it('keeps the standard gap on the board side of a right rail', () => {
    expect(railPopupPlacement(anchor({ left: 1126, right: 1188, top: 80, bottom: 500, width: 62, height: 420 }), 1200)).toEqual({
      side: 'right',
      left: 'auto',
      right: 86,
    });
  });
});
