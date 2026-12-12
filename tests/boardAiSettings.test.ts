import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { aiSettings } from '../server/ai/settings';

it('persists one assistant per local instance and keeps API keys out of public settings', () => {
  const directory = mkdtempSync(join(tmpdir(), 'plan-ai-settings-'));
  const env = { PLAN_AI_SETTINGS_DIR: directory };
  try {
    const normal = aiSettings(env, 5188);
    expect(normal.current()).toBeUndefined();
    expect(aiSettings({ ...env, PLAN_AI: 'cowork' }, 5191).current()?.info.id).toBe('cowork');
    normal.apply({ action: 'select', id: 'cowork' });
    expect(aiSettings(env, 5188).current()?.info.id).toBe('cowork');
    const input = { action: 'add', url: 'http://127.0.0.1:11434/v1/chat/completions', model: 'example', key: 'test-secret' };
    const saved = normal.apply(input);
    expect(saved.active).toMatch(/^custom-/);
    expect(JSON.stringify(saved)).not.toContain(input.key);
    const file = join(directory, '5188.json');
    expect(statSync(file).mode & 0o777).toBe(0o600);
    const before = readFileSync(file, 'utf8');
    expect(() => normal.apply({ ...input, url: 'http://external.invalid/test' })).toThrow();
    expect(() => normal.apply({ action: 'select', id: 'missing' })).toThrow();
    expect(readFileSync(file, 'utf8')).toBe(before);
    expect(aiSettings(env, 5188).current()?.info.id).toBe(saved.active);
    normal.apply({ action: 'remove', id: saved.active });
    expect(normal.current()).toBeUndefined();
    expect(readFileSync(file, 'utf8')).not.toContain(input.key);
    const cowork = aiSettings({ ...env, PLAN_AI: 'cowork' }, 5191);
    cowork.apply({ action: 'select', id: null });
    expect(aiSettings({ ...env, PLAN_AI: 'cowork' }, 5191).current()).toBeUndefined();
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

it('routes the star to the selected service and invalidates its previous session', async () => {
  const { createServer } = await import('node:http');
  const { assistantHandler } = await import('../server/ai/local');
  const directory = mkdtempSync(join(tmpdir(), 'plan-ai-routing-'));
  const handle = assistantHandler({ PLAN_AI_SETTINGS_DIR: directory });
  const prompts: unknown[] = [];
  const server = createServer(async (req, res) => {
    if (req.url === '/fake') {
      let body = '';
      for await (const chunk of req) body += chunk;
      prompts.push(JSON.parse(body).model);
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ message: 'ok', actions: [] }) } }] }));
    } else await handle(req, res, req.url!);
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const address = server.address();
    if (!address || typeof address === 'string') throw Error('Missing test port');
    const origin = 'http://127.0.0.1:' + address.port;
    const post = (path: string, body: unknown, secret = 'start', site = origin) => fetch(origin + path, {
      method: 'POST', headers: { origin: site, 'sec-fetch-site': 'same-origin', 'content-type': 'application/json', 'x-plan-session': secret },
      body: JSON.stringify(body),
    });
    const select = { action: 'select', id: 'cowork' };
    expect((await post('/settings', select, 'start', 'https://other.invalid')).status).toBe(403);
    expect((await post('/settings', select)).status).toBe(200);
    const old = await (await post('/session', {})).json();
    expect(old.id).toBe('cowork');
    await post('/settings', { action: 'add', url: origin + '/fake', model: 'test-model', key: '' });
    expect((await post('/ask', { prompt: 'hello' }, old.secret)).status).toBe(403);
    const session = await (await post('/session', {})).json();
    expect(session.id).toBe((await (await fetch(origin + '/config')).json()).id);
    expect((await (await post('/ask', { prompt: 'hello' }, session.secret)).json()).message).toBe('ok');
    expect(prompts).toEqual(['test-model']);
    await post('/settings', { action: 'select', id: null });
    expect(await (await fetch(origin + '/config')).json()).toBeNull();
    expect((await post('/session', {})).status).toBe(403);
  } finally {
    server.close();
    server.closeAllConnections();
    rmSync(directory, { recursive: true, force: true });
  }
});
