import { useEscape } from '../ui/useEscape';
import { truncatedTitle } from '../ui/truncatedTitle';
import { popupText } from '../ui/popupText';
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import type { Connection } from '../collab/connection';
import { PanelIcon } from '../ui/PanelIcon';
import { railAnchorFromButton, railPopupPlacement, type RailAnchor } from '../ui/panels/railPopup';
import { Call } from './call';

/** One call per board connection (see call.ts). */
const calls = new WeakMap<Connection, Call>();
const callOf = (conn: Connection): Call => {
  let c = calls.get(conn);
  if (!c) calls.set(conn, (c = new Call(conn)));
  return c;
};

/**
 * «Аудиозвонок» (src/labs): the button on the right panel. Pressed, into the call (or, it being full, its
 * popup, to ask in); in it, the popup by it: who's in it (lit as they speak), the microphone, leaving.
 * It opens by itself for someone asking in, and for a word to me.
 */
export function useCallButton(conn: Connection) {
  const call = callOf(conn);
  useSyncExternalStore(call.subscribe, () => call.version);
  const [open, setOpen] = useState(false);
  const anchor = useRef<RailAnchor | null>(null), pop = useRef<HTMLDivElement>(null);
  const members = call.members(), on = !!call.state.on, askers = call.askers(), count = members.length + (on ? 1 : 0);
  // Dismissing a join request neither refuses it nor opens the same popup again on the next update.
  const [dismissed, setDismissed] = useState<number[]>([]);
  const shown = open || askers.some(m => !dismissed.includes(m.id)) || !!call.notice;
  useEffect(() => {
    if (dismissed.some(id => !askers.some(m => m.id === id))) {
      setDismissed(dismissed.filter(id => askers.some(m => m.id === id)));
    }
  }, [askers, dismissed]);
  useEscape(shown, () => {
    setDismissed(askers.map(m => m.id));
    setOpen(false);
    call.readNotice();
  });

  // Off the board (another one opened), out of its call.
  useEffect(() => () => { if (call.state.on) call.leave(); }, [call]);

  // A press elsewhere closes it (not while someone's asking in).
  useEffect(() => {
    if (!shown) return;
    const away = (e: PointerEvent) => {
      if (pop.current?.contains(e.target as Node) || (e.target as Element).closest?.('.call-btn')) return;
      if (!askers.length) { setOpen(false); call.readNotice(); }
    };
    window.addEventListener('pointerdown', away, true);
    return () => { window.removeEventListener('pointerdown', away, true); };
  }, [shown, askers.length, call]);

  // Keep the rail meter live without rerendering the board when the popup is closed.
  const [levels, setLevels] = useState<Map<number | 'me', number>>(new Map());
  useEffect(() => {
    if (!on) return;
    const style = document.documentElement.style;
    const t = window.setInterval(() => {
      const next = call.levels();
      const peak = Math.max(0, ...next.values());
      style.setProperty('--call-signal', String(0.05 + 0.85 * peak));
      if (shown) setLevels(next);
    }, 100);
    return () => {
      clearInterval(t);
      style.removeProperty('--call-signal');
    };
  }, [shown, on, call]);

  // Keep the call alive even when its button moves into overflow or changes rails.
  const [at, setAt] = useState<{ left: number; top: number; side: "left" | "right" } | null>(null);
  const visible = shown && (on || call.full() || askers.length > 0 || !!call.notice);
  useLayoutEffect(() => {
    if (!visible) return;
    const place = () => {
      const btn = document.querySelector<HTMLElement>('.tools .call-btn, .tools-more .call-btn');
      const target = btn?.offsetWidth ? railAnchorFromButton(btn) : anchor.current;
      const w = pop.current?.offsetWidth ?? 260, h = pop.current?.offsetHeight ?? 100;
      const side = target && railPopupPlacement(target, innerWidth);
      const x = side && side.left !== 'auto' ? side.left : innerWidth - w - (side && side.right !== 'auto' ? side.right : 12);
      const y = target ? target.button.top + (target.button.height - h) / 2 : 60;
      const left = Math.max(12, Math.min(innerWidth - w - 12, x));
      const top = Math.max(12, Math.min(innerHeight - h - 12, y));
      const railSide = side?.side ?? 'right';
      setAt(old => old?.left === left && old.top === top && old.side === railSide ? old : { left, top, side: railSide });
    };
    place();
    const t = window.setInterval(place, 300);
    return () => clearInterval(t);
  }, [visible, on, count, askers.length, call.notice]);

  // A primary press hangs up. Keep microphone controls accessible after dismissing the popup.
  useEffect(() => {
    if (!on) return;
    const controls = (event: MouseEvent) => {
      const button = (event.target as Element).closest?.<HTMLElement>('.call-btn.solid-on');
      if (!button) return;
      event.preventDefault();
      event.stopPropagation();
      anchor.current = railAnchorFromButton(button);
      setOpen(true);
    };
    window.addEventListener('contextmenu', controls, true);
    return () => window.removeEventListener('contextmenu', controls, true);
  }, [on]);

  const finish = () => { call.leave(); call.readNotice(); setOpen(false); };
  const micLabel = call.state.muted ? 'Включить микрофон' : 'Выключить микрофон';
  const press = (where: RailAnchor) => {
    anchor.current = where;
    if (on) { finish(); return; }
    setOpen(true);
    if (!call.full()) void call.join();
  };
  const speaking = (id: number | 'me') => (levels.get(id) ?? 0) > 0.08;

  return {
    on, shown, count, press,
    title: on ? 'Завершить звонок (правая кнопка — управление микрофоном)' : count ? `Присоединиться к звонку (в нём ${count})` : 'Начать звонок',
    popup: visible && createPortal(
        <div ref={pop} className="pop call-pop" role="dialog" aria-label="Звонок"
          data-rail-side={at?.side ?? 'right'} style={at ? { left: at.left, top: at.top } : { visibility: 'hidden' }}>
          {call.notice && <p className="call-notice">{popupText(call.notice)}</p>}
          {on && (
            <ul className="call-people">
              <li className={speaking('me') ? 'speaking' : ''}><i style={{ background: conn.me.color }} /><span className="call-name" onPointerOver={truncatedTitle}>{conn.me.name}</span>
                <button className="btn call-mute" title={micLabel} aria-label={micLabel} onClick={() => call.toggleMute()}>
                  <PanelIcon name={call.state.muted ? 'microphone-off' : 'microphone'} className={call.state.muted ? 'muted' : undefined} />
                </button>
              </li>
              {members.map((m) => (
                <li key={m.id} className={`${speaking(m.id) ? 'speaking' : ''} ${call.connected(m.id) ? '' : 'joining'}`}>
                  <i style={{ background: m.color }} /><span className="call-name" onPointerOver={truncatedTitle}>{m.name}</span>
                  {m.muted && <PanelIcon name="microphone-off" className="call-muted" />}
                </li>
              ))}
            </ul>
          )}
          {askers.map((m) => (
            <div key={m.id} className="call-ask">
              <p><b className="call-name" onPointerOver={truncatedTitle}>{m.name}</b> хочет присоединиться</p>
              <div className="row">
                <button className="btn" onClick={() => call.refuse(m.id)}>Не сейчас</button>
                <button className="btn" onClick={() => call.admit(m.id)}>Пустить</button>
              </div>
            </div>
          ))}
          {on ? (
            <div className="row">
              <button className="btn primary call-leave" onClick={finish}>Завершить</button>
            </div>
          ) : call.full() && (
            <>
              <p>{popupText('В звонке уже')} {members.length} {members.length < 5 ? 'человека' : 'человек'}</p>
              <div className="row">
                {call.isAsking()
                  ? <><span className="call-wait">Ждём ответа…</span><button className="btn" onClick={() => call.stopAsking()}>Отменить</button></>
                  : <button className="btn primary" onClick={() => call.ask()}>Попроситься</button>}
              </div>
            </>
          )}
        </div>,
        document.body,
      ),
  };
}
