import type { PanelPresetViewState } from './presets';

export interface PresetMenuRow {
  id: string;
  label: string;
  active: boolean;
  deletable: boolean;
  apply(): void;
  remove?: () => void;
}

export function presetMenuRows(state: PanelPresetViewState, apply: (id: string) => void, remove: (id: string) => void): PresetMenuRow[] {
  return state.presets.map((preset) => ({
    id: preset.id,
    label: preset.name,
    active: state.activeId === preset.id,
    deletable: !preset.builtin,
    apply: () => apply(preset.id),
    remove: preset.builtin ? undefined : () => remove(preset.id),
  }));
}
