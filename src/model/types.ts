import { diagramShape, diagramTools } from '../labs/diagramShapes';
import { bevelSize, slopedTextInset, waveHeight } from '../labs/shapeGeometry';

export type ItemType = 'sticky' | 'text' | 'rect' | 'ellipse' | 'frame' | 'icon' | 'emoji' | 'ink' | 'image' | 'task' | 'table' | 'audio' | 'polygon' | 'mind' | 'page' | 'formula' | 'chart';
/** How opaque a highlighter's line is unless set otherwise. */
export const MARKER_OPACITY = 0.45;

export const CLOUD_SIZE = { w: 135, h: 102 } as const;
export const CYLINDER_SIZE = { w: 160, h: 160 } as const;
export const CYLINDER_STYLE = { color: 'yellow', sc: 'yellow' } as const;
const CROSS_SIZE = { w: 160, h: 160 } as const;
const RHOMBUS_SIZE = { w: 150, h: 160 } as const;
export function specialShapeSize(shape?: string) {
  switch (shape) {
    case 'cloud': return CLOUD_SIZE;
    case 'cylinder': return CYLINDER_SIZE;
    case 'cross': return CROSS_SIZE;
    case 'rhombus': return RHOMBUS_SIZE;
    case 'longHexagon': return { w: 210, h: 60 };
    default: return diagramShape(shape)?.size;
  }
}
export const POLYGONS = ['triangle', 'rhombus', 'pentagon', 'star', 'hexagon', 'longHexagon', 'parallelogram',
  'trapezoid', 'arrow', 'cross', 'cloud', 'cylinder', ...diagramTools] as const;
export type PolyShape = typeof POLYGONS[number];

export interface DashPattern {
  dashLength?: number;
  dashGap?: number;
}

/** Common rounding travels with the style. Local overrides follow the bends in path order. */
export interface LineCorners {
  elbowRadius?: number | 'max';
  elbowCorners?: (number | null)[];
}

