import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Editor } from '../editor/editor';
import { uid, type Item } from '../model/types';
import { interfaceText as tr } from '../i18n/english';
import { useEscape } from '../ui/useEscape';
import { PanelIcon } from '../ui/PanelIcon';
import { isLocked, labOn } from './labs';
import { diagramSize, embedUrl, registerSiteWindow, webDraft, type WebObject, type WebRequest } from './embed';
import { Mermaid } from './Mermaid';
import './embed.css';

function blocked(editor: Editor, item: Item) {
  return isLocked(item) || !!(item.host && isLocked(editor.board.get(item.host)));
}

type Site = { id: string; url: string; name: string };
type SiteFailure = 'blocked' | 'failed';

export function WebObjects({ editor }: { editor: Editor }) {
  const [request, setRequest] = useState<WebRequest>();
  // Open pages belong to this visit, never to the shared board or its undo history.
  const [sites, setSites] = useState<Site[]>([]);
  const [active, setActive] = useState<string>();
  const enabled = labOn('embed');
  const close = useCallback(() => setRequest(undefined), []);
  const finish = useCallback(() => setActive(undefined), []);
  const forget = useCallback((site: Site) => {
    setSites(prev => prev.filter(s => s !== site));
    setActive(id => id === site.id ? undefined : id);
  }, []);
  const activate = useCallback((id: string) => {
    const item = editor.board.get(id);
    if (!labOn('embed') || !item || blocked(editor, item) || item.webObject?.kind !== 'embed') return;
    const url = embedUrl(item.webObject.url);
    if (!url || url !== item.webObject.url) return;
    const name = 'plan-embed-' + uid();
    setSites(prev => prev.some(s => s.id === id && s.url === url)
      ? prev : [...prev.filter(s => s.id !== id), { id, url, name }]);
    setActive(id);
    setRequest(undefined);
  }, [editor]);
  useEffect(() => {
    if (!enabled) {
      setSites([]);
      setActive(undefined);
    }
  }, [enabled]);
  useEffect(() => {
    const open = (event: Event) => {
      const { editor: owner, request: next } = (event as CustomEvent<{ editor: Editor; request: WebRequest }>).detail;
      if (owner !== editor) return;
      if (next.kind === 'embed' && 'id' in next && next.interact) activate(next.id);
      else {
        finish();
        setRequest(next);
      }
    };
    window.addEventListener('planx:web-object', open);
    return () => window.removeEventListener('planx:web-object', open);
  }, [editor, activate, finish]);
  return <>
    {enabled && sites.map(site => <LiveSite key={site.name} editor={editor} site={site}
      active={active === site.id} finish={finish} forget={forget} />)}
    {request && labOn(request.kind) && <WebObjectDialog editor={editor} request={request} close={close} activate={activate} />}
  </>;
}

