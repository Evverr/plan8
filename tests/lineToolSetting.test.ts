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

describe('restored line tool setting', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubGlobal('localStorage', new MemoryStorage());
  });

  afterEach(() => vi.unstubAllGlobals());

  it('turns the restored setting on once for people whose saved list forced it off', async () => {
    localStorage.setItem('planx-labs', JSON.stringify(['lineTool', 'multi']));

    const labs = await import('../src/labs/labs');

    expect(labs.SETTINGS_LABS.some((lab) => lab.id === 'lineTool')).toBe(true);
    expect(labs.labOn('lineTool')).toBe(true);
    expect(JSON.parse(localStorage.getItem('planx-labs')!)).toEqual(['multi', 'quietPanel']);
    expect(localStorage.getItem('planx-line-tool-restored-v1')).toBe('1');
  });

  it('respects a later explicit switch-off after the one-time restoration', async () => {
    localStorage.setItem('planx-labs', JSON.stringify(['lineTool']));
    localStorage.setItem('planx-line-tool-restored-v1', '1');

    const labs = await import('../src/labs/labs');

    expect(labs.SETTINGS_LABS.some((lab) => lab.id === 'lineTool')).toBe(true);
    expect(labs.labOn('lineTool')).toBe(false);
  });
});
