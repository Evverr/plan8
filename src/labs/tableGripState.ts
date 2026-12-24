// Rendering needs the visible table id without loading the gestures that depend on the renderer.
export let shownFor: string | null = null;
export const gripsOn = (id: string | undefined): boolean => !!id && shownFor === id;
export function setGripTable(id: string | null) { shownFor = id; }