export interface Item extends DashPattern, LineCorners {
  id: string;
  type: ItemType;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Stacking order, higher is drawn on top. */
  z: number;
  text?: string;
  /** Name saved with the first text on a sticky. Older boards may have no attribution. */
  stickyAuthor?: string;
  /** Hiding the byline keeps the original attribution on the note. */
  hideStickyAuthor?: boolean;
  /** ISO creation time for new items, or the original date and time zone supplied by a CSV. Older boards may omit it. */
  csvCreatedAt?: string;
  color?: string;
  /** Font size in board units. */
  fs?: number;
  /** Line height as a multiple of the font size. Omitted on older boards (1.28). */
  lh?: number;
  /** Font weight. See itemWeight for defaults and legacy documents. */
  fw?: number;
  /** How the text looks: font (a key of FONTS in canvas/text.ts), italic, underline, strikethrough,
   *  text colour and highlight (keys of TEXT_COLORS and MARK_COLORS, or '#rrggbb'), alignment and list. */
  ff?: string;
  fi?: boolean;
  fu?: boolean;
  fx?: boolean;
  tc?: string;
  mk?: string;
  ta?: TextAlign;
  /** Text at the top (or the bottom) of a sticker or shape instead of in its middle. */
  va?: 'top' | 'bottom';
  ls?: ListKind;
  /** Icon id from src/icons/icons.json, icon items only. */
  icon?: string;
  /** Portable 24-unit outlines for toolbar icons outside the board picker. */
  iconArt?: { id: string; paths: { d: string; evenodd?: boolean; fill: 'current' }[] };
  /** Editable source and high-resolution transparent preview, synced as one object. */
  formula?: { latex: string; mask: string; width: number; height: number };
  chart?: import('../labs/tableChart').TableChart;
  /** Emoji id from src/emoji/emoji.ts (emoji-0 … emoji-80, or emoji-u… for the font's), emoji items only. */
  emoji?: string;
  /** Ink strokes: points as x0, y0, x1, y1… from the item's corner, laid out for width `iw`;
   *  a resized stroke is scaled by w / iw. `sw` is the line width, `hl` marks a highlighter. */
  pts?: number[];
  iw?: number;
  /** Picture or recording as a data URL, image and audio items only. */
  src?: string;
  /** Adapt this picture on a dark canvas only. The stored image remains unchanged. */
  adaptToDark?: boolean;
  /** Visible rectangle in fractions of the original picture. src always retains the original. */
  imageCrop?: { x: number; y: number; w: number; h: number };
  /** A picture that's a Word document's first page ("Документы Word", src/labs/docx.ts): the file as a
   *  data URL, and its name. */
  doc?: string;
  dn?: string;
  /** A picture that's one of the game stickers (see canvas/doodles.ts), by its id. */
  doodle?: string;
  /** Manual stacking override. Only doodles float above ordinary siblings by default. */
  floatAbove?: boolean;
  /** Mind map nodes: the node this one branches from; the central topic has none (see model/mind.ts). */
  parent?: string;
  /** Which figure a polygon item is. */
  shape?: PolyShape;
  /** Polygon vertices or outer rays of a star. Omitted for the original silhouette. */
  corners?: number;
  /** Horizontal shift of a parallelogram's top edge per unit of height. */
  parallelogramSlope?: number;
  /** User adjustments. An untouched figure keeps its original or imported outline. */
  shapeAngle?: number;
  rayDepth?: number;
  waveHeight?: number;
  /** A figure drawn corner by corner ("Перо", src/labs), with no `shape`: its corners in its box, x0, y0, x1, y1… from 0 to 1. */
  vx?: number[];
  /** A compound figure. Like pen vertices, each contour scales in the item's unit box. */
  vectorParts?: { xy: number[]; paint: 'fill' | 'line' | 'ink' }[];
  /** Centre of the writing area relative to the figure, e.g. below a window's title bar. */
  labelCenter?: { x: number; y: number };
  /** Per-side text spacing in board pixels. Unset axes follow the outline as it resizes. */
  textPaddingX?: number;
  textPaddingY?: number;
  /** Imported shape ports meet the outline rather than the bounding rectangle. */
  contourLinks?: boolean;
  /** An ink line through its points straight, corner to corner ("Перо"), not smoothed. */
  sharp?: boolean;
  /** Two-point line (true) or filled, tapered arrow from Shapes. */
  shapeLine?: boolean | 'arrow';
  /** Size of a tapered arrow's head and shaft relative to its length. Defaults to 1. */
  arrowScale?: number;
  /** Card at the tail of this callout arrow. Other arrows scale with their length. */
  feedbackCard?: string;
  /** Automatic route between its endpoints. Omitted for a straight or manually bent line. */
  inkStyle?: 'curve' | 'arc' | 'elbow';
  /** Unsmoothed freehand samples. Unlike pen-tool vertices, these have no editing handles. */
  rawInk?: boolean;
  /** Recognized polygon or ellipse: direct grips and a pen-style outline (sc, so, sw). */
  smartShape?: boolean;
  smartArrow?: boolean;
  inkDash?: boolean;
  /** Exclude this line from gaps at crossings. */
  noGaps?: boolean;
  inkHeads?: 'start' | 'end' | 'both';
  /** Endpoint formatting shared with connectors when pasting line styles. */
  startTip?: Link['startTip'];
  endTip?: Link['endTip'];
  tipScale?: number;
  /** Origin of open strokes. False distinguishes new pen paths from legacy smart lines. */
  smartInk?: boolean;
  /** Handles of the curves at a figure's corners (`vx`, in the same box) or a line's points (`pts`, likewise):
   *  in x, y, out x, y for each; none, all sharp. */
  vh?: number[];
  ph?: number[];
  /** Signed arc height divided by half the chord, one per open pen segment. */
  bends?: number[];
  /** How round a rectangle's or a polygon's corners are, in board units (a rectangle without it: 8). */
  rad?: number;
  /** The number in its usual name ("Прямоугольник 2"): items of a kind numbered as they come on the
   *  board, the first without one (see Board.add). */
  nm?: number;
  /** The layer it's in ("Слои", src/labs); none, the first. */
  ly?: string;
  /** Outline colour of shapes, tasks and pictures: a key of STROKE_COLORS, '#rrggbb', or 'none' for no outline;
   *  unset means no outline for pictures and the usual grey for shapes (see strokeOf in the renderer). */
  sc?: string;
  /** Child mind node fill. Without an override its level supplies the palette key. */
  fc?: string;
  /** Per-node fill when automatic branch colours are off. Unset follows the theme surface. */
  plainMindFill?: string;
  mindLineHex?: string; // Explicit incoming line colour, independent of node styling.
  mindLineOpacity?: number;
  mindBranchInk?: string; // Incoming branch retained when pasting node colours.
  /** Opacity of the fill and of the outline, 0…1; unset is solid (an icon's and a drawing's: theirs). */
  fo?: number;
  so?: number;
  /** Shape shadow. Keep each control independent when collaborators edit the same shape. */
  shadow?: boolean;
  shadowBlur?: number;
  shadowX?: number;
  shadowY?: number;
  shadowColor?: string;
  shadowOpacity?: number;
  /** Put into a line ("Узел на линии", src/labs): its lines stop a little short of it. */
  joint?: boolean;
  /** Text inserted from the line menu grows around its centre while attached. */
  lineLabel?: boolean;
  /** Sequence messages sit above the connector instead of breaking it. */
  aboveLine?: boolean;
  /** Parts stay independently editable. The paper identifies one complete sequence selection. */
  sequence?: { paper: string; role: 'paper' | 'area' | 'lane' | 'header' | 'number' | 'activation' | 'tab' | 'rule' | 'note' | 'label' };
  /** Tables: the colour (as sc) and opacity of the lines down between columns; unset, as sc and so. */
  vc?: string;
  vo?: number;
  /** Left and right borders. Older tables use sc/so for the whole perimeter. */
  tableSides?: { color?: string; opacity?: number };
  /** Opacity of the text, and of its highlight (unset: 0.45). */
  to?: number;
  mo?: number;
  /** Turned clockwise about its centre by this many degrees (see ROTATABLE). */
  rot?: number;
  /** Audio notes: length in seconds and a coarse waveform, 0…1 per bar. */
  dur?: number;
  peaks?: number[];
  /** A task ticked off, as tasks were before they had a status (see statusOf in model/task.ts). */
  done?: boolean;
  /** Tasks (see model/task.ts): their status; opened to their description (`desc`) or all of them
   *  (`full`), else only the title; the description, the subtasks, who set it and who does it, by when
   *  ("YYYY-MM-DDTHH:mm"), and how wide it was closed (opened, it's wider). */
  st?: TaskStatus;
  tv?: 'desc' | 'full';
  desc?: string;
  subs?: Subtask[];
  boss?: Person;
  doer?: Person;
  due?: string;
  cw?: number;
  /** A shape with no typing in it (the panel's «Без текста»): what's written in it stays, nothing's typed. */
  nt?: boolean;
  /** A pad of stickers («Стопка стикеров», src/labs/stickyPad.ts): a sticker with more under it, one taken off it. */
  pad?: boolean;
  /** A task's description's size, set by the text panel (its `fs` the card's own, as it's always been). */
  dfs?: number;
  /** A task's people and date all shown (who set it, who does it, by when), not only who does it. */
  people?: boolean;
  /** A task's blocks added by its menu (its burger): subtasks (tsb), who set it and does it (tpp), by
   *  when (tdu); its description shown closed too (dpin, «Закрепить подробности»). */
  tsb?: boolean;
  tpp?: boolean;
  tdu?: boolean;
  /** A task's «Отмена» and «Завершить» shown at its foot («Показать кнопки» in its menu). */
  tbtn?: boolean;
  /** A rectangle that's a header («Титул в объектах», src/labs/header.ts): its icon (`icon`, in its
   *  `color`), its title (its text) and its description (`desc`). */
  hd?: boolean;
  /** A header stretched taller by hand: kept so, never shorter than what's in it takes. */
  hdH?: boolean;
  /** A header over a kanban or timeline, its id: one with it, picked, moved, copied and deleted with
   *  it, never apart; no description. */
  tie?: string;
  /** Owner of a table, drawing or formula embedded as a paragraph. */
  inDoc?: string;
  /** Consecutive formulas with this key may share a row if there is room. */
  formulaRow?: string;
  /** Preferred position in a formula area. With no Y use automatic row layout. */
  formulaX?: number;
  formulaY?: number;
  /** Strokes of one drawing paragraph, in local document units. */
  docInk?: { pts: number[]; sw: number; color?: string; fo?: number; hl?: boolean; rawInk?: boolean }[];
  /** When a drawing reaches into a side margin its origin is the left edge of the sheet. */
  inkFull?: boolean;
  /** Marks use the coordinate system of a range of characters, a cell or a sheet. */
  docMarks?: import('./docMarks').DocMark[];
  /** A document's sheet's own margins («Поля документа», src/labs): top, right, bottom, left (unset: ГОСТ's, see pageMargins). */
  pm?: number[];
  /** Hidden («Скрыть объект», src/labs): not drawn, but picked as ever (its frame shows it then). */
  hid?: boolean;
  /** A task without its «ВАЖНОЕ» pill at the right of its top edge («Важное» unticked in its menu). */
  ntag?: boolean;
  /** A task's title on one line («Заголовок в одну строку» ticked in its menu); else up to three. */
  t1?: boolean;
  /** A task without its ring («Чекбокс» unticked in its menu, «Чекбокс у задачи», src/labs): its title in its place. */
  nck?: boolean;
  /** A task kept open («Не сворачивать»): not closed by Esc, Cmd+Enter or a click elsewhere. */
  keep?: boolean;
  /** A task's description not shown (its menu's «Описание» unticked): kept, only hidden. */
  nd?: boolean;
  /** A fixed-size text box («Текст рамкой»). Overflow stays in the text but is clipped outside editing. */
  tb?: boolean;
  /** Click-created text follows its longest line until manually resized. */
  autoWidth?: boolean;
  /** A line's end let go on nothing («Линия в пустоту», src/labs): an unseen point it's tied to (a shape
   *  of no size, no fill and no line, see unseen in editor/frames.ts). */
  pt?: boolean;
  /** An opened task: where it lay before it went up over the board (see setView in model/task.ts), and
   *  goes back to once closed. */
  oz?: number;
  /** Tables: column widths, row heights and the cells' text row by row (see model/table.ts). */
  cols?: number[];
  rows?: number[];
  cells?: string[];
  /** YYYY-MM for a calendar. cells and cellFmt contain only the current month's notes. */
  calendar?: string;
  calendarMonths?: Record<string, { cells: string[]; cellFmt: NonNullable<Item['cellFmt']> }>;
  /** A starter sticker moves with its calendar while it remains on it. */
  calendarOwner?: string;
  /** Tables: each cell's own text formatting over the table's, row by row (see model/table.ts). */
  cellFmt?: Array<Partial<Record<string, unknown>> | null>;
  /** Frames: what was put in them and moves with them. Frames from before this have none and hold
   *  whatever lies inside. */
  members?: string[];
  /** Slide order on a presentation frame and the local slide key of a direct member. */
  slides?: string[];
  slideId?: string;
  /** Presentation export only. Missing on older decks means preserve Plan's chart appearance. */
  pptxChartsAsImages?: boolean;
  /** Opt in to matching the slideshow instead of exporting editable content. */
  pptxSlidesAsImages?: boolean;
  /** Playback in Plan and standalone HTML. PPTX always contains the finished slides. */
  slidePlayback?: 'auto' | 'click' | 'together';
  slideEffect?: 'rise' | 'fade' | 'right';
  slideSpeed?: 'normal' | 'slow' | 'fast';
  /** Hide the expanded frame's plaque without discarding its name. */
  hideFrameTitle?: boolean;
  /** Mind map nodes in a branch led down from the central topic (see model/mind.ts). */
  down?: boolean;
  /** Mind map nodes in a branch led up from the central topic. */
  up?: boolean;
  /** A mind map node with all that grows from it folded away (see model/mind.ts). */
  collapsed?: boolean;
  /** The ways a mind map's central topic has its branches folded away, each on its own. */
  foldedWays?: Array<'right' | 'left' | 'down' | 'up'>;
  /** The ways a mind map's central topic offers to grow branches by its "+" (unset: right). */
  mw?: Array<'right' | 'left' | 'down' | 'up'>;
  /** Which edge the columns on a central topic's left share. Right unless explicitly set to left. */
  mindLeftAlign?: 'left' | 'right';
  /** A mind map's central topic: its nodes without the side strip (mns), without their
   *  card (mnb, the text alone), "Конфигурация". */
  mns?: boolean;
  mnb?: boolean;
  /** Older maps could give the first two levels automatic outlines. */
  hideMindOutline?: boolean;
  /** Explicit strokes also work on plain text nodes. Older sc values can be branch colours. */
  manualMindStroke?: boolean;
  hideMindColors?: boolean;
  /** A mind map's central topic: its nodes with round ends («Круглые края»): one line, a pill; more, a
   *  card as round as that pill's ends; none with a strip. */
  mrd?: boolean;
  /** Some nodes have been moved by hand since the last automatic layout. */
  mhand?: boolean;
  /** In groups («Группы», src/labs/groups.ts): the groups it's in, the outermost first; picked, all of the
   *  outermost is picked with it. */
  gp?: string[];
  /** Resize handles for each saved group level. Older groups have no override. */
  groupResize?: Record<string, boolean>;
  /** A frame that's a timeline (src/labs, "Объекты"): the month it starts with, "YYYY-MM" (see canvas/timeline.ts). */
  tl?: string;
  /** A timeline's step: how many times the usual width a day takes (1, 2, 4 or 6; 1 left out). */
  ts?: number;
  /** A timeline's months and day numbers this many times their usual size (1, 2, 3 or 4; 1 left out). */
  tfs?: number;
  /** A timeline's months and day numbers grow as the board's zoomed out («Адаптивный текст»; see canvas/timeline.ts). */
  tfa?: boolean;
  frameContrast?: boolean;
  /** The imported fill already includes its light tint. Reset on a new palette choice. */
  frameExactFill?: boolean;
  /** A folded frame's unfolded size (see model/frame.ts). */
  fold?: { w: number; h: number };
  /** Components (see model/components.ts): a frame that's a component; a frame that's an instance of
   *  one (its id); an instance's copy of a component's item: what it's a copy of, the instance it's in,
   *  and the fields changed on it there, kept whatever the component does. */
  comp?: boolean;
  /** A component that's one of this board's own objects ("Мои объекты" in "Объекты", src/labs), under its title. */
  obj?: boolean;
  cardTemplate?: boolean;
  /** Private geometry for an independent object. Source IDs are local to this layout. */
  objectLayout?: { frame: Item; parts: Item[]; links: Link[] };
  hideCardEmoji?: boolean;
  manualCardEmoji?: boolean;
  /** The entry of "Мои объекты" (in a browser, see labs/myObjects.ts) this component was kept as or came from. */
  lib?: string;
  /** A component's first instance: the one it turned into (its diamond solid; the component's changed in
   *  its place). Gone, the oldest left (see `born`) takes its place. */
  first?: string;
  /** Creation time (ms) for instances and pen lines. */
  born?: number;
  /** A component put away once it's made an instance (not shown, kept for its instances); an instance
   *  put away while its component is out in its place, being changed (`standsIn`, on the component). */
  stowed?: boolean;
  standsIn?: string;
  /** A component given room of its own round what it holds (its frame stretched by hand, being changed),
   *  and its instances so (copied from it): framed by their frames, not hugging their contents. */
  air?: boolean;
  inst?: string;
  from?: string;
  host?: string;
  ovr?: string[];
  /** Explicit local adjustments in an instance. Offsets follow the master when it moves. */
  localGeometry?: { dx?:number; dy?:number; w?:number; h?:number };
  /** An instance stretched: how much wider and taller its contents are than its component's. */
  grow?: { w: number; h: number };
  /** 0..8 in reading order, relative to the component's visible bounds. Absent means automatic. */
  constraints?: { point: number; size: 'fixed' | 'scale' };
  /** Group rules belong to the component. Members keep their individual pins underneath. */
  groupPins?: Record<string, NonNullable<Item['constraints']>>;
  /** Content box relative to an instance, independent of the new extent of its pinned children. */
  constraintBox?: { x: number; y: number; w: number; h: number };
  /** A generated inner wrapper has no title or padding of its own. */
  nestedFrame?: boolean;
  /** Explicit automatic sizing instead of the fixed default for nested components. */
  nestedAuto?: boolean;
  sw?: number;
  hl?: boolean;
  /** A rectangle that's a block of code ("Код", src/labs): its language, a key of LANGS in labs/codeBlock.ts. */
  code?: string;
  /** A dropped source file keeps its automatic size limit when edited. */
  codeFile?: boolean;
  /** A rectangle that's a form («Форма», src/labs/formObject.ts): its two values, and whether it's filled
   *  (the values as text, no fields). */
  form?: boolean;
  fv?: string[];
  fd?: boolean;
  /** A frame that's a kanban («Канбан», src/labs/kanban.ts): its stages, left to right, each its name and
   *  colour (a key of FILLS). */
  kb?: Array<{ n: string; c: string; customName?: boolean }>;
  /** Its height stretched by hand, kept so (else it's as tall as its cards need), till its cards need more. */
  kbH?: boolean;
  /** «Список дел». A heading with empty text holds an empty section. breakBefore ends a section before an ungrouped row. */
  todoH?: number; // Height chosen by hand, before wrapping pushes the bottom down.
  todoPages?: NonNullable<Item['todo']>[]; // Additional pages. The original rows stay in todo.
  todo?: Array<{ id: string; text: string; heading?: string; breakBefore?: boolean; done: boolean; depth?: number; collapsed?: boolean }>;
  /** A rectangle that's a poll («Голосование», src/labs/poll.ts): its question and answers, being set up
   *  (not started yet), and who put it there (their browser's id). Each one's votes are a field of their
   *  own, `pv:<their browser's id>`. */
  poll?: boolean;
  pq?: string;
  po?: string[];
  pd?: boolean;
  pa?: string;
  webObject?: { kind: 'embed'; url: string } | { kind: 'mermaid'; code: string; preview: string };
  /** «Мнение». Each shared circle has its own position field so concurrent drops merge. */
  opinion?: boolean;
  opinionAvatars?: boolean;
  opinionQuestion?: string;
  opinionLabel0?: string;
  opinionLabel1?: string;
  opinionLabel2?: string;
  opinionLabel3?: string;
  opinionLabel4?: string;
  /** The address the item leads to (src/labs, "Ссылка в тексте"). */
  url?: string;
  urlFrozen?: boolean;
  /** Links on parts of its text, by character (see model/textLinks.ts). */
  links?: import('./textLinks').TextLink[];
  /** Styles on parts of its text, by character, a document's («Документ»: bold, italic, underlined, struck
   *  through, a colour; see model/textLinks.ts). */
  rs?: Array<{ s: number; e: number; b?: boolean; i?: boolean; u?: boolean; x?: boolean; c?: string; h?: number; l?: string; z?: number; fs?: number; ff?: string; a?: string; m?: boolean; k?: string; d?: number; o?: string }>;
  /** Locked in place: not moved, resized, typed in or deleted (src/labs, "Замок"). */
  lock?: boolean;
  /** Reactions: for each emoji id, who put it, by their browser's id (src/labs, "Реакции"). */
  rx?: Record<string, string[]>;
}

