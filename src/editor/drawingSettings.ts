import { readJSON, writeJSON } from '../storage';
import { notePanelChange, type ChangeOptions } from '../ui/panels/signals';
import { INK_RANGE, PENS_KEY, readPens, type Pens, type PenSet, type PenTool } from './tools';

export interface EraserStyle { size: number; whole?: boolean }
const KEY = 'planx-eraser';
export const ERASER_SIZES = [8, 120];
let style: EraserStyle = { size: 32, ...readJSON<EraserStyle>(KEY) };
const listeners = new Set<() => void>();

export const eraserStyle = () => style;
export function setEraserStyle(patch: Partial<EraserStyle>, options?: ChangeOptions): void {
  style = { ...style, ...patch };
  writeJSON(KEY, style);
  notePanelChange(options);
  listeners.forEach((fn) => fn());
}
export function subscribeEraser(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export interface DrawingSettings { pens: Pens; eraser: EraserStyle }

// A preset can also be applied at startup, before the board mounts.
interface DrawingEditor { pens: Pens; emit(): void }
let mounted: DrawingEditor | undefined;
export function bindDrawingEditor(editor: DrawingEditor) {
  mounted = editor;
  return () => { if (mounted === editor) mounted = undefined; };
}

export function savePens(pens: Pens) {
  writeJSON(PENS_KEY, pens);
  notePanelChange();
}

export function captureDrawing(): DrawingSettings {
  return { pens: mounted?.pens ?? readPens(), eraser: eraserStyle() };
}

export function applyDrawing({ pens, eraser }: DrawingSettings, options: ChangeOptions) {
  writeJSON(PENS_KEY, pens);
  setEraserStyle({ size: eraser.size, whole: eraser.whole }, options);
  if (mounted) {
    mounted.pens = pens;
    mounted.emit();
  }
}

// Reject damaged drawing data independently of the rest of a saved layout.
function validSet(value: unknown, tool: PenTool): value is PenSet {
  const set = value as PenSet | undefined;
  return Array.isArray(set?.presets) && set.presets.length > 0 && set.presets.length <= 3
    && Number.isInteger(set.active) && set.active >= 0 && set.active < set.presets.length
    && set.presets.every(p => p && typeof p.color === 'string'
      && Number.isFinite(p.size) && p.size >= 0 && p.size <= INK_RANGE[tool][1]
      && (p.op === undefined || (Number.isFinite(p.op) && p.op >= 0 && p.op <= 1))
      && (p.smoothing === undefined || (Number.isFinite(p.smoothing) && p.smoothing >= 0 && p.smoothing <= 100))
      && (p.explicitColor === undefined || typeof p.explicitColor === 'boolean'));
}

export function normalizeDrawing(value: unknown): DrawingSettings | undefined {
  const { pens, eraser } = (value ?? {}) as Partial<DrawingSettings>;
  if (!pens || !validSet(pens.pen, 'pen') || !validSet(pens.marker, 'marker')
    || (pens.scaleWithZoom !== undefined && typeof pens.scaleWithZoom !== 'boolean')
    || !eraser || !Number.isFinite(eraser.size) || eraser.size < ERASER_SIZES[0] || eraser.size > ERASER_SIZES[1]
    || (eraser.whole !== undefined && typeof eraser.whole !== 'boolean')) return;
  const copy = (set: PenSet) => ({ active: set.active, presets: set.presets.map(p => ({ ...p })) });
  return { pens: { pen: copy(pens.pen), marker: copy(pens.marker), scaleWithZoom: pens.scaleWithZoom },
    eraser: { size: eraser.size, whole: eraser.whole } };
}
