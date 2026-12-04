import { describe, expect, it } from 'vitest';
import {
  clearPanelDragVisual,
  panelDragAnchor,
  panelDragHandoff,
  panelDragIdentity,
  panelDragOffset,
  panelDragRestoreOffset,
  syncPanelDragSession,
} from '../src/ui/transientPanelDrag';

describe('temporary panel dragging', () => {
  const start = {
    pointer: { x: 120, y: 120 },
    offset: { x: 12, y: -4 },
    rect: { left: 100, top: 100, right: 300, bottom: 150 },
  };

  it('keeps a click still, then moves the panel without letting it leave the viewport', () => {
    expect(panelDragOffset(start, { x: 127, y: 128 }, { width: 500, height: 400 })).toEqual({ moved: false, x: 12, y: -4 });
    expect(panelDragOffset(start, { x: 140, y: 150 }, { width: 500, height: 400 })).toEqual({ moved: true, x: 32, y: 26 });
    expect(panelDragOffset(start, { x: -80, y: 620 }, { width: 500, height: 400 })).toEqual({ moved: true, x: -80, y: 238 });
  });

  it('starts a fresh temporary position for another selected object or line', () => {
    const first = panelDragIdentity('over', ['item-a'], [2], ['line-a']);
    expect(panelDragIdentity('over', ['item-a'], [2], ['line-a'])).toBe(first);
    expect(panelDragIdentity('over', ['item-b'], [2], ['line-a'])).not.toBe(first);
    expect(panelDragIdentity('over', ['item-a'], [2], ['line-b'])).not.toBe(first);
  });

  it('hands a manually moved over-panel position to the text panel', () => {
    const rect = { left: 300, width: 180, bottom: 260 };
    expect(panelDragHandoff(rect, true, true)).toEqual({ cx: 390, bottom: 260 });
    expect(panelDragHandoff(rect, false, true)).toBeUndefined();
    expect(panelDragHandoff(rect, false, false)).toEqual({ cx: 390, bottom: 260 });
  });

  it('keeps the final position while the old panel leaves, but clears it for a new session', () => {
    const classes: string[] = [], properties: Array<[string, string]> = [];
    const element = {
      classList: { remove: (...names: string[]) => classes.push(...names) },
      style: { setProperty: (name: string, value: string) => properties.push([name, value]) },
    };
    clearPanelDragVisual(element, true);
    expect(classes).toEqual(['panel-user-dragging']);
    expect(properties).toEqual([]);

    clearPanelDragVisual(element, false);
    expect(classes).toEqual(['panel-user-dragging', 'panel-user-dragging', 'panel-user-moved']);
    expect(properties).toEqual([['--panel-drag-x', '0px'], ['--panel-drag-y', '0px']]);
  });

  it('gives a nested popup its own zero offset instead of inheriting the moved parent offset', () => {
    const inherited = new Map([['--panel-drag-x', '120px'], ['--panel-drag-y', '-40px']]);
    const local = new Map<string, string>();
    const element = {
      classList: { remove: () => {} },
      style: {
        setProperty: (name: string, value: string) => local.set(name, value),
        removeProperty: (name: string) => local.delete(name),
      },
    };
    const resolved = (name: string) => local.get(name) ?? inherited.get(name);

    clearPanelDragVisual(element, false);

    expect(resolved('--panel-drag-x')).toBe('0px');
    expect(resolved('--panel-drag-y')).toBe('0px');
  });

  it('keeps the moved place through the same selection session and clears it for another selection', () => {
    const session = { key: 'item-a', anchor: { cx: 210, bottom: 180 } };
    expect(syncPanelDragSession(session, 'item-a').anchor).toEqual({ cx: 210, bottom: 180 });
    expect(syncPanelDragSession(session, 'item-b')).toEqual({ key: 'item-b', anchor: undefined });
  });

  it('restores another panel shape to the same screen anchor', () => {
    const anchor = panelDragAnchor({ left: 100, width: 200, bottom: 150 });
    expect(anchor).toEqual({ cx: 200, bottom: 150 });
    expect(panelDragRestoreOffset(
      { x: 0, y: 0 },
      { left: 20, top: 30, right: 260, bottom: 100 },
      anchor,
      { width: 500, height: 400 },
    )).toEqual({ x: 60, y: 50 });
  });
});
