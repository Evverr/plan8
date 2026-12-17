import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetModules();
});

function setup(enabled = true, hostname = 'portal.example.org') {
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  vi.stubGlobal('location', { hostname });
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('document', { querySelector: () => enabled ? {} : null });
  return fetch;
}

it.each([[false, 'localhost'], [true, 'plan.onrender.com']] as const)(
  'does not fetch portal data for marker=%s on %s', async (marker, host) => {
    const fetch = setup(marker, host);
    const source = await import('../src/labs/profileSource');
    expect(source.externalProfile).toBe(false);
    source.subscribeProfile(() => {})();
    source.refreshProfile();
    expect(fetch).not.toHaveBeenCalled();
  },
);

it('accepts only local portraits and strips unrelated fields', async () => {
  const { parseProfile, portraitPath } = await import('../src/labs/profileSource');
  for (const src of ['//example.org/avatar?id=2', '/avatar?id=2&id=1', '/avatar?id=2#x',
    '/avatar?id=1&v=x', '/avatar?id=3&token=xyz', '/avatar?id=1', 'data:image/png,xx'])
    expect(portraitPath(src, '2')).toBeUndefined();
  expect(parseProfile({ id: 1 })).toBeNull();
  expect(parseProfile({ id: '2', name: ' Test ', session: 'private', photo: '/avatar?id=2&v=4' }))
    .toEqual({ name: 'Test', photo: '/avatar?id=2&v=4', role: '', phone: '', email: '', zone: '', pending: false });
});

it('shares a single request, updates late photos, forgets contacts on logout and stops polling', async () => {
  vi.useFakeTimers();
  const fetch = setup();
  const source = await import('../src/labs/profileSource');
  fetch.mockResolvedValueOnce(Response.json({ id: '2', name: 'Ada', pending: true, photo: null }))
    .mockResolvedValueOnce(Response.json({ id: '2', name: 'Ada', email: 'ada@example.org', photo: '/avatar?id=2' }))
    .mockResolvedValueOnce(new Response(null, { status: 401 }))
    .mockResolvedValueOnce(Response.json({ id: '3', name: 'Bob' }));
  const stop = source.subscribeProfile(() => {});
  const close = source.subscribeProfile(() => {});
  await vi.advanceTimersByTimeAsync(0);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(source.profileSnapshot().card?.pending).toBe(true);
  close();
  await vi.advanceTimersByTimeAsync(1000);
  expect(source.profileSnapshot().card?.photo).toBe('/avatar?id=2');
  window.dispatchEvent(new Event('focus'));
  await vi.advanceTimersByTimeAsync(0);
  expect(source.profileSnapshot()).toEqual({ status: 'signed-out', card: null });
  source.refreshProfile();
  await vi.advanceTimersByTimeAsync(0);
  expect(source.profileSnapshot().card).toMatchObject({ name: 'Bob', email: '', photo: undefined });
  stop();
  expect(source.profileSnapshot().card).toBeNull();
  expect(vi.getTimerCount()).toBe(0);
});

it('ignores a late reply after a change of account', async () => {
  vi.useFakeTimers();
  const fetch = setup();
  const source = await import('../src/labs/profileSource');
  let finish!: (r: Response) => void;
  fetch.mockReturnValueOnce(new Promise<Response>(resolve => { finish = resolve; }))
    .mockResolvedValueOnce(Response.json({ id: '4', name: 'New' }));
  const stop = source.subscribeProfile(() => {});
  source.refreshProfile();
  finish(Response.json({ id: '2', name: 'Old' }));
  await vi.advanceTimersByTimeAsync(0);
  expect(source.profileSnapshot().card?.name).toBe('New');
  window.dispatchEvent(new Event('pagehide'));
  expect(source.profileSnapshot().card).toBeNull();
  stop();
});
