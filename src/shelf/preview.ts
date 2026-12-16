import type { Board } from '../model/board';
import { boundsOf } from '../canvas/geometry';
import { drawScene, readTheme } from '../canvas/renderer';
import { hiddenIn, linksIn, stacked } from '../editor/frames';

// Match .page-thumbnail on the shelf. Render at 3× to keep small text and lines sharp.
const SCALE = 3, WIDTH = 134 * SCALE, HEIGHT = 103 * SCALE, PAD = 8 * SCALE;

/**
 * Fit the whole board into its tile without cropping or stretching. Null for an empty board.
 */
export function previewOf(board: Board, theme = readTheme()): string | null {
  const all = board.list(), hidden = hiddenIn(board, all);
  const items = stacked(board, hidden.size ? all.filter((i) => !hidden.has(i.id)) : all);
  const b = boundsOf(items);
  if (!b) return null;
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const z = Math.min((WIDTH - PAD * 2) / Math.max(b.w, 1), (HEIGHT - PAD * 2) / Math.max(b.h, 1));
  drawScene(ctx, {
    items, links: linksIn(board, all, hidden), get: (id) => board.get(id),
    cam: { x: (WIDTH - b.w * z) / 2 - b.x * z, y: (HEIGHT - b.h * z) / 2 - b.y * z, z },
    theme, width: WIDTH, height: HEIGHT, dpr: 1,
    noBackground: true, selection: new Set(), editingId: null, marquee: null, linkPreview: null, peers: [],
    showHandle: false, byFinger: false, hotDot: null, hotPlus: null, plusFade: 0, mindMove: null, tableLines: [], editingCell: null,
    guides: [], pickedCells: null, stroke: null,
  });
  try { return canvas.toDataURL('image/webp', 0.8); } catch { return null; }
}