export type Side = 'top' | 'right' | 'bottom' | 'left';
export type TextAlign = 'left' | 'center' | 'right';
export type ListKind = 'bullet' | 'number';
export type TaskStatus = 'todo' | 'doing' | 'done';
export interface Subtask { t: string; done?: boolean }
/** Someone on the board, by their name and colour (as their cursor's). */
export interface Person { n: string; c: string }

/** A document's sheet («Документ», src/labs/docPage.ts): A4 at 96 dpi, its margins as ГОСТ has them (3 cm
 *  on the left, 1.5 on the right, 2 above and below), how many pages it shows at most. */
export const PAGE = { W: 794, H: 1123, LEFT: 113, RIGHT: 57, TOP: 76, BOTTOM: 76, MAX: 100 };
/** A document's sheet's margins: its own («Поля документа», src/labs), or ГОСТ's. */
export const PAGE_MIN_ROOM = 60 * PAGE.W / 210;
export function pageMargins(it: Pick<Item, 'pm' | 'w' | 'h'>) {
  const top = it.pm?.[0] ?? PAGE.TOP, right = it.pm?.[1] ?? PAGE.RIGHT;
  const bottom = it.pm?.[2] ?? PAGE.BOTTOM, left = it.pm?.[3] ?? PAGE.LEFT;
  // Keep custom margins stored intact even if a smaller sheet needs narrower margins.
  const x = Math.min(1, Math.max(0, it.w - PAGE_MIN_ROOM) / (left + right || 1));
  const y = Math.min(1, Math.max(0, it.h - PAGE_MIN_ROOM) / (top + bottom || 1));
  return { top: top * y, right: right * x, bottom: bottom * y, left: left * x };
}

