import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

it.each([
  [false, null, false],
  [true, null, true],
  [true, 'false', true],
  [false, 'true', true],
] as const)('desktop %s, saved %s → zoom with modifier %s', async (desktop, saved, expected) => {
  const win = { location: { origin: 'http://localhost:5188' }, planDesktop: desktop ? { personal: true, zoomWithKey: true } : undefined };
  vi.stubGlobal('window', Object.assign(win, { top: win }));
  vi.stubGlobal('localStorage', { getItem: (key: string) => key === 'planx-wheel-zoom-key' ? saved : null });
  const { zoomsWithKey, defaultZoomWithKey } = await import('../src/labs/wheelZoom');
  expect(defaultZoomWithKey).toBe(desktop);
  expect(zoomsWithKey()).toBe(expected);
});

it('keeps the manual zoom choice during navigation, defaults to Cmd in the next desktop window', async () => {
  const win = { location: { origin: 'http://localhost:5188' }, planDesktop: { personal: true, zoomWithKey: true } };
  vi.stubGlobal('window', Object.assign(win, { top: win }));
  const storage = new Map<string, string>();
  vi.stubGlobal('sessionStorage', { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, v: string) => storage.set(key, v) });
  const save = vi.fn();
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: save });
  const zoom = await import('../src/labs/wheelZoom');
  zoom.setZoomsWithKey(false);
  expect(zoom.zoomsWithKey()).toBe(false);
  expect(save).not.toHaveBeenCalled();
  vi.resetModules();
  expect((await import('../src/labs/wheelZoom')).zoomsWithKey()).toBe(false);
  storage.clear();
  vi.resetModules();
  expect((await import('../src/labs/wheelZoom')).zoomsWithKey()).toBe(true);
});
