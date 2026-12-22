import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Editor } from '../editor/editor';
import type { Item } from '../model/types';
import { interfaceText as tr } from '../i18n/english';
import { useEscape } from '../ui/useEscape';
import { PanelIcon } from '../ui/PanelIcon';
import { isLocked, labOn } from './labs';
import { embedUrl, webDraft, type WebObject, type WebRequest } from './embed';
import { Mermaid } from './Mermaid';
import './embed.css';

function blocked(editor: Editor, item: Item) {
  return isLocked(item) || !!(item.host && isLocked(editor.board.get(item.host)));
}

export function WebObjects({ editor }: { editor: Editor }) {
  const [request, setRequest] = useState<WebRequest>();
  const close = useCallback(() => setRequest(undefined), []);
  useEffect(() => {
    const open = (event: Event) => {
      const detail = (event as CustomEvent<{ editor: Editor; request: WebRequest }>).detail;
      if (detail.editor === editor) setRequest(detail.request);
    };
    window.addEventListener('planx:web-object', open);
    return () => window.removeEventListener('planx:web-object', open);
  }, [editor]);
  if (!request || !labOn(request.kind)) return null;
  const item = 'id' in request ? editor.board.get(request.id) : undefined;
  if ('id' in request && (!item || item.webObject?.kind !== request.kind || blocked(editor, item))) return null;
  const current = item?.webObject;
  if ('id' in request && request.interact && current?.kind === 'embed') {
    const url = embedUrl(current.url);
    if (url) return <LiveSite editor={editor} id={request.id} url={url} close={close} />;
  }
  const save = (webObject: WebObject, dimensions?: { w: number; h: number }) => {
    let id: string;
    if ('at' in request) {
      const data = { ...webDraft(request.kind), ...dimensions, webObject };
      const next = editor.newItem('rect', request.at.x - data.w / 2, request.at.y - data.h / 2, data);
      editor.addItem(next);
      id = next.id;
    } else {
      const now = editor.board.get(request.id);
      if (!now || blocked(editor, now) || now.webObject?.kind !== request.kind) return close();
      editor.board.update(now.id, { webObject });
      id = now.id;
    }
    editor.setSelection(webObject.kind === 'embed' ? [] : [id]);
    if (webObject.kind === 'embed') setRequest({ id, kind: 'embed', interact: true });
    else close();
  };
  const title = tr(request.kind === 'embed' ? 'Встраивание' : 'Текстовая диаграмма');
  return <WebDialog title={title} close={close} wide={request.kind === 'mermaid'}>
    {request.kind === 'embed' ?
      <Address initial={current?.kind === 'embed' ? current.url : undefined} close={close} save={url => save({ kind: 'embed', url })} /> :
      <Mermaid initial={current?.kind === 'mermaid' ? current.code : undefined} close={close} save={(code, { preview, w, h }) => {
        const k = Math.min(720 / w, 480 / h);
        save({ kind: 'mermaid', code, preview }, { w: Math.max(100, Math.round(w * k)), h: Math.max(80, Math.round(h * k)) });
      }} />}
  </WebDialog>;
}

function WebDialog({ title, close, wide, children }: {
  title: string; close: () => void; wide: boolean; children: React.ReactNode;
}) {
  useEscape(true, close);
  return <div className="modal-dim web-layer" onPointerDown={e => { if (e.target === e.currentTarget) close(); }}
    onKeyDown={e => e.stopPropagation()} onKeyUp={e => e.stopPropagation()} onPaste={e => e.stopPropagation()}
    onCopy={e => e.stopPropagation()} onCut={e => e.stopPropagation()}>
    <div className={'modal pop web-dialog' + (wide ? ' wide' : '')} role="dialog" aria-modal="true" aria-label={title}>
      <div className="modal-head">
        <h2>{title}</h2>
        <button className="ib" aria-label={tr('Закрыть')} onClick={close}><PanelIcon name="cross" /></button>
      </div>
      <div className="modal-body">{children}</div>
    </div>
  </div>;
}

function Address({ initial, save, close }: { initial?: string; save: (value: string) => void; close: () => void }) {
  const [draft, setDraft] = useState(initial ?? '');
  const url = embedUrl(draft);
  return <form onSubmit={e => { e.preventDefault(); if (url) save(url); }}>
    <label>{tr('Ссылка или код iframe')}
      <textarea value={draft} autoFocus spellCheck={false} autoComplete="off" rows={3} maxLength={16384}
        placeholder="https://…" onChange={e => setDraft(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && url) { e.preventDefault(); save(url); } }} />
    </label>
    <p className="muted" aria-live="polite">{tr(draft.trim() && !url ?
      'Укажите HTTPS-ссылку или код iframe с HTTPS-адресом.' : 'Некоторые сайты не разрешают встраивание. Для них можно открыть ссылку в новой вкладке.')}</p>
    <div className="modal-foot">
      <button className="btn" type="button" onClick={close}>{tr('Отмена')}</button>
      <button className="btn primary" type="submit" disabled={!url}>{tr(initial ? 'Применить' : 'Добавить')}</button>
    </div>
  </form>;
}

// The site exists only while this visitor interacts with it. Never load a shared board's URLs on startup.
function LiveSite({ editor, id, url, close }: { editor: Editor; id: string; url: string; close: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const actions = useRef<HTMLDivElement>(null);
  // If another participant changes the URL, require a new local double-click.
  const [opened] = useState(url);
  useEscape(true, close);
  useLayoutEffect(() => {
    const el = box.current!, bar = actions.current!;
    const position = () => {
      const item = editor.board.get(id);
      if (!editor.canvas || !item || item.webObject?.kind !== 'embed' || item.webObject.url !== opened ||
          blocked(editor, item) || !editor.shown().some(it => it.id === id)) {
        close();
        return;
      }
      const r = editor.canvas.getBoundingClientRect(), p = editor.toScreen(item), z = editor.cam.z;
      const x = r.left + p.x, y = r.top + p.y, w = item.w * z, h = item.h * z;
      Object.assign(el.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px',
        transform: 'rotate(' + (item.rot ?? 0) + 'deg)', borderRadius: (item.rad ?? 14) * z + 'px' });
      bar.style.left = Math.max(8, Math.min(innerWidth - bar.offsetWidth - 8, x + w - bar.offsetWidth)) + 'px';
      bar.style.top = Math.max(8, Math.min(innerHeight - 54, y - 54)) + 'px';
    };
    const away = (event: Event) => {
      if (!el.contains(event.target as Node) && !bar.contains(event.target as Node)) close();
    };
    position();
    editor.overlays.add(position);
    window.addEventListener('pointerdown', away, true);
    return () => { editor.overlays.delete(position); window.removeEventListener('pointerdown', away, true); };
  }, [editor, id, opened, close]);
  const host = new URL(opened).hostname;
  return <>
    <div className="live-site" ref={box}>
      <iframe title={host} sandbox="allow-scripts" referrerPolicy="strict-origin" src={opened} />
    </div>
    <div className="site-actions pop" ref={actions}>
      <a href={opened} rel="noopener noreferrer" target="_blank" title={tr('Открыть в новой вкладке')}>{host} ↗</a>
      <button autoFocus className="btn primary" onClick={close}>{tr('Готово')}</button>
    </div>
  </>;
}