/** Precision of editable sizes in Plan. Keep anchors and relative coordinates exact. */
export const roundTenth = (value: number): number => Math.round(value * 10) / 10;

/** Preserve explicit document formatting. Other board items use Medium or Bold
 * without rewriting saved boards that still contain Regular or SemiBold. */
export const itemWeight = (it: Pick<Item, 'type' | 'fw' | 'inDoc'>): number =>
  (it.type === 'page' || (it.type === 'table' && !!it.inDoc)) && it.fw !== undefined ? it.fw : (it.fw ?? 500) >= 700 ? 700 : 500;

export const MAX_CORNERS = 32;
export function cornerCount(it: Pick<Item, 'shape' | 'corners'>): number | undefined {
  const n = it.shape === 'triangle' ? 3 : it.shape === 'hexagon' ? 6 :
    it.shape === 'pentagon' || it.shape === 'star' ? 5 : undefined;
  if (!n) return undefined;
  return Number.isFinite(it.corners) ? Math.max(3, Math.min(MAX_CORNERS, Math.round(it.corners!))) : n;
}

export const STICKY_AUTHOR_PAD = 6, STICKY_AUTHOR_SIZE = 10, STICKY_AUTHOR_LINE = 12;
const STICKY_AUTHOR_GAP = 3;

