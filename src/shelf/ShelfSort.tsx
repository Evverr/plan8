import { useEscape } from '../ui/useEscape';
import { useEffect, useRef, useState } from 'react';
import { PanelIcon } from '../ui/PanelIcon';
import { SORTS, type SortBy } from './boards';

export function ShelfSort({ sort, onSort, favorites, onFavorites }: {
  sort: SortBy; onSort: (value: SortBy) => void;
  favorites: boolean; onFavorites?: () => void;
}) {
  const title = favorites ? 'Избранное' : (SORTS.find(option => option.id === sort) ?? SORTS[0]).label;
  return <SortHeading title={title}
    label="Сортировка досок" options={SORTS} sort={sort} onSort={onSort} favorites={favorites} onFavorites={onFavorites} />;
}

export function SortHeading<T extends string>({ title, label, options, sort, onSort, favorites, onFavorites }: {
  title: string; label: string; options: readonly { id: T; label: string }[];
  sort: T; onSort: (value: T) => void; favorites?: boolean; onFavorites?: () => void;
}) {
  const [open, setOpen] = useState(false);
  useEscape(open, () => { setOpen(false); trigger.current?.focus(); });
  const wrap = useRef<HTMLDivElement>(null), trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    // Safari blurs the checked button before the clicked option receives its click.
    // Close only on an actual pointer press or focus transfer outside the menu.
    const outside = (e: Event) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    wrap.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus();
    window.addEventListener('pointerdown', outside);
    window.addEventListener('focusin', outside);
    return () => {
      window.removeEventListener('pointerdown', outside);
      window.removeEventListener('focusin', outside);
    };
  }, [open]);
  return <div className="shelf-sort-heading" ref={wrap}>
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
            <span>Избранное</span>
            {favorites && <PanelIcon name="check-m" className="menu-icon home-sort-check" />}
          </button>
        </div>
      </>}
    </div>}
  </div>;
}
