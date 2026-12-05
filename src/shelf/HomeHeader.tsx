import { useEffect, useRef, useState, type RefObject } from 'react';
import { PanelIcon } from '../ui/PanelIcon';
import { Glyph } from '../ui/glyphs';
import { navigate } from '../route';
import searchIcon from './assets/search.svg';
import menuIcon from './assets/menu.svg';
import planLogo from './assets/plan-logo.svg';
import planLogoDark from './assets/plan-logo-dark.svg';

export function HomeHeader({ query, onQuery, onHome, searchRef, feedback, trashEnabled }: {
  query: string; onQuery: (value: string) => void; searchRef: RefObject<HTMLInputElement>;
  onHome: () => void; feedback: boolean; trashEnabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const focusOnOpen = useRef(false);
  const wrap = useRef<HTMLDivElement>(null), trigger = useRef<HTMLButtonElement>(null);
  // The home background is plain now; clear a previously selected pattern during hot reload too.
  useEffect(() => { delete document.documentElement.dataset.shelfBackground; }, []);
  useEffect(() => {
    const blurSearch = (e: PointerEvent) => {
      if (!(e.target as Element | null)?.closest?.('.shelf-search')) searchRef.current?.blur();
    };
    window.addEventListener('pointerdown', blurSearch);
    return () => window.removeEventListener('pointerdown', blurSearch);
  }, [searchRef]);
  useEffect(() => {
    if (!open) return;
    // A touch can blur a button before its click, with no next focus target.
    const outside = (e: Event) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); trigger.current?.focus(); } };
    const close = () => setOpen(false);
    window.addEventListener('pointerdown', outside);
    window.addEventListener('focusin', outside);
    window.addEventListener('keydown', escape);
    window.addEventListener('popstate', close);
    if (focusOnOpen.current) wrap.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus();
    return () => {
      window.removeEventListener('pointerdown', outside);
      window.removeEventListener('focusin', outside);
      window.removeEventListener('keydown', escape);
      window.removeEventListener('popstate', close);
    };
  }, [open]);
  const go = (page: string) => { setOpen(false); navigate(`${location.pathname}?page=${page}`); };
  return <header className="shelf-head">
    <div className="shelf-head-inner">
      <a className="home-brand" href={location.pathname} aria-label="На главную" onClick={(e) => {
          if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) { e.preventDefault(); setOpen(false); onHome(); }
        }}>
        <img className="home-logo home-logo-light" src={planLogo} alt="Plan" draggable={false} />
        <img className="home-logo home-logo-dark" src={planLogoDark} alt="" aria-hidden="true" draggable={false} />
        <span className="home-tagline" aria-hidden="true">ПРОСТРАНСТВО ДЛЯ ИДЕЙ</span>
      </a>
      <div className="shelf-tools">
        <div className="shelf-search">
          <input ref={searchRef} type="search" aria-label="Найти доску или папку" value={query} onChange={(e) => onQuery(e.target.value)} />
          {query && <button className="shelf-search-clear" type="button" aria-label="Очистить поиск" title="Очистить поиск"
            onClick={() => { onQuery(''); searchRef.current?.focus(); }}><PanelIcon name="cross" /></button>}
          <img src={searchIcon} alt="" />
        </div>
        <div className="home-menu-wrap" ref={wrap}>
          <button ref={trigger} className="home-menu-button" aria-label="Меню" title="Меню" aria-expanded={open} aria-haspopup="menu"
            onClick={(e) => { focusOnOpen.current = e.detail === 0; setOpen(!open); }}
            onKeyDown={(e) => {
              if (e.key !== 'ArrowDown') return;
              e.preventDefault();
              focusOnOpen.current = true;
              if (open) wrap.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus();
              else setOpen(true);
            }}><img src={menuIcon} alt="" /></button>
          {open && <div className="home-menu board-menu" role="menu" aria-label="Главное меню" onKeyDown={(e) => {
            const items = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>(':scope > .menu-item > button'));
            const index = items.indexOf(document.activeElement as HTMLButtonElement);
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); items[(index + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length]?.focus(); }
          }}>
            <div className="menu-item"><button className="menu-row" role="menuitem" onClick={() => go('profile')}><Glyph id="user-profile" className="menu-icon" /><span>Профиль</span></button></div>
            <div className="menu-item"><button className="menu-row" role="menuitem" onClick={() => go('settings')}><PanelIcon name="settings" className="menu-icon" /><span>Настройки</span></button></div>
            <div className="menu-item"><button className="menu-row" role="menuitem" onClick={() => go('help')}><PanelIcon name="question" className="menu-icon" /><span>Помощь</span></button></div>
            {feedback && <div className="menu-item"><button className="menu-row" role="menuitem" onClick={() => { setOpen(false); navigate(`${location.pathname}?wishlist`); }}><PanelIcon name="message" className="menu-icon" /><span>Фидбек</span></button></div>}
            {trashEnabled && <div className="menu-item"><button className="menu-row" role="menuitem" onClick={() => { setOpen(false); navigate(`${location.pathname}?trash`); }}><PanelIcon name="trashcan" className="menu-icon" /><span>Корзина</span></button></div>}
          </div>}
        </div>
      </div>
    </div>
  </header>;
}
