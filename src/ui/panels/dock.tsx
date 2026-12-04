import { useEffect, useRef, useState } from 'react';
import { PanelIcon } from '../PanelIcon';
import { readText, writeText } from '../../storage';
import { onPanelsReset } from './store';
import { notePanelChange, type ChangeOptions } from './signals';

export type Edge = 'left' | 'top' | 'right' | 'bottom';

const values = new Map<string, boolean>();
const listeners = new Map<string, Set<(value: boolean) => void>>();
const dockedNow = (name: string): boolean => values.has(name) ? values.get(name)! : readText(`planx-dock-${name}`) !== '0';
const setDocked = (name: string, value: boolean, options?: ChangeOptions) => {
  values.set(name, value);
  writeText(`planx-dock-${name}`, value ? '1' : '0');
  listeners.get(name)?.forEach((listener) => listener(value));
  notePanelChange(options);
};

export const panelsDocked = (): boolean => dockedNow('panels');
export const setPanelsDocked = (value: boolean, options?: ChangeOptions): void => setDocked('panels', value, options);

/** Whether a panel is stuck to its screen edge, remembered per panel in this browser right away;
 *  "Сбросить панели" unsticks it (and its undo sticks it back). */
export function useDock(name: string): [boolean, () => void] {
  const [docked, setValue] = useState(() => dockedNow(name));
  useEffect(() => {
    if (!listeners.has(name)) listeners.set(name, new Set());
    listeners.get(name)!.add(setValue);
    return () => { listeners.get(name)?.delete(setValue); };
  }, [name]);
  const set = (v: boolean, options?: ChangeOptions) => setDocked(name, v, options);
  const now = useRef(docked);
  now.current = docked;
  useEffect(() => onPanelsReset(() => {
    const was = now.current;
    if (was) set(false);
    return () => { if (was) set(true); };
  }), []); // eslint-disable-line react-hooks/exhaustive-deps
  return [docked, () => set(!docked)];
}

/** The chevron points at the edge the panel can stick to, and turns around once it has. */
const TURN: Record<Edge, number> = { left: 0, top: 90, right: 180, bottom: 270 };

export function DockButton({ edge, docked, onToggle, className = 'ib' }: {
  edge: Edge; docked: boolean; onToggle: () => void; className?: string;
}) {
  const label = docked ? 'Открепить от края' : 'Прикрепить к краю';
  return (
    <button className={`${className} dock`} title={label} aria-label={label} aria-pressed={docked} onClick={onToggle}>
      <PanelIcon name="chevron-left" className="dock-chevron" style={{ transform: `rotate(${TURN[edge] + (docked ? 180 : 0)}deg)` }} />
    </button>
  );
}