/** Text offset from the visible card background. */
export const CARD_TEXT_INSET = { x: 27, y: 21 } as const;
const insets = (left: number, top = left, bottom = top, right = left) => ({ left, top, bottom, right });

/** Insets in percent of the shape's own width and height. A wide shaft, high apex or
 * narrow base needs its own text area, independent of the zoom and aspect ratio. */
function polygonTextInsets(it: Item) {
  const percent = (side: number, top: number, bottom = top, right = side) =>
    insets(it.w * side / 100, it.h * top / 100, it.h * bottom / 100, it.w * right / 100);
  if (it.shape === 'flowDocument' && it.waveHeight != null) return percent(7, 10, Math.max(10, waveHeight(it)));
  const diagram = diagramShape(it.shape);
  if (it.shapeAngle != null && diagram) {
    const edge = Math.abs(bevelSize(it));
    switch (it.shape) {
      case 'flowLeanLeft': case 'flowManual':
        return insets(slopedTextInset(it, it.w * diagram.padding[0] / 100), it.h * diagram.padding[1] / 100);
      case 'flowInput': return insets(it.w * .07, edge + it.h * .05, it.h * .09);
      case 'flowLoop': return insets(it.w * .08, it.h * .1, Math.max(it.h * .1, edge * 5 / 6));
      case 'flowFlag': return insets(edge + it.w * .05, it.h * .14, it.h * .14, it.w * .06);
      case 'flowDisplay': return insets(edge + it.w * .02, it.h * .14, it.h * .14, it.w * .12);
    }
  }
  if (diagram) return percent(...diagram.padding);
  switch (it.shape) {
    case 'arrow': return percent(5, 33, 33, 9);
    case 'cloud': return percent(14, 16);
    case 'cylinder': return percent(8, 26, 8);
    case 'parallelogram': case 'trapezoid': {
      const pad = percent(14, it.shape === 'parallelogram' ? 19 : 16);
      if (it.shapeAngle != null || (it.shape === 'parallelogram' && it.parallelogramSlope != null))
        pad.left = pad.right = slopedTextInset(it, pad.left);
      return pad;
    }
    case 'rhombus': return percent(17, 20);
    case 'cross': return percent(5, 35);
    case 'longHexagon': return insets(bevelSize(it) + it.w * .03, it.h * .16);
    case 'star': return percent(18, 23, 20);
    case 'triangle':
    case 'pentagon':
    case 'hexagon': {
      // Changing the corner count keeps the original tool name.
      const n = cornerCount(it);
      if (n === 3) return percent(10, 21, 9);
      if (n === 4) return percent(8, 8);
      if (n === 5) return percent(12, 22, 10);
      return n && n > 8 ? percent(15, 17) : percent(12, 16);
    }
    default:
      // A free pen path has no regular outline. A polygon with no path defaults to a triangle.
      return it.vx ? insets(Math.min(it.w, it.h) * 0.22 + 6) : percent(10, 21, 9);
  }
}

