import { useEffect, useRef, useState } from 'react';
import { PanelIcon } from '../ui/PanelIcon';
import { SORTS, type SortBy } from './boards';

export function ShelfSort({ sort, onSort, inFolder = false, favorites, onFavorites }: {
  sort: SortBy; onSort: (value: SortBy) => void; inFolder?: boolean;
  favorites: boolean; onFavorites?: () => void;
}) {
  return <SortHeading title={favorites ? 'Избранное' : inFolder ? 'Все доски папки' : 'Все доски'}
    label="Сортировка досок" options={SORTS} sort={sort} onSort={onSort} favorites={favorites} onFavorites={onFavorites} />;
}

export function SortHeading<T extends string>({ title, label, options, sort, onSort, favorites, onFavorites }: {
  title: string; label: string; options: readonly { id: T; label: string }[];
  sort: T; onSort: (value: T) => void; favorites?: boolean; onFavorites?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null), trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setOpen(false); trigger.current?.focus(); }
    };
    wrap.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus();
    window.addEventListener('pointerdown', outside);
    window.addEventListener('keydown', escape);
    return () => {
      window.removeEventListener('pointerdown', outside);
      window.removeEventListener('keydown', escape);
    };
  }, [open]);
  return <div className="shelf-sort-heading" ref={wrap} onBlur={(e) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node)) setOpen(false);
  }}>
    <h2 className="shelf-title"><button ref={trigger} className="shelf-sort-trigger" aria-haspopup="menu" aria-expanded={open}
      onClick={() => setOpen(!open)} onKeyDown={(e) => {
        if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); }
      }}>{title}<PanelIcon name="chevron-down" /></button></h2>
    {open && <div className="board-menu plain shelf-sort-menu" role="menu" aria-label={label} onKeyDown={(e) => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      e.preventDefault();
      const items = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('button'));
      const index = items.indexOf(document.activeElement as HTMLButtonElement);
      items[(index + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length]?.focus();
    }}>
      {options.map((item) => <div className="menu-item" key={item.id}>
        <button className="menu-row" role="menuitemradio" aria-checked={!favorites && sort === item.id}
          onClick={() => { onSort(item.id); setOpen(false); trigger.current?.focus(); }}>
          <span>{item.label}</span>{!favorites && sort === item.id && <PanelIcon name="check-m" className="menu-icon home-sort-check" />}
        </button>
      </div>)}
      {onFavorites && <>
        <div className="menu-line" />
        <div className="menu-item">
          <button className="menu-row" role="menuitemradio" aria-checked={favorites}
            onClick={() => { onFavorites(); setOpen(false); trigger.current?.focus(); }}>
            <span>Избранное</span><PanelIcon name="star" className="favorite-icon" />
            {favorites && <PanelIcon name="check-m" className="menu-icon home-sort-check" />}
          </button>
        </div>
      </>}
    </div>}
  </div>;
}
