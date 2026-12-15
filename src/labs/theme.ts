import { useSyncExternalStore } from 'react';
import { readText, writeText } from '../storage';
import { notePanelChange, type ChangeOptions } from '../ui/panels/signals';

const saved = readText('planx-theme');
export const defaultDarkTheme = typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: dark)').matches;
let dark = saved === 'dark' || (saved !== 'light' && defaultDarkTheme);
const listeners = new Set<() => void>();
const show = () => {
  if (typeof document !== 'undefined') document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  // The offline Android app owns the status bar above the page.
  if (typeof window !== 'undefined') (window as Window & { PlanTheme?: { setDark(value: boolean): void } }).PlanTheme?.setDark(dark);
};
show();

export const darkThemeOn = () => dark;
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
};
export const useDarkTheme = () => useSyncExternalStore(subscribe, darkThemeOn);

export function setDarkTheme(value: boolean, options?: ChangeOptions): void {
  dark = value;
  writeText('planx-theme', dark ? 'dark' : 'light');
  show();
  listeners.forEach(fn => fn());
  notePanelChange(options);
}

export const toggleTheme = () => setDarkTheme(!dark);
