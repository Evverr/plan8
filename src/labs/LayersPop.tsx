import { useEscape } from '../ui/useEscape';
import { PanelHeading } from '../ui/PanelHeading';
import { useEffect, useMemo, useReducer, useRef, useState, type CSSProperties } from 'react';
import type { Editor } from '../editor/editor';
import { PanelIcon } from '../ui/PanelIcon';
import { Glyph } from '../ui/glyphs';
import { addLayer, BASE, deleteLayer, ensureDefaultLayers, layerSummary, layersOf, moveToLayer, newItemLayer, pickLayer, renameLayer, reorderLayer, setLayerShown, useLayersMine } from './layers';
import { renderLayerPreview } from './layerPreview';

// The whole list accepts drops, including the gaps and the space above the first row.
function insertionIndex(list: HTMLDivElement, y: number): number {
  const rows = list.querySelectorAll('.layer-row');
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i].getBoundingClientRect();
    if (y < r.top + r.height / 2) return i;
  }
  return rows.length;
}

/** "Слои" (src/labs): blue ticks mark every shown layer; a click picks the destination for new items,
 *  a double click renames it, the hover arrow moves picked items, and the bin deletes it after confirmation. */
export function LayersPop({ editor, onClose, style, side }: { editor: Editor; onClose: () => void; style?: CSSProperties; side?: 'left' | 'right' }) {
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const mine = useLayersMine();
  const [renaming, setRenaming] = useState<string | null>(null);
  useEscape(!!renaming, () => setRenaming(null));
  const [scrollToEnd, setScrollToEnd] = useState(0);
  const [scrollHot, setScrollHot] = useState(false);
  const [dragging, setDragging] = useState<string | null>(null);
  const [dropAt, setDropAt] = useState<number | null>(null);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const layers = editor.board.doc.getMap('layers');
    layers.observe(redraw);
    const offs = [editor.board.subscribe(redraw), editor.subscribeUI(redraw)];
    ensureDefaultLayers(editor.board);
    return () => { layers.unobserve(redraw); offs.forEach((off) => off()); };
  }, [editor]);
  const layers = layersOf(editor.board), picked = editor.selection.size > 0;
  const { counts, selected } = layerSummary(editor.board, editor.selection);
  const active = newItemLayer(editor.board, false) ?? BASE;
  const activate = (id: string) => pickLayer(id);
  useEffect(() => {
    if (!scrollToEnd) return;
    list.current?.scrollTo({ top: list.current.scrollHeight, behavior: 'smooth' });
  }, [scrollToEnd, layers.length]);
  return (
    <div className="pop labs-pop layers-pop" role="dialog" aria-label="Слои" data-rail-side={side} style={style}>
      <PanelHeading title="Слои" onClose={onClose} />
      <div ref={list} className={`layers-list ${scrollHot ? 'scroll-hot' : ''}`}
        onDragOver={(e) => {
          if (!dragging) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
          const edge = insertionIndex(e.currentTarget, e.clientY);
          const from = layers.findIndex(l => l.id === dragging);
          setDropAt(edge === from || edge === from + 1 ? null : edge);
        }}
        onDragLeave={(e) => {
          if (!(e.relatedTarget instanceof Node) || !e.currentTarget.contains(e.relatedTarget)) setDropAt(null);
        }}
        onDrop={(e) => {
          if (!dragging) return;
          e.preventDefault();
          reorderLayer(editor, dragging, insertionIndex(e.currentTarget, e.clientY));
          setDragging(null); setDropAt(null);
        }}
        onPointerMove={(e) => {
          const hot = e.clientX >= e.currentTarget.getBoundingClientRect().right - 12;
          setScrollHot((was) => was === hot ? was : hot);
        }} onPointerLeave={() => setScrollHot(false)}>
        {layers.map((l) => (
          <div key={l.id} draggable={renaming !== l.id}
            aria-current={l.id === active ? 'true' : undefined}
            data-has-selection={selected.has(l.id) || undefined}
            className={`layer-row ${!mine.hidden.includes(l.id) ? 'on' : ''} ${l.id === active ? 'active' : ''} ${picked ? 'has-picked' : ''} ${dragging === l.id ? 'dragging' : ''}`}
            onClick={() => activate(l.id)}
            onDragStart={(e) => {
              if ((e.target as Element).closest('button, input')) { e.preventDefault(); return; }
              setDragging(l.id); setDropAt(null);
              e.dataTransfer.effectAllowed = 'move';
              e.dataTransfer.setData('text/plain', l.id);
              e.dataTransfer.setDragImage(e.currentTarget, e.currentTarget.offsetWidth / 2, e.currentTarget.offsetHeight / 2);
            }}
            onDragEnd={() => { setDragging(null); setDropAt(null); }}>
            <button className="layer-visibility" role="checkbox" aria-checked={!mine.hidden.includes(l.id)} aria-label={`Показывать «${l.name}»`}
              onClick={(e) => { e.stopPropagation(); setLayerShown(editor, l.id, mine.hidden.includes(l.id)); }}>
              {!mine.hidden.includes(l.id) ? <Glyph id="circle-check-solid" /> : <span className="layer-ring" />}
            </button>
            {renaming === l.id
              ? <input className="layer-name" autoFocus defaultValue={l.name} aria-label="Название слоя" onClick={(e) => e.stopPropagation()}
                  onBlur={(e) => { renameLayer(editor.board, l.id, e.target.value); setRenaming(null); }}
                  onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setRenaming(null); e.stopPropagation(); }} />
              : <span className="layer-name" onDoubleClick={() => setRenaming(l.id)}>{l.name}</span>}
            <LayerThumbnail editor={editor} layerId={l.id} version={editor.board.getVersion()} />
            <i className="layer-count">{counts.get(l.id) ?? 0}</i>
            <button className="layer-delete" title="Удалить слой" aria-label={`Удалить «${l.name}»`}
              onClick={(e) => {
                e.stopPropagation();
                const n = counts.get(l.id) ?? 0;
                if (!n) { deleteLayer(editor, l.id); return; }
                window.dispatchEvent(new CustomEvent('planx:confirm', { detail: {
                  text: `Удалить «${l.name}» и всё, что в нём (${n}), у всех участников? Отменить можно через Ctrl+Z`, action: 'Удалить',
                  at: { x: e.clientX, y: e.clientY }, ok: () => deleteLayer(editor, l.id),
                } }));
              }}>
              <PanelIcon name="trashcan" />
            </button>
            {picked && <button className="layer-here" title="Перенести выделенное в этот слой" aria-label={`Перенести выделенное в «${l.name}»`}
              onClick={(e) => { e.stopPropagation(); moveToLayer(editor, l.id); }}><Glyph id="log-in" /></button>}
          </div>
        ))}
        {dropAt !== null && <div className="layer-insertion" aria-hidden="true"
          style={{ top: `calc(4px + ${dropAt} * (var(--row-height) + var(--row-gap)))` }} />}
      </div>
      <button className="btn layers-add" onClick={() => { activate(addLayer(editor.board)); setScrollToEnd((n) => n + 1); }}>Новый слой</button>
    </div>
  );
}

function LayerThumbnail({ editor, layerId, version }: { editor: Editor; layerId: string; version: number }) {
  const src = useMemo(() => renderLayerPreview(editor, layerId), [editor, layerId, version]);
  return <span className="layer-preview" aria-hidden="true">{src && <img src={src} alt="" draggable={false} />}</span>;
}
