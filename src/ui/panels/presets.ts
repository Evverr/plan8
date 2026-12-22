import { useSyncExternalStore } from 'react';
import { defaultZoomWithKey, zoomsWithKey } from '../../labs/wheelZoom';
import { panelRuntime, type PanelRuntime } from './panelState';
import {
  matchesPreset,
  normalizePanelSnapshot,
  ADVANCED_PRESET,
  BASIC_PRESET,
  overwritePreset,
  parsePanelPresetFile,
  removePreset,
  requestPresetSave,
  type BuiltinPanelPreset,
  type PanelPresetFile,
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
  lastId: string | null;
  modifiedId?: string;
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
  updateCurrent(): boolean;
  apply(id: string): void;
  delete(id: string): void;
  markDirty(): void;
}

export interface PanelPresetControllerDeps {
  runtime: PanelRuntime;
  storage: PresetStorage;
  createId: () => string;
  startupZoom?: boolean;
}

export function createPanelPresetController({ runtime, storage, createId, startupZoom }: PanelPresetControllerDeps): PanelPresetController {
  let raw: string | null = null;
  try { raw = storage.getItem(PANEL_PRESETS_KEY); } catch { raw = null; }
  let parsed: unknown = null;
  if (raw !== null) {
    try { parsed = JSON.parse(raw); } catch { parsed = null; }
  }
  let file: PanelPresetFile = parsePanelPresetFile(parsed);
  const findPreset = (id: string) => id === ADVANCED_PRESET.id ? ADVANCED_PRESET
    : id === BASIC_PRESET.id ? BASIC_PRESET : file.custom.find(p => p.id === id);
  // Existing users keep their current customized layout as an unsaved state after this feature appears.
  if (raw === null && JSON.stringify(normalizePanelSnapshot({ ...runtime.capture(), drawing: undefined })) !== JSON.stringify(ADVANCED_PRESET.snapshot)) file = { ...file, activeId: null };
  if (raw !== null && file.activeId) {
    const active = findPreset(file.activeId);
    if (active) {
      // Automatic restoration respects the host's window setting. Picking a preset still applies it in full.
      const snapshot = active.snapshot;
      runtime.apply(startupZoom === undefined ? snapshot :
        { ...snapshot, settings: { ...snapshot.settings, zoomWithKey: startupZoom } });
    }
  }

  const listeners = new Set<() => void>();
  // A rail can move on every pointer event. Only capture and compare when
  // something (normally the open preset menu) reads the invalidated view.
  let view: PanelPresetViewState | undefined;
  const state = (): PanelPresetViewState => {
    if (view) return view;
    const edited = file.lastId && findPreset(file.lastId);
    const dirty = edited && !matchesPreset(edited.snapshot, runtime.capture());
    view = {
      activeId: file.activeId ?? (edited && !dirty ? edited.id : null),
      lastId: file.activeId ?? file.lastId ?? null,
      ...(dirty && edited !== BASIC_PRESET && edited !== ADVANCED_PRESET && { modifiedId: file.lastId }),
      presets: [
        { ...BASIC_PRESET, builtin: true },
        { ...ADVANCED_PRESET, builtin: true },
        ...file.custom.map((preset) => ({ ...preset, builtin: false })),
      ],
    };
    return view;
  };

  const persist = () => {
    const lastId = file.activeId ?? file.lastId ?? null;
    try { storage.setItem(PANEL_PRESETS_KEY, JSON.stringify({ ...file, lastId })); } catch { /* kept for this session */ }
  };
  // Older versions dropped the selected id on any edit. Recover only a
  // unique match, once, without replacing the live settings or guessing by date.
  if (parsed && typeof parsed === 'object' && !('lastId' in parsed) && file.custom.length) {
    if (!file.activeId && !file.lastId) {
      const live = runtime.capture();
      const matches = file.custom.filter(p => matchesPreset(p.snapshot, live));
      if (matches.length === 1) file.lastId = matches[0].id;
    }
    persist();
  }
  const changed = () => {
    view = undefined;
    listeners.forEach((listener) => listener());
  };
  const replace = (next: PanelPresetFile) => {
    file = next;
    persist();
    changed();
  };

  const controller: PanelPresetController = {
    state,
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
    updateCurrent() {
      const id = state().modifiedId;
      if (!id) return false;
      controller.overwrite(id);
      return true;
    },
    apply(id) {
      const preset = findPreset(id);
      if (!preset) return;
      runtime.apply(preset.snapshot);
      replace({ version: file.version, custom: file.custom, activeId: id });
    },
    delete(id) { replace(removePreset(file, id)); },
    markDirty() {
      if (file.lastId) { if (view) changed(); return; }
      if (file.activeId) replace({ ...file, activeId: null, lastId: file.activeId });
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

export const panelPresets = createPanelPresetController({
  runtime: panelRuntime, storage: browserStorage, createId,
  startupZoom: defaultZoomWithKey ? zoomsWithKey() : undefined,
});

export function usePanelPresets(): PanelPresetViewState {
  return useSyncExternalStore(panelPresets.subscribe, panelPresets.state, panelPresets.state);
}
