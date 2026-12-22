import type { PanelPresetViewState } from './presets';

export interface PresetMenuRow {
  id: string;
  label: string;
  active: boolean;
  deletable: boolean;
  apply(): void;
  remove?: (anchor: DOMRect) => void;
}

export function presetMenuRows(state: PanelPresetViewState, apply: (id: string) => void, remove: (id: string, anchor: DOMRect) => void): PresetMenuRow[] {
  return state.presets.map((preset) => ({
    id: preset.id,
    label: preset.name,
    active: (preset.builtin ? state.activeId : state.lastId) === preset.id,
    deletable: !preset.builtin,
    apply: () => apply(preset.id),
    remove: preset.builtin ? undefined : anchor => remove(preset.id, anchor),
  }));
}
