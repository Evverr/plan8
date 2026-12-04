export type PanelChangeSource = 'manual' | 'preset';
export interface ChangeOptions { source?: PanelChangeSource }

const manualListeners = new Set<() => void>();

/** A preset application is silent; every direct UI change makes the active preset dirty. */
export function notePanelChange(options?: ChangeOptions): void {
  if (options?.source === 'preset') return;
  manualListeners.forEach((listener) => listener());
}

export function subscribePanelManualChange(listener: () => void): () => void {
  manualListeners.add(listener);
  return () => { manualListeners.delete(listener); };
}