function defaultTextInsets(it: Item) {
  if (it.labelCenter && (it.type === 'polygon' || it.type === 'rect')) {
    const { x, y } = it.labelCenter;
    const px = Math.min(it.w * 0.06, 12), py = it.h * 0.07;
    return insets(px + Math.max(0, 2*x-1) * it.w, py + Math.max(0, 2*y-1) * it.h,
      py + Math.max(0, 1-2*y) * it.h, px + Math.max(0, 1-2*x) * it.w);
  }
  switch (it.type) {
    case 'rect':
      if (it.code || it.hd || it.form || it.poll || it.pt) return insets(10);
      // Keep at least 20 px of writing space when a rectangle is very small.
      return insets(Math.min(19, Math.max(0, (it.w - 20) / 2)),
        Math.min(15, Math.max(0, (it.h - 20) / 2)));
    case 'ellipse':
    case 'polygon': {
      // Move the entire text box up without changing its available height.
      const pad = it.type === 'ellipse' ? insets(it.w * 12 / 100, it.h * 14 / 100) : polygonTextInsets(it);
      const lift = it.h * 2 / 100;
      pad.top -= lift;
      pad.bottom += lift;
      return pad;
    }
    case 'sticky': {
      // Reserve the byline on first input, preserving old notes with no author.
      const byline = !it.hideStickyAuthor && (it.stickyAuthor || !it.text?.trim());
      const top = byline ? STICKY_AUTHOR_PAD + STICKY_AUTHOR_LINE + STICKY_AUTHOR_GAP : 14;
      // Mirror the byline clearance below centred text so its midpoint is the note's midpoint.
      return insets(14, top, it.va === 'top' || it.va === 'bottom' ? 14 : top);
    }
    case 'page': return pageMargins(it);
    case 'task': return insets(10);
    case 'table': return insets(16, 8);
    case 'mind': return insets(it.parent ? 15 : 32, 8);
    default: return insets(0);
  }
}
// A resize can temporarily leave less room than the saved padding. Keep a writing area
// without overwriting the user's value or the optical centre of asymmetric figures.
export const paddingLimit = (size: number) => Math.max(0, Math.floor((size - 8) / 2));
function paddedSides(a: number, b: number, value: number, size: number) {
  const pad = Math.min(paddingLimit(size), Math.max(0, value));
  const shift = Math.max(-pad, Math.min(pad, (a - b) / 2));
  return [pad + shift, pad - shift];
}

/** Shared by the canvas, text editor and click detection. */
export function textInsets(it: Item) {
  const p = defaultTextInsets(it);
  if ((it.textPaddingX == null && it.textPaddingY == null) || !isShape(it) || it.pt) return p;
  if (it.textPaddingX != null && Number.isFinite(it.textPaddingX))
    [p.left, p.right] = paddedSides(p.left, p.right, it.textPaddingX, it.w);
  if (it.textPaddingY != null && Number.isFinite(it.textPaddingY))
    [p.top, p.bottom] = paddedSides(p.top, p.bottom, it.textPaddingY, it.h);
  return p;
}

export const textPad = (it: Item): number => textInsets(it).left;
export const textPadR = (it: Item): number => textInsets(it).right;
export const textPadY = (it: Item): number => textInsets(it).top;
export const textPadB = (it: Item): number => textInsets(it).bottom;
export const alignOf = (it: Item): TextAlign => it.ta ?? (it.type === 'text' || it.type === 'table' || it.type === 'mind' || it.type === 'page' ? 'left' : 'center');

/** The board's one colour system: a light fill and its contrasting strong colour, in panel order. */
export const CANVAS_PALETTE = [
  ['graphite', '#B5B5B5', '#212121'],
  ['gray', '#DBDBDB', '#787878'],
  ['red', '#FACCC4', '#E0572E'],
  ['orange', '#FCE2C6', '#F2A14F'],
  ['yellow', '#FFEEC3', '#F9CE56'],
  ['green', '#D6F5D7', '#7FD07B'],
  ['teal', '#C5F5F3', '#77D5CC'],
  ['blue', '#C6E4FE', '#55ACFB'],
  ['purple', '#D6CAFD', '#7E5CF9'],
  ['pink', '#FAC8EE', '#E85FBE'],
] as const;

