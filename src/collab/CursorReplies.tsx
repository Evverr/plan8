import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { PEER_COLORS, type Connection } from './connection';
import { readText, writeText } from '../storage';
import type { Editor } from '../editor/editor';
import type { Point } from '../canvas/geometry';
import { isDark } from '../model/color';
import './cursorReplies.css';

const IDLE = 3000, FADE = 1050;
const openEvent = 'planx:cursor-reply';
const lastColorKey = 'planx-last-reply-color';
let lastColor = '';

function nextReplyColor() {
  const previous = readText(lastColorKey) ?? lastColor;
  lastColor = PEER_COLORS[(PEER_COLORS.indexOf(previous) + 1) % PEER_COLORS.length];
  writeText(lastColorKey, lastColor);
  return lastColor;
}

function Bubble({ x, y, color, fading, children }: {
  x: number; y: number; color: string; fading: boolean; children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    const right = x + 18 + el.offsetWidth <= innerWidth - 6;
    const below = y + 18 + el.offsetHeight <= innerHeight - 6;
    el.style.left = Math.max(6, right ? x + 18 : x - 8 - el.offsetWidth) + 'px';
    el.style.top = Math.max(6, below ? y + 18 : y - 8 - el.offsetHeight) + 'px';
  });
  return <div ref={ref} className="cursor-reply" style={{ background: color, color: isDark(color) ? '#fff' : '#000',
    opacity: fading ? 0 : 0.9, transitionDuration: fading ? FADE + 'ms' : '0ms' }}>{children}</div>;
}

export function CursorReplies({ editor, conn, showPeers }: { editor: Editor; conn: Connection; showPeers: boolean }) {
  const [text, setText] = useState<string | null>(null);
  const [color, setColor] = useState(conn.me.color);
  const [fading, setFading] = useState(false);
  const [composing, setComposing] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  // Idle boards need no React updates for ordinary pointer movement.
  const cursor = useSyncExternalStore(conn.subscribe, () => text === null ? null : conn.localCursor());
  const peers = useSyncExternalStore(conn.subscribe, () => {
    const list = conn.peers();
    return showPeers && list.some(p => p.reply) ? list : null;
  });
  useEffect(() => {
    const open = () => {
      if (!editor.canvas) return;
      if (!conn.localCursor()) conn.setCursor(editor.toWorld(editor.canvas.clientWidth / 2, editor.canvas.clientHeight / 2));
      setColor(nextReplyColor());
      setText('');
      setFading(false);
      input.current?.focus();
    };
    window.addEventListener(openEvent, open);
    return () => { window.removeEventListener(openEvent, open); conn.setReply(null); };
  }, [conn, editor]);
  useEffect(() => {
    conn.setReply(text ? { text, fading, color } : null);
  }, [conn, text, fading, color]);
  useEffect(() => {
    if (!text || composing) return;
    const timer = window.setTimeout(() => {
      if (fading) setText(null);
      else setFading(true);
    }, fading ? FADE : IDLE);
    return () => clearTimeout(timer);
  }, [text, fading, composing]);
  if (!editor.canvas || (text === null && !peers)) return null;
  const canvas = editor.canvas.getBoundingClientRect();
  const screen = (point: Point) => {
    const p = editor.toScreen(point);
    return { x: canvas.left + p.x, y: canvas.top + p.y };
  };
  return <>
    {peers?.map(p => {
      if (!p.reply) return null;
      const pos = screen(p.reply.at);
      if (pos.x < 0 || pos.y < 0 || pos.x > innerWidth || pos.y > innerHeight) return null;
      return <Bubble key={p.id} x={pos.x} y={pos.y + (p.cursor ? 24 : 0)} color={p.reply.color} fading={p.reply.fading}>
        <span>{p.reply.text}</span>
      </Bubble>;
    })}
    {text !== null && cursor && <Bubble {...screen(cursor)} color={color} fading={fading}>
      <span aria-hidden="true">{text + '\u200b'}</span>
      <textarea ref={input} autoFocus rows={1} aria-label="Временная реплика" value={text} maxLength={280}
        spellCheck={false} autoCorrect="off"
        onChange={e => { setFading(false); setText(e.target.value); }}
        onCompositionStart={() => { setComposing(true); setFading(false); }}
        onCompositionEnd={() => setComposing(false)}
        onBlur={() => { setComposing(false); if (!text) setText(null); }}
        onKeyDown={e => {
          e.stopPropagation();
          if (e.nativeEvent.isComposing) return;
          if (e.key === 'Escape') { e.preventDefault(); setText(null); }
          if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.currentTarget.blur(); }
        }} />
    </Bubble>}
  </>;
}
