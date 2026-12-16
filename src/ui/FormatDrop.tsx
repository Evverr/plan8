import { useRef, type ReactNode, type RefObject } from 'react';
import { FONT_SIZES } from '../canvas/text';
import { useTransientPanelDrag } from './transientPanelDrag';

type Floating = {
  box: RefObject<HTMLDivElement>;
  spot: { x: number; y: number } | null;
};

/** A control with its menu below it, or floating outside a scrollable settings panel. */
export function Drop({ open, menu, grid, params, children, floating }: {
  open: boolean; menu: ReactNode; grid?: boolean; params?: boolean; children: ReactNode; floating?: Floating;
}) {
  const pop = useRef<HTMLDivElement>(null);
  const ref = floating?.box ?? pop;
  const drag = useTransientPanelDrag(ref, String(open));
  return (
    <div className="tf-drop">
      {children}
      {open && <div ref={ref} className={`tf-menu ${grid ? 'grid' : ''} ${params ? 'params-menu' : ''}`} role="menu" data-nosort data-transient-panel
        style={floating ? { left: floating.spot?.x, top: floating.spot?.y, visibility: floating.spot ? undefined : 'hidden' } : undefined}
        onPointerDownCapture={drag.onPointerDownCapture} onClickCapture={drag.onClickCapture}>{params ? <div className="params-list">{menu}</div> : menu}</div>}
    </div>
  );
}

export function FontSizeDrop({ open, value, onPick, children, floating }: {
  open: boolean; value: number; onPick: (size: number) => void; children: ReactNode; floating?: Floating;
}) {
  return (
    <Drop open={open} floating={floating} menu={FONT_SIZES.map(size => (
      <button key={size} className={`tf-item num ${size === value ? 'on' : ''}`} onClick={() => onPick(size)}>{size}</button>
    ))}>{children}</Drop>
  );
}
