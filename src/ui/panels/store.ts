import { useEffect, useState } from 'react';
import { crowds, EDGE, shownRects, type Box } from '../../layout';
import { readText, writeText } from '../../storage';
import { PANEL_NUMBER_KEYS } from './catalog';
import { notePanelChange, type ChangeOptions } from './signals';

/**
 * The panels' places and lengths, each a number under its key (null: as by default). Moving a panel
 * changes it for now; "Сохранить панели" keeps them all for next time, "Сбросить панели" puts every
 * panel back as by default and forgets what was kept.
 */
const live = new Map<string, number | null>();
const setters = new Map<string, Set<(v: number | null) => void>>();
const kept = (key: string): number | null => {
  const s = readText(key);
  const n = s === null ? null : Number(s);
  return n === null || Number.isFinite(n) ? n : null;
};

const current = (key: string): number | null => live.has(key) ? live.get(key)! : kept(key);
const put = (key: string, value: number | null): void => {
  live.set(key, value);
  setters.get(key)?.forEach((set) => set(value));
};

export function panelNumbers(): Record<string, number | null> {
  return Object.fromEntries(PANEL_NUMBER_KEYS.map((key) => [key, current(key)]));
}

/** Record one completed move. Restore only the coordinates changed by that gesture.
 * Edge rails are live until saved, while the bottom selection bar persists immediately. */
export function startPanelMove() {
  const before = panelNumbers();
  return () => {
    const changed = PANEL_NUMBER_KEYS.filter(key => current(key) !== before[key]);
    if (!changed.length) return;
    return () => {
      for (const key of changed) {
        const value = before[key];
        put(key, value);
        if (key === 'planx-selection-center' || key === 'planx-selection-bottom') {
          writeText(key, value === null ? null : String(Math.round(value)));
        }
      }
      notePanelChange();
    };
  };
}

export function applyPanelNumbers(values: Record<string, number | null>, options?: ChangeOptions): void {
  PANEL_NUMBER_KEYS.forEach((key) => {
    const value = typeof values[key] === 'number' && Number.isFinite(values[key]) ? values[key] : null;
    put(key, value);
    writeText(key, value === null ? null : String(Math.round(value)));
  });
  notePanelChange(options);
}

/** One of the panels' numbers, as it is now (what was saved, till it's changed), and a way to change it. */
export function usePanelNumber(key: string): [number | null, (v: number | null) => void] {
  const [v, setV] = useState<number | null>(() => current(key));
  useEffect(() => {
    if (!setters.has(key)) setters.set(key, new Set());
    setters.get(key)!.add(setV);
    return () => { setters.get(key)?.delete(setV); };
  }, [key]);
  const set = (n: number | null) => { put(key, n); notePanelChange(); };
  return [v, set];
}

// Remember only a deliberate drag, never a temporary adjustment to a smaller viewport.
export function rememberSelectionPosition(center: number, bottom: number | null): void {
  const save = (key: string, value: number) => {
    const rounded = Math.round(value);
    put(key, rounded);
    writeText(key, String(rounded));
  };
  save('planx-selection-center', center);
  if (bottom !== null) save('planx-selection-bottom', bottom);
  notePanelChange();
}

/** Keeps the panels as they are now for next time. */
export function savePanels(): void {
  for (const [key, v] of live) writeText(key, v === null ? null : String(Math.round(v)));
}

/** Other things put back by "Сбросить панели" (sticking the panels to the edges): each puts its
 *  part back as by default and gives back what undoes that. */
const resets = new Set<() => () => void>();
export function onPanelsReset(reset: () => () => void): () => void {
  resets.add(reset);
  return () => { resets.delete(reset); };
}

/** Puts every panel back as by default, and forgets what was kept; gives back what puts it all as
 *  it was again (for undo). */
export function resetPanels(): () => void {
  const was = [...setters.keys()].map((key) => ({ key, now: live.has(key) ? live.get(key)! : kept(key), saved: readText(key) }));
  for (const { key } of was) {
    put(key, null);
    writeText(key, null);
  }
  const undos = [...resets].map((reset) => reset());
  notePanelChange();
  return () => {
    for (const { key, now, saved } of was) {
      put(key, now);
      if (saved !== null) writeText(key, saved);
    }
    undos.forEach((undo) => undo());
    notePanelChange();
  };
}

/** The main panels, which mustn't be put over one another. */
const PANELS = '.topbar, .bar.zoom, .tools';

/** Whether a panel at this place (screen pixels) would lie over another of the main panels. */
export function overPanels(r: Box, self: Element | null): boolean {
  return shownRects(PANELS, self).some((o) => crowds(r, o));
}

/**
 * Where a panel dragged by (dx, dy) from its box `r` goes along the screen's edge it stands by (a bar
 * runs along x, the rail along y), kept 12px from the ends; and whether it's been pulled past the
 * middle of the screen across, over to the other edge.
 */
export function dragAlong(r: DOMRect, dx: number, dy: number, along: 'x' | 'y'): { at: number; past: boolean } {
  const clamp = (v: number, size: number, room: number) => Math.min(Math.max(v, EDGE), Math.max(EDGE, room - EDGE - size));
  return along === 'x'
    ? { at: clamp(r.left + dx, r.width, innerWidth), past: r.top + r.height / 2 + dy > innerHeight / 2 }
    : { at: clamp(r.top + dy, r.height, innerHeight), past: r.left + r.width / 2 + dx > innerWidth / 2 };
}
