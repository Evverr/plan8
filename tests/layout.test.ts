import { describe, expect, it } from 'vitest';
import { horizontalPanelRoom, panelRoomBeforeNext } from '../src/layout';

describe('horizontal panel overflow', () => {
  it('stays inside the free space between already visible panels', () => {
    const pop = { left: 850, top: 80, width: 140, height: 52 };
    const rightRail = { left: 900, top: 0, width: 100, height: 500 };
    expect(horizontalPanelRoom(pop, [rightRail], 1000)).toEqual({ left: 748, maxWidth: 876 });
  });

  it('ignores panels that do not cross the overflow row', () => {
    const pop = { left: 850, top: 80, width: 140, height: 52 };
    const panelBelow = { left: 900, top: 200, width: 100, height: 100 };
    expect(horizontalPanelRoom(pop, [panelBelow], 1000)).toEqual({ left: 848, maxWidth: 976 });
  });

  it('uses a neighbouring free segment instead of squeezing into a gap narrower than one control', () => {
    const pop = { left: 410, top: 80, width: 120, height: 52 };
    const panels = [
      { left: 300, top: 0, width: 150, height: 500 },
      { left: 490, top: 0, width: 150, height: 500 },
    ];
    expect(horizontalPanelRoom(pop, panels, 1000)).toEqual({ left: 652, maxWidth: 336 });
  });
});

describe('neighbouring panel room', () => {
  it('shortens a vertical panel before the next panel in the same column', () => {
    const panel = { left: 1126, top: 80, width: 62, height: 360 };
    const below = { left: 1126, top: 330, width: 62, height: 180 };
    expect(panelRoomBeforeNext(panel, [below], 700, 'y')).toBe(238);
  });

  it('shortens a horizontal panel before the next panel in the same row', () => {
    const panel = { left: 120, top: 12, width: 520, height: 52 };
    const beside = { left: 540, top: 12, width: 300, height: 52 };
    expect(panelRoomBeforeNext(panel, [beside], 1000, 'x')).toBe(408);
  });

  it('shortens a vertical panel before a crossing horizontal panel', () => {
    const rail = { left: 1126, top: 80, width: 62, height: 560 };
    const bottomBar = { left: 820, top: 590, width: 368, height: 52 };
    expect(panelRoomBeforeNext(rail, [bottomBar], 700, 'y')).toBe(498);
  });

  it('shortens a horizontal panel before a crossing vertical panel', () => {
    const bar = { left: 120, top: 12, width: 900, height: 52 };
    const rightRail = { left: 926, top: 12, width: 62, height: 420 };
    expect(panelRoomBeforeNext(bar, [rightRail], 1000, 'x')).toBe(794);
  });

  it('ignores a panel on the opposite edge', () => {
    const panel = { left: 12, top: 100, width: 62, height: 300 };
    const opposite = { left: 926, top: 260, width: 62, height: 300 };
    expect(panelRoomBeforeNext(panel, [opposite], 700, 'y')).toBe(588);
  });
});
