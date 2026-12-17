import { boundsOf } from '../canvas/geometry';
import { drawScene } from '../canvas/renderer';
import type { Editor } from '../editor/editor';
import { lightTheme } from './exportPng';
import { itemsInLayer } from './layers';

const WIDTH = 60, HEIGHT = 40, PAD = 3;

/** A layer fitted into the 60×40 thumbnail from the Figma layers popup. */
export function renderLayerPreview(editor: Editor, layerId: string): string | null {
  const items = itemsInLayer(editor.board, layerId), bounds = boundsOf(items);
  if (!bounds) return null;
  const z = Math.min((WIDTH - PAD * 2) / Math.max(1, bounds.w), (HEIGHT - PAD * 2) / Math.max(1, bounds.h));
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  const ids = new Set(items.map((it) => it.id));
  const links = editor.board.linkList().filter((link) => ids.has(link.from) && ids.has(link.to));
  const byId = new Map(items.map((it) => [it.id, it]));
  drawScene(ctx, {
    // Component frames only draw editor controls. Keep their children and link endpoints.
    items: items.filter(it => !it.comp), links, get: (id) => byId.get(id) ?? editor.board.get(id),
    cam: { x: (WIDTH - bounds.w * z) / 2 - bounds.x * z, y: (HEIGHT - bounds.h * z) / 2 - bounds.y * z, z },
    theme: lightTheme(), width: WIDTH, height: HEIGHT, dpr: 1, noBackground: true,
    selection: new Set(), editingId: null, marquee: null, linkPreview: null, peers: [], showHandle: false,
    byFinger: false, hotDot: null, hotPlus: null, plusFade: 0, mindMove: null, tableLines: [], editingCell: null,
    guides: [], pickedCells: null, stroke: null,
  });
  try { return canvas.toDataURL('image/png'); } catch { return null; }
}
