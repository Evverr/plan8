import { describe, expect, it } from 'vitest';
import { FULL_RESET_KEY, runPendingFullReset, type ResetStorage } from '../src/shelf/fullReset';

class MemoryStorage implements ResetStorage {
  private values = new Map<string, string>();

  get length(): number { return this.values.size; }
  key(index: number): string | null { return [...this.values.keys()][index] ?? null; }
  getItem(key: string): string | null { return this.values.get(key) ?? null; }
  setItem(key: string, value: string): void { this.values.set(key, value); }
  removeItem(key: string): void { this.values.delete(key); }
}

describe('full reset', () => {
  it('returns PlanX to an empty first-launch shelf and removes every known board copy', async () => {
    const storage = new MemoryStorage(), session = new MemoryStorage(), deleted: string[] = [];
    storage.setItem('planx-theme', 'dark');
    storage.setItem('planx-profile', '{"job":"designer"}');
    storage.setItem('planx-boards', JSON.stringify([{ id: 'a' }, { id: 'b' }]));
    storage.setItem('planx-copy:a', '{"items":[]}');
    storage.setItem('another-app', 'keep me');
    session.setItem(FULL_RESET_KEY, '1');
    session.setItem('planx-temporary-setting', 'on');

    const reset = await runPendingFullReset({
      storage,
      session,
      listDatabases: async () => ['planx-a', 'planx-orphan', 'another-database'],
      deleteDatabase: async (name) => { deleted.push(name); },
    });

    expect(reset).toBe(true);
    expect(storage.getItem('planx-theme')).toBeNull();
    expect(storage.getItem('planx-profile')).toBeNull();
    expect(storage.getItem('planx-copy:a')).toBeNull();
    expect(storage.getItem('another-app')).toBe('keep me');
    expect(JSON.parse(storage.getItem('planx-boards') ?? 'null')).toEqual([]);
    expect(JSON.parse(storage.getItem('planx-deleted-boards') ?? 'null')).toEqual(['a', 'b', 'orphan']);
    expect(deleted.sort()).toEqual(['planx-a', 'planx-b', 'planx-orphan']);
    expect(session.getItem(FULL_RESET_KEY)).toBeNull();
    expect(session.getItem('planx-temporary-setting')).toBeNull();
  });
});
