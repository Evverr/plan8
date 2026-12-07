import { useSyncExternalStore } from 'react';
import { readJSON, writeJSON } from '../storage';
import { notePanelChange, type ChangeOptions } from '../ui/panels/signals';

// Local visibility only. Keep the comment tool and the shared board data available.
const key = 'planx-hide-comments';
let hidden = readJSON<boolean>(key) === true;
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
};
export const commentsHidden = () => hidden;
export const useCommentsHidden = () => useSyncExternalStore(subscribe, commentsHidden);

export function setCommentsHidden(value: boolean, options?: ChangeOptions) {
  if (hidden === value) return;
  hidden = value;
  writeJSON(key, value);
  listeners.forEach(fn => fn());
  notePanelChange(options);
}
