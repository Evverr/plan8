import { useSyncExternalStore } from 'react';
import { panelRuntime, type PanelRuntime } from './panelState';
import {
  ADVANCED_PRESET,
  BASIC_PRESET,
  overwritePreset,
  parsePanelPresetFile,
  removePreset,
  requestPresetSave,
  type BuiltinPanelPreset,
  type PanelPresetFile,
  type PanelSnapshot,
  type UserPanelPreset,
} from './presetModel';

export const PANEL_PRESETS_KEY = 'planx-panel-presets-v1';

export interface PresetStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export type PanelPresetView = (BuiltinPanelPreset | UserPanelPreset) & { builtin: boolean };
export interface PanelPresetViewState {
  activeId: string | null;
  presets: PanelPresetView[];
}

export type SaveControllerResult =
  | { kind: 'saved'; id: string }
  | { kind: 'overwrite-required'; id: string }
  | { kind: 'empty' | 'reserved' | 'too-long' };

export interface PanelPresetController {
  state(): PanelPresetViewState;
  subscribe(listener: () => void): () => void;
  requestSave(name: string): SaveControllerResult;
  overwrite(id: string): void;
  apply(id: string): void;
  delete(id: string): void;
  resetToAdvanced(): void;
  markDirty(): void;
}

export interface PanelPresetControllerDeps {
  runtime: PanelRuntime;
  storage: PresetStorage;
  createId: () => string;
}

// First launch compares layout only. Built-ins have no saved switch overrides.
const sameLayout = (a: PanelSnapshot, b: PanelSnapshot): boolean =>
  JSON.stringify({ ...a, settings: undefined }) === JSON.stringify({ ...b, settings: undefined });

export function createPanelPresetController({ runtime, storage, createId }: PanelPresetControllerDeps): PanelPresetController {
  let raw: string | null = null;
  try { raw = storage.getItem(PANEL_PRESETS_KEY); } catch { raw = null; }
  let parsed: unknown = null;
  if (raw !== null) {
    try { parsed = JSON.parse(raw); } catch { parsed = null; }
  }
  let file: PanelPresetFile = parsePanelPresetFile(parsed);
  // Existing users keep their current customized layout as an unsaved state after this feature appears.
  if (raw === null && !sameLayout(runtime.capture(), ADVANCED_PRESET.snapshot)) file = { ...file, activeId: null };
  if (raw !== null && file.activeId) {
    const active = file.activeId === ADVANCED_PRESET.id ? ADVANCED_PRESET : file.activeId === BASIC_PRESET.id ? BASIC_PRESET : file.custom.find((preset) => preset.id === file.activeId);
    if (active) runtime.apply(active.snapshot);
  }

  const listeners = new Set<() => void>();
  let view: PanelPresetViewState;
  const makeView = (): PanelPresetViewState => ({
    activeId: file.activeId,
    presets: [
      { ...ADVANCED_PRESET, builtin: true },
      { ...BASIC_PRESET, builtin: true },
      ...file.custom.map((preset) => ({ ...preset, builtin: false })),
    ],
  });
  view = makeView();

  const persist = () => {
    try { storage.setItem(PANEL_PRESETS_KEY, JSON.stringify(file)); } catch { /* kept for this session */ }
  };
  const changed = () => {
    view = makeView();
    listeners.forEach((listener) => listener());
  };
  const replace = (next: PanelPresetFile) => {
    file = next;
    persist();
    changed();
  };

  const controller: PanelPresetController = {
    state: () => view,
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    requestSave(name) {
      const result = requestPresetSave(file, name, runtime.capture(), createId());
      if (result.kind === 'created') {
        runtime.apply(result.preset.snapshot);
        replace(result.file);
        return { kind: 'saved', id: result.preset.id };
      }
      if (result.kind === 'overwrite-required') return { kind: 'overwrite-required', id: result.presetId };
      return result;
    },
    overwrite(id) {
      const snapshot = runtime.capture(), next = overwritePreset(file, id, snapshot);
      if (next !== file) runtime.apply(snapshot);
      replace(next);
    },
    apply(id) {
      const preset = id === ADVANCED_PRESET.id ? ADVANCED_PRESET : id === BASIC_PRESET.id ? BASIC_PRESET : file.custom.find((item) => item.id === id);
      if (!preset) return;
      runtime.apply(preset.snapshot);
      replace({ ...file, activeId: id });
    },
    delete(id) { replace(removePreset(file, id)); },
    resetToAdvanced() {
      runtime.apply(ADVANCED_PRESET.snapshot);
      replace({ ...file, activeId: ADVANCED_PRESET.id });
    },
    markDirty() {
      if (file.activeId === null) return;
      replace({ ...file, activeId: null });
    },
  };

  runtime.subscribeManualChange(() => controller.markDirty());
  return controller;
}

const browserStorage: PresetStorage = {
  getItem: (key) => {
    try { return typeof localStorage === 'undefined' ? null : localStorage.getItem(key); } catch { return null; }
  },
  setItem: (key, value) => {
    try { if (typeof localStorage !== 'undefined') localStorage.setItem(key, value); } catch { /* session only */ }
  },
};

let fallbackId = 0;
const createId = () => typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
  ? crypto.randomUUID()
  : `preset-${Date.now()}-${++fallbackId}`;

export const panelPresets = createPanelPresetController({ runtime: panelRuntime, storage: browserStorage, createId });

export function usePanelPresets(): PanelPresetViewState {
  return useSyncExternalStore(panelPresets.subscribe, panelPresets.state, panelPresets.state);
}