function WebObjectDialog({ editor, request, close, activate }: {
  editor: Editor; request: WebRequest; close: () => void; activate: (id: string) => void;
}) {
  const item = 'id' in request ? editor.board.get(request.id) : undefined;
  if ('id' in request && (!item || item.webObject?.kind !== request.kind || blocked(editor, item))) return null;
  const current = item?.webObject;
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
    if (webObject.kind === 'embed') activate(id);
    else close();
  };
  const title = tr(request.kind === 'embed' ? 'Встраивание' : 'Текстовая диаграмма');
  return <WebDialog title={title} close={close} wide={request.kind === 'mermaid'}>
    {request.kind === 'embed' ?
      <Address initial={current?.kind === 'embed' ? current.url : undefined} close={close} save={url => save({ kind: 'embed', url })} /> :
      <Mermaid initial={current?.kind === 'mermaid' ? current.code : undefined} close={close} save={(code, { preview, w, h }) => {
        save({ kind: 'mermaid', code, preview }, diagramSize(w, h));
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

function LiveSite({ editor, site, active, finish, forget }: {
  editor: Editor; site: Site; active: boolean; finish: () => void; forget: (site: Site) => void;
}) {
  const { id, url, name } = site;
  const [failure, setFailure] = useState<SiteFailure>();
  const box = useRef<HTMLDivElement>(null);
  const actions = useRef<HTMLDivElement>(null);
  useEscape(active, finish);
  useLayoutEffect(() => {
    // The host can identify a failed frame. A timeout or an iframe load event
    // alone cannot tell a slow external page from a blocked one.
    const failed = (event: Event) => {
      const detail = (event as CustomEvent<{ name: string; reason: SiteFailure }>).detail;
      if (detail?.name === name) setFailure(detail.reason === 'blocked' ? 'blocked' : 'failed');
    };
    window.addEventListener('planx:embed-failed', failed);
    return () => window.removeEventListener('planx:embed-failed', failed);
  }, [name]);
  useLayoutEffect(() => {
    if (active) setFailure(prev => prev === 'failed' ? undefined : prev);
  }, [active]);
  useLayoutEffect(() => {
    const el = box.current!, bar = actions.current, canvas = editor.canvas;
    if (!canvas) return;
    el.inert = !active;
    const unregister = registerSiteWindow(canvas, id, url);
    // The editor reuses the visible list while panning and zooming.
    let lastShown: Item[] | undefined, index = -1;
    const position = () => {
      const item = editor.board.get(id);
      // A replacement URL from another participant needs a new local double-click.
      if (editor.looking || !item || item.webObject?.kind !== 'embed' || item.webObject.url !== url) {
        forget(site);
        return;
      }
      const shown = editor.shown();
      if (shown !== lastShown) {
        lastShown = shown;
        index = shown.findIndex(it => it.id === id);
      }
      el.hidden = index < 0 || !!item.hid || !!(item.host && editor.board.get(item.host)?.hid);
      if (active && (el.hidden || blocked(editor, item))) finish();
      if (el.hidden) return;
      const r = canvas.getBoundingClientRect(), p = editor.toScreen(item), z = editor.cam.z;
      const x = r.left + p.x, y = r.top + p.y, w = item.w * z, h = item.h * z;
      if (failure) el.style.setProperty('--site-scale', String(Math.min(1.4, w / 440, h / 220)));
      Object.assign(el.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px',
        zIndex: active ? '' : String(index - shown.length),
        transform: 'rotate(' + (item.rot ?? 0) + 'deg)', borderRadius: (item.rad ?? 14) * z + 'px' });
      if (!bar) return;
      bar.style.left = Math.max(8, Math.min(innerWidth - bar.offsetWidth - 8, x + w - bar.offsetWidth)) + 'px';
      bar.style.top = Math.max(8, Math.min(innerHeight - 54, y - 54)) + 'px';
    };
    const away = (event: Event) => {
      if (!el.contains(event.target as Node) && !bar?.contains(event.target as Node)) finish();
    };
    position();
    editor.overlays.add(position);
    editor.requestRender();
    if (active) window.addEventListener('pointerdown', away, true);
    return () => {
      unregister();
      editor.overlays.delete(position);
      window.removeEventListener('pointerdown', away, true);
      editor.requestRender();
    };
  }, [editor, site, id, url, active, failure, finish, forget]);
  const host = new URL(url).hostname;
  return <>
    <div className={'live-site' + (active ? '' : ' passive')} ref={box}>
      {failure ? <div className="site-fallback">
        <PanelIcon name="developer-resources" />
        <strong title={host}>{host}</strong>
        <span role="status">{tr(failure === 'blocked' ? 'Сайт не разрешает встраивание.' : 'Не удалось загрузить сайт на доске.')}</span>
        {active ? <a className="btn primary" href={url} target="_blank" rel="noopener noreferrer">{tr('Открыть в браузере')}</a>
          : <small>{tr(failure === 'blocked' ? 'Дважды нажмите, чтобы увидеть ссылку.' : 'Дважды нажмите, чтобы повторить попытку.')}</small>}
      </div> : <iframe name={name} title={host} sandbox="allow-scripts" referrerPolicy="strict-origin" src={url}
        tabIndex={active ? 0 : -1} onError={() => setFailure('failed')} />}
    </div>
    {active && <div className="site-actions pop" ref={actions}>
      <a href={url} rel="noopener noreferrer" target="_blank" title={tr('Открыть в новой вкладке')}>{host} ↗</a>
      <button autoFocus className="btn primary" onClick={finish}>{tr('Готово')}</button>
    </div>}
  </>;
}
