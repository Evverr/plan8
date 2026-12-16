import { useEscape } from '../ui/useEscape';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ColorChoices } from '../ui/ColorChoices';
import type { Editor } from '../editor/editor';
import { STAGE_COLORS, STAGE_TINTS, cardsByColumn, deleteStage, setStage, stageName } from './kanban';

const names: Record<string,string> = {graphite:'Графитовый',gray:'Серый',red:'Красный',orange:'Оранжевый',yellow:'Жёлтый',green:'Зелёный',teal:'Аквамариновый',blue:'Голубой',purple:'Фиолетовый',pink:'Розовый'};
const choices = STAGE_COLORS.map(key => ({ color: STAGE_TINTS[key], name: names[key] }));

export function KanbanStage({ editor }: { editor: Editor; zoom: number }) {
  const [at, setAt] = useState<{ id: string; i: number; name: string; initial: string; color: string } | null>(null);
  useEscape(!!at, () => setAt(null));
  useEffect(() => {
    const open = (e: Event) => {
      const {id,i} = (e as CustomEvent<{id:string;i:number}>).detail;
      const stage = editor.board.get(id)?.kb?.[i];
      if (stage) setAt({id,i,name:stageName(stage),initial:stageName(stage),color:stage.c});
    };
    window.addEventListener('planx:stage', open);
    return () => window.removeEventListener('planx:stage', open);
  }, [editor]);
  const f = at ? editor.board.get(at.id) : undefined, stage = f?.kb?.[at!.i];
  if (!at || !f || !stage) return null;
  const n = f.kb!.length;
  const drop = () => {
    const cards = cardsByColumn(editor.board, f)[at.i].length;
    setAt(null);
    if (!cards) { deleteStage(editor.board, f, at.i); return; }
    window.dispatchEvent(new CustomEvent('planx:confirm', { detail: {
      text: `Удалить стадию «${stageName(stage)}» и карточки в ней (${cards}) у всех участников? Отменить можно через Ctrl+Z`, action: 'Удалить',
      ok: () => { const now = editor.board.get(f.id); if (now) deleteStage(editor.board, now, at.i); },
    } }));
  };
  return createPortal(
    <div className="shelf-backdrop stage-backdrop" onPointerDown={e=>{if(e.target===e.currentTarget)setAt(null);}}
      onKeyDown={e=>{e.stopPropagation();if(e.key==='Escape')setAt(null);}}>
      <form className="shelf-dialog stage-pop" role="dialog" aria-modal="true" aria-label="Стадия"
        onSubmit={e=>{
          e.preventDefault();
          const current=editor.board.get(at.id);
          if(current?.kb?.[at.i] && at.name.trim()) setStage(editor.board,current,at.i,{...(at.name.trim() !== at.initial && {n:at.name.trim()}),c:at.color});
          setAt(null);
        }}>
        <h3>Стадия канбана</h3>
        <input className="shelf-input stage-name" autoFocus value={at.name} aria-label="Название стадии"
          placeholder="Название стадии" onFocus={e=>e.currentTarget.select()} onChange={e=>setAt({...at,name:e.target.value})}/>
        <div className="cover-label">Цвет</div>
        <ColorChoices choices={choices} value={STAGE_TINTS[at.color] ?? ''}
          onChange={color=>setAt({...at,color:STAGE_COLORS[choices.findIndex(c=>c.color===color)]})}/>
        <div className="row">
          <button type="button" className="btn stage-delete" disabled={n<2} onClick={drop}>Удалить</button>
          <button type="button" className="btn" onClick={()=>setAt(null)}>Отмена</button>
          <button type="submit" className="btn primary" disabled={!at.name.trim()}>Сохранить</button>
        </div>
      </form>
    </div>,
    document.body,
  );
}