export const LIGHT_SWATCHES: Array<[string, string]> = CANVAS_PALETTE.map(([key, light]) => [key, light]);
export const STRONG_SWATCHES: Array<[string, string]> = CANVAS_PALETTE.map(([key, , strong]) => [key, strong]);
export const todoSwatches = (swatches: Array<[string, string]>): Array<[string, string]> =>
  swatches.map(pair => pair[0] === 'graphite' ? ['#ffffff', '#ffffff'] : pair);
export const FRAME_DEFAULT_FILL = '#FCFDFD';
export const STICKY_DEFAULT = '#fff2b0';
const STICKY_OVERRIDES: Record<string, string> = {
  graphite: STICKY_DEFAULT, gray: '#fdfdfd', green: '#cdf7cf', teal: '#b1efed', purple: '#ddd2ff', pink: '#ffd1f4',
};
export const CARD_EMOJIS = new Map<string, string>([
  ['#ffffff', 'emoji-63'], ['#eaeaea', 'emoji-28'], ['red', 'emoji-79'],
  ['orange', 'emoji-24'], ['yellow', 'emoji-23'], ['green', 'emoji-65'],
  ['teal', 'emoji-43'], ['purple', 'emoji-17'], ['pink', 'emoji-77'], ['blue', 'emoji-27'],
]);
export const STICKY_SWATCHES: Array<[string, string]> = LIGHT_SWATCHES.map(([key, hex]) => {
  const color = STICKY_OVERRIDES[key];
  return color ? [color, color] : [key, hex];
});
export const LIGHT_COLORS: Record<string, string> = Object.fromEntries(LIGHT_SWATCHES);
export const CARD_SWATCHES: Array<[string, string]> = Array.from(CARD_EMOJIS.keys(), key => [key, LIGHT_COLORS[key] ?? key]);
export const STRONG_COLORS: Record<string, string> = Object.fromEntries(STRONG_SWATCHES);

/** Text colours; legacy `ink`, `black` and `white` still open old boards, but the panel shows the ten strong colours. */
export const TEXT_COLORS: Record<string, string> = {
  ink: '',
  ...STRONG_COLORS,
  black: STRONG_COLORS.graphite,
  white: '#FFFFFF',
};

/** Highlights behind the text use the same ten light colours. */
export const MARK_COLORS: Record<string, string> = { ...LIGHT_COLORS };

export type ContourAnchor = 'auto' | { x: number; y: number } | { box: Side; at: number };

export interface Link extends DashPattern, LineCorners {
  id: string;
  from: string;
  to: string;
  /** Object centres as fractions of the original path length. */
  inserts?: { id: string; t: number }[];
  /** The child whose mind-map branch this link draws, and whether it starts at its current parent. */
  mind?: string;
  mindStart?: boolean;
  /** Drawn for an unedited branch, without storing a link. */
  mindVirtual?: boolean;
  /** Row edge for the default leftward curve, calculated from visible nodes. */
  mindEdge?: number;
  /** Sides the link is pinned to. Links drawn from the selection dots have them and are drawn as curves. */
  fromSide?: Side;
  toSide?: Side;
  /** How it runs: straight, in right angles, or (unset) in a smooth curve (see linkShape in canvas/geometry.ts). */
  style?: LinkStyle;
  /** Its colour (a key of STROKE_COLORS or '#rrggbb'; unset, the usual grey), how see-through, dashed,
   *  and where its arrowheads are (unset: at its end). */
  color?: string;
  lo?: number;
  dash?: boolean;
  /** Creation order at crossings, independent of edits and layer order. */
  born?: number;
  noGaps?: boolean;
  /** End and insert spacing in screen pixels for tightly laid out connectors. */
  endGap?: number;
  heads?: 'start' | 'both' | 'none';
  /** Independent shapes, one shared scale. Unset keeps the original open arrow at 100%. */
  startTip?: Link['endTip'];
  endTip?: 'dot' | 'ring' | 'bar' | 'triangle';
  tipScale?: number;
  /** Points on the board it runs through on its way (its nodes, as in Miro), in order. */
  via?: Array<{ x: number; y: number }>;
  /** Pinned to its sides, where along them (0…1: left to right, top to bottom); unset, their middles. */
  fromAt?: number;
  toAt?: number;
  /** Independent ends: track the facing outline, pin a local outline point, or pick a box side.
   * Absent on older links, whose original side placement stays unchanged. */
  fromContour?: ContourAnchor;
  toContour?: ContourAnchor;
  /** Scale the stroke, dashes and end markers with the board instead of using screen pixels. */
  scaleWithZoom?: boolean;
  /** How thick at 100% (0.5…8); unset, the usual (see linkWidth in the renderer). */
  lw?: number;
}

/** How a link runs besides smooth (left out): straight, in right angles, or an arc (out of its side, into
 *  its other end any way, as it's drawn while pulled). */
export type LinkStyle = 'straight' | 'elbow' | 'arc';

/** Fills for stickers, figures and tasks; an item's colour can also be any custom '#rrggbb'. */
export const FILLS: Record<string, string> = { ...LIGHT_COLORS, none: 'transparent' };

