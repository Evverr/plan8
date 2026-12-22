import { normalizeDrawing, type DrawingSettings } from '../../editor/drawingSettings';
import { PRESET_LABS, defaultLabOn } from '../../labs/labs';
import { defaultZoomWithKey } from '../../labs/wheelZoom';
import { defaultDarkTheme } from '../../labs/theme';
import type { PanelSize } from './size';
import {
  BUILTIN_PANEL_PRESET_IDS,
  DEFAULT_LEFT_RAIL,
  DEFAULT_RIGHT_RAIL,
  PANEL_NUMBER_KEYS,
  PANEL_ORDER_DEFAULTS,
} from './catalog';
import { normalizeRailLayout } from './railLayout';

export const PANEL_PRESET_VERSION = 1 as const;
export const PANEL_PRESET_NAME_MAX = 30;

export type RailSide = 'left' | 'right';

export interface RailLayout {
  left: string[];
  right: string[];
}

export interface PanelSnapshot {
  version: 1;
  size: PanelSize;
  glass: boolean;
  docked: boolean;
  rightPanel: boolean;
  /** Absent on built-in and legacy layouts. Only recorded switches are restored. */
  settings?: Record<string, boolean>;
  /** Older and built-in layouts leave drawing preferences alone. */
  drawing?: DrawingSettings;
  numbers: Record<string, number | null>;
  orders: Record<string, string[]>;
  rails: RailLayout;
}

export interface UserPanelPreset {
  id: string;
  name: string;
  snapshot: PanelSnapshot;
}

export interface BuiltinPanelPreset {
  id: typeof BUILTIN_PANEL_PRESET_IDS[number];
  name: 'Компактный' | 'Базовый';
  snapshot: PanelSnapshot;
}

export interface PanelPresetFile {
  version: 1;
  activeId: string | null;
  /** A checkmark without reapplying the saved settings over manual edits. */
  lastId?: string;
  custom: UserPanelPreset[];
}

export type SaveRequest =
  | { kind: 'created'; file: PanelPresetFile; preset: UserPanelPreset }
  | { kind: 'overwrite-required'; presetId: string }
  | { kind: 'empty' | 'reserved' | 'too-long' };

const record = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;

const uniqueKnown = (value: unknown, defaults: readonly string[]): string[] => {
  const known = new Set(defaults), seen = new Set<string>(), result: string[] = [];
  if (Array.isArray(value)) {
    value.forEach((entry) => {
      if (typeof entry === 'string' && known.has(entry) && !seen.has(entry)) {
        seen.add(entry);
        result.push(entry);
      }
    });
  }
  defaults.forEach((entry) => {
    if (!seen.has(entry)) {
      seen.add(entry);
      result.push(entry);
    }
  });
  return result;
};

const defaultNumbers = (): Record<string, number | null> =>
  Object.fromEntries(PANEL_NUMBER_KEYS.map((key) => [key, null]));

const defaultOrders = (): Record<string, string[]> =>
  Object.fromEntries(Object.entries(PANEL_ORDER_DEFAULTS).map(([key, value]) => [key, [...value]]));

export function normalizePanelSnapshot(value: unknown): PanelSnapshot {
  const input = record(value), rawNumbers = record(input?.numbers), rawOrders = record(input?.orders), rawRails = record(input?.rails);
  const numbers = defaultNumbers();
  PANEL_NUMBER_KEYS.forEach((key) => {
    const n = rawNumbers?.[key];
    numbers[key] = typeof n === 'number' && Number.isFinite(n) ? n : null;
  });

  const orders = defaultOrders();
  Object.entries(PANEL_ORDER_DEFAULTS).forEach(([key, defaults]) => {
    const saved = rawOrders?.[key];
    const order = key === 'planx-order-zoom' && Array.isArray(saved)
      ? saved.map(id => id === 'help' ? 'comment' : id) : saved;
    orders[key] = uniqueKnown(order, defaults);
  });

  const drawing = normalizeDrawing(input?.drawing);
  const rawSettings = record(input?.settings);
  const settings = rawSettings && Object.fromEntries(
    Object.entries(rawSettings).filter((entry): entry is [string, boolean] => typeof entry[1] === 'boolean'),
  );
  const rails = normalizeRailLayout(rawRails, { left: DEFAULT_LEFT_RAIL, right: DEFAULT_RIGHT_RAIL });

  return {
    version: PANEL_PRESET_VERSION,
    size: input?.size === 'l' || input?.size === 'm' || input?.size === 's' ? input.size : 's',
    glass: typeof input?.glass === 'boolean' ? input.glass : true,
    docked: typeof input?.docked === 'boolean' ? input.docked : true,
    rightPanel: typeof input?.rightPanel === 'boolean' ? input.rightPanel : true,
    ...(settings && { settings }),
    ...(drawing && { drawing }),
    numbers,
    orders,
    rails,
  };
}

const settings = {
  dark: defaultDarkTheme,
  darkPanels: false,
  zoomWithKey: defaultZoomWithKey,
  hideComments: false,
  ...Object.fromEntries(PRESET_LABS.map(({ id }) => [id, defaultLabOn(id)])),
};
const advancedSnapshot = normalizePanelSnapshot({ settings });

