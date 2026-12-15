import shade from './assets/folder-shade.svg';
import frontEffect from './assets/folder-front-effect.svg';
import placeholder from './assets/folder-placeholder.svg';
import plus from './assets/folder-plus.svg';
import { FOLDER_PALETTE } from './boards';

// Display the matching swatch for folders saved with earlier palettes.
const LEGACY_COLORS: Record<string, keyof typeof FOLDER_PALETTE> = {
  '#4A7FC1': 'blue', '#4786D4': 'blue', '#55ACFB': 'blue',
  '#E0A93A': 'yellow', '#E6A72D': 'yellow', '#F9CE56': 'yellow',
  '#D46A8A': 'pink', '#DE587F': 'pink', '#E85FBE': 'pink', '#E0572E': 'pink',
  '#8A68C4': 'purple', '#8666BD': 'purple', '#7E5CF9': 'purple',
  '#3C9A72': 'green', '#3D9A72': 'green', '#7FD07B': 'green', '#77D5CC': 'green',
  '#5B6271': 'gray', '#686F7E': 'gray', '#787878': 'gray', '#212121': 'gray',
  '#B38B5D': 'brown', '#BC8A4F': 'brown', '#F2A14F': 'brown', '#D0693F': 'brown',
  '#FF6767': 'red', '#E15959': 'red', '#F05D5D': 'red',
};
export const folderColor = (color: string): string => FOLDER_PALETTE[LEGACY_COLORS[color.toUpperCase()]]?.color ?? color;

/** Figma Org / Folder: separate back, animated sheets and front, with a dynamic colour and title. */
export function Folder({ color, sheets, title, count = 0 }: { color: string; sheets: (string | null)[]; title: string; count?: number }) {
  const [first, second, third] = sheets;
  const previews = sheets.length === 1 ? [null, first, null]
    : sheets.length === 2 ? [first, null, second]
    : [first, second, third];
  return (
    <span className="fd" style={{ '--folder': folderColor(color) } as React.CSSProperties}>
      <span className="fd-back" />
      <img className="fd-shade" src={shade} alt="" draggable={false} />
      <span className="fd-sheets" data-count={sheets.length}>
        {previews.map((url, i) => (
          <span key={i} className="fd-sheet">{url && <img src={url} alt="" draggable={false} />}</span>
        ))}
      </span>
      <span className="fd-front">
        <img className="fd-front-effect" src={frontEffect} alt="" draggable={false} />
        {count > 0 && <span className="fd-total" aria-hidden="true">{count}</span>}
        <span className="fd-count">{title}</span>
      </span>
    </span>
  );
}

export function FolderPlaceholder() {
  return <span className="fd fd-new" aria-hidden="true">
    <img className="fd-placeholder" src={placeholder} alt="" draggable={false} />
    <img className="fd-plus" src={plus} alt="" draggable={false} />
    <span className="fd-new-label">Новая папка</span>
  </span>;
}
