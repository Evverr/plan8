import { useEscape } from '../ui/useEscape';
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { Editor } from '../editor/editor';
import { isOrdinaryFrame, type Item } from '../model/types';
import { createPortal } from 'react-dom';
import { layerRoot } from './sideViewport';
import { EmojiGrid, usePickerPosition } from './SwapPop';
import { PanelIcon } from '../ui/PanelIcon';
import { labOn, myId } from './labs';
import { readText, writeText } from '../storage';
import { toggleReaction } from './overlays';
import { startTidy, stopTidy, subscribeTidy, tidyMatches, tidyNow, type TidyShape } from './tidy';
import { holds } from './tidyMind';
import { alignItems, type AlignTo } from './align';

/** "Авторасположение" on the selection panel: lays what's selected out in a grid, and stays lit (the
 *  gaps' handles showing) while that's what's selected; pressed again, it's off. For one mind map node,
 *  everything growing from it laid out afresh as a mind map lays it out. */
export function TidyButton({ editor, mind }: { editor: Editor; mind?: string }) {
  const t = useSyncExternalStore(subscribeTidy, tidyNow), on = mind ? holds(editor) : !!t && tidyMatches(editor);
  return (
    <button className={`ib ${on ? 'on' : ''}`} title="Авторасположение" aria-label="Авторасположение" aria-pressed={on}
      onClick={() => { if (mind) editor.tidyMind(mind); else if (on) stopTidy(); else startTidy(editor); editor.requestRender(); }}>
      <PanelIcon name="apps" />
    </button>
  );
}

const ALIGNS: Array<[AlignTo, 'align-items-left' | 'align-items-center' | 'align-items-right' | 'align-items-top' | 'align-items-middle' | 'align-items-bottom', string]> = [
  ['left', 'align-items-left', 'По левому краю'], ['center', 'align-items-center', 'По центру'], ['right', 'align-items-right', 'По правому краю'],
  ['top', 'align-items-top', 'По верхнему краю'], ['middle', 'align-items-middle', 'По середине'], ['bottom', 'align-items-bottom', 'По нижнему краю'],
];

/** «Авторасположение» in the three ways (in a grid, in a row, in a column), with the
 *  ways to line up: each lit while what's picked is laid out so, a press again turning it off. */
const TIDIES: Array<[TidyShape, 'apps' | 'columns', string, React.CSSProperties?]> = [
  ['grid', 'apps', 'Авторасположение по сетке'], ['row', 'columns', 'Авторасположение по горизонтали'], ['col', 'columns', 'Авторасположение по вертикали', { transform: 'rotate(90deg)' }],
];

/** "Выравнивание" on the selection panel: a button opening the six ways to line what's selected up,
 *  across and down, and, with «Авторасположение» on, the three ways to lay it out; it stays open to try
 *  one after another. */
export function AlignButton({ editor, tidy: withTidy }: { editor: Editor; tidy?: boolean }) {
  const t = useSyncExternalStore(subscribeTidy, tidyNow), on = !!t && tidyMatches(editor);
  // (Its left edge level with the panel's it opens from.)
  const popRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const pop = popRef.current, wrap = pop?.parentElement, bar = wrap?.closest('.bar');
    if (!pop || !wrap || !bar) return;
    pop.style.transform = 'none';
    pop.style.left = `${Math.round(bar.getBoundingClientRect().left - wrap.getBoundingClientRect().left)}px`;
  });
  const shapeOn = (s: TidyShape) => on && (t!.cols === 1 ? s === 'col' : t!.cols === t!.ids.length ? s === 'row' : s === 'grid');
  const [open, setOpen] = useState(false);
  useEscape(open, () => setOpen(false));
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    window.addEventListener('pointerdown', close, true);
    return () => window.removeEventListener('pointerdown', close, true);
  }, [open]);
  return (
    <div ref={ref} className="op-wrap">
      <button className={`ib ${open ? 'on' : ''}`} title="Выравнивание" aria-label="Выравнивание" aria-expanded={open} onClick={() => setOpen(!open)}>
        <PanelIcon name="align-items-left" />
      </button>
      {open && (
        <div ref={popRef} className="op-pop align-pop" data-nosort role="toolbar" aria-label="Выравнивание">
          {withTidy && TIDIES.map(([shape, icon, title, style]) => (
            <button key={shape} className={`ib ${shapeOn(shape) ? 'on' : ''}`} title={title} aria-label={title} aria-pressed={shapeOn(shape)}
              onClick={() => { if (shapeOn(shape)) stopTidy(); else { stopTidy(); startTidy(editor, shape); } editor.requestRender(); }}><PanelIcon name={icon} style={style} /></button>
          ))}
          {withTidy && <span className="align-cell"><span className="sep" /></span>}
          {ALIGNS.map(([to, icon, title], i) => <span key={to} className="align-cell">
            {i === 3 && <span className="sep" />}
            <button className="ib" title={title} aria-label={title} onClick={() => alignItems(editor, to)}><PanelIcon name={icon} /></button>
          </span>)}
        </div>
      )}
    </div>
  );
}

