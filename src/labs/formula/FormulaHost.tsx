import { useEscape } from '../../ui/useEscape';
import { useEffect, useRef, useState } from 'react';
import { interfaceText as tr } from '../../i18n/english';
import type { Editor } from '../../editor/editor';
import type { Item } from '../../model/types';
import type { FormulaDialog } from './FormulaDialog';

type Session = { token: number; item?: Item; Dialog?: typeof FormulaDialog; error?: boolean };

export function FormulaHost({ editor }: { editor: Editor }) {
  const [session, set] = useState<Session>();
  const layer = useRef<HTMLDivElement>(null);
  const request = useRef(0);
  useEffect(() => {
    const open = async (event: Event) => {
      const { id } = (event as CustomEvent<{ id?: string }>).detail;
      const item = id ? editor.board.get(id) : undefined;
      if (id && !item?.formula) return;
      const token = ++request.current;
      set({ token, item });
      try {
        const { FormulaDialog } = await import('./FormulaDialog');
        if (token === request.current) set({ token, item, Dialog: FormulaDialog });
      } catch {
        if (token === request.current) set({ token, item, error: true });
      }
    };
    window.addEventListener('planx:formula', open);
    return () => { request.current++; window.removeEventListener('planx:formula', open); };
  }, [editor]);
  const close = () => {
    const el = layer.current;
    if (!session || !el || el.inert || session.token !== request.current) return;
    request.current++;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return set(undefined);
    // Keep MathLive mounted during the fade. A cloned dialog loses its editable field.
    el.inert = true;
    const fade = el.animate([{ opacity: getComputedStyle(el).opacity }, { opacity: 0 }],
      { duration: 200, easing: 'ease-out', fill: 'forwards' });
    fade.onfinish = () => {
      if (layer.current !== el) return;
      el.dataset.morphOut = '';
      set(undefined);
    };
  };
  useEscape(!!session, close);
  if (!session) return null;
  const { Dialog, item, error } = session;
  return <div key={session.token} ref={layer} className="modal-dim formula-layer" onKeyDown={e => e.stopPropagation()} onKeyUp={e => e.stopPropagation()} onPaste={e => e.stopPropagation()} onCopy={e => e.stopPropagation()} onCut={e => e.stopPropagation()}>
    {Dialog ? <Dialog editor={editor} item={item} close={close} /> : error ?
      <div className="modal" role="alert"><div className="modal-body">
        {tr('Не удалось открыть редактор формул')}
        <div className="modal-foot"><button autoFocus className="btn" onClick={close}>{tr('Отмена')}</button></div>
      </div></div> :
      <div className="formula-loading" role="status">
        {tr('Формулы…')} <button autoFocus className="btn" onClick={close}>{tr('Отмена')}</button>
      </div>}
  </div>;
}
