import { DEFAULT_LEFT_RAIL, DEFAULT_RIGHT_RAIL, previousRightDefault } from './catalog';
import type { RailLayout, RailSide } from './presetModel';
import { useSyncExternalStore } from 'react';
import { readJSON, readText, writeJSON } from '../../storage';
import { applyPanelOrders, panelOrders } from '../sortable';
import type { ChangeOptions } from './signals';

export interface RailCatalog {
  left: readonly string[];
  right: readonly string[];
}

export interface RailLayoutStorage {
  getItem(key: string): string | null;
}

export const DEFAULT_RAIL_CATALOG: RailCatalog = { left: DEFAULT_LEFT_RAIL, right: DEFAULT_RIGHT_RAIL };
export const RAIL_LAYOUT_KEY = 'planx-rail-layout-v1';

const CONTROL_IDS = new Set(['more', 'move', 'resize', 'grip']);
export const isRailServiceItem = (id: string): boolean => id.startsWith('sep') || id.startsWith('gap') || CONTROL_IDS.has(id);

const cleanDefaults = (items: readonly string[]): string[] => items.filter((id, index) => !isRailServiceItem(id) && items.indexOf(id) === index);

/** Inserts a newly introduced default before the next default that is already present. */
const addMissingDefaults = (items: string[], defaults: string[], assigned: Set<string>) => {
  defaults.forEach((id, index) => {
    if (assigned.has(id)) return;
    const next = defaults.slice(index + 1).find((candidate) => items.includes(candidate));
    items.splice(next ? items.indexOf(next) : items.length, 0, id);
    assigned.add(id);
  });
};

export function normalizeRailLayout(value: unknown, catalog: RailCatalog = DEFAULT_RAIL_CATALOG): RailLayout {
  const leftDefaults = cleanDefaults(catalog.left), rightDefaults = cleanDefaults(catalog.right);
  const known = new Set([...leftDefaults, ...rightDefaults]), assigned = new Set<string>();
  const input = value && typeof value === 'object' ? value as Partial<Record<RailSide, unknown>> : {};
  const read = (side: RailSide) => Array.isArray(input[side]) ? input[side]!.flatMap((entry) => {
    if (typeof entry !== 'string' || !known.has(entry) || assigned.has(entry) || isRailServiceItem(entry)) return [];
    assigned.add(entry);
    return [entry];
  }) : [];
  const left = read('left'), right = read('right');
  if (catalog.right === DEFAULT_RIGHT_RAIL && previousRightDefault(right) && !left.includes('call')) {
    right.splice(0, right.length, ...rightDefaults);
    rightDefaults.forEach(id => assigned.add(id));
  }
  addMissingDefaults(left, leftDefaults, assigned);
  addMissingDefaults(right, rightDefaults, assigned);
  return { left, right };
}

export function moveRailItem(layout: RailLayout, itemId: string, targetSide: RailSide, beforeId: string | null): RailLayout {
  if (isRailServiceItem(itemId) || !layout.left.includes(itemId) && !layout.right.includes(itemId)) return { left: [...layout.left], right: [...layout.right] };
  const next: RailLayout = {
    left: layout.left.filter((id) => id !== itemId),
    right: layout.right.filter((id) => id !== itemId),
  };
  const target = next[targetSide], before = beforeId && beforeId !== itemId ? target.indexOf(beforeId) : -1;
  target.splice(before >= 0 ? before : target.length, 0, itemId);
  return next;
}

export function layoutWithSideOrder(layout: RailLayout, side: RailSide, order: string[], catalog: RailCatalog = DEFAULT_RAIL_CATALOG): RailLayout {
  const assigned = new Set(layout[side]), seen = new Set<string>();
  const sorted = order.flatMap((id) => {
    if (isRailServiceItem(id) || !assigned.has(id) || seen.has(id)) return [];
    seen.add(id);
    return [id];
  });
  layout[side].forEach((id) => { if (!seen.has(id)) sorted.push(id); });
  return normalizeRailLayout({ ...layout, [side]: sorted }, catalog);
}

const readArray = (storage: RailLayoutStorage, key: string): string[] => {
  try {
    const raw = storage.getItem(key), value = raw === null ? null : JSON.parse(raw);
    return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : [];
  } catch { return []; }
};

export function migrateLegacyRailLayout(storage: RailLayoutStorage, catalog: RailCatalog = DEFAULT_RAIL_CATALOG): RailLayout {
  return normalizeRailLayout({
    left: readArray(storage, 'planx-tools-order'),
    right: readArray(storage, 'planx-labs-order'),
  }, catalog);
}

let current: RailLayout | null = null;
let revision = 0;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const browserStorage: RailLayoutStorage = { getItem: readText };

export function railLayoutNow(): RailLayout {
  if (!current) current = normalizeRailLayout(readJSON<unknown>(RAIL_LAYOUT_KEY) ?? migrateLegacyRailLayout(browserStorage), DEFAULT_RAIL_CATALOG);
  return { left: [...current.left], right: [...current.right] };
}

const leftSortableOrder = (layout: RailLayout): string[] => {
  const left = [...layout.left];
  left.splice(left.includes('hand') ? left.indexOf('hand') + 1 : Math.min(2, left.length), 0, 'sep');
  return left;
};

export function setRailLayout(value: RailLayout, options?: ChangeOptions): void {
  current = normalizeRailLayout(value, DEFAULT_RAIL_CATALOG);
  writeJSON(RAIL_LAYOUT_KEY, current);
  applyPanelOrders({
    ...panelOrders(),
    'planx-tools-order': leftSortableOrder(current),
    'planx-labs-order': [...current.right],
  }, options);
  revision++;
  listeners.forEach((listener) => listener());
}

/** Same-panel sorting updates the shared assignment without announcing a second manual change. */
export function syncRailSortableOrder(storageKey: string, order: string[]): void {
  const side = storageKey === 'planx-tools-order' ? 'left' : storageKey === 'planx-labs-order' ? 'right' : null;
  if (!side) return;
  current = layoutWithSideOrder(railLayoutNow(), side, order, DEFAULT_RAIL_CATALOG);
  writeJSON(RAIL_LAYOUT_KEY, current);
  revision++;
  listeners.forEach((listener) => listener());
}

export function useRailLayout(): RailLayout {
  useSyncExternalStore(subscribe, () => revision, () => revision);
  return railLayoutNow();
}
