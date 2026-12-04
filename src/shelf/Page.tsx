import plus from './assets/page-plus.svg';
import { PanelIcon } from '../ui/PanelIcon';
import { pageColor } from './boards';
export { PAGE_COLORS, pageColor } from './boards';

export const PAGE_COLOR_NAMES: Record<string, string> = {
  gray: 'Светло-серый', red: 'Красный', orange: 'Оранжевый', yellow: 'Жёлтый',
  green: 'Зелёный', teal: 'Бирюзовый', blue: 'Синий', purple: 'Фиолетовый', pink: 'Розовый',
};
/** Figma Org / Page. The preview stays live; its coloured corner and White layer retain their geometry. */
export function PagePreview({ color, thumb }: { color?: string; thumb: string | null }) {
  return <span className="page-preview" style={{ '--page-color': pageColor(color) } as React.CSSProperties} aria-hidden="true">
    <span className="page-corner" />
    <span className="page-white" />
    {thumb
      ? <span className="page-thumbnail"><img src={thumb} alt="" draggable={false} /></span>
      : <span className="page-paper" />}
  </span>;
}

export function PagePlaceholder({ action }: { action?: 'trash' | 'delete' }) {
  return <span className="page-placeholder" aria-hidden="true">
    <span className="page-placeholder-base">
      <span data-active={!action}>Новая доска</span>
      <span data-active={action === 'trash'}>В корзину</span>
      <span data-active={action === 'delete'}>Удалить навсегда</span>
    </span>
    <img className={`page-placeholder-plus ${!action ? 'visible' : ''}`} src={plus} alt="" draggable={false} />
    <PanelIcon name="trashcan" className={`page-placeholder-action ${action === 'trash' ? 'visible' : ''}`} />
    <PanelIcon name="cross" className={`page-placeholder-action ${action === 'delete' ? 'visible' : ''}`} />
  </span>;
}
