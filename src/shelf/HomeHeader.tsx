import { personalApp } from '../labs/desktop';
import { useEscape } from '../ui/useEscape';
import { offlineApp } from '../offline';
import { useEffect, useRef, useState, type MouseEvent, type ReactNode, type RefObject } from 'react';
import { PanelIcon } from '../ui/PanelIcon';
import { Glyph } from '../ui/glyphs';
import { navigate } from '../route';
import { readText, writeText } from '../storage';
import { currentLocale, setLocale } from '../i18n/english';
import menuIcon from './assets/menu.svg';
import planLogo from './assets/plan-logo-3.svg';
import planLogoDark from './assets/plan-logo-3-dark.svg';
import planLogoOutline from './assets/plan-logo-outline.svg';

const OUTLINE_KEY = 'planx-shelf-logo-outline';

function HeaderMenu({ language = false, children }: { language?: boolean; children: ReactNode }) {
  const label = language ? 'Язык' : 'Меню';
  const [open, setOpen] = useState(false);
  useEscape(open, () => { setOpen(false); trigger.current?.focus(); });
  const focusOnOpen = useRef(false);
  const wrap = useRef<HTMLDivElement>(null), trigger = useRef<HTMLButtonElement>(null);
  const focusFirst = () => wrap.current?.querySelector<HTMLButtonElement>('.home-menu:not(.gone) .menu-row')?.focus();
  useEffect(() => {
    if (!open) return;
    // A touch can blur a button before its click, with no next focus target.
    const outside = (e: Event) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    const close = () => setOpen(false);
    window.addEventListener('pointerdown', outside);
    window.addEventListener('focusin', outside);
    window.addEventListener('popstate', close);
    if (focusOnOpen.current) focusFirst();
    return () => {
      window.removeEventListener('pointerdown', outside);
      window.removeEventListener('focusin', outside);
      window.removeEventListener('popstate', close);
    };
  }, [open]);
  return <div className="home-menu-wrap" ref={wrap}>
    <button ref={trigger} className={language ? 'home-language-button' : 'home-menu-button'}
      aria-label={label} title={language ? label : undefined} aria-expanded={open} aria-haspopup="menu"
      onClick={(e) => { focusOnOpen.current = e.detail === 0; setOpen(!open); }}
      onKeyDown={(e) => {
        if (e.key !== 'ArrowDown') return;
        e.preventDefault();
        focusOnOpen.current = true;
        if (open) focusFirst();
        else setOpen(true);
      }}>
      {language ? <Glyph id="earth" /> : <img src={menuIcon} alt="" />}
    </button>
    {open && <div className={language ? 'home-menu board-menu plain check-menu' : 'home-menu board-menu'}
      role="menu" aria-label={language ? label : 'Главное меню'}
      onClick={(e) => { if ((e.target as Element).closest('.menu-row')) setOpen(false); }}
      onKeyDown={(e) => {
        const items = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>(':scope > .menu-item > button'));
        const index = items.indexOf(document.activeElement as HTMLButtonElement);
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); items[(index + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length]?.focus(); }
      }}>
      {children}
    </div>}
  </div>;
}

