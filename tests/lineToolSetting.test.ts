import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

class MemoryStorage implements Storage {
  private values = new Map<string, string>();
  get length(): number { return this.values.size; }
  clear(): void { this.values.clear(); }
  getItem(key: string): string | null { return this.values.get(key) ?? null; }
  key(index: number): string | null { return [...this.values.keys()][index] ?? null; }
  removeItem(key: string): void { this.values.delete(key); }
  setItem(key: string, value: string): void { this.values.set(key, value); }
}

describe('built-in line dragging', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubGlobal('localStorage', new MemoryStorage());
  });

  afterEach(() => vi.unstubAllGlobals());

  it.each([false, true])('ignores a saved switch-off with the old migration marker present: %s', async (migrated) => {
    if (migrated) localStorage.setItem('planx-line-tool-restored-v1', '1');
    localStorage.setItem('planx-labs', JSON.stringify(['lineTool', 'multi']));

    const labs = await import('../src/labs/labs');

    expect(labs.SETTINGS_LABS.some((lab) => lab.id === 'lineTool')).toBe(false);
    expect(labs.labOn('lineTool')).toBe(true);
    expect(JSON.parse(localStorage.getItem('planx-labs')!)).toEqual(['multi', 'quietPanel', 'headerMore']);
  });
});