/** Pen and highlighter colours: a light row, a strong row, and one temporary light colour over Custom. */
export const INK_LIGHT_SWATCHES: Array<[string, string]> = LIGHT_SWATCHES.map(([key, color]) => [`light-${key}`, color]);
export const INK_STRONG_SWATCHES: Array<[string, string]> = STRONG_SWATCHES.map(([key, color], i) => [i === 0 ? 'ink' : key, color]);
export const INK_EXTRA_SWATCH: [string, string] = ['light-extra', '#EFEFEF'];
// The default pen and nib follow the canvas theme. Keep the original nib key readable.
export const resolveInk = (color: string, dark: boolean) =>
  (color === 'pen-auto' || color === 'nib-auto') ? (dark ? 'light-gray' : 'ink') : color;
export const INK_COLORS: Record<string, string> = Object.fromEntries([...INK_LIGHT_SWATCHES, INK_EXTRA_SWATCH, ...INK_STRONG_SWATCHES]);

/** Shape outlines use the same ten strong colours; `ink` remains an alias for old boards. */
export const STROKE_COLORS: Record<string, string> = { ...STRONG_COLORS, ink: '' };

/** Icon colours; "ink" follows the theme's text colour. */
export const ICON_COLORS = STRONG_COLORS;

export const DEFAULTS: Record<ItemType, Partial<Item> & { w: number; h: number }> = {
  sticky: { w: 160, h: 160, color: STICKY_DEFAULT, fs: 24, text: '' },
  text: { w: 260, h: 21, fs: 16, text: '' },
  rect: { w: 180, h: 110, color: 'blue', fs: 16, text: '', ta: 'left', va: 'top' },
  // (Shapes but the rectangle: their text from the middle, as a sticker's.)
  ellipse: { w: 170, h: 110, color: 'green', fs: 16, text: '' },
  frame: { w: 520, h: 380, text: 'Фрейм', color: 'gray', sc: 'gray', so: 0.25 },
  formula: { w: 96, h: 40, color: 'ink' },
  chart: { w: 560, h: 340 },
  icon: { w: 64, h: 64, color: 'ink' },
  emoji: { w: 27, h: 27 },
  ink: { w: 1, h: 1 },
  image: { w: 200, h: 150 },
  // (A new one without its «ВАЖНОЕ» pill: «Важное» ticked in its menu shows it.)
  task: { w: 293, h: 52, color: 'blue', fs: 16, text: '', ntag: true },
  table: { w: 360, h: 120, fs: 14 },
  audio: { w: 231, h: 49 },
  polygon: { w: 160, h: 150, color: 'purple', fs: 16, text: '' },
  // (A new mind map with round ends, «Круглые края» on its central topic: switched off in its menu; no strip
  // then, as its menu says, the two not going together.)
  mind: { w: 200, h: 56, fs: 18, text: '', mrd: true, mns: true },
  // («Документ»: a sheet of A4, its text from the top.)
  page: { w: PAGE.W, h: PAGE.H, fs: 16, text: '', va: 'top' },
};

/** A kanban («Канбан», src/labs/kanban.ts), in board units: the room round it (on the left, 4 more), its
 *  header down to the line under its stages (16 under their pills), from that line to a column's first
 *  card, between columns, the room for its «+», a column's width when it's put on the board and at least. */
export const KB = { PAD: 16, LEFT: 20, HEAD: 58, IN: 16, GAP: 16, ADD: 40, COL: 356, MIN_COL: 200 };
/** Its columns' width: as wide as it is, shared between them. */
export function kanbanCol(f: Item): number {
  const n = f.kb?.length || 1;
  return Math.max(KB.MIN_COL, (f.w - KB.LEFT - KB.PAD - KB.ADD - (n - 1) * KB.GAP) / n);
}
/** How wide a card is in its columns, a task open or closed: the column's width, its left side under its
 *  stage's pill's. */
export const kanbanLane = (f: Item): number => Math.round(kanbanCol(f));
/** The kanban an item's a card of (held by a frame with stages), if any. */
export const kanbanOf = (items: Item[], id: string): Item | undefined => items.find((f) => f.kb && f.members?.includes(id));

export const COLORABLE: ItemType[] = ['sticky', 'rect', 'ellipse', 'polygon', 'task', 'mind'];
/** What has an outline whose colour can be set apart from the fill. */
export const STROKABLE: ItemType[] = ['rect', 'ellipse', 'polygon'];
export const isShape = (it: Item) => STROKABLE.includes(it.type) && !it.hd && !it.code && !it.form && !it.poll && !it.webObject && !it.opinion && !it.todo;
/** Kanbans share frame colours. Generated wrappers inside instances have no visible frame. */
const paintableFrame = (it: Item) => it.type === 'frame' && !it.comp && !it.inst && !it.tl && !(it.host && it.nestedFrame);
/** Only ordinary frames support folding and removing the frame around its contents. */
export const isOrdinaryFrame = (it: Item) => paintableFrame(it) && !it.kb;
/** Whether an item's fill (or its outline) can be given a colour. */
export const fillable = (it: Item): boolean => (!it.webObject && !it.opinion && COLORABLE.includes(it.type)) || paintableFrame(it);
export const strokable = (it: Item): boolean => (!it.webObject && !it.opinion && STROKABLE.includes(it.type)) || paintableFrame(it);
export const HAS_FONT: ItemType[] = ['sticky', 'text', 'rect', 'ellipse', 'table', 'polygon', 'mind', 'page'];
/** What can be turned by its top right corner (a frame along with what it holds). Tables, mind map
 *  nodes and audio notes stay square to the board. */
export const ROTATABLE: ItemType[] = ['sticky', 'text', 'rect', 'ellipse', 'polygon', 'icon', 'formula', 'emoji', 'image', 'ink', 'frame'];
export const EDITABLE: ItemType[] = ['sticky', 'text', 'rect', 'ellipse', 'frame', 'task', 'table', 'polygon', 'mind', 'page'];

export const uid = (): string =>
  Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 6);
