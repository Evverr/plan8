import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Editor } from '../src/editor/editor';
import { interfaceText, setLocale } from '../src/i18n/english';
import { fitNewItem } from '../src/labs/fitNewItem';
import { SETTINGS_LABS } from '../src/labs/labs';
import type { Item } from '../src/model/types';

const small: Item = { type: 'rect', id: 'a', x: -250, y: 300, w: 100, h: 60, z: 1 };

function editor(items: Item[], z = 1) {
  return {
    canvas: { clientWidth: 1000, clientHeight: 600, getBoundingClientRect: () => ({ left: 0, top: 0 }) },
    board: { get: (id: string) => items.find(i => i.id === id) },
    cam: { x: 10, y: 20, z }, minZoom: () => 0.08, camChanged: vi.fn(),
  } as unknown as Editor;
}

describe('fitting a newly placed object', () => {
  beforeEach(() => {
    vi.stubGlobal('document', { documentElement: {}, querySelectorAll: () => [] });
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('keeps the camera for items that fit, even on the edge, and for locked zoom', async () => {
    const exact = { ...small, w: 500, h: 300 };
    const ed = editor([exact], 2);
    fitNewItem(ed, exact);
    await Promise.resolve();
    ed.zoomLocked = true;
    exact.h++;
    fitNewItem(ed, exact);
    await Promise.resolve();
    expect(ed.camChanged).not.toHaveBeenCalled();
  });

  it('fits the width at high zoom without the zoom cap used when opening a board', async () => {
    const wide = { ...small, w: 450 };
    const ed = editor([wide], 3);
    fitNewItem(ed, wide);
    await Promise.resolve();
    expect(ed.cam).toEqual({ z: 2, x: 550, y: -360 });
  });

  it('includes a title created after its owner and zooms only once', async () => {
    const main = { ...small, h: 560 };
    const title = { ...small, id: 'title', hd: true, tie: main.id, y: 212 };
    const ed = editor([main, title]);
    fitNewItem(ed, main);
    fitNewItem(ed, title);
    await Promise.resolve();
    expect(ed.camChanged).toHaveBeenCalledTimes(1);
    expect(ed.cam.y + title.y * ed.cam.z).toBeCloseTo(30);
    expect(ed.cam.y + (main.y + main.h) * ed.cam.z).toBeCloseTo(570);
  });

  it('uses the rails, ignoring a floating toolbar left over from the previous selection', async () => {
    const bar = (top: number, panel = false) => ({
      panel, classList: { contains: () => false },
      getBoundingClientRect: () => ({ width: 250, height: 40, top, bottom: top + 40 }),
    });
    const bars = [bar(0), bar(560), bar(345, true)];
    vi.stubGlobal('document', { querySelectorAll: (s: string) =>
      s === '.tools' ? [] : bars.filter(b => !b.panel || !s.includes(':not(.panel)')) });
    const tall = { ...small, h: 540 };
    const ed = editor([tall]);
    fitNewItem(ed, tall);
    await Promise.resolve();
    expect(ed.cam.z).toBeCloseTo(520 * 0.9 / 540);
    expect(ed.cam.y + (tall.y + tall.h / 2) * ed.cam.z).toBeCloseTo(300);
  });

  it('leaves batches of small items and drawing strokes alone', async () => {
    const items = [small, { ...small, id: 'b', x: 1100 }, { ...small, id: 'c', type: 'ink' as const, w: 1400 }];
    const ed = editor(items);
    items.forEach(item => fitNewItem(ed, item));
    await Promise.resolve();
    expect(ed.camChanged).not.toHaveBeenCalled();
  });

  it('offers the setting in both languages', () => {
    const setting = SETTINGS_LABS.find(l => l.id === 'fitNewItem')!;
    expect(setting.label).toBe('Новый объект целиком');
    try {
      setLocale('en');
      expect(interfaceText(setting.label)).toBe('Fit new objects');
      expect(interfaceText(setting.hint)).toContain('zoom is unlocked');
    } finally { setLocale('ru'); }
  });
});
