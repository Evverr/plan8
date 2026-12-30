import { diagramTools, type DiagramShape } from '../labs/diagramShapes';
import fileWithCheck from '../../assets/icon-set/file-with-check-2.svg?url';
import aiSolid from '../../assets/icon-set/ai-two-stars-solid.svg?url';
import receipt from '../../assets/icons/receipt.svg?url';
import design from '../../assets/icons/design.svg?url';
import headset from '../../assets/icons/headset.svg?url';
import noteCommentSolid from '../../assets/icons/note-comment-solid.svg?url';
import noteComment from '../../assets/icons/note-comment.svg?url';
// Icons for the Figma panels, exported as-is from the Figma file (Bitrix "Outline Icon Bold" set).
const ICON_URLS = import.meta.glob<string>('./panel-icons/*.svg', { eager: true, query: '?url', import: 'default' });

export type PanelIconName = DiagramShape
  | 'home' | 'person' | 'activity' | 'chart-pie' | 'chart-radar' | 'chart-funnel' | 'thread' | 'developer-resources'
  | 'tip-arrow' | 'tip-dot' | 'tip-ring' | 'tip-bar' | 'tip-triangle' | 'tapered-arrow' | 'feedback-arrow'
  | 'topic' | 'function' | 'constraints' | 'group' | 'ungroup' | 'collection'
  | 'undo' | 'redo' | 'search' | 'comment' | 'message' | 'text-off' | 'arrow-left' | 'arrow-right' | 'bold' | 'italic' | 'underline' | 'strike' | 'color' | 'marker'
  | 'align' | 'list' | 'columns' | 'columns-sidebar-pending-left' | 'image' | 'link' | 'clear' | 'paint' | 'sup' | 'sub' | 'up' | 'drop'
  | 'cursor' | 'design' | 'headset' | 'note-comment' | 'note-comment-solid' | 'ai-two-stars' | 'ai-two-stars-solid' | 'landscape-solid' | 'star-solid' | 'hand' | 'sticker' | 'text' | 'landscape' | 'circle-check' | 'maximize' | 'smile' | 'chevron-left'
  | 'moon' | 'sun' | 'zoom-in' | 'zoom-out' | 'screen' | 'screen-share' | 'question-l' | 'undo-on' | 'redo-on'
  | 'to-front' | 'to-back' | 'duplicate' | 'trashcan' | 'location' | 'circle-cross' | 'messenger' | 'crop' | 'pen' | 'highlighter' | 'eraser'
  | 'align-left' | 'align-center' | 'align-right' | 'bulleted-list' | 'numbered-list' | 'question' | 'ellipse' | 'frame' | 'microphone' | 'shape-line' | 'shape-cloud' | 'shape-cylinder' | 'triangle' | 'rhombus' | 'pentagon' | 'star' | 'plus' | 'cross' | 'plus-s' | 'minus-s' | 'branch' | 'more' | 'palette' | 'node-pool' | 'more-vertical' | 'chevron-down' | 'burger'
  | 'download' | 'file' | 'file-with-check-2' | 'apps' | 'borders' | 'hexagon' | 'long-hexagon' | 'parallelogram' | 'trapezoid' | 'arrow' | 'shape-cross' | 'settings' | 'component' | 'component-off' | 'line-straight' | 'line-elbow' | 'line-curve' | 'line-arc' | 'lightning-plus' | 'stress' | 'crm-required-consent' | 'phone-up' | 'phone-down' | 'microphone-off' | 'timer' | 'magic-wand' | 'meeting-point' | 'keyboard' | 'lock-l' | 'unlock-l' | 'like' | 'heart' | 'timeline' | 'package' | 'pen-nib' | 'cloud-download' | 'path' | 'align-items-left' | 'align-items-center' | 'align-items-right' | 'align-items-top' | 'align-items-middle' | 'align-items-bottom' | 'layers' | 'clock' | 'receipt' | 'book-open' | 'code' | 'collapse-m' | 'expand-m' | 'margins' | 'check-m' | 'flag'
  | 'sticker-solid' | 'circle-check-solid' | 'columns-solid' | 'package-solid' | 'pen-nib-solid' | 'image-solid' | 'smile-solid' | 'path-solid' | 'branch-solid' | 'comment-solid';

