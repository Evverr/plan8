import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { once } from 'node:events';
import { pathToFileURL } from 'node:url';
import { expect, it, vi } from 'vitest';
import { applyAddonHead, loadAddons, prepareAddons, serveRoute, type PlanAddons } from '../server/addons';
import { addonAssistant, type AddonProvider } from '../server/ai/addon';
import { propose } from '../server/ai/custom';
import { AssistantLimitError } from '../server/ai/protocol';

const origin = 'https://app.example.org';
const router: AddonProvider = {
  label: 'Portal',
  origin,
  authorize: () => null,
  propose: async () => ({ message: 'ok', actions: [] }),
};

it('does not require an installation or resolve a module unless enabled', async () => {
  const env: NodeJS.ProcessEnv = { PLAN_AI: 'router', BITRIX_API_KEY: 'test' };
  expect(await loadAddons('unused', env)).toEqual({ routes: new Map(), profile: false });
  expect(env.PLAN_AI_DAILY_LIMIT).toBeUndefined();
  expect(prepareAddons({ providers: { router } }, 'off').ai).toBeUndefined();
  expect(prepareAddons({ providers: { router } }, 'router').ai).toEqual({ id: 'router', provider: router });
  expect(() => prepareAddons({}, 'router')).toThrow(/Unknown/);
});

it.each([
  ['router', 'test', undefined, '400'],
  ['router', 'test', '  ', '400'],
  ['router', 'test', '1', '1'],
  ['router', 'test', '0', '0'],
  ['router', undefined, undefined, undefined],
  ['cowork', 'test', undefined, undefined],
])('sets the Bitrix daily limit before importing the provider (%s, %s, %s)', async (mode, key, limit, expected) => {
  const env = { PLAN_ADDONS: '1', PLAN_AI: mode, BITRIX_API_KEY: key, PLAN_AI_DAILY_LIMIT: limit };
  const entry = pathToFileURL('unused/plan-addons/index.ts').href;
  const onImport = vi.fn(() => env.PLAN_AI_DAILY_LIMIT);
  vi.doMock(entry, () => {
    onImport();
    return { default: { providers: { router } } };
  });
  try {
    await loadAddons('unused', env);
    expect(onImport).toHaveReturnedWith(expected);
  } finally {
    vi.doUnmock(entry);
  }
});

it('only enables external profiles by explicit opt-in with both routes', () => {
  const routes = { '/whoami': () => {}, '/avatar': () => {} };
  expect(prepareAddons({ routes }).profile).toBe(false);
  expect(prepareAddons({ routes, profile: true }).profile).toBe(true);
  expect(() => prepareAddons({ profile: true, routes: { '/whoami': routes['/whoami'] } })).toThrow(/avatar/);
  expect(() => prepareAddons({ profile: true, routes: { '/avatar': routes['/avatar'] } })).toThrow(/whoami/);
});

it('prevents add-ons from replacing built-in routes and providers', () => {
  for (const path of ['/', '/health', '/mcp/test', '/ws/id', '/history/id', '/__plan_access/info',
    '/__plan_ai/ask', '/index.html', '/assets/main.js', '/a/../health', '/tasks?all']) {
    expect(() => prepareAddons({ routes: { [path]: () => {} } })).toThrow();
  }
  for (const id of ['cowork', 'codex', 'custom', 'off', 'custom-abc', '1']) {
    expect(() => prepareAddons({ providers: { [id]: router } })).toThrow();
  }
});

it('accepts local icon paths and rejects foreign or unsafe markup', () => {
  expect(prepareAddons({ favicon: '/_gw/icon' }).favicon).toBe('/_gw/icon');
  for (const favicon of ['//other.host/icon', '/"><script>', 'data:image/png', '/a/../b', '/x\\y'])
    expect(() => prepareAddons({ favicon })).toThrow();
});

it('uses the Plan favicon unless a platform supplies its own icon', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const icons = (text: string) => [...text.matchAll(/<link rel="icon" href="([^"]+)"/g)].map(m => m[1]);
  const planIcon = '/favicon.png?v=2';
  expect(icons(html)).toEqual([planIcon]);
  expect(icons(applyAddonHead(html, { profile: true }))).toEqual([planIcon]);
  const favicon = '/_gw/icon';
  const branded = applyAddonHead(html, { favicon, profile: true });
  expect(icons(branded)).toEqual([favicon]);
  expect(branded).toContain('<meta name="plan-profile" content="external">');
  expect(icons(applyAddonHead('<head></head>', { favicon }))).toEqual([favicon]);
});

it('requires a trusted origin and an authorization function for a selected provider', () => {
  expect(() => prepareAddons({ providers: { router: { ...router, authorize: undefined } as unknown as AddonProvider } })).toThrow();
  for (const bad of ['http://app.example.org', origin + '/login', 'https://user@app.example.org'])
    expect(() => addonAssistant({ id: 'router', provider: { ...router, origin: bad } })).toThrow();
});

