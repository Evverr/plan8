import { describe, expect, it, vi } from 'vitest';
import { presetMenuRows } from '../src/ui/panels/presetMenu';
import { ADVANCED_PRESET, BASIC_PRESET } from '../src/ui/panels/presetModel';
import type { PanelPresetViewState } from '../src/ui/panels/presets';

describe('preset menu rows', () => {
  it('removes the check from an edited built-in while remembering its id', () => {
    const state = { activeId: null, lastId: BASIC_PRESET.id, presets: [{ ...BASIC_PRESET, builtin: true }] };
    expect(presetMenuRows(state, vi.fn(), vi.fn())[0].active).toBe(false);
    expect(presetMenuRows({ ...state, activeId: BASIC_PRESET.id }, vi.fn(), vi.fn())[0].active).toBe(true);
  });
  it('keeps built-ins first and exposes delete only for user presets', () => {
    const state: PanelPresetViewState = {
      activeId: null,
      lastId: 'user-1',
      presets: [
        { ...BASIC_PRESET, builtin: true },
        { ...ADVANCED_PRESET, builtin: true },
        { id: 'user-1', name: 'Мой', snapshot: ADVANCED_PRESET.snapshot, builtin: false },
      ],
    };
    const apply = vi.fn(), remove = vi.fn();

    const rows = presetMenuRows(state, apply, remove);

    expect(rows.map((row) => row.label)).toEqual(['Базовый', 'Компактный', 'Мой']);
    expect(rows.map((row) => row.deletable)).toEqual([false, false, true]);
    expect(rows.map((row) => row.active)).toEqual([false, false, true]);
    rows[2].apply();
    const anchor = { left: 300, bottom: 200 } as DOMRect;
    rows[2].remove?.(anchor);
    expect(apply).toHaveBeenCalledWith('user-1');
    expect(remove).toHaveBeenCalledWith('user-1', anchor);
  });
});
