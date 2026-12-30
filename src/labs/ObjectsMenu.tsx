import { inRailGap } from '../ui/railGap';
import { paintObjectPreview, paintToolPreview } from '../ui/ToolPreview';
import { chartExample, placeChartExample } from './chartExample';
import { chartKinds } from './tableChart';
import { interfaceText } from '../i18n/english';
import { cardLayout } from '../model/card';
import { onEmojiLoad } from '../emoji/emoji';
import { onPictureLoad } from '../canvas/pictures';
import { contents } from '../model/components';
import type { Item, Link } from '../model/types';
import { PanelIcon } from '../ui/PanelIcon';
import { useLayoutEffect, useRef, useState } from 'react';
import type { Editor, Tool } from '../editor/editor';
import { useSubmenu } from '../ui/useSubmenu';
import { Glyph } from '../ui/glyphs';
import { dropMyObject, myObjects } from './myObjects';
import { labOn } from './labs';
import { layerRoot } from './sideViewport';

export function ObjectIcon({ id, className }: { id: string; className?: string }) {
  return id === 'chart-pie' || id === 'chart-radar' || id === 'chart-funnel' || id === 'thread' || id === 'developer-resources' || id === 'screen-share' ? <PanelIcon name={id} className={className} /> : <Glyph id={id} className={className} />;
}

/** The objects there are ("Объекты"): their tool, icon and name. */
export const OBJECTS: Array<[Tool, string, string]> = [['timeline', 'timeline', 'Таймлайн'], ['poll', 'like', 'Голосование'], ['kanban', 'kanban', 'Канбан'], ['calendar', 'calendar', 'Календарь'], ['header', 'headlines', 'Титул'], ['todo', 'complete-task-list', 'Список дел'], ['embed', 'developer-resources', 'Встраивание'], ['presentation', 'screen-share', 'Презентация'], ['mermaid', 'thread', 'Текстовая диаграмма'], ['opinion', 'quantity', 'Мнение']];
export const availableObjects = () => OBJECTS.filter(([t]) => (t !== 'presentation' || labOn('presentation')) && (t !== 'embed' || labOn('embed')) && (t !== 'mermaid' || labOn('mermaid')) && (t !== 'opinion' || labOn('opinion')) && (t !== 'poll' || labOn('pollObject')) && (t !== 'kanban' || labOn('kanban')) && (t !== 'calendar' || labOn('calendar')) && (t !== 'header' || labOn('headerObject')) && (t !== 'todo' || labOn('todoList')));

/**
 * "Объекты": the menu its rail button opens, beside it, as the board menu looks. Picking one takes
 * its tool, to put it on the board with a click, or it's dragged off onto the board. Under a line, two further levels open on hover:
 * "Мои объекты", the components made objects in this browser (kept here, for any board, see
 * myObjects.ts), and "Объекты документа", the board's own ones that aren't among them (made objects
 * here, by anyone), each with a button to keep it in "Мои объекты" too. One is put on the board as
 * an instance by a click (in the screen's middle) or dragged off onto it, as the rail's buttons are;
 * its cross takes it off its list, once said yes.
 */
