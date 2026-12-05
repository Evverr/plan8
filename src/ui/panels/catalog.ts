/** Every persisted numeric value that controls the position or length of a panel. */
export const PANEL_NUMBER_KEYS = [
  'planx-topbar-x',
  'planx-topbar-w',
  'planx-topbar-low',
  'planx-topbar-priority',
  'planx-zoom-x',
  'planx-zoom-w',
  'planx-zoom-high',
  'planx-tools-cap',
  'planx-tools-top',
  'planx-tools-right',
  'planx-labs-cap',
  'planx-labs-top',
  'planx-labs-left',
] as const;

export const DEFAULT_LEFT_RAIL = [
  'select', 'hand', 'sticky', 'text', 'page', 'oval', 'task', 'table', 'mind',
  'objects', 'frames', 'draw', 'image', 'audio', 'smile', 'lines', 'comments',
] as const;

export const DEFAULT_RIGHT_RAIL = [
  'search', 'layers', 'history', 'timer', 'laser', 'follow', 'links', 'comment', 'codeBlock',
] as const;

/** Defaults are kept here so a preset can restore panels that are not mounted at the moment. */
export const PANEL_ORDER_DEFAULTS = {
  'planx-order-top2': ['logo', 'sep', 'title', 'menu', 'ai', 'clear', 'sep3', 'undo', 'redo'],
  'planx-order-zoom': ['zoom', 'zoom-out', 'zoom-in', 'map', 'sep', 'call', 'help', 'fit', 'dock', 'people'],
  'planx-order-draw': ['pen', 'marker', 'eraser', 'nib'],
  'planx-order-selection': ['hdIcon', 'sepHd', 'fold', 'grouped', 'lang', 'sepLang', 'docSave', 'margins', 'sepDoc', 'colors', 'text', 'notext', 'align', 'tidy', 'crop', 'lines', 'hug', 'detach', 'front', 'back', 'duplicate', 'lock', 'react'],
  'planx-order-shapes': ['rect', 'ellipse', 'triangle', 'rhombus', 'pentagon', 'star', 'hexagon', 'parallelogram', 'trapezoid', 'arrow', 'cross'],
  'planx-order-text': ['font', 'gap', 'style', 'gap2', 'size', 'gap3', 'bold', 'italic', 'underline', 'strike', 'code', 'sep', 'color', 'mark', 'sep2', 'align', 'sep3', 'list', 'link'],
  'planx-tools-order': ['select', 'hand', 'sep', 'sticky', 'text', 'page', 'oval', 'task', 'table', 'mind', 'objects', 'frames', 'draw', 'image', 'audio', 'smile', 'lines', 'comments'],
  'planx-labs-order': [...DEFAULT_RIGHT_RAIL],
} as const satisfies Readonly<Record<string, readonly string[]>>;

export const BUILTIN_PANEL_PRESET_IDS = ['advanced', 'basic'] as const;
