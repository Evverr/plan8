import { useLayoutEffect, useRef } from 'react';
import type { Editor, Tool } from '../editor/editor';
import { drawScene, readTheme } from '../canvas/renderer';
import { calendarStickers } from '../model/calendar';
import type { Item, Link } from '../model/types';

/** Use the same board renderer for a dragged button and a tool selected by clicking.
 * Limit the backing bitmap for high zoom without shrinking the displayed footprint. */
export function paintToolPreview(canvas: HTMLCanvasElement, editor: Editor, tool: Tool, z: number) {
  const item = editor.placementItem(tool, { x: 0, y: 0 }, z);
  // Keep the drawing centred in the bitmap and move the bitmap so the far edges aren't clipped.
  const cx = tool === 'rect' ? item.x + item.w / 2 : 0;
  const cy = tool === 'rect' ? item.y + item.h / 2 : 0;
  canvas.style.transform = tool === 'rect' ? `translate(${cx * z}px, ${cy * z}px)` : '';
  paintPreview(canvas, z, item, item.calendar ? [item, ...calendarStickers(item)] : [item], [], cx, cy);
}

export function paintObjectPreview(canvas: HTMLCanvasElement, editor: Editor, { frame, parts, links }: NonNullable<Item['objectLayout']>) {
  const box = frame.fold ?? frame;
  paintPreview(canvas, editor.cam.z, box, parts, links, frame.x + box.w / 2, frame.y + box.h / 2);
}

function paintPreview(canvas: HTMLCanvasElement, z: number, box: Pick<Item, 'w' | 'h'>, items: Item[], links: Link[], cx: number, cy: number) {
  const width = box.w * z + 80, height = box.h * z + 80;
  const dpr = Math.min(window.devicePixelRatio || 1, 2048 / Math.max(width, height));
  canvas.style.width = width + 'px';
  canvas.style.height = height + 'px';
  canvas.width = Math.ceil(width * dpr);
  canvas.height = Math.ceil(height * dpr);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const byId = new Map(items.map(it => [it.id, it]));
  drawScene(ctx, {
    items, get: id => byId.get(id), links, noBackground: true,
    cam: { x: width / 2 - cx * z, y: height / 2 - cy * z, z }, width, height, dpr, theme: readTheme(),
    selection: new Set(), editingId: null, editingCell: null, pickedCells: null, tableLines: [],
    marquee: null, linkPreview: null, peers: [], showHandle: false, byFinger: false, hotDot: null,
    hotPlus: null, plusFade: 0, mindMove: null, stroke: null, guides: [],
  });
}

export function ToolPreview({ tool, zoom, editor }: { tool: Tool; zoom: number; editor: Editor }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    if (ref.current) paintToolPreview(ref.current, editor, tool, zoom);
  }, [editor, tool, zoom]);
  return <canvas ref={ref} className={'tp-' + tool} aria-hidden="true" />;
}
