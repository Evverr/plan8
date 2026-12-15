import { PanelIcon } from '../PanelIcon';
import type { DropOut } from '../sortable';
import { railItemNow, type RailItem } from './RailItemsContext';
import { railAnchorFromButton } from './railPopup';

export function hiddenToolClass(hidden: string[], items: Record<string, RailItem>): string {
  return hidden.some(key => key !== 'call' && items[key]?.solid) ? 'has-active-tool' : '';
}

export function VerticalRailButton({ item, onUsed }: { item: RailItem; onUsed?: () => void }) {
  return (
    <button className={`fb ${item.id === 'call' ? 'call-btn' : ''} ${item.active ? 'on' : ''} ${item.solid ? 'solid-on' : ''}`}
      data-rail-source={item.source} title={item.title} aria-label={item.id === 'call' ? 'Звонок' : item.title.replace(/ \(.*\)$/, '')} aria-pressed={item.active}
      aria-expanded={item.expanded} disabled={item.disabled}
      onClick={(event) => {
        (railItemNow(item.id) ?? item).onClick(railAnchorFromButton(event.currentTarget));
        onUsed?.();
      }}>
      <PanelIcon name={item.icon} />
      {item.id === 'call' && item.solid && <span className="call-signal" aria-hidden="true" />}
      {!!item.count && <span className="call-count">{item.count}</span>}
    </button>
  );
}

/** Both rails use the live owner of an item when it is dragged onto the board. */
export const sharedRailDropOut = (): DropOut => ({
  can: (id) => !!railItemNow(id)?.onDropToBoard,
  preview: (id) => {
    const item = railItemNow(id);
    return item?.preview ?? (item ? <span className="tp-icon"><PanelIcon name={item.icon} /></span> : null);
  },
  hold: (id) => railItemNow(id)?.hold?.() ?? false,
  over: (id, at) => railItemNow(id)?.over?.(at),
  drop: (id, at) => railItemNow(id)?.onDropToBoard?.(at),
});
