import { createContext, useLayoutEffect, useMemo } from 'react';
import type { Editor } from '../editor/editor';

// The controls belong to this editor only. Never put panel positions in the shared board.
export const PanelUndo = createContext<Editor | null>(null);

/** A temporary panel's moves expire with the selection or popup that owns it. */
export function usePanelSteps(editor: Editor | null, key: string) {
  const steps = useMemo(() => new Set<() => void>(), [editor, key]);
  useLayoutEffect(() => () => {
    for (const remove of steps) remove();
    steps.clear();
  }, [steps]);
  return (undo: () => void) => {
    if (!editor) return;
    const remove = editor.addOutsideStep(() => {
      steps.delete(remove);
      undo();
    });
    steps.add(remove);
  };
}
