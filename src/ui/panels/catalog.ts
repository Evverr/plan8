/** Every persisted numeric value that controls the position or length of a panel. */
export const PANEL_NUMBER_KEYS = [
  'planx-topbar-x',
  'planx-topbar-w',
  'planx-topbar-low',
  'planx-topbar-priority',
  'planx-selection-center',
  'planx-selection-bottom',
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
  'select', 'hand', 'sticky', 'text', 'task', 'oval', 'page', 'mind', 'table',
  'objects', 'draw', 'frames', 'audio', 'image', 'smile', 'lines',
] as const;

export const DEFAULT_RIGHT_RAIL = [
  'search', 'layers', 'history', 'timer', 'discussion', 'call', 'links', 'codeBlock', 'feedbackArrow', 'follow', 'laser',
] as const;

// Upgrade only untouched earlier layouts, including the one before calls moved.
export function previousRightDefault(ids: readonly string[]): boolean {
  const order = ids.join(',');
  return order === 'search,layers,history,timer,call,follow,discussion,codeBlock,laser,links'
    || order === 'search,layers,history,timer,follow,discussion,codeBlock,laser,links';
}

/** Defaults are kept here so a preset can restore panels that are not mounted at the moment. */
export const PANEL_ORDER_DEFAULTS = {
  'planx-order-top2': ['logo', 'sep', 'title', 'menu', 'clear', 'ai', 'sep3', 'undo', 'redo'],
  'planx-order-zoom': ['zoom', 'zoom-out', 'zoom-in', 'map', 'sep', 'comment', 'fit', 'dock', 'people'],
  'planx-order-draw': ['pen', 'marker', 'eraser', 'nib', 'smart', 'formula'],
  'planx-order-selection': ['hdIcon', 'sepHd', 'fold', 'grouped', 'lang', 'sepLang', 'docSave', 'margins', 'sepDoc', 'colors', 'constraints', 'text', 'notext', 'align', 'tidy', 'crop', 'lines', 'editComponent', 'detach', 'front', 'back', 'duplicate', 'lock', 'react'],
  'planx-order-shapes': ['rect', 'ellipse', 'cloud', 'cylinder', 'triangle', 'rhombus', 'pentagon', 'star', 'hexagon', 'parallelogram', 'trapezoid', 'cross', 'arrow', 'nib'],
  'planx-order-text': ['font', 'gap', 'style', 'gap2', 'size', 'gap3', 'bold', 'italic', 'underline', 'strike', 'code', 'sep', 'color', 'mark', 'sep2', 'align', 'sep3', 'list', 'link', 'constraints'],
  'planx-tools-order': [...DEFAULT_LEFT_RAIL.slice(0, 2), 'sep', ...DEFAULT_LEFT_RAIL.slice(2)],
  'planx-labs-order': [...DEFAULT_RIGHT_RAIL],
} as const satisfies Readonly<Record<string, readonly string[]>>;

export const BUILTIN_PANEL_PRESET_IDS = ['basic', 'advanced'] as const;
