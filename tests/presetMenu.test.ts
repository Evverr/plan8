import { describe, expect, it, vi } from 'vitest';
import { presetMenuRows } from '../src/ui/panels/presetMenu';
import { ADVANCED_PRESET, BASIC_PRESET } from '../src/ui/panels/presetModel';
import type { PanelPresetViewState } from '../src/ui/panels/presets';

describe('preset menu rows', () => {
  it('keeps built-ins first and exposes delete only for user presets', () => {
    const state: PanelPresetViewState = {
      activeId: 'user-1',
      presets: [
        { ...ADVANCED_PRESET, builtin: true },
        { ...BASIC_PRESET, builtin: true },
        { id: 'user-1', name: 'Мой', snapshot: ADVANCED_PRESET.snapshot, builtin: false },
      ],
    };
    const apply = vi.fn(), remove = vi.fn();

    const rows = presetMenuRows(state, apply, remove);

    expect(rows.map((row) => row.label)).toEqual(['Продвинутый', 'Базовый', 'Мой']);
    expect(rows.map((row) => row.deletable)).toEqual([false, false, true]);
    expect(rows.map((row) => row.active)).toEqual([false, false, true]);
    rows[2].apply();
    rows[2].remove?.();
    expect(apply).toHaveBeenCalledWith('user-1');
    expect(remove).toHaveBeenCalledWith('user-1');
  });
});
