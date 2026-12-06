import { useEffect, useRef, useSyncExternalStore, type ReactNode } from 'react';
import type { PanelIconName } from '../PanelIcon';
import { isRailServiceItem } from './railLayout';
import type { RailAnchor } from './railPopup';

export interface RailItem {
  id: string;
  source: 'tools' | 'labs';
  icon: PanelIconName;
  solid?: boolean;
  count?: number;
  title: string;
  active?: boolean;
  disabled?: boolean;
  expanded?: boolean;
  onClick(anchor: RailAnchor): void;
  onDropToBoard?: (at: { x: number; y: number }) => void;
  preview?: ReactNode;
  hold?: () => boolean;
  over?: (at: { x: number; y: number } | null) => void;
}

export class RailItemRegistry {
  private items = new Map<string, RailItem>();

  register(item: RailItem): void {
    if (this.items.has(item.id)) throw new Error(`Duplicate rail item: ${item.id}`);
    this.items.set(item.id, item);
  }

  get(id: string): RailItem | undefined { return this.items.get(id); }
  ids(): string[] { return [...this.items.keys()]; }
  values(): RailItem[] { return [...this.items.values()]; }
}

export const transferableRailItems = (items: RailItem[]): RailItem[] => items.filter((item) => !isRailServiceItem(item.id));

interface SourceSlot { current: Record<string, RailItem>; signature: string }
const sources = new Map<RailItem['source'], SourceSlot>();
const listeners = new Set<() => void>();
let version = 0;
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const changed = () => { version++; listeners.forEach((listener) => listener()); };
const visualSignature = (items: Record<string, RailItem>) => Object.values(items)
  .map((item) => [item.id, item.icon, item.title, item.count, !!item.active, !!item.disabled, !!item.expanded, !!item.solid].join('|')).join('\n');

/** Registers one rail's live actions. Handlers stay current without forcing the other rail to rerender. */
export function useRegisterRailItems(source: RailItem['source'], items: Record<string, RailItem>): void {
  const slot = useRef<SourceSlot>({ current: items, signature: visualSignature(items) });
  const signature = visualSignature(items), previous = slot.current.signature;
  slot.current.current = items;
  slot.current.signature = signature;
  useEffect(() => {
    sources.set(source, slot.current);
    changed();
    return () => { if (sources.get(source) === slot.current) { sources.delete(source); changed(); } };
  }, [source]);
  useEffect(() => {
    if (previous !== signature && sources.get(source) === slot.current) changed();
  }, [previous, signature, source]);
}

const registryNow = (): Record<string, RailItem> => {
  const out: Record<string, RailItem> = {};
  sources.forEach((slot) => Object.values(slot.current).forEach((item) => {
    if (out[item.id]) throw new Error(`Duplicate rail item: ${item.id}`);
    out[item.id] = item;
  }));
  return out;
};

export function railItemNow(id: string): RailItem | undefined {
  for (const slot of sources.values()) if (slot.current[id]) return slot.current[id];
  return undefined;
}

export function useRailItems(): Record<string, RailItem> {
  useSyncExternalStore(subscribe, () => version, () => version);
  return registryNow();
}