export function HomeHeader({ query, onQuery, onHome, searchRef, feedback, trashEnabled, columns, onPreview }: {
  query: string; onQuery: (value: string) => void; searchRef: RefObject<HTMLInputElement>;
  onHome: () => void; feedback: boolean; trashEnabled: boolean; columns: boolean; onPreview?: () => void;
}) {
  const [outline, setOutline] = useState(() => readText(OUTLINE_KEY) === '1');
  const tagline = 'ПРОСТРАНСТВО ДЛЯ ИДЕЙ';
  const taglineMenu = onPreview && ((e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    onPreview();
  });
  // The home background is plain now; clear a previously selected pattern during hot reload too.
  useEffect(() => { delete document.documentElement.dataset.shelfBackground; }, []);
  useEffect(() => {
    const blurSearch = (e: PointerEvent) => {
      if (!(e.target as Element | null)?.closest?.('.shelf-search')) searchRef.current?.blur();
    };
    window.addEventListener('pointerdown', blurSearch);
    return () => window.removeEventListener('pointerdown', blurSearch);
  }, [searchRef]);
  const go = (page: string) => navigate(`${location.pathname}?page=${page}`);
  const locale = currentLocale();
  return <header className="shelf-head">
    <div className="shelf-head-inner">
      <div className="home-brand-group">
        <HeaderMenu>
          <div className="menu-item"><button className="menu-row" role="menuitem" onClick={onHome}><PanelIcon name="home" className="menu-icon" /><span>Домой</span></button></div>
          <div className="menu-item"><button className="menu-row" role="menuitem" onClick={() => go('profile')}><PanelIcon name="person" className="menu-icon" /><span>Профиль</span></button></div>
          <div className="menu-item"><button className="menu-row" role="menuitem" onClick={() => go('settings')}><Glyph id="service" className="menu-icon" /><span>Настройки</span></button></div>
          {onPreview && <div className="menu-item"><button className="menu-row" role="menuitem" onClick={onPreview}><PanelIcon name="palette" className="menu-icon" /><span>Настройка тёмной темы</span></button></div>}
          {personalApp() && <div className="menu-item"><button className="menu-row" role="menuitem" onClick={() => go('integrations')}><PanelIcon name="activity" className="menu-icon" /><span>Интеграции</span></button></div>}
          {!offlineApp && <div className="menu-item"><button className="menu-row" role="menuitem" onClick={() => go('ai')}><Glyph id="ai-stars" className="menu-icon" /><span>Настройка AI</span></button></div>}
          <div className="menu-item"><button className="menu-row" role="menuitem" onClick={() => go('help')}><PanelIcon name="question" className="menu-icon" /><span>Помощь</span></button></div>
          {feedback && <div className="menu-item"><button className="menu-row" role="menuitem" onClick={() => navigate(`${location.pathname}?wishlist`)}><PanelIcon name="message" className="menu-icon" /><span>Фидбек</span></button></div>}
          <div className="menu-item"><button className="menu-row" role="menuitem" onClick={() => go('about')}><Glyph id="info-circle" className="menu-icon" /><span>О программе</span></button></div>
          {trashEnabled && <>
            <div className="menu-line" />
            <div className="menu-item"><button className="menu-row" role="menuitem" onClick={() => navigate(`${location.pathname}?trash`)}><PanelIcon name="trashcan" className="menu-icon" /><span>Корзина</span></button></div>
          </>}
        </HeaderMenu>
        <a className="home-brand" href={location.pathname} aria-label="На главную" onClick={(e) => {
            if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) { e.preventDefault(); onHome(); }
          }}>
          {columns && outline ? <img className="home-logo home-logo-outline" src={planLogoOutline} alt="Plan" draggable={false} /> : <>
            <img className="home-logo home-logo-light" src={planLogo} alt="Plan" draggable={false} />
            <img className="home-logo home-logo-dark" src={planLogoDark} alt="" aria-hidden="true" draggable={false} />
          </>}
          {!columns && <span className="home-tagline" aria-hidden="true" onContextMenu={taglineMenu}>{tagline}</span>}
        </a>
        {columns && <button type="button" className="home-tagline" aria-pressed={outline}
          onClick={() => {
            writeText(OUTLINE_KEY, outline ? null : '1');
            setOutline(!outline);
          }} onContextMenu={taglineMenu}>{tagline}</button>}
      </div>
      <div className="shelf-tools">
        <div className="shelf-search">
          <input ref={searchRef} type="search" autoComplete="off" aria-label="Найти доску или папку" value={query} onChange={(e) => onQuery(e.target.value)} />
          {query && <button className="search-clear" type="button" aria-label="Очистить поиск"
            onClick={() => { onQuery(''); searchRef.current?.focus(); }}><PanelIcon name="cross" /></button>}
          <span className="search-lens" aria-hidden="true" />
        </div>
        <HeaderMenu language>
          {([['ru', 'Русский'], ['en', 'English']] as const).map(([code, name]) => (
            <div className="menu-item" key={code}>
              <button className={`menu-row task-check${locale === code ? ' on' : ''}`} role="menuitemradio"
                aria-checked={locale === code} onClick={() => setLocale(code)}>
                <span lang={code} translate="no">{name}</span>
                <PanelIcon name="check-m" style={locale === code ? undefined : { visibility: 'hidden' }} />
              </button>
            </div>
          ))}
        </HeaderMenu>
      </div>
    </div>
  </header>;
}
