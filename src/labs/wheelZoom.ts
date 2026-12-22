import { personalApp } from './desktop';
import { device } from '../device';
import { useSyncExternalStore } from 'react';
import { notePanelChange, type ChangeOptions } from '../ui/panels/signals';
import { readJSON, writeJSON } from '../storage';

// The Mac host starts a window with Cmd zoom. Keep changes while navigating that
// window, without inheriting the permanent browser setting from older versions.
export const defaultZoomWithKey = personalApp() &&
  (window as Window & { planDesktop?: { zoomWithKey?: boolean } }).planDesktop?.zoomWithKey === true;
const KEY = 'planx-wheel-zoom-key';
function initialZoom(): boolean {
  if (defaultZoomWithKey) {
    try { return sessionStorage.getItem(KEY) !== 'false'; } catch { return true; }
  }
  return readJSON<boolean>(KEY) === true;
}
let on = initialZoom();
const listeners = new Set<() => void>();

export const zoomsWithKey = () => on;
export const zoomKeyName = () => (device.apple ? 'Cmd' : 'Ctrl');
export const useZoomsWithKey = () => useSyncExternalStore((fn) => { listeners.add(fn); return () => { listeners.delete(fn); }; }, zoomsWithKey);

export function setZoomsWithKey(v: boolean, options?: ChangeOptions): void {
  on = v;
  if (defaultZoomWithKey) {
    try { sessionStorage.setItem(KEY, String(v)); } catch { /* keep the live choice */ }
  } else writeJSON(KEY, v);
  listeners.forEach((fn) => fn());
  notePanelChange(options);
}

/** How the zoom's done, for the help. */
export const zoomHelp = () => (on ? `${zoomKeyName()} + колесо, щипок` : 'Колесо, щипок');