const LOCK_HINT_KEY = 'planx-hidden-lock-hint-seen';
let lockHintShown = false;

/** "Замок" on the selection panel: locks what's selected in place, or unlocks it if it all is. */
export function LockButton({ editor, items }: { editor: Editor; items: Item[] }) {
  const locked = items.every((i) => i.lock);
  const title = locked ? 'Открепить' : 'Закрепить (не сдвинуть и не удалить)';
  return (
    <button className={`ib ${locked ? 'on' : ''}`} title={title} aria-label={title} aria-pressed={locked}
      onClick={event => {
        const showHint = !locked && !labOn('lockIcon') && !lockHintShown && !readText(LOCK_HINT_KEY);
        const anchor = showHint ? event.currentTarget.getBoundingClientRect() : null;
        editor.board.transact(() => items.forEach(i => editor.board.update(i.id, {
          lock: locked ? undefined : true,
          // Older frames derived their contents from overlap. Remember only what is here now.
          ...(!locked && isOrdinaryFrame(i) && !i.members && { members: editor.membersOf(i) }),
        })));
        if (!locked) editor.setSelection([]);
        if (!anchor) return;
        lockHintShown = true;
        writeText(LOCK_HINT_KEY, '1');
        window.dispatchEvent(new CustomEvent('planx:confirm', { detail: {
          anchor, messageLayout: true, only: true,
          text: 'Замок скрыт. Разблокировать объект можно только через меню правой кнопки мыши. Выберите «Разблокировать».',
          action: 'Понятно', ok: () => {},
        } }));
      }}>
      <PanelIcon name={locked ? 'lock-l' : 'unlock-l'} />
    </button>
  );
}

/** The same emoji picker as the flag, with reactions applied to the whole selection. */
export function ReactButton({ editor, items }: { editor: Editor; items: Item[] }) {
  const [anchor, setAnchor] = useState<DOMRect>();
  const button = useRef<HTMLButtonElement>(null);
  const popup = usePickerPosition(anchor);
  useEscape(!!anchor, () => setAnchor(undefined));
  useEffect(() => {
    if (!anchor) return;
    const close = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!button.current?.contains(target) && !popup.current?.contains(target)) setAnchor(undefined);
    };
    window.addEventListener('pointerdown', close, true);
    return () => window.removeEventListener('pointerdown', close, true);
  }, [anchor, popup]);
  const me = myId();
  return (
    <div className="op-wrap">
      <button ref={button} className={`ib ${anchor ? 'on' : ''}`} title="Реакция" aria-label="Реакция" aria-expanded={!!anchor}
        onClick={e => setAnchor(anchor ? undefined : e.currentTarget.getBoundingClientRect())}>
        <PanelIcon name="heart" />
      </button>
      {anchor && createPortal(
        <div ref={popup} className="pop swap-pop emoji react-pop" data-nosort role="dialog" aria-label="Реакции">
          <EmojiGrid selected={id => items.every(it => it.rx?.[id]?.includes(me))}
            count={id => items.length === 1 ? items[0].rx?.[id]?.length ?? 0 : 0}
            pick={id => toggleReaction(editor, items.map(it => it.id), id)} />
        </div>, layerRoot()
      )}
    </div>
  );
}