/** These come from the board icon set (assets/icons), drawn on a 24 grid; they're shown at 30 like the rest. */
const GRID24 = new Set<PanelIconName>([...diagramTools, 'list', 'moon', 'sun', 'zoom-in', 'zoom-out', 'screen', 'screen-share', 'question-l', 'undo-on', 'redo-on',
  'home', 'person', 'activity', 'thread', 'developer-resources', 'tapered-arrow', 'feedback-arrow', 'columns-sidebar-pending-left',
  'to-front', 'to-back', 'duplicate', 'trashcan', 'location', 'circle-cross', 'messenger', 'crop', 'pen', 'highlighter', 'eraser',
  'constraints', 'group', 'ungroup', 'collection', 'tip-arrow', 'tip-dot', 'tip-ring', 'tip-bar', 'tip-triangle',
  'bold', 'underline', 'link', 'align-left', 'align-center', 'align-right', 'bulleted-list', 'numbered-list', 'question', 'ellipse', 'frame', 'microphone', 'shape-line', 'shape-cloud', 'shape-cylinder', 'triangle', 'rhombus', 'pentagon', 'star', 'plus', 'cross', 'plus-s', 'minus-s', 'branch', 'more', 'palette', 'node-pool', 'more-vertical', 'chevron-down', 'burger',
  'download', 'file', 'file-with-check-2', 'apps', 'borders', 'hexagon', 'long-hexagon', 'parallelogram', 'trapezoid', 'arrow', 'shape-cross', 'settings', 'component', 'component-off', 'line-straight', 'line-elbow', 'line-curve', 'line-arc', 'lightning-plus', 'stress', 'crm-required-consent', 'phone-up', 'phone-down', 'microphone-off', 'timer', 'magic-wand', 'meeting-point', 'keyboard', 'lock-l', 'unlock-l', 'like', 'heart', 'timeline', 'package', 'pen-nib', 'cloud-download', 'path',
  'align-items-left', 'align-items-center', 'align-items-right', 'align-items-top', 'align-items-middle', 'align-items-bottom', 'layers', 'clock', 'receipt', 'book-open', 'code', 'collapse-m', 'expand-m', 'margins', 'check-m', 'flag',
  'cursor', 'design', 'headset', 'note-comment', 'note-comment-solid', 'ai-two-stars', 'ai-two-stars-solid', 'landscape', 'landscape-solid', 'star-solid', 'sticker-solid', 'circle-check-solid', 'columns-solid', 'package-solid', 'pen-nib-solid', 'image-solid', 'smile-solid', 'path-solid', 'branch-solid', 'comment-solid', 'message', 'text-off', 'arrow-left', 'arrow-right']);

// Vite imports URLs eagerly, but the browser only loads the masks when first painted.
let textIconsReady = false;
export function preloadTextIcons(): void {
  if (textIconsReady) return;
  textIconsReady = true;
  for (const name of ['chevron-left', 'drop', 'bold', 'italic', 'underline', 'strike', 'color', 'marker',
    'align-left', 'align-center', 'align-right', 'list', 'numbered-list', 'link']) {
    const image = new Image();
    image.crossOrigin = 'anonymous'; // Match the request mode of CSS mask-image.
    image.src = ICON_URLS[`./panel-icons/${name}.svg`];
  }
}

/** The icon is a mask over a plain fill, so CSS picks its colour: the panel's ink, blue when pressed. */
export function PanelIcon({ name, className, style }: { name: PanelIconName; className?: string; style?: React.CSSProperties }) {
  const dots = name === 'more' || name === 'more-vertical';
  const cls = ['pi', GRID24.has(name) ? 'grid24' : '', dots ? 'pi-more' : '', className ?? ''].filter(Boolean).join(' ');
  const url = name === 'file-with-check-2' ? fileWithCheck : name === 'ai-two-stars-solid' ? aiSolid : name === 'receipt' ? receipt : name === 'design' ? design : name === 'headset' ? headset : name === 'note-comment' ? noteComment : name === 'note-comment-solid' ? noteCommentSolid : ICON_URLS[`./panel-icons/${name}.svg`];
  const mask = `url("${url}")`;
  return <i className={cls} style={{ WebkitMaskImage: mask, maskImage: mask, ...style }} aria-hidden="true" />;
}
