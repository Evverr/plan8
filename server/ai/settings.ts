import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { provider } from './provider';

type Connection = { url: string; model: string; key?: string };
type Preferences = { selected: string | null; connections: Connection[] };
type Engine = NonNullable<ReturnType<typeof provider>>;
export class SettingsError extends Error {}

export function aiSettings(env: NodeJS.ProcessEnv, port: number) {
  const file = join(env.PLAN_AI_SETTINGS_DIR || join(homedir(), '.planx', 'ai'), port + '.json');
  const initial = provider(env);
  const defaults: Preferences = { selected: initial?.info.id ?? null, connections: [] };
  let preferences: Preferences = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : defaults;

  function custom(c: Connection) {
    return provider({ PLAN_AI: 'custom', PLAN_AI_URL: c.url, PLAN_AI_MODEL: c.model, PLAN_AI_KEY: c.key });
  }
  function engines(p: Preferences) {
    const list = new Map<string, Engine>();
    for (const engine of [provider({ PLAN_AI: 'cowork' }), provider({ PLAN_AI: 'codex' }), initial, ...p.connections.map(custom)]) {
      if (engine) list.set(engine.info.id, engine);
    }
    return list;
  }
  function state() {
    const list = engines(preferences);
    return { active: preferences.selected && list.has(preferences.selected) ? preferences.selected : null,
      providers: [...list.values()].map(e => ({ ...e.info, removable: preferences.connections.some(c => custom(c)?.info.id === e.info.id) && e.info.id !== initial?.info.id })) };
  }
  function apply(input: Record<string, unknown>) {
    const next = { ...preferences, connections: [...preferences.connections] };
    if (input.action === 'select') {
      if (input.id !== null && (typeof input.id !== 'string' || !engines(next).has(input.id))) throw new SettingsError('Выберите помощника из списка.');
      next.selected = input.id;
    } else if (input.action === 'add') {
      if (typeof input.url !== 'string' || typeof input.model !== 'string' || typeof input.key !== 'string') throw new SettingsError('Проверьте адрес API и название модели.');
      const c = { url: input.url.trim(), model: input.model.trim(), key: input.key.trim() };
      const e = custom(c);
      if (!e || new URL(c.url).search || c.model.length > 200) throw new SettingsError('Укажите HTTPS-адрес API или локальный HTTP-адрес и название модели.');
      if (engines(next).has(e.info.id)) throw new SettingsError('Эта модель уже есть в списке.');
      next.connections.push(c);
      next.selected = e.info.id;
    } else if (input.action === 'remove' && state().providers.some(e => e.id === input.id && e.removable)) {
      next.connections = next.connections.filter(c => custom(c)?.info.id !== input.id);
      if (next.selected === input.id) next.selected = null;
    } else throw new SettingsError('Неизвестное действие.');
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
    const temp = file + '.' + randomUUID();
    try {
      writeFileSync(temp, JSON.stringify(next), { mode: 0o600, flag: 'wx' });
      renameSync(temp, file);
    } finally { rmSync(temp, { force: true }); }
    preferences = next;
    return state();
  }
  return { state, apply, current: () => engines(preferences).get(preferences.selected ?? '') };
}