export const ADVANCED_PRESET: BuiltinPanelPreset = {
  id: 'advanced',
  name: 'Компактный',
  snapshot: advancedSnapshot,
};

export const BASIC_PRESET: BuiltinPanelPreset = {
  id: 'basic',
  name: 'Базовый',
  snapshot: normalizePanelSnapshot({
    settings, size: 'l', glass: false, docked: false, rightPanel: false,
    numbers: { 'planx-topbar-priority': 1 },
  }),
};

const foldedName = (name: string) => name.trim().toLocaleLowerCase('ru-RU');

export function isReservedPresetName(name: string): boolean {
  const folded = foldedName(name);
  return folded === foldedName(ADVANCED_PRESET.name) || folded === foldedName(BASIC_PRESET.name);
}

const emptyPresetFile = (): PanelPresetFile => ({ version: PANEL_PRESET_VERSION, activeId: 'advanced', custom: [] });

export function parsePanelPresetFile(value: unknown): PanelPresetFile {
  const input = record(value);
  if (!input || input.version !== PANEL_PRESET_VERSION || !Array.isArray(input.custom)) return emptyPresetFile();

  const ids = new Set<string>(), names = new Set<string>(), custom: UserPanelPreset[] = [];
  // Keep older user presets whose name now belongs to the built-in compact layout.
  const taken = new Set(input.custom.map(entry => record(entry)?.name).filter((n): n is string => typeof n === 'string').map(foldedName));
  input.custom.forEach((entry) => {
    const item = record(entry);
    if (!item || typeof item.id !== 'string' || typeof item.name !== 'string') return;
    const id = item.id.trim();
    let name = item.name.trim();
    if (foldedName(name) === foldedName(ADVANCED_PRESET.name)) {
      let n = 2;
      while (taken.has(foldedName(`${name} (${n})`))) n++;
      name = `${name} (${n})`;
      taken.add(foldedName(name));
    }
    const folded = foldedName(name);
    if (!id || !name || name.length > PANEL_PRESET_NAME_MAX || isReservedPresetName(name) || ids.has(id) || names.has(folded)) return;
    ids.add(id);
    names.add(folded);
    custom.push({ id, name, snapshot: normalizePanelSnapshot(item.snapshot) });
  });

  const known = (id: unknown): id is string => typeof id === 'string' &&
    (BUILTIN_PANEL_PRESET_IDS.some(builtin => builtin === id) || ids.has(id));
  const activeId = known(input.activeId) ? input.activeId : null;
  // 0.4.2.14 called the last edited personal preset "modifiedId".
  const lastId = 'lastId' in input ? input.lastId : input.modifiedId;
  return { version: PANEL_PRESET_VERSION, activeId, ...(!activeId && known(lastId) && { lastId }), custom };
}

// Compare the stored fields of older presets too. Missing switches and drawing
// preferences are left alone when those presets are applied.
export function matchesPreset(saved: PanelSnapshot, live: PanelSnapshot): boolean {
  const current = normalizePanelSnapshot(live);
  const comparable = ({ drawing, settings, ...layout }: PanelSnapshot) => {
    const { pens, eraser } = drawing ?? {};
    const slots = (tool: 'pen' | 'marker') => pens && [
      pens[tool].active, ...pens[tool].presets.map(p => [p.color, !!p.explicitColor, p.size, p.op ?? 1, p.smoothing ?? 50]),
    ];
    return JSON.stringify([
      layout,
      Object.keys(saved.settings ?? {}).filter(key => key in (current.settings ?? {})).map(key => settings?.[key]),
      saved.drawing && [slots('pen'), slots('marker'), !!pens?.scaleWithZoom, eraser?.size, !!eraser?.whole],
    ]);
  };
  return comparable(saved) === comparable(current);
}

export function requestPresetSave(file: PanelPresetFile, rawName: string, snapshot: PanelSnapshot, id: string): SaveRequest {
  const name = rawName.trim();
  if (!name) return { kind: 'empty' };
  if (name.length > PANEL_PRESET_NAME_MAX) return { kind: 'too-long' };
  if (isReservedPresetName(name)) return { kind: 'reserved' };
  const existing = file.custom.find((preset) => foldedName(preset.name) === foldedName(name));
  if (existing) return { kind: 'overwrite-required', presetId: existing.id };
  const preset: UserPanelPreset = { id, name, snapshot: normalizePanelSnapshot(snapshot) };
  return {
    kind: 'created',
    preset,
    file: { version: file.version, activeId: id, custom: [...file.custom, preset] },
  };
}

export function overwritePreset(file: PanelPresetFile, id: string, snapshot: PanelSnapshot): PanelPresetFile {
  if (!file.custom.some((preset) => preset.id === id)) return file;
  return {
    version: file.version,
    activeId: id,
    custom: file.custom.map((preset) => preset.id === id ? { ...preset, snapshot: normalizePanelSnapshot(snapshot) } : preset),
  };
}

export function removePreset(file: PanelPresetFile, id: string): PanelPresetFile {
  const custom = file.custom.filter((preset) => preset.id !== id);
  if (custom.length === file.custom.length) return file;
  const next = { ...file, activeId: file.activeId === id ? null : file.activeId, custom };
  if (next.lastId === id) delete next.lastId;
  return next;
}