async function withServer(addons: PlanAddons, test: (base: string) => Promise<void>) {
  const { routes, ai } = prepareAddons(addons, addons.providers ? 'router' : undefined);
  const handle = ai && addonAssistant(ai);
  const server = createServer((req, res) => {
    const url = new URL(req.url!, origin);
    const route = routes.get(url.pathname);
    if (route) void serveRoute(route, req, res, url);
    else if (handle) void handle(req, res, url.pathname);
    else { res.writeHead(404); res.end(); }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const addr = server.address();
    if (!addr || typeof addr === 'string') throw Error('Missing test port');
    await test('http://127.0.0.1:' + addr.port);
  } finally {
    server.close();
    server.closeAllConnections();
  }
}

it('dispatches exact paths and keeps route errors private', async () => {
  await withServer({ routes: {
    '/whoami': async (req, res, url) => { res.end(req.method + ' ' + url.searchParams.get('name')); },
    '/tasks': async () => { throw Error('private'); },
  } }, async base => {
    const r = await fetch(base + '/whoami?name=demo');
    expect(r.headers.get('cache-control')).toBe('no-store');
    expect(await r.text()).toBe('GET demo');
    expect((await fetch(base + '/whoami2')).status).toBe(404);
    const error = await fetch(base + '/tasks');
    expect(error.status).toBe(500);
    expect(await error.text()).not.toContain('private');
  });
});

it('rechecks identity and board, isolates local settings, and returns only public fields', async () => {
  let user: string | null = null;
  const propose = vi.fn(async () => ({ message: 'ok', actions: [], summary: 'Project goal', extra: 'private' }));
  const selected = { ...router, key: 'private', propose, authorize: async () => user };
  await withServer({ providers: { router: selected } }, async base => {
    const headers = { origin, 'sec-fetch-site': 'same-origin', 'x-plan-board': 'board1', 'content-type': 'application/json' };
    const config = () => fetch(base + '/config', { headers }).then(r => r.json());
    const post = (path: string, secret: string, other = {}) => fetch(base + path, {
      method: 'POST', headers: { ...headers, 'x-plan-session': secret, ...other },
      body: JSON.stringify({ prompt: 'hello' }),
    });
    expect(await config()).toBeNull();
    expect((await post('/session', 'start')).status).toBe(403);
    user = 'person-a';
    expect(await config()).toEqual({ id: 'router', label: 'Portal' });
    expect((await post('/settings', 'start')).status).toBe(403);
    expect((await post('/session', 'start', { origin: 'https://other.invalid' })).status).toBe(403);
    expect((await post('/session', 'start', { 'sec-fetch-site': 'cross-site' })).status).toBe(403);
    const { id, secret } = await (await post('/session', 'start')).json();
    expect(id).toBe('router');
    expect((await post('/ask', 'start')).status).toBe(403);
    expect((await post('/ask', secret, { 'x-plan-board': 'board2' })).status).toBe(403);
    user = 'person-b';
    expect((await post('/ask', secret)).status).toBe(403);
    user = null;
    expect((await post('/ask', secret)).status).toBe(403);
    expect(propose).not.toHaveBeenCalled();
    user = 'person-a';
    expect(await (await post('/ask', secret)).json()).toEqual({ message: 'ok', actions: [], summary: 'Project goal' });
    expect(propose).toHaveBeenCalledWith({ prompt: 'hello' }, expect.any(AbortSignal), { userId: user, boardId: 'board1' });
    propose.mockRejectedValueOnce(new AssistantLimitError('Daily limit reached.'));
    const limit = await post('/ask', secret);
    expect(limit.status).toBe(429);
    expect(await limit.json()).toEqual({ error: 'Daily limit reached.' });
    propose.mockRejectedValueOnce(new Error('private'));
    const error = await post('/ask', secret);
    expect(error.status).toBe(502);
    expect(await error.text()).not.toContain('private');
  });
});

it('supports X-Api-Key instead of Bearer with the same reply parser', async () => {
  const content = JSON.stringify({ message: 'ok', actions: [] });
  const send = vi.fn(async (_url: URL, _init: RequestInit) => Response.json({ choices: [{ message: { content } }] }));
  vi.stubGlobal('fetch', send);
  try {
    const result = await propose({ url: new URL(origin), key: 'fixture', model: 'test', auth: 'x-api-key' },
      { prompt: 'hello' }, new AbortController().signal);
    expect(result.message).toBe('ok');
    expect(send.mock.calls[0][1].headers).toEqual({ 'X-Api-Key': 'fixture', 'Content-Type': 'application/json' });
    expect(send.mock.calls[0][1].redirect).toBe('error');
  } finally { vi.unstubAllGlobals(); }
});