export function ObjectsMenu({ editor, tool, onPick, onClose }: { editor: Editor; tool: Tool; onPick: (t: Tool) => void; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const { sub: open, hover, enter, page, rootEvents } = useSubmenu();
  const [, redraw] = useState(0);
  const objects = availableObjects();
  const mine = myObjects(), kept = new Set(mine.map((o) => o.id));
  const doc = editor.objects().filter((c) => !c.lib || !kept.has(c.lib));
  // Match the rail's bottom edge, leaving room above the menu in short windows.
  useLayoutEffect(() => {
    const el = ref.current;
    const host = document.querySelector('.tools [data-key="objects"]')?.closest('.tools') ?? document.querySelector('.tools:not(.labs-rail)');
    if (!el || !host) return;
    const rail = host.getBoundingClientRect();
    const bottom = Math.min(rail.bottom, innerHeight - 8);
    el.style.top = `${Math.max(8, bottom - el.offsetHeight)}px`;
    el.style.left = rail.left < innerWidth / 2 ? `${rail.right + 9}px` : `${rail.left - 9 - el.offsetWidth}px`;
  });
  const leftward = (ref.current?.getBoundingClientRect().left ?? 0) > innerWidth / 2;
  // Match placement: prefer the local component, otherwise use its saved snapshot.
  const previewObject = (canvas: HTMLCanvasElement, id: string, snapshot?: string) => {
    let items = editor.board.list();
    let frame = snapshot === undefined ? editor.board.get(id) : items.find(it => it.comp && it.lib === id);
    let links: Link[];
    if (frame) links = editor.board.linkList();
    else if (snapshot) {
      try {
        const saved: { items: Item[]; links?: Link[] } = JSON.parse(snapshot);
        items = saved.items;
        frame = items[0];
        links = saved.links ?? [];
      } catch { return; }
    } else return;
    if (!frame?.comp) return;
    const parts = contents(frame, new Map(items.map(it => [it.id, it])), items).sort((a, b) => a.z - b.z);
    const ids = new Set(parts.map(it => it.id));
    paintObjectPreview(canvas, editor, { frame, parts, links: links.filter(l => ids.has(l.from) && ids.has(l.to)) });
  };
  // Move the preview at board zoom. Repaint only when missing artwork loads.
  const press = (put: (at?: { x: number; y: number }) => void, e: React.PointerEvent, paint: (canvas: HTMLCanvasElement) => void) => {
    if (e.button !== 0 || !e.isPrimary) return;
    const from = { x: e.clientX, y: e.clientY }, pointer = e.pointerId;
    let ghost: HTMLDivElement | null = null;
    let unsubscribe: (() => void) | undefined;
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== pointer) return;
      if (!ghost && Math.hypot(ev.clientX - from.x, ev.clientY - from.y) > 5) {
        ghost = document.createElement('div');
        ghost.className = 'pick-ghost preview obj-ghost';
        const canvas = document.createElement('canvas');
        const refresh = () => paint(canvas);
        const offEmoji = onEmojiLoad(refresh), offPicture = onPictureLoad(refresh);
        unsubscribe = () => { offEmoji(); offPicture(); };
        refresh();
        ghost.appendChild(canvas);
        layerRoot().appendChild(ghost);
      }
      if (ghost) {
        ghost.style.visibility = inRailGap(ev.clientX, ev.clientY) ? 'hidden' : '';
        ghost.style.translate = `${ev.clientX}px ${ev.clientY}px`;
      }
    };
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== pointer) return;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      unsubscribe?.();
      const dragged = !!ghost;
      ghost?.remove();
      if (ev.type === 'pointercancel') return;
      const canvas = editor.canvas, r = canvas?.getBoundingClientRect();
      if (dragged && !(canvas && document.elementFromPoint(ev.clientX, ev.clientY) === canvas)) return;
      put(dragged && r ? { x: ev.clientX - r.left, y: ev.clientY - r.top } : undefined);
      onClose();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };
  const ask = (text: string, ok: () => void) => window.dispatchEvent(new CustomEvent('planx:confirm', { detail: {
    text, action: 'Удалить', ok: () => { ok(); redraw((n) => n + 1); },
  } }));
  // A row of a further level: its name, and its buttons at the end.
  const row = (key: string, name: string, put: (at?: { x: number; y: number }) => void, remove: () => void, take?: () => void, snapshot?: string) => (
    <div key={key} className="menu-item">
      <button className="menu-row" role="menuitem" title="Клик — в середину экрана, или перетащите на доску" onPointerDown={(e) => press(put, e, canvas => previewObject(canvas, key, snapshot))}>
        <Glyph id="component" className="menu-icon" />
        <span>{name}</span>
        {take && <span className="menu-x menu-take" role="button" aria-label={`«${name}» в «Мои объекты»`} title="В «Мои объекты»: на любую доску"
          onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); take(); redraw((n) => n + 1); }}>+</span>}
        <span className="menu-x menu-delete" role="button" aria-label={`Удалить «${name}» из списка`} title="Убрать из списка"
          onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); remove(); }}><PanelIcon name="cross" /></span>
      </button>
    </div>
  );
  const level = (which: 'mine' | 'doc' | 'charts', label: string, rows: React.ReactNode[]) => rows.length > 0 && (
    <div className="menu-item" onPointerEnter={() => hover(which)}>
      <button className="menu-row" role="menuitem" aria-haspopup aria-expanded={open === which} onClick={(e) => enter(which, e)}>
        <Glyph id={which === 'charts' ? 'graphs-diagram' : 'package'} className="menu-icon" />
        <span>{label}</span>
        <i className="menu-more" aria-hidden="true" />
      </button>
      {open === which && page(
        <div className={`board-menu sub ${which === 'charts' ? 'objects-charts' : 'objects-mine'} ${leftward ? 'leftward' : ''}`} role="menu" aria-label={label}>{rows}</div>
      )}
    </div>
  );
  const toolRow = ([t, icon, label]: typeof OBJECTS[number]) => (
    <div key={t} className="menu-item" onPointerEnter={() => hover(null)}>
      <button className={`menu-row ${tool === t ? 'on' : ''}`} role="menuitem" title="Клик — выбрать, или перетащите на доску"
        onPointerDown={(e) => press((at) => (at ? editor.dropItem(t, at) : onPick(t)), e, canvas => paintToolPreview(canvas, editor, t, editor.cam.z))}>
        <ObjectIcon id={icon} className="menu-icon" />
        <span>{label}</span>
      </button>
    </div>
  );
  return (
    <div ref={ref} className="board-menu objects-menu drill-menu" role="menu" aria-label="Объекты" {...rootEvents}>
      {objects.filter(([t]) => t !== 'opinion').map(toolRow)}
      {labOn('tableChart') && level('charts', interfaceText('Графики'), chartKinds.map(([kind, , label, icon]) => (
        <div key={kind} className="menu-item">
          <button className="menu-row" role="menuitem" title="Клик — в середину экрана, или перетащите на доску"
            onPointerDown={e => press(at => placeChartExample(editor, kind, at), e,
              canvas => paintObjectPreview(canvas, editor, chartExample(kind)))}>
            <ObjectIcon id={icon} className="menu-icon" />
            <span>{interfaceText(label)}</span>
          </button>
        </div>
      )))}
      {objects.filter(([t]) => t === 'opinion').map(toolRow)}
      <div className="menu-item" onPointerEnter={() => hover(null)}>
        <button className="menu-row" role="menuitem" title="Клик — в середину экрана, или перетащите на доску"
          onPointerDown={e => press(at => editor.addCard(at), e, canvas => paintObjectPreview(canvas, editor, cardLayout()))}>
          <PanelIcon name="topic" className="menu-icon" />
          <span>Карточка</span>
        </button>
      </div>
      {(mine.length > 0 || doc.length > 0) && <div className="menu-line" />}
      {level('mine', 'Мои объекты', mine.map((o) => row(o.id, o.name, (at) => editor.placeMyObject(o.id, at),
        () => ask(`Удалить «${o.name}» из «Мои объекты»? На досках его копии останутся.`, () => dropMyObject(o.id)), undefined, o.data)))}
      {level('doc', 'Объекты документа', doc.map((c) => row(c.id, c.text || 'Объект', (at) => editor.addObject(c.id, at),
        () => ask(`Удалить «${c.text || 'Объект'}» из объектов этой доски? Его копии на доске останутся.`, () => editor.board.update(c.id, { obj: undefined })),
        () => editor.keepObject(c.id))))}
    </div>
  );
}
