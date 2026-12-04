import type { RailSide } from './presetModel';
import { isRailServiceItem } from './railLayout';

export interface RailRect { left: number; top: number; right: number; bottom: number }
export interface RailDropZone {
  side: RailSide;
  rect: RailRect;
  items: Array<{ id: string; rect: RailRect }>;
}
export interface RailDropTarget { side: RailSide; beforeId: string | null }

const contains = (rect: RailRect, point: { x: number; y: number }) =>
  point.x >= rect.left && point.x <= rect.right && point.y >= rect.top && point.y <= rect.bottom;

export const railHasArea = (rect: RailRect): boolean => rect.right > rect.left && rect.bottom > rect.top;

export function railDropTarget(point: { x: number; y: number }, zones: RailDropZone[]): RailDropTarget | null {
  const zone = zones.find((candidate) => contains(candidate.rect, point));
  if (!zone) return null;
  const before = zone.items.find((item) => point.y <= item.rect.top + (item.rect.bottom - item.rect.top) / 2);
  return { side: zone.side, beforeId: before?.id ?? null };
}

const railElement = (side: RailSide): HTMLElement | null => document.querySelector<HTMLElement>(side === 'left' ? 'nav.tools:not(.labs-rail)' : 'nav.tools.labs-rail');

export function visibleRailDropZones(): RailDropZone[] {
  if (typeof document === 'undefined') return [];
  return (['left', 'right'] as const).flatMap((side) => {
    const rail = railElement(side);
    if (!rail) return [];
    const railRect = rail.getBoundingClientRect();
    // Fixed-position panels normally have no offsetParent, so visibility is determined by their box.
    if (!railHasArea(railRect) || getComputedStyle(rail).display === 'none') return [];
    const items = [...rail.querySelectorAll<HTMLElement>(':scope > [data-key]')].flatMap((element) => {
      const id = element.dataset.key;
      return id && !isRailServiceItem(id) ? [{ id, rect: element.getBoundingClientRect() }] : [];
    });
    return [{ side, rect: railRect, items }];
  });
}

export const domRailDropTarget = (point: { x: number; y: number }): RailDropTarget | null => railDropTarget(point, visibleRailDropZones());

let hint: HTMLDivElement | null = null;
export function showRailInsertHint(target: RailDropTarget): void {
  if (typeof document === 'undefined') return;
  const rail = railElement(target.side);
  if (!rail) return;
  const item = target.beforeId ? rail.querySelector<HTMLElement>(`:scope > [data-key="${CSS.escape(target.beforeId)}"]`) : null;
  const visible = [...rail.querySelectorAll<HTMLElement>(':scope > [data-key]')].filter((element) => !isRailServiceItem(element.dataset.key ?? ''));
  const railRect = rail.getBoundingClientRect(), anchor = item?.getBoundingClientRect() ?? visible.at(-1)?.getBoundingClientRect();
  const y = item ? anchor!.top - 9 : anchor ? anchor.bottom + 9 : railRect.top + 14;
  if (!hint) {
    hint = document.createElement('div');
    hint.className = 'rail-insert-line';
    document.body.append(hint);
  }
  hint.style.left = `${Math.round(railRect.left + (railRect.width - 24) / 2)}px`;
  hint.style.top = `${Math.round(Math.max(railRect.top + 3, Math.min(railRect.bottom - 3, y)))}px`;
}

export function clearRailInsertHint(): void {
  hint?.remove();
  hint = null;
}
