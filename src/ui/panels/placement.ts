import { useLayoutEffect, useState } from 'react';
import { packPanels, type Slot, type Wish } from './packing';

// Only requested anchors and intrinsic button sizes enter the calculation.
// Temporary positions never go into the preset or the user's drag settings.
type Placement = Slot & { count: number };
const panels = new Map<string, { wish: Wish; update: (slot: Placement) => void }>();
let previous = '';
function layout() {
  const wishes = Array.from(panels.values(), p => p.wish);
  const key = JSON.stringify([innerWidth, innerHeight, wishes]);
  if (key === previous) return;
  previous = key;
  const slots = packPanels(wishes, innerWidth, innerHeight);
  for (const [id, panel] of panels) {
    const slot = slots[id];
    // Equal lengths can mean one more visible button replacing the ellipsis.
    let count = 1;
    panel.wish.lengths.forEach((length, i) => { if (length <= slot.length) count = i + 1; });
    panel.update({ ...slot, count });
  }
}

export function usePlacement(id: string, measure: () => Wish | null) {
  const [slot, setSlot] = useState<Placement>();
  useLayoutEffect(() => () => { panels.delete(id); layout(); }, [id]);
  // useSortable already triggers a render on viewport and panel changes.
  useLayoutEffect(() => {
    const wish = measure();
    if (wish) panels.set(id, { wish, update: setSlot });
    else panels.delete(id);
    layout();
  });
  return slot;
}
