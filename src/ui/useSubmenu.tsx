import { useEscape } from './useEscape';
import { useLayoutEffect, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import { device } from '../device';
import { PanelIcon } from './PanelIcon';

/** Desktop menus open alongside their parent. Phones reuse the outer scroll area. */
export function useSubmenu() {
  const phone = device.kind === 'phone';
  const [sub, setSub] = useState<string | null>(null);
  useEscape(!!sub, () => setSub(null));
  const parent = useRef<{ menu: HTMLElement; button: HTMLButtonElement; scroll: number } | null>(null);

  useLayoutEffect(() => {
    if (!parent.current) return;
    const { menu, button, scroll } = parent.current;
    menu.scrollTop = sub ? 0 : scroll;
    if (!sub) {
      if (button.closest('.board-menu') === menu) delete menu.dataset.pageTop;
      button.focus({ preventScroll: true });
      parent.current = null;
    }
  }, [sub]);

  // Attach only to the outer menu. All flyouts are descendants, including those
  // positioned outside its bounds. Closing its first child removes the whole branch.
  const closeTimer = useRef<number>();
  const cancelClose = () => window.clearTimeout(closeTimer.current);
  useLayoutEffect(() => cancelClose, []);
  const rootEvents = phone ? {} : {
    onPointerEnter: cancelClose,
    onPointerLeave(event: PointerEvent) {
      if (event.pointerType === 'touch' || !sub) return;
      cancelClose();
      closeTimer.current = window.setTimeout(() => setSub(null), 1000);
    },
  };

  const hover = (label: string | null) => { if (!phone) setSub(label); };
  const enter = (label: string, event: MouseEvent<HTMLButtonElement>) => {
    if (phone) {
      const button = event.currentTarget;
      const menu = button.closest<HTMLElement>('.board-menu:not(.sub)');
      if (menu) {
        menu.dataset.pageTop ??= String(menu.getBoundingClientRect().top);
        parent.current = { menu, button, scroll: menu.scrollTop };
      }
    }
    setSub(label);
  };
  const page = (children: ReactNode) => phone ? (
    <div className="phone-menu-page">
      <button type="button" className="menu-row phone-menu-back" role="menuitem" onClick={() => setSub(null)}>
        <PanelIcon name="chevron-left" className="menu-icon" />Назад
      </button>
      {children}
    </div>
  ) : children;

  return { sub, hover, enter, page, rootEvents };
}
