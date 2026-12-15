import plus from './assets/page-plus.svg';
import { PanelIcon } from '../ui/PanelIcon';
import { LIGHT_COLORS } from '../model/types';
import { pageColor } from './boards';
export { PAGE_COLORS, pageColor } from './boards';

export const PAGE_COLOR_NAMES: Record<string, string> = {
  gray: 'Светло-серый', red: 'Красный', orange: 'Оранжевый', yellow: 'Жёлтый',
  green: 'Зелёный', teal: 'Бирюзовый', blue: 'Синий', purple: 'Фиолетовый', pink: 'Розовый',
};

// Keep the stored board colour independent of the current theme.
const DARK_PAGE_COLORS: Record<string, string> = {
  [LIGHT_COLORS.gray]: '#343434', [LIGHT_COLORS.red]: '#5A2718', [LIGHT_COLORS.orange]: '#4E3011',
  [LIGHT_COLORS.yellow]: '#47380D', [LIGHT_COLORS.green]: '#2C472B', [LIGHT_COLORS.teal]: '#224441',
  [LIGHT_COLORS.blue]: '#233A4E', [LIGHT_COLORS.purple]: '#392E62', [LIGHT_COLORS.pink]: '#532144',
};

export function PagePreview({ color, thumb }: { color?: string; thumb: string | null }) {
  const light = pageColor(color);
  const style = { '--page-color': light, '--page-dark-color': DARK_PAGE_COLORS[light] } as React.CSSProperties;
  return <span className="page-preview" style={style} aria-hidden="true">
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
