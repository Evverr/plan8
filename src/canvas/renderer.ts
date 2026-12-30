import { cornerSizes } from '../labs/lineCorners';
import type { LineCorners } from '../model/types';
import { dashPattern } from '../labs/dashPattern';
import { actorHead, diagramShape } from '../labs/diagramShapes';
import { contourAt, contourFromSide, contourPort, contourPorts, drawContour, usesContour } from '../labs/contourLinks';
import { linkFrozen } from '../labs/freezeTextLink';
import './compat';
import { traceCylinder, traceCylinderRim } from '../labs/cylinder';
import { mindLinkId } from '../model/mindLinks';
import type { Item, Link, LinkStyle, Side } from '../model/types';
import { STICKY_AUTHOR_PAD, STICKY_AUTHOR_SIZE, STICKY_AUTHOR_LINE, resolveInk, MARKER_OPACITY, alignOf, DEFAULTS, FILLS, textInsets, textPad, textPadY, ICON_COLORS, INK_COLORS, MARK_COLORS, STROKE_COLORS, TEXT_COLORS } from '../model/types';
import { drawIcon } from '../icons/icons';
import { drawEmoji } from '../emoji/emoji';
import { drawPicture } from './pictures';
import { calendarCell, calendarLabels, calendarStickers } from '../model/calendar';
import { currentLocale, interfaceText } from '../i18n/english';
import { gridPath, gridRuns } from '../labs/tableGrid';
import { cellItem, cellRect, cellText, colsOf, rowsOf, type TableLine } from '../model/table';
import { audioProgress, clock } from './audio';
import { branchBase, branchColor, branchLineColor, mindEdgeColor, branchFrom, BRANCH_W, branchCurve, branchEdges, buttonKey, foldBadge, fillOpacity, ringRadius, mindButtons, mindLeftEdge, mindRoot, mindWay, displayedMindFill, mindColorsVisible, mindOutlineVisible, type Way } from '../model/mind';
import type { Point, Rect } from './geometry';
import type { Guide } from './guides';
import { FOLD_FS, FOLD_PAD, FRAME_TITLE_FS, FRAME_TITLE_PAD, FRAME_TITLE_GAP, FRAME_TITLE_H, fittedFrameTitleWidth, frameTitlePaint, frameAppearance, frameStrokeKey, frameStrokeWidth, frameTitleScale, frameTitleVisible, foldedTitleWidth, frameButtons, frameTitleBox, frameTitleLayers, hasFramePlaque } from '../model/frame';
import { COMPONENT_COLOR, firstInstance, instancePlus } from '../model/components';
import { contrastInk, standaloneText, textContrastOn } from '../labs/textContrast';
import { labOn } from '../labs/labs';
import { clipGaps, insetLink, lineGaps, type LineGaps } from '../labs/lineGaps';
import { barAngle, linkHeads, paintTip, tipPercent, type TipStyle } from '../labs/lineTips';
import { arrowOpacity, arrowStroke, fillArrow, standaloneArrow } from '../labs/taperedArrow';
import { paintedBox, paintShadow } from '../labs/shapeShadow';
import { mdCell } from '../labs/mdInline';
import { aimsOut, drawTabs, ghostNow, tabsFor, towardOffset, type TabAims } from '../labs/sideTabs';
import { zoomFade } from '../labs/zoomFade';
import { drawTextOverview } from '../labs/textOverview';
import { gripsOn } from '../labs/tableGripState';
import { SLIDE_PLAY_WIDTH } from '../model/frame';
import { expandSlideMembers } from '../labs/slideMembers';
import { gridStep } from './gridStep';
import { gridDotsOpacity, gridKind } from '../labs/boardGrid';
import { drawCode } from '../labs/codeBlock';
import { drawForm } from '../labs/formObject';
import { DOC_NAME_ICON, drawHeader, drawHeaderSkeleton, MORE_ICON } from '../labs/header';
import { drawPoll } from '../labs/poll';
import { opinionCircles, opinionLayout } from '../labs/opinionLayout';
import { drawWebObject } from '../labs/embed';
import { traceRoundedPolygon } from './roundedPolygon';
import { drawTableChart } from '../labs/drawTableChart';
import { drawOpinion, type OpinionDrag } from '../labs/opinion';
import { drawTodo, type TodoDrag } from '../labs/todo';
import { drawKanban, drawNewCard, glideOffset, gliding, newCardBox, kanbanPlusTargets } from '../labs/kanban';
import { markPaths } from '../labs/docMarks';
import { drawDocHint, needsDocHint, drawDocPage, drawDocSkeleton, drawPager, pagerCount, pageShown } from '../labs/docPage';
import { pageFlip } from '../labs/pageSwipe';
import { drawPadHolder, padSticker } from '../labs/stickyPad';
import { drawTaskCard, oneLine, TASK_RAD, taskShown } from './task';
import { dotsAlways, dotsUnder } from '../labs/linkTool';
import { drawnLinks } from '../model/textLinks';
import { drawTimeline, taskDateRange } from './timeline';
import { autoInk, isDark, objectFill, shade } from '../model/color';
import { boardTones, darkCanvas, darkSwatch, linkInk, type BoardTones, type PaletteRole, type PreviewColor } from '../model/boardColors';
import cursorSvg from './cursor.svg?raw';
import { arrowPoints, smartFrame, smartSelectionFrame, hitItem, fromLocal, toLocal, anchorAt, coveredAt, solid, angleOf, traceStar, traceCloud, starRound, audioButton, boxOf, center, curveBetween, edgePoint, elbowRoute, arcBetween, inkNodes, shapeLinePath, type PathNode, inkPoints, hugsContents, instanceBounds, outlineCurved, RECT_CORNER, linkHandles, freeMiddle, linkMiddleHandleBox, linkDepth, spreadElbows, polyPoints, linkShape, linkEndScale, nearestSide, pointInRect, rectsIntersect, linkSidePoint, type Bezier, type LinkShape } from './geometry';
import { mindRadius } from './mindMetrics';
import { arrowInset, fitTextEnd, font, fontOf, layoutHeight, layoutText, lineWidth, textBoxOverflow, withList, type FontStyle, type TextLayout } from './text';

export interface Camera { x: number; y: number; z: number }

/** The component icon before an instance's or a component's name (15px). */
const GLYPH = 18;

export interface Theme {
  bg: string; link: string; ink: string; muted: string; line: string;
  /** The panels' icon colour, for the buttons drawn on the board. */
  icon: string;
  accent: string; frame: string; surface: string; stickyInk: string; shapeStroke: string;
  /** Board background gradient stops and the RGB of the grid lines. */
  grad: [string, string, string]; grid: string;
  dark: boolean;
  tones: BoardTones;
  /** Present only on the local dark-theme preview, never on exported scenes. */
  previewColor?: PreviewColor;
  previewFill?: (item: Item, get: (id: string) => Item | undefined) => string | undefined;
  /** What's picked: its frame, handle and link dots, in the blue of the tool picked on the rail. */
  pick: string;
  /** A table's header row made in a document, light or dark with the theme (cells filled 'doc', see docTableLook). */
  docHead?: string;
}

function tone(theme: Theme, role: PaletteRole, source: string, scale = theme.tones.accents) {
  return theme.previewColor?.(role, source)
    ?? (theme.dark && role === 'mindFill' ? darkSwatch(role, source) : undefined)
    ?? shade(source, scale);
}

export function formulaColor(it: Item, theme: Theme): string {
  const color = it.color?.startsWith('#') ? it.color : ICON_COLORS[it.color ?? 'ink'];
  return color ? tone(theme, 'formula', color, theme.tones.text) : theme.ink;
}

export function readTheme(): Theme {
  const root = document.documentElement, cs = getComputedStyle(root);
  // White exports temporarily switch the root theme. Dark panels alone leave the board light.
  const dark = root.dataset.theme ? root.dataset.theme === 'dark' : cs.colorScheme === 'dark';
  const v = (n: string) => cs.getPropertyValue(n).trim();
  return {
    bg: dark ? darkCanvas.bg : v('--bg'), link: dark ? darkCanvas.link : v('--link'), ink: v('--ink'), muted: v('--muted'), line: v('--line'), icon: v('--fmt-ink'),
    accent: v('--accent'), frame: v('--frame'), surface: dark ? darkCanvas.surface : v('--surface'),
    stickyInk: v('--sticky-ink'), shapeStroke: v('--shape-stroke'),
    grad: dark ? [darkCanvas.bg, darkCanvas.bg, darkCanvas.bg] : [v('--grad-1'), v('--grad-2'), v('--grad-3')], grid: v('--grid'),
    dark, tones: boardTones(dark),
    pick: v('--fmt-on-ink') || SELECT_COLOR,
    docHead: v('--doc-head') || '#EEF0F7',
  };
}

export interface Peer {
  photo?: string;
  participantId?: string;
  thumbnail?: string;
  reply?: { text: string; fading: boolean; color: string; at: Point };
  id: number;
  name: string;
  color: string;
  cursor: Point | null;
  selection: string[];
}

export interface Scene {
  /** Annotation roots to paint above links, frames and their titles. */
  feedback?: ReadonlyMap<string, Point>;
  pickingJoint?: boolean;
  /** Drawn on the screen (not the board) under the selection frames: see Editor.underlays. */
  underPicks?: (ctx: CanvasRenderingContext2D) => void;
  items: Item[];
  links: Link[];
  get: (id: string) => Item | undefined;
  cam: Camera;
  theme: Theme;
  width: number;
  height: number;
  dpr: number;
  selection: Set<string>;
  /** A presentation keeps its outline while an object inside it is selected or moved. */
  activeDeck?: string;
  editingId: string | null;
  /** The figure or line whose nodes are being changed ("Перо", src/labs): its nodes in place of the frame. */
  nodesOf?: string | null;
  marquee: Rect | null;
  lasso?: { points: Point[]; picked: ReadonlySet<string> };
  linkPreview: { from: Item; box?: boolean; fromContour?: Link['fromContour']; via?: Point[]; fixed?: Point; fromSide: Side | null; fromAt?: number; to: Point; target: Item | null; style?: LinkStyle;
    /** Its arrowheads as they'll be (from the start drawn here to where it's led); unset, at its end. */
    heads?: Heads; scaleWithZoom?: boolean; corners?: LineCorners } | null;
  peers: Peer[];
  smartDrawing?: boolean;
  smartTurnStart?: number;
  hotSmartRotate?: string;
  showHandle: boolean;
  /** Drag preview for manually sized components or Command/Ctrl extraction. */
  componentBoxes?: ReadonlyMap<string, Rect>;
  /** The last press was a finger's: the resize handle is drawn bigger, to be seen under it. */
  byFinger: boolean;
  /** The dot under the pointer, drawn larger and at full strength; the others are faint. */
  hotDot: Side | null;
  /** «Полукруги на рамке» (src/labs): how much each side's ball shows, by where the pointer is. */
  tabAims?: TabAims | null;
  /** The same: the ball out whole, the copy a click on it would make seen faintly that way. */
  placement?: Item;
  ghostTab?: Side | null;
  /** The pointer on the picked item's handle (or a little round it): the handle stronger. */
  hotHandle?: boolean;
  hotShapeGrip?: string;
  /** With the line tool, the item whose link dots show. */
  linkDots?: string | null;
  linkCursor?: Point & { box: boolean };
  /** "Связи инструментом" (src/labs): what's picked shows no link dots; with the line tool (`allDots`),
   *  every item in sight shows them (a mind map node only under the pointer, as `linkDots`). */
  linkTool?: boolean;
  allDots?: boolean;
  /** «Связи» on ("Связи инструментом", src/labs): the links the pointer's on, blue, and what they join, framed. */
  related?: { links: Set<string>; items: Set<string> } | null;
  /** «Масштаб таймлайна» (src/labs): the timeline whose step is being changed (Cmd and its side), framed orange. */
  scaling?: string | null;
  /** Items previewed in Parameters stay selected without their frames. */
  paramsPreview?: ReadonlySet<string>;
  /** The mind map node button under the pointer, drawn full size and strength; the others are smaller and faint. */
  hotPlus: string | null;
  opinionMe?: Pick<Peer, 'name' | 'color' | 'thumbnail'>;
  opinionDrag?: OpinionDrag;
  opinionRefills?: ReadonlyMap<string, number>;
  todoDrag?: TodoDrag;
  todoHeading?: boolean;
  /** How far the node buttons have faded in, 0…1: they come a moment after the node is picked. */
  plusFade: number;
  /** A mind map node the pointer has rested on (not the picked one): its buttons show, not the picked one's. */
  plusOn?: string | null;
  /** «Плюсы центральной темы всегда» (src/labs): the central topics showing their "+"s whatever's picked,
   *  and how far (their lit one is `root:<id>:<button>` in hotPlus). */
  rootPlus?: { fade: number; ids: string[] } | null;
  mindControls?: (it: Item) => Item;
  /** A node whose buttons are fading out, and how far they still show. */
  plusLeaving?: { id: string; fade: number } | null;
  /** How many nodes each folded mind map node hides, each way, shown by it. */
  folded?: Map<string, Map<Way, number>>;
  foldSources?: Map<string, string>;
  /** The link under the pointer, faintly lit. */
  hotLink?: string | null;
  movingTaskId?: string;
  /** Pads of stickers whose holder is under the pointer (or was just now): how far the outline has faded, 0…1. */
  padGlow?: Map<string, number>;
  /** How far out from the "+" to the chevron's place each folded node's count is, 0…1, by `id:way`. */
  slide?: Map<string, number>;
  /** The node and way (`id:way`) a "+" has just given its first branches, with no chevron there yet. */
  chevronless?: string | null;
  /** A mind map branch being dragged by its arrow button to hang from another node. */
  mindMove: { from: Point; to: Point; target: Item | null } | null;
  /** A mind map branch being dragged: the node it would hang from if let go now, its line from there. */
  mindDrop?: { id: string; parent: string } | null;
  /** Table lines drawn blue: the one under the pointer and those picked to drag together. */
  tableLines: TableLine[];
  /** The table a line of which is picked: none of its controls drawn (see Editor.linesOnly). */
  linesOnly?: string | null;
  /** The one of them under the pointer (not picked), and how far it's come in blue (0…1). */
  hotLine?: { line: TableLine; k: number } | null;
  /** Lines picked no more, going back from blue (how much blue is left, 1…0). */
  fadingLines?: { line: TableLine; k: number }[];
  /** The pen or highlighter line being drawn, in board units. */
  pendingInk?: InkStroke[];
  stroke: InkStroke | null;
  /** Cells picked in a table, outlined in blue. */
  pickedCells: { id: string; cells: number[] } | null;
  /** Alignment guides of what's being dragged, faint grey dashed lines. */
  guides: Guide[];
  /** The table cell being edited, its text left to the overlay. */
  editingCell: number | null;
  /** The board being worked on (not a picture of it): what's unpicked fades out. */
  live?: boolean;
  /** What's picked by the press that's dragging it (or may): no handle or dots; no frame till it moves
   *  (`dragMoved`), then a faint one (DRAG_FRAME); unpicked once let go after a drag (see endGesture), a
   *  click shows its frame at once. What was picked already is shown so too once it moves, its frame and
   *  handle back as it's let go (and so moved by the arrow keys, see Editor.nudged). */
  dragging?: boolean;
  dragMoved?: boolean;
  /** «Канбан»: the column a card being dragged would go into (lit as it's over it), and the line between
   *  its cards where it'd go in (drawn blue). */
  kanbanDrop?: { id: string; col: number; x: number; w: number; y: number | null } | null;
  /** «Таблица в документе»: a table dragged over a sheet, drawn see-through, and where it'd go in its text (a blue line across it). */
  docDrop?: { id?: string; x: number; y: number; w: number; h?: number } | null;
  /** «Канбан»: cards taken up (dragged over a kanban or out of one): drawn a little tilted, see-through. */
  lifted?: string[];
  /** Picked links' colours being set: drawn in them, not in the selection's blue. */
  linksAsThey?: boolean;
  /** Left see-through where nothing is drawn (a picture saved without the board's background). */
  noBackground?: boolean;
  /** Keep layout and contrast from the entire slide while painting one animation layer. */
  slideLayer?: { id?: string; paragraph?: { start: number; end: number; textOnly: boolean } };
}

export interface InkStroke { highlightDoc?: string; pts: Point[]; color: string; width: number; hl: boolean; op?: number; sharp?: boolean; rawInk?: boolean }

/** Corner radius of everything with corners except stickers, in board units. */
const corner = (it: Item) => (it.type === 'rect' || it.type === 'frame' ? it.rad ?? RECT_CORNER : it.type === 'image' ? it.rad ?? 0 : it.type === 'task' ? TASK_RAD
  // A mind map node's: the central topic's rounder; in a map with round ends, as round as it is on one line.
  : it.type === 'mind' ? mindRadius(it, roundMinds.has(it.id)) : 0);

/** Size of the resize handle in screen pixels. */
export const HANDLE = 12;
// Leave room for the independently draggable vertex underneath the resize handle.
export const smartHandleOffset = (finger: boolean) => finger ? 20 : 14;
export const smartRotateOffset = (finger: boolean) => smartHandleOffset(finger) - 2;
/** Link dots around a single selected item: radius (7 across) and distance from its side, in screen
 *  pixels (half as far off its frame as they were). */
export const DOT_R = 3.5;
export const DOT_GAP = 12;
/** A table's top and left ones, with the pills of «Перестановка в таблице» (src/labs) out: further
 *  out, past them even when they've grown; sliding there and back in this long, in ms. */
const PILLS_DOT_GAP = 22, PILLS_SLIDE = 160;
/** How far each table's top and left dots have slid out (0…1, eased) for its pills, and since when. */
const pillTurns = new Map<string, { on: boolean; from: number; at: number }>();
const slid = (t: { on: boolean; from: number; at: number }, now: number) => {
  const k = Math.min(1, (now - t.at) / PILLS_SLIDE), e = 1 - (1 - k) * (1 - k);
  return t.from + ((t.on ? 1 : 0) - t.from) * e;
};
/** How far off the item's side its dot on that side stands, on the screen. */
export function dotGap(it: Item, side: Side, now = performance.now()): number {
  if (it.type !== 'table' || (side !== 'top' && side !== 'left')) return DOT_GAP;
  const on = labOn('tableMove') && gripsOn(it.id);
  let t = pillTurns.get(it.id);
  if (!t) { if (!on) return DOT_GAP; pillTurns.set(it.id, (t = { on, from: 0, at: now })); }
  else if (t.on !== on) pillTurns.set(it.id, (t = { on, from: slid(t, now), at: now }));
  return DOT_GAP + (PILLS_DOT_GAP - DOT_GAP) * slid(t, now);
}
/** How fast what lights up (a handle, the faint frame of what's dragged) grows lit and back: three times
 *  as fast as a popup comes in. */
const DOT_GROW = 160 / 3;
/** What's picked: its frame's strength; its handle's, and with the pointer on it; their line and the
 *  frame's least corner radius. */
export const PICK_FRAME = 0.8; const PICK_FADE = 0.3, PICK_HOT_FADE = 0.8, PICK_LINE = 1.5, PICK_RAD = 4;
/** The frame of what's being dragged: faint. */
const DRAG_FRAME = 0.2;
/** How far something is on its way to lit (1) or not (0), since `at`. */
const dotLit = (t: { hot: boolean; from: number; at: number }, now: number, ms = DOT_GROW) => {
  const k = Math.min(1, (now - t.at) / ms), e = 1 - (1 - k) * (1 - k);
  return t.from + ((t.hot ? 1 : 0) - t.from) * e;
};
/** The resize handle going stronger or back (under the pointer or near it), in this long, in ms. */
const HANDLE_TURN = 150, ARROW_HANDLE_TURN = HANDLE_TURN / 3;
const handleTurns: typeof dropTurns = new Map();
const arrowHandleTurns: typeof dropTurns = new Map();

export function handleOpacity(key: string, now = performance.now()): number {
  const idle = key === 'corner' ? PICK_FADE : 0.55;
  const arrow = arrowHandleTurns.get(key), turn = arrow ?? handleTurns.get(key);
  return turn ? idle + (PICK_HOT_FADE - idle) * dotLit(turn, now, arrow ? ARROW_HANDLE_TURN : HANDLE_TURN) : idle;
}

/** The same square at a selection corner (board units) and a line end (screen units). */
export function drawResizeHandle(ctx: CanvasRenderingContext2D, theme: Theme, p: Point, byFinger: boolean, z = 1, stroke = theme.pick) {
  const size = (byFinger ? HANDLE * 1.5 : HANDLE) / z;
  ctx.fillStyle = theme.surface;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = PICK_LINE / z;
  ctx.beginPath();
  ctx.roundRect(p.x - size / 2, p.y - size / 2, size, size, 3 / z);
  ctx.fill();
  ctx.stroke();
}

/** Whether a link dot is still growing or shrinking (and wants another frame). */
export const dotsMoving = (): boolean => {
  const now = performance.now();
  return [...handleTurns.values()].some((t) => now - t.at < HANDLE_TURN)
    || [...arrowHandleTurns.values()].some((t) => now - t.at < ARROW_HANDLE_TURN)
    || [...pillTurns.values()].some((t) => now - t.at < PILLS_SLIDE)
    || [...unpicked.values()].some((u) => now - u.at < PICK_OUT) || now - dragTurn.at < (dragTurn.hot ? DRAG_IN : DRAG_OUT)
    || [...dropTurns.values()].some((t) => now - t.at < DROP_FADE)
    || [...kanbanPlusTurns.values()].some((t) => now - t.at < KANBAN_PLUS_FADE)
    || [...paramsTurns.values()].some((t) => now - t.at < PARAMS_FADE)
    || [...tickTurns.values()].some((t) => now - t.at < TICK_FADE)
    || [...todoAddTurns.values()].some((t) => now - t.at < TODO_ADD_FADE) || gliding(now);
};
/** «Канбан»: its columns lit (or going) as a card's dragged over them, by `<id>:<column>`, in this long. */
const dropTurns = new Map<string, { hot: boolean; from: number; at: number }>();
const DROP_FADE = 160;
const kanbanPlusTurns: typeof dropTurns = new Map();
const KANBAN_PLUS_FADE = 140;
const paramsTurns: typeof dropTurns = new Map();
const PARAMS_FADE = 180;
const tickTurns = new Map<string, { hot: boolean; from: number; at: number }>();
const TICK_FADE = 110;
const todoAddTurns: typeof tickTurns = new Map();
const TODO_ADD_FADE = 180;
// Ease the new target in and its predecessor out, even on a quick reversal.
function turnHover(turns: typeof dropTurns, key: string | ReadonlySet<string> | null, now: number, ms: number): void {
  for (const [k, t] of turns) {
    const active = typeof key === 'string' ? k === key : key?.has(k);
    if (!active && t.hot) turns.set(k, { hot: false, from: dotLit(t, now, ms), at: now });
    else if (!t.hot && now - t.at >= ms) turns.delete(k);
  }
  if (!key) return;
  for (const k of typeof key === 'string' ? [key] : key) {
    const t = turns.get(k);
    if (!t?.hot) turns.set(k, { hot: true, from: t ? dotLit(t, now, ms) : 0, at: now });
  }
}
function todoLight(key: string): number {
  const add = key.startsWith('todo:add:');
  const t = (add ? todoAddTurns : tickTurns).get(key);
  return t ? dotLit(t, performance.now(), add ? TODO_ADD_FADE : TICK_FADE) : 0;
}
/** The faint frame of what's dragged coming (quickly) and going (less so), in ms; how far it's come,
 *  and what it was on (to fade it out there once it's let go and unpicked). */
const DRAG_IN = 60, DRAG_OUT = 280;
let dragTurn = { hot: false, from: 0, at: 0 }, dragged: string[] = [];
/** What's no longer picked fades out (its frame, its handle and dots) as a panel does, in this long. */
const PICK_OUT = 80;
/** What was picked at the last frame, and since when each no longer is (with whether it had its dots). */
let picked = new Set<string>(), pickedAlone: string | null = null;
const unpicked = new Map<string, { at: number; dots: boolean }>();
/** Leaves out of what's drawn next the solid things drawn over an item (tasks, stickers, pictures,
 *  tables, shapes filled in), picked too or not: its selection frame stays under them, as it is. (A task
 *  gliding open or closed, as it's drawn now.) */
function hiddenUnder(ctx: CanvasRenderingContext2D, it: Item, s: Scene, view: Rect) {
  const at = s.items.findIndex((i) => i.id === it.id);
  if (at < 0) return;
  const b = boxOf(it), pad = 6 / s.cam.z;
  // An instance's own fill must not clip the inner half of its expanded edge controls.
  const over = s.items.slice(at + 1).map(taskShown).filter((o) => o.host !== it.id && solid(o)
    && o.x < b.x + b.w + pad && b.x - pad < o.x + o.w && o.y < b.y + b.h + pad && b.y - pad < o.y + o.h);
  if (!over.length) return;
  // (One cut after another, so where two of them meet stays cut.)
  for (const o of over) {
    ctx.beginPath();
    ctx.rect(view.x, view.y, view.w, view.h);
    if (o.type === 'ellipse') { ctx.moveTo(o.x + o.w, o.y + o.h / 2); ctx.ellipse(o.x + o.w / 2, o.y + o.h / 2, o.w / 2, o.h / 2, 0, 0, Math.PI * 2); }
    else if (o.opinion) {
      const { panel, tray, k } = opinionLayout(o);
      for (const box of [panel, tray]) ctx.roundRect(box.x, box.y, box.w, box.h, 12 * k);
    } else ctx.roundRect(o.x, o.y, o.w, o.h, corner(o));
    ctx.clip('evenodd');
  }
}

/** Local and remote selections share the visible bounds, including a task mid-animation. */
const sceneBounds = (it: Item, s: Scene): Rect => s.componentBoxes?.get(it.id) ?? instanceBounds(it, s.items);
function framedBox(it: Item, s: Scene): Item {
  if (it.inst && s.feedback?.has(it.id)) {
    // Use the visible card face, including its projected radius at the current zoom.
    const face = it.members?.map(id => s.get(id)).find(part => part?.type === 'rect');
    if (face) return { ...it, x: face.x, y: face.y, w: face.w, h: face.h, rad: face.rad };
  }
  return hugsContents(it) ? { ...it, ...sceneBounds(it, s) } : taskShown(it);
}

/** However narrow a frame or an instance, this much room for its name over it (past its edge, then). */
const TITLE_ROOM = 120;
/** Text cut off with "…" to fit `max` wide at the context's font, on one line (a frame's or an instance's
 *  name over it), not squeezed. */
function fitText(ctx: CanvasRenderingContext2D, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text;
  let n = text.length;
  while (n > 0 && ctx.measureText(`${text.slice(0, n).trimEnd()}…`).width > max) n--;
  return n ? `${text.slice(0, n).trimEnd()}…` : '';
}

/** Selection outlines and handles, the link dots and selected links. */
const SELECT_COLOR = '#4DA3FF';
/** A timeline's frame while its step's changed by hand («Масштаб таймлайна», src/labs). */
const SCALE_COLOR = '#FF8A00';

export function strokeLineHandle(ctx: CanvasRenderingContext2D) {
  ctx.globalAlpha = 0.6;
  ctx.strokeStyle = SELECT_COLOR;
  ctx.stroke();
  ctx.globalAlpha = 1;
}

/** The segment grips and corner circles share the board's colours in every theme. */
export function paintLineHandle(ctx: CanvasRenderingContext2D, theme: Theme, active = false) {
  ctx.fillStyle = active ? SELECT_COLOR : theme.surface;
  ctx.globalAlpha = 0.85;
  ctx.fill();
  strokeLineHandle(ctx);
}

/** Runs `draw` with the board turned about the item's centre by the item's own turn, so the item
 *  can be drawn square. Paths added meanwhile keep the turn after it's undone. */
function turned(ctx: CanvasRenderingContext2D, it: Item, draw: () => void) {
  const a = angleOf(it);
  if (!a) { draw(); return; }
  const c = center(it);
  ctx.save();
  ctx.translate(c.x, c.y);
  ctx.rotate(a);
  ctx.translate(-c.x, -c.y);
  draw();
  ctx.restore();
}

const layoutCache = new Map<string, TextLayout>();

function cachedLayout(ctx: CanvasRenderingContext2D, key: string, text: string, w: number, h: number, size: number, style: FontStyle) {
  if (style.lineHeight != null) key = `lh:${style.lineHeight}|${key}`;
  if (style.runs) key += '|' + JSON.stringify(style.runs);
  let l = layoutCache.get(key);
  if (!l) {
    if (layoutCache.size > 3000) layoutCache.clear();
    l = layoutText(ctx, text, Math.max(1, w), h, size, style);
    layoutCache.set(key, l);
  }
  return l;
}

/** Forget measured text, e.g. after the web font finishes loading. */
export const clearTextCache = () => layoutCache.clear();

const askedFonts = new Set<string>();

/** Web fonts load on first use; the editor redraws once they arrive. */
function ensureFont(f: string) {
  if (askedFonts.has(f) || typeof document === 'undefined' || !document.fonts) return;
  askedFonts.add(f);
  if (!document.fonts.check(f)) void document.fonts.load(f);
}

/** «Документ»: how big its letters come out on the screen (px) before it's drawn as its skeleton, faint bars
 *  where its lines are; the tables in it the same. */
const DOC_SKELETON = 4;

/** A table's cell in a document zoomed out past its letters: its lines as faint bars, as the document's are
 *  (drawDocSkeleton), as long as their text comes to, where they'd be (a header's a little longer, bold). */
function drawCellSkeleton(ctx: CanvasRenderingContext2D, it: Item, pad: number, color: string, _shrink: boolean, _s: Scene, padY = pad) {
  const text = it.text ?? '';
  if (!text.trim()) return;
  const size = it.fs ?? 16, st = fontOf(it), bold = (st.weight ?? 500) >= 600, align = alignOf(it);
  const w = it.w - pad * 2, h = it.h - padY * 2;
  const l = cachedLayout(ctx, `${it.type}|${w}|${h}|${size}|${st.weight}|${st.family}|${st.italic}|${text}`, text, w, h, size, st);
  const total = l.lines.length * l.lineHeight, bar = l.size * 0.62;
  let y = it.va === 'top' ? it.y + padY : it.va === 'bottom' ? it.y + it.h - padY - total : it.y + it.h / 2 - total / 2;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  ctx.lineWidth = bar;
  ctx.globalAlpha = (it.to ?? 1) * 0.1;
  for (const line of l.lines) {
    const lw = Math.min(w, line.length * l.size * (bold ? 0.58 : 0.5)), x = it.x + pad + (align === 'center' ? (w - lw) / 2 : align === 'right' ? w - lw : 0), mid = y + l.lineHeight / 2;
    if (line.trim()) {
      ctx.beginPath();
      ctx.moveTo(x + bar / 2, mid);
      ctx.lineTo(Math.max(x + bar / 2, x + lw - bar / 2), mid);
      ctx.stroke();
    }
    y += l.lineHeight;
  }
  ctx.restore();
}

/** An item's text with its font, colour, highlight, underline, strikethrough, alignment and list.
 *  `shrink` is for stickers and shapes: the text is centred vertically and shrinks to fit the box. */
function drawText(ctx: CanvasRenderingContext2D, it: Item, pad: number, color: string, shrink: boolean, s: Scene, padY = pad, padR = pad, padB = padY) {
  const text = withList(it.text ?? '', it.ls);
  if (!text) return;
  const size = it.fs ?? 16;
  const overview = s.live && labOn('textOverview');
  if (!overview && size * s.cam.z < 2.5) return;
  const st = fontOf(it), align = alignOf(it);
  const w = it.w - pad - padR, h = shrink ? it.h - padY - padB : Infinity;
  const l = cachedLayout(ctx, `${it.type}|${w}|${h}|${size}|${st.weight}|${st.family}|${st.italic}|${text}`, text, w, h, size, st);
  const f = font(l.size, st.weight, st.family, st.italic);
  ensureFont(f);
  ctx.font = f;
  // Its own text colour; with none, white on a dark fill, else the usual.
  const tc = it.tc && (it.tc.startsWith('#') ? it.tc : TEXT_COLORS[it.tc]);
  const adaptive = textContrastOn(s.theme.dark) && standaloneText(it, s.get);
  const trial = !tc && (it.fo ?? 1) >= 0.5 && s.theme.previewFill?.(it, s.get);
  const textColor = (hex: string) => s.theme.previewColor?.('text', hex) ?? (adaptive ? hex : shade(hex, s.theme.tones.text));
  const ink = it.url && it.tc === 'blue' ? linkInk(s.theme.dark)
    : tc ? textColor(tc)
    : adaptive ? contrastInk(it, s.items, s.theme, s.get)
    : trial ? (isDark(trial, s.theme.dark) ? '#FFFFFF' : s.theme.stickyInk)
    : autoInk(it, s.get, s.theme.stickyInk, s.theme.dark) ?? color;
  const mark = it.mk && (it.mk.startsWith('#') ? it.mk : MARK_COLORS[it.mk]);
  const rule = Math.max(1, l.size / 14);
  const total = layoutHeight(l);
  const anchor = align === 'center' ? it.x + pad + w / 2 : align === 'right' ? it.x + it.w - padR : it.x + pad;
  let y = !shrink || it.va === 'top' ? it.y + padY : it.va === 'bottom' ? it.y + it.h - padB - total : it.y + padY + (it.h - padY - padB - total) / 2;
  if (overview && l.size * s.cam.z < 2.5) {
    drawTextOverview(ctx, l, anchor, y, w, align, ink, it.to ?? 1, s.cam.z);
    return;
  }
  // Each line sits in its line box as the browser sets it, so text typed over it in the overlay
  // lands on the same pixels: the font's ascent and descent centred in the line, on its baseline.
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = align;
  const fm = ctx.measureText('Hg'), ascent = fm.fontBoundingBoxAscent, descent = fm.fontBoundingBoxDescent;
  // Links on parts of it (see model/textLinks.ts): those parts blue; each line found in the text as
  // drawn, to know which characters it holds.
  const links = it.links?.length ? drawnLinks(it.text ?? '', it.ls, it.links) : null;
  // Styles on parts of it («Документ»): those parts bold, italic, underlined, struck through, in a colour.
  const runs = it.rs?.length ? drawnLinks(it.text ?? '', it.ls, it.rs) : null;
  let from = 0;
  // Seen through as much as it's made to be.
  const textAlpha = it.to ?? 1;
  ctx.globalAlpha = textAlpha;
  const overflow = it.tb ? textBoxOverflow(l, w, it.h, s.selection.has(it.id)) : null;
  const count = overflow?.count ?? l.lines.length;
  const paragraph = s.slideLayer?.paragraph;
  if (overflow && !count && !overflow.arrow) {
    // Even a box shorter than one complete row needs an overflow marker.
    ctx.fillStyle = ink;
    ctx.fillText('…', anchor, it.y + it.h - 1, w);
  }
  for (let i = 0; i < count; i++) {
    const row = l.rows?.[i];
    const lineHeight = row?.height ?? l.lineHeight, mid = y + lineHeight / 2;
    let line = l.lines[i], x = anchor;
    const at = text.indexOf(line, from);
    if (paragraph && (at < paragraph.start || at >= paragraph.end)) {
      from = at + line.length;
      y += lineHeight;
      continue;
    }
    const base = y + (row?.baseline ?? (lineHeight + ascent - descent) / 2);
    let width = row?.width;
    if (overflow && i === count - 1) {
      const tail = ctx.measureText('…').width + overflow.reserve;
      const measure = (part: string) => lineWidth(ctx, part, at, l.size, st);
      line = fitTextEnd(line, w - tail, measure);
      width = measure(line);
      const factor = align === 'center' ? .5 : align === 'right' ? 1 : 0;
      x -= tail * factor;
      if (tail <= w) {
        ctx.fillStyle = ink;
        ctx.textAlign = 'left';
        ctx.fillText('…', x + width * (1 - factor), base);
        ctx.textAlign = align;
      }
    }
    if (line && (mark || it.fu || it.fx)) {
      const tw = width ?? lineWidth(ctx, line, at, l.size, st);
      const left = align === 'center' ? x - tw / 2 : align === 'right' ? x - tw : x;
      if (mark) {
        ctx.globalAlpha = it.mo ?? 0.45;
        const fill = it.aboveLine || (it.contourLinks && it.type === 'text') ? shade(mark, s.theme.tones.objects) : mark;
        ctx.fillStyle = s.theme.previewColor?.('mark', mark) ?? fill;
        ctx.fillRect(left - 2, y + lineHeight * 0.06, tw + 4, lineHeight * 0.88);
        ctx.globalAlpha = textAlpha;
      }
      ctx.fillStyle = ink;
      if (it.fu && !row) ctx.fillRect(left, mid + l.size * 0.42, tw, rule);
      if (it.fx && !row) ctx.fillRect(left, mid + l.size * 0.04 - rule / 2, tw, rule);
    }
    ctx.fillStyle = ink;
    // A link underlined as a border under it would be: at the foot of its letters, in its own colour at 40%.
    const underline = (x0: number, w: number, color: string) => {
      ctx.fillStyle = color;
      ctx.globalAlpha = textAlpha * 0.4;
      ctx.fillRect(x0, base + descent - rule, w, rule);
      ctx.globalAlpha = textAlpha;
    };
    if (line && it.url && !linkFrozen(it.urlFrozen)) { const tw = lineWidth(ctx, line, at, l.size, st); underline(align === 'center' ? x - tw / 2 : align === 'right' ? x - tw : x, tw, ink); }
    const on = links?.filter((k) => k.s < at + line.length && k.e > at) ?? [];
    const styled = runs?.filter((k) => k.s < at + line.length && k.e > at) ?? [];
    from = at + line.length;
    if (!on.length && !styled.length && !(row && (it.fu || it.fx))) ctx.fillText(line, x, base);
    else {
      // Piece by piece from its left end, each in its own style (its own width), each link's piece blue
      // (and noted, to be Cmd+clicked).
      const cuts = [...new Set([0, line.length, ...[...on, ...styled].flatMap((k) => [k.s - at, k.e - at]).filter((c) => c > 0 && c < line.length)])].sort((a, b) => a - b);
      const pieces = cuts.slice(0, -1).map((c, i) => {
        const run = styled.find((k) => k.s - at <= c && k.e - at >= cuts[i + 1]);
        // (Code in it monospaced, a tenth smaller, as in a document.)
        const px = row && run?.fs ? run.fs : l.size;
        const pf = run?.m ? font(px * 0.9, run.b ? 700 : st.weight, 'mono', !!run.i)
          : run?.b || run?.i || run?.ff || px !== l.size ? font(px, run?.b ? 700 : st.weight, run?.ff ?? st.family, !!run?.i || st.italic) : f;
        if (run?.ff) ensureFont(pf);
        ctx.font = pf;
        const piece = line.slice(c, cuts[i + 1]);
        const metrics = ctx.measureText(piece);
        return { piece, run, pf, size: px, w: metrics.width, mid: row ? base - (metrics.fontBoundingBoxAscent - metrics.fontBoundingBoxDescent) / 2 : mid,
          link: on.find((k) => k.s - at <= c && k.e - at >= cuts[i + 1]) };
      });
      const tw = pieces.reduce((t, p) => t + p.w, 0);
      let px = x - tw * (align === 'center' ? 0.5 : align === 'right' ? 1 : 0);
      ctx.textAlign = 'left';
      for (const p of pieces) {
        const own = p.run?.c && (p.run.c.startsWith('#') ? p.run.c : TEXT_COLORS[p.run.c]);
        const active = p.link && !linkFrozen(p.link.frozen);
        const color = p.link ? linkInk(s.theme.dark)
          : adaptive && p.run?.c === 'ink' ? contrastInk(it, s.items, s.theme, s.get)
          : own ? textColor(own) : ink;
        // (Code on a rounded grey of its own.)
        if (p.run?.m) {
          ctx.fillStyle = ink;
          ctx.globalAlpha = textAlpha * 0.07;
          ctx.beginPath();
          ctx.roundRect(px - 2, mid - l.size * 0.65, p.w + 4, l.size * 1.3, 4);
          ctx.fill();
          ctx.globalAlpha = textAlpha;
        }
        ctx.font = p.pf;
        ctx.fillStyle = color;
        ctx.fillText(p.piece, px, base);
        const stroke = Math.max(1, p.size / 14);
        if (p.run?.u || (row && it.fu)) ctx.fillRect(px, p.mid + p.size * 0.42, p.w, stroke);
        if (p.run?.x || (row && it.fx)) ctx.fillRect(px, p.mid + p.size * 0.04 - stroke / 2, p.w, stroke);
        if (active) underline(px, p.w, color);
        if (p.link && !it.rot) textLinkRects.push({ x: px, y, w: p.w, h: lineHeight, url: p.link.url, itemId: it.id, index: links!.indexOf(p.link) });
        px += p.w;
      }
      ctx.font = f;
      ctx.textAlign = align;
    }
    y += lineHeight;
  }
  if (overflow?.arrow) {
    const a = overflow.arrow, x = it.x + it.w - arrowInset(a), y = it.y + it.h - arrowInset(a);
    ctx.strokeStyle = ink;
    ctx.globalAlpha = textAlpha * .6;
    ctx.lineWidth = a * .16;
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x - a, y - a);
    ctx.lineTo(x, y);
    ctx.moveTo(x - a * .78, y);
    ctx.lineTo(x, y);
    ctx.lineTo(x, y - a * .78);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

// Keep frozen links hittable for the context menu, even if multiple ranges share a URL.
type TextLinkRect = Rect & { url: string; itemId: string; index: number };
let textLinkRects: TextLinkRect[] = [];
export const linkRectAt = (p: Point, itemId?: string): TextLinkRect | null =>
  textLinkRects.find((r) => (!itemId || r.itemId === itemId) && p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h) ?? null;

/** A shape's outline colour, or null for none: grey by default, the text colour when it has no fill. */
function strokeOf(it: Item, theme: Theme): string | null {
  const sc = it.sc;
  if (sc === 'none') return null;
  if (sc === 'panel-selection') return theme.pick;
  if (it.smartShape && sc) return inkStrokeColor(sc, theme);
  if (it.todo && sc && theme.previewColor) {
    const stripe = theme.previewColor('stripe', sc.startsWith('#') ? sc : STROKE_COLORS[sc] ?? '');
    if (stripe) return stripe;
  }
  if (!sc || (sc === 'gray' && it.type !== 'frame')) return it.color === 'none' ? theme.ink : theme.shapeStroke;
  if (sc === 'ink') return theme.ink;
  const hex = sc.startsWith('#') ? sc : STROKE_COLORS[sc] || theme.shapeStroke;
  return it.todo ? shade(hex, theme.tones.accents) : tone(theme, 'stroke', hex);
}

/** Gradient ends for stickers: every palette colour fades toward white. */
const STICKY_GRADIENT: Record<string, [string, string]> = {};

function stickyGradient(color: string, dark: boolean): [string, string] {
  const white = dark ? darkCanvas.stickerWhite : 0.35;
  const key = color + '|' + white;
  if (STICKY_GRADIENT[key]) return STICKY_GRADIENT[key];
  const hex = color.startsWith('#') ? color : FILLS[color] ?? FILLS.yellow;
  const n = parseInt(hex.slice(1), 16);
  const light = [16, 8, 0].map((sh) => Math.round(((n >> sh) & 255) * (1 - white) + 255 * white));
  return (STICKY_GRADIENT[key] = [hex, `rgb(${light.join(',')})`]);
}

/**
 * Sticker from the Figma mockup (drawn there at 108×108, scaled here to the item):
 * a diagonal gradient, a soft base shadow, and a separate blurred wedge under the
 * bottom edge, thicker to the right, so the bottom-right corner looks lifted.
 * The shadows are as a sticker of the usual size has them, whatever its own size (they don't grow
 * with it), and grow and shrink with the zoom as everything does: `px` is device pixels per board
 * unit (canvas shadows aren't scaled by the transform).
 */
function drawSticky(ctx: CanvasRenderingContext2D, it: Item, s: Scene) {
  const { x, y, w, h } = it, t = DEFAULTS.sticky.w / 108;
  const trial = s.theme.previewFill?.(it, s.get);
  const px = s.cam.z * s.dpr, dim = trial ? 1 : s.theme.tones.objects;
  // Fade over 8–10% of board zoom, independent of display density. Keep exports unchanged.
  const shadow = !s.live || s.cam.z >= 0.1 ? 1 : Math.max(0, (s.cam.z - 0.08) / 0.02);
  if (shadow > 0) {
    // Corner shadow: draw the wedge far off to the side and throw only its shadow back into place
    // (shadow offsets are on the screen, so along the sticker's turn). It runs along the bottom edge,
    // as thick as the usual sticker's.
    const away = 100000, a = angleOf(it);
    ctx.save();
    ctx.shadowColor = shadow === 1 ? 'rgba(0,0,0,0.13)' : `rgba(0,0,0,${0.13 * shadow})`;
    ctx.shadowBlur = 4 * t * px;
    ctx.shadowOffsetX = away * px * Math.cos(a);
    ctx.shadowOffsetY = away * px * Math.sin(a);
    ctx.beginPath();
    ctx.moveTo(x + w - 2 * t - away, y + h - 1 * t);
    ctx.lineTo(x + Math.max(w / 2, w - 83 * t) - away, y + h - 1 * t);
    ctx.lineTo(x + w - 4 * t - away, y + h + 3 * t);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  const [from, to] = stickyGradient(trial ?? it.color ?? 'yellow', s.theme.dark);
  const g = ctx.createLinearGradient(x + w * 0.287, y + h * 0.102, x + w * 0.769, y + h * 1.296);
  g.addColorStop(0, shade(from, dim));
  g.addColorStop(0.412, shade(from, dim));
  g.addColorStop(1, shade(to, dim));
  ctx.save();
  if (shadow > 0) {
    ctx.shadowColor = shadow === 1 ? 'rgba(0,0,0,0.14)' : `rgba(0,0,0,${0.14 * shadow})`;
    ctx.shadowBlur = 3 * t * px;
    ctx.shadowOffsetY = 2 * t * px;
  }
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
}

function layoutFrameTitle(ctx: CanvasRenderingContext2D, it: Item, zoom: number) {
  const scale = frameTitleScale(zoom), pad = FRAME_TITLE_PAD * scale;
  // frameTitleBox scales the base text width itself. Measuring an already scaled font here would
  // make the plaque wider than its text when zoomed out.
  ctx.font = font(FRAME_TITLE_FS, 500);
  const play = it.slides?.length && labOn('presentation') ? SLIDE_PLAY_WIDTH : 0;
  const label = frameTitleBox(it, ctx.measureText(it.text ?? '').width + play, zoom);
  ctx.font = font(FRAME_TITLE_FS * scale, 500);
  const shown = fitText(ctx, it.text ?? '', Math.max(0, label.w - pad * 2 - play * scale));
  label.w = fittedFrameTitleWidth(ctx.measureText(shown).width + play * scale, label.w, zoom);
  return { label, shown, scale, pad: pad + play * scale };
}

/** Hit the same fitted plaque that was painted, respecting objects drawn above it. */
export function frameTitleAt(ctx: CanvasRenderingContext2D, items: Item[], p: Point, zoom: number): Item | null {
  if (!frameTitleVisible(zoom)) return null;
  const candidates = new Set<string>();
  ctx.save();
  for (const it of items) {
    if (!hasFramePlaque(it)) continue;
    const q = it.rot ? toLocal(it, p) : p;
    const band = frameTitleBox(it, 0, zoom);
    if (q.y < band.y || q.y > band.y + band.h || q.x < band.x) continue;
    if (pointInRect(q, layoutFrameTitle(ctx, it, zoom).label)) candidates.add(it.id);
  }
  ctx.restore();
  if (!candidates.size) return null;
  const layers = frameTitleLayers(items, null);
  for (let i = items.length; i >= 0; i--) {
    const batch = layers.get(i);
    if (!batch) continue;
    for (let j = batch.length - 1; j >= 0; j--) {
      if (candidates.has(batch[j].id)) return hitItem(items.slice(i), p, zoom) ? null : batch[j];
    }
  }
  return null;
}

function drawFrameTitle(ctx: CanvasRenderingContext2D, it: Item, s: Scene, mask?: Path2D): void {
  if (!frameTitleVisible(s.cam.z)) return;
  const { background, text, border } = frameTitlePaint(it, s.theme);
  drawPlaque(ctx, layoutFrameTitle(ctx, it, s.cam.z), background, text, border, s.cam.z, mask);
}

function drawPlaque(ctx: CanvasRenderingContext2D, { label, shown, scale, pad }: ReturnType<typeof layoutFrameTitle>,
  background: string, ink: string, border: string | undefined, zoom: number, mask?: Path2D) {
  ctx.globalAlpha = 1;
  ctx.fillStyle = background;
  const plaque = new Path2D();
  plaque.roundRect(label.x, label.y, label.w, label.h, 4 * scale);
  ctx.fill(plaque);
  if (border) {
    ctx.save();
    ctx.strokeStyle = border;
    ctx.lineWidth = 1 / zoom;
    ctx.setLineDash([]);
    ctx.stroke(plaque);
    ctx.restore();
  }
  mask?.addPath(plaque, ctx.getTransform());
  ctx.fillStyle = ink;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(shown, label.x + pad, label.y + label.h / 2);
}

function drawItem(ctx: CanvasRenderingContext2D, it: Item, s: Scene, deferFrameTitle = false) {
  const { theme, cam } = s;
  const editing = s.editingId === it.id;
  if (s.slideLayer?.paragraph?.textOnly && it.type !== 'text') {
    const pad = textInsets(it);
    drawText(ctx, it, pad.left, it.color === 'none' ? theme.ink : theme.stickyInk, true, s, pad.top, pad.right, pad.bottom);
    return;
  }
  switch (it.type) {
    case 'sticky':
      ctx.globalAlpha = it.fo ?? 1;
      // A pad of them («Стопка стикеров», src/labs): in its holder, as a folded frame, more under its top one.
      if (it.pad) {
        const trial = theme.previewFill?.(it, s.get);
        drawPadHolder(ctx, it, { surface: theme.surface, line: theme.line, glow: s.padGlow?.get(it.id) ?? 0, ink: theme.ink, z: cam.z }, shade(stickyGradient(trial ?? it.color ?? 'yellow', theme.dark)[1], trial ? 1 : theme.tones.objects));
        drawSticky(ctx, { ...it, ...padSticker(it) }, s);
        ctx.globalAlpha = 1;
        break;
      }
      drawSticky(ctx, it, s);
      ctx.globalAlpha = 1;
      if (!it.hideStickyAuthor && it.stickyAuthor && it.text?.trim() && it.h >= textPadY(it)) {
        ctx.save();
        ctx.font = font(STICKY_AUTHOR_SIZE);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = 'rgba(0,0,0,' + (theme.dark ? darkCanvas.author : 0.22) + ')';
        ctx.fillText(fitText(ctx, it.stickyAuthor, it.w - 2 * STICKY_AUTHOR_PAD),
          it.x + it.w / 2, it.y + STICKY_AUTHOR_PAD + STICKY_AUTHOR_LINE / 2 + 1);
        ctx.restore();
      }
      if (!editing && it.text) {
        const pad = textInsets(it);
        drawText(ctx, it, pad.left, theme.stickyInk, true, s, pad.top, pad.right, pad.bottom);
      }
      break;
    case 'rect':
    case 'ellipse':
    case 'polygon': {
      // A block of code ("Код", src/labs): a card of its own.
      if (it.code) { drawCode(ctx, it, cam.z, editing, s.hotPlus); break; }
      // A form («Форма», src/labs): a card of its own too.
      if (it.form) { drawForm(ctx, it, theme, cam.z * s.dpr, s.hotPlus === `form:${it.id}`); break; }
      // A header («Титул в объектах», src/labs): its icon in its colour, its title and description.
      if (it.hd) {
        const c = it.color ?? 'blue', ink = c.startsWith('#') ? tone(theme, 'icon', c) : ICON_COLORS[c] ? tone(theme, 'icon', ICON_COLORS[c]) : theme.ink;
        // (Its icon as opaque as set on its panel.)
        // (Its «…», «Троеточие у титула»: muted, as a button.)
        // (A document's name over it, «Название документа»: no icon, a light grey, #777 on the light board.)
        const titleInk = it.icon === DOC_NAME_ICON ? (theme.surface.toLowerCase() === '#ffffff' ? '#777777' : theme.muted) : theme.ink;
        // (Its document zoomed out past its letters: its name faint bars too, as the document's text.)
        const named = it.icon === DOC_NAME_ICON && it.tie ? s.get(it.tie) : undefined;
        if (named?.type === 'page' && !editing && (named.fs ?? 16) * cam.z < DOC_SKELETON) { drawHeaderSkeleton(ctx, it, theme.ink); break; }
        const header = named?.calendar && !editing ? { ...it, text: interfaceText(it.text ?? '') } : it;
        drawHeader(ctx, header, titleInk, (name, x, y, size) => { ctx.globalAlpha = name === MORE_ICON ? (s.hotPlus === `more:${it.id}` ? 1 : 0.3) : fillOpacity(it); drawIcon(ctx, name, x, y, size, name === MORE_ICON ? theme.ink : ink); ctx.globalAlpha = 1; }, editing ? s.editingCell : undefined);
        break;
      }
      if (it.webObject) { drawWebObject(ctx, it, theme, cam.z * s.dpr); break; }
      if (it.opinion) { drawOpinion(ctx, it, s); break; }
      if (it.todo) {
        drawTodo(ctx, it, theme, cam.z * s.dpr, editing ? s.editingCell : null, s.hotPlus, strokeOf(it, theme), s.todoDrag?.id === it.id ? s.todoDrag : undefined, s.todoHeading, s.live ? todoLight : undefined);
        const of = pagerCount(it);
        if (of > 1) drawPager(ctx, it, pageShown(it, of), of, theme, s.hotPlus);
        break;
      }
      // A poll («Голосование», src/labs), the part under the pointer lit.
      if (it.poll) { drawPoll(ctx, it, theme, cam.z * s.dpr, s.hotPlus?.startsWith(`poll:${it.id}:`) ? s.hotPlus.slice(`poll:${it.id}:`.length) : null); break; }
      const none = it.color === 'none';
      if (it.type === 'polygon' && it.vectorParts?.length) {
        drawVectorParts(ctx, it, it.vectorParts, s);
        if (!editing && it.text) {
          const pad = textInsets(it);
          drawText(ctx, it, pad.left, none ? theme.ink : theme.stickyInk, true, s, pad.top, pad.right, pad.bottom);
        }
        break;
      }
      ctx.beginPath();
      traceShape(ctx, it);
      const filled = !none && it.fo !== 0;
      if (filled) {
        ctx.globalAlpha = it.fo ?? 1;
        ctx.fillStyle = theme.previewFill?.(it, s.get) ?? objectFill(it, theme);
        paintShadow(ctx, it, cam.z * s.dpr, 'fill', clipOutsideShape);
      }
      const line = strokeOf(it, theme);
      if (line) {
        if (it.type === 'polygon') {
          if (it.shape === 'cylinder') traceCylinderRim(ctx, it);
          const diagram = diagramShape(it.shape);
          if (diagram) for (const [first, ...rest] of diagram.lines) {
            ctx.moveTo(it.x + it.w * first.x / 100, it.y + it.h * first.y / 100);
            for (const p of rest) ctx.lineTo(it.x + it.w * p.x / 100, it.y + it.h * p.y / 100);
          }
        }
        ctx.globalAlpha = it.so ?? 1;
        ctx.lineWidth = it.sw ?? 2;
        ctx.lineJoin = 'round';
        ctx.strokeStyle = line;
        if (it.inkDash) ctx.setLineDash(dashPattern(it, ctx.lineWidth));
        // Only the outline casts a shadow on a hollow shape. A filled shape casts it once.
        if (filled) ctx.stroke();
        else paintShadow(ctx, it, cam.z * s.dpr, 'stroke');
        if (it.inkDash) ctx.setLineDash([]);
      }
      ctx.globalAlpha = 1;
      if (!editing && it.text) {
        const pad = textInsets(it);
        drawText(ctx, it, pad.left, none ? theme.ink : theme.stickyInk, true, s, pad.top, pad.right, pad.bottom);
      }
      break;
    }
    case 'text':
      if (editing) break;
      // Selection keeps the fixed bounds. Only the editing overlay reveals the full text.
      if (it.tb) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(it.x, it.y, it.w, it.h);
        ctx.clip();
        drawText(ctx, it, 0, theme.ink, false, s);
        ctx.restore();
      } else drawText(ctx, it, 0, theme.ink, false, s);
      break;
    case 'frame': {
      if (it.host && it.nestedFrame) break;
      if (it.tl) {
        drawTimeline(ctx, it, { card: theme.surface, ink: theme.ink }, cam.z);
        // Its «Создать задачи» («Создать задачу на таймлайне», src/labs), three quarters seen.
        const nb = newCardBox(it, s.get);
        if (nb) { ctx.globalAlpha = 0.75; drawNewCard(ctx, nb, theme, s.hotPlus === `kb:${it.id}:new`, 'Создать задачи'); ctx.globalAlpha = 1; }
        break;
      }
      // A kanban («Канбан», src/labs): its stages and columns.
      if (it.kb) {
        const now = performance.now(), lit = (i: number) => { const t = dropTurns.get(`${it.id}:${i}`); return t ? dotLit(t, now, DROP_FADE) : 0; };
        // (Its fill as a frame's: its own colour, how opaque, or none.)
        const fill = it.color === 'none' ? null : it.color ? tone(theme, 'kanban', it.color.startsWith('#') ? it.color : FILLS[it.color] ?? theme.surface, theme.tones.backgrounds) : theme.surface;
        const plusLight = (key: string) => {
          const turn = s.live && kanbanPlusTurns.get(key);
          return turn ? dotLit(turn, now, KANBAN_PLUS_FADE) : 0;
        };
        drawKanban(ctx, it, s.get, { ...theme, fill, alpha: it.color || it.fo !== undefined ? fillOpacity(it) : 1 }, s.hotPlus?.startsWith(`kb:${it.id}:`) ? s.hotPlus.slice(`kb:${it.id}:`.length) : null, lit, plusLight);
        break;
      }
      if (it.fold) { drawFolded(ctx, it, s, editing); break; }
      // An instance shows only its red title after a hollow diamond (to its component), flush with
      // its contents, and that only while it's picked (as a whole or something inside it).
      if (it.inst) {
        // A task of before (see renewTasks in model/task.ts) shows nothing of its own.
        if (it.inst.startsWith('@')) break;
        if (!s.selection.has(it.id) && ![...s.selection].some((id) => s.get(id)?.host === it.id)) break;
        const b = instanceBounds(it, s.items);
        ctx.font = font(15, 500);
        ctx.fillStyle = COMPONENT_COLOR;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'bottom';
        // 3 above the contents; the component icon solid for its component's first instance, and under the pointer.
        const y = b.y - 3, gap = GLYPH + 3, comp = s.get(it.inst);
        const first = !!comp && firstInstance(comp, s.items)?.id === it.id;
        drawIcon(ctx, first || s.hotPlus === `glyph:${it.id}` ? 'component-solid' : 'component', b.x - 2, y - GLYPH + 1, GLYPH, COMPONENT_COLOR);
        // (Its name being typed in, «Переименовать»: the field over it instead.)
        if (!editing) ctx.fillText(fitText(ctx, it.text ?? '', Math.max(TITLE_ROOM, b.w - gap)), b.x + gap, y);
        break;
      }
      const kin = it.comp;
      const look = frameAppearance(it, theme.dark, theme.previewFill?.(it, s.get));
      // (A component hugs what it holds, as an instance does: its edge and its name there.)
      const hug = kin ? sceneBounds(it, s) : it;
      // (Hugging what it holds, or as stretched, with room of its own: «Ограничить по содержимому» then.)
      if (!it.inst) {
        // A component is only its red edge, with nothing filled in: where a picked thing's frame goes, round
        // what it holds (its own frame, picked, not drawn: this is it).
        ctx.beginPath();
        if (kin) { const off = 3 / cam.z; ctx.roundRect(hug.x - off, hug.y - off, hug.w + off * 2, hug.h + off * 2, Math.max(corner(it) + off, PICK_RAD / cam.z)); }
        else ctx.roundRect(it.x, it.y, it.w, it.h, look.radius);
        paintFramePath(ctx, it, s, look, false);
      }
      if (!editing && (it.text || kin)) {
        ctx.font = font(15, 500);
        ctx.fillStyle = kin ? COMPONENT_COLOR : theme.muted;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'bottom';
        // A component's name after its icon, solid, as an instance's over what it holds.
        if (kin) {
          const y = hug.y - 3, gap = GLYPH + 3;
          const title = fitText(ctx, it.text ?? '', Math.max(TITLE_ROOM, hug.w - gap));
          // Both frames can now start at the same corner. Give the active
          // child's title priority while it would overlap the parent's.
          const overlaps = it.members?.some(id => {
            const child = s.get(id);
            if (!child || child.stowed || child.fold) return false;
            if (!child.comp && !(child.inst && !child.inst.startsWith('@') &&
              (s.selection.has(id) || [...s.selection].some(key => s.get(key)?.host === id)))) return false;
            const b = sceneBounds(child, s);
            return Math.abs(b.y - hug.y) < GLYPH && b.x < hug.x + gap + ctx.measureText(title).width + 4;
          });
          if (!overlaps) {
            drawIcon(ctx, 'component-solid', hug.x - 2, y - GLYPH + 1, GLYPH, COMPONENT_COLOR);
            ctx.fillText(title, hug.x + gap, y);
          }
        } else if (!deferFrameTitle && hasFramePlaque(it)) drawFrameTitle(ctx, it, s);
      }
      break;
    }
    case 'chart':
      if (it.chart) drawTableChart(ctx, it, it.chart, theme);
      break;
    case 'formula': {
      if (it.inDoc && it.inDoc === s.editingId) break; // The editable paragraph paints the formula.
      ctx.save();
      ctx.globalAlpha = it.fo ?? 1;
      drawPicture(ctx, it, 'transparent', false, undefined, formulaColor(it, theme));
      ctx.restore();
      break;
    }
    case 'icon':
      // Its colour: one of the set, or any ('#rrggbb'), seen through as much as it's made to be.
      ctx.globalAlpha = it.fo ?? 1;
      drawIcon(ctx, it.icon ?? '', it.x, it.y, Math.min(it.w, it.h), it.color === 'panel-selected' ? '#fff'
        : it.color === 'panel-icon' ? theme.icon
        : it.color?.startsWith('#') ? tone(theme, 'icon', it.color)
        : ICON_COLORS[it.color ?? 'ink'] ? tone(theme, 'icon', ICON_COLORS[it.color ?? 'ink']) : theme.ink, it.iconArt);
      ctx.globalAlpha = 1;
      break;
    case 'emoji':
    case 'image':
      ctx.save();
      ctx.globalAlpha = it.fo ?? 1;
      if (it.type === 'emoji') drawEmoji(ctx, it.emoji ?? '', it.x, it.y, Math.min(it.w, it.h), theme.dark);
      else {
        const color = !it.doodle && it.sc && it.sc !== 'none'
          ? (it.sc.startsWith('#') ? it.sc : STROKE_COLORS[it.sc]) : undefined;
        drawPicture(ctx, it, theme.line, theme.dark, color ? tone(theme, 'stroke', color) : undefined);
      }
      ctx.restore();
      break;
    case 'task':
      drawTaskCard(ctx, it, { previewColor: theme.previewColor, surface: theme.surface, ink: theme.ink, muted: theme.muted, dark: theme.dark, z: cam.z, px: cam.z * s.dpr,
        linkInk: linkInk(theme.dark), onLink: (r) => textLinkRects.push({ ...r, itemId: it.id }) }, editing ? s.editingCell : undefined, s.hotPlus);
      break;
    case 'table':
      drawTable(ctx, it, s, editing ? s.editingCell : null);
      break;
    case 'audio':
      drawAudio(ctx, it, s);
      break;
    case 'mind':
      drawMind(ctx, it, s, editing);
      break;
    case 'page': {
      // «Документ» (src/labs): a sheet of paper, its shadow growing with the zoom; on it the page it shows
      // here (laid out as a text in the room inside its margins), the pager under it.
      const k = s.cam.z * s.dpr;
      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, .12)';
      ctx.shadowBlur = 8 * k;
      ctx.shadowOffsetY = 2 * k;
      ctx.fillStyle = theme.surface;
      ctx.fillRect(it.x, it.y, it.w, it.h);
      ctx.restore();
      // (Being typed in: its pages as they come, «Документ».)
      const of = pagerCount(it), n = pageShown(it, of);
      if (!editing) drawMarks(ctx, it, theme, pageFlip(it.id)?.page ?? n, s.stroke);
      // (Its letters while they come out 4 px at least, 25% at its usual size; smaller, its skeleton.)
      if (s.live && needsDocHint(it, editing)) {
        drawDocHint(ctx, it, theme.dark);
      } else if (!editing && (it.fs ?? 16) * s.cam.z >= DOC_SKELETON) {
        // (Its page turned by a swipe, «Листать документ правой кнопкой»: the one before going out, its own coming in.)
        const flip = pageFlip(it.id);
        drawDocPage(ctx, it, flip?.page ?? n, {
          fade: flip?.k,
          ink: theme.ink, on: theme.pick, link: linkInk(theme.dark), onLink: it.rot ? undefined : (r) => textLinkRects.push({ ...r, itemId: it.id }),
          tint: (c) => tone(theme, 'text', c.startsWith('#') ? c : TEXT_COLORS[c] || theme.ink, theme.tones.text),
        });
      }
      // Zoomed out past its letters (any in it): its lines as faint bars, where they are.
      else if (!editing && it.text?.trim()) drawDocSkeleton(ctx, it, n, theme.ink);
      // (Past its letters, its pager too: faint, as its text.)
      drawPager(ctx, it, n, of, theme, s.hotPlus, !editing && (it.fs ?? 16) * s.cam.z < DOC_SKELETON);
      break;
    }
    case 'ink': {
      if (it.docInk) {
        if (it.inDoc && it.inDoc === s.editingId) break; // Now painted in the text editor.
        for (const stroke of it.docInk) {
          strokeInk(ctx, { pts: inkPoints({ ...it, pts: stroke.pts }), color: stroke.color ?? 'ink',
            width: stroke.sw, op: stroke.fo, hl: !!stroke.hl, rawInk: stroke.rawInk }, theme);
        }
        break;
      }
      const nodes = it.bends || it.inkStyle ? shapeLinePath(inkNodes(it), it.inkStyle, it) : undefined;
      strokeInk(ctx, { pts: nodes ? nodes.map(n => n.p) : inkPoints(it), color: it.color ?? 'ink', width: (it.sw ?? 2) * it.w / (it.iw || it.w), hl: !!it.hl, op: it.fo, sharp: it.sharp, rawInk: it.rawInk }, theme, nodes, it);
      break;
    }
  }
}

function traceShape(path: CanvasPath, it: Item) {
  if (it.type === 'rect') path.roundRect(it.x, it.y, it.w, it.h, Math.min(it.rad ?? RECT_CORNER, it.w / 2, it.h / 2));
  else if (it.type === 'ellipse') path.ellipse(it.x + it.w / 2, it.y + it.h / 2, it.w / 2, it.h / 2, 0, 0, Math.PI * 2);
  else outlinePolygon(path, it);
}

function tracePart(path: CanvasPath, it: Item, xy: number[], closed: boolean) {
  path.moveTo(it.x + xy[0] * it.w, it.y + xy[1] * it.h);
  for (let i = 2; i < xy.length; i += 2) path.lineTo(it.x + xy[i] * it.w, it.y + xy[i + 1] * it.h);
  if (closed) path.closePath();
}

/** Clip the shadow, never the underlying board or the fill. Use each contour separately
 * so that overlapping parts of a compound symbol don't open a hole in the mask. */
function clipOutsideShape(ctx: CanvasRenderingContext2D, it: Item) {
  const canvas = new Path2D();
  canvas.rect(0, 0, ctx.canvas.width, ctx.canvas.height);
  const inverse = ctx.getTransform().inverse();
  const exclude = (path: Path2D) => {
    path.addPath(canvas, inverse);
    ctx.clip(path, 'evenodd');
  };
  if (it.vectorParts?.length) {
    for (const { xy, paint } of it.vectorParts) {
      if (paint !== 'fill' || xy.length < 4) continue;
      const path = new Path2D();
      tracePart(path, it, xy, true);
      exclude(path);
    }
  } else {
    const path = new Path2D();
    traceShape(path, it);
    exclude(path);
  }
}

// A compound symbol is one item, even when one filled contour covers part of another.
function drawVectorParts(ctx: CanvasRenderingContext2D, it: Item, parts: NonNullable<Item['vectorParts']>, s: Scene) {
  const stroke = strokeOf(it, s.theme);
  const fill = s.theme.previewFill?.(it, s.get) ?? objectFill(it, s.theme);
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineWidth = it.sw ?? 2;
  if (it.inkDash) ctx.setLineDash(dashPattern(it, ctx.lineWidth));
  let shadow = true;
  for (const { xy, paint } of parts) {
    if (xy.length < 4) continue;
    ctx.beginPath();
    tracePart(ctx, it, xy, paint !== 'line');
    if (paint === 'ink') {
      if (stroke) { ctx.fillStyle = stroke; ctx.globalAlpha = it.so ?? 1; ctx.fill(); }
      continue;
    }
    if (paint === 'fill' && it.color !== 'none' && it.fo !== 0) {
      ctx.fillStyle = fill;
      ctx.globalAlpha = it.fo ?? 1;
      if (shadow) paintShadow(ctx, it, s.cam.z * s.dpr, 'fill', clipOutsideShape);
      else ctx.fill();
      shadow = false;
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.globalAlpha = it.so ?? 1;
      if (shadow) paintShadow(ctx, it, s.cam.z * s.dpr, 'stroke');
      else ctx.stroke();
      shadow = false;
    }
  }
  ctx.restore();
}

/** Adds a polygon item's outline to the current path. */
function outlinePolygon(ctx: CanvasPath, it: Item) {
  if (it.shape === 'flowActor') {
    const { x, y, rx, ry } = actorHead;
    ctx.ellipse(it.x + it.w*x/100, it.y + it.h*y/100, it.w*rx/100, it.h*ry/100, 0, 0, Math.PI*2);
    return;
  }
  // The star as its icon draws it, round at its points (with a corner radius of its own, as any other).
  if (it.shape === 'cloud') { traceCloud(ctx, it); return; }
  if (it.shape === 'cylinder') { traceCylinder(ctx, it); return; }
  if (it.shape === 'star' && it.corners === undefined && it.rad === undefined && it.rayDepth == null) { traceStar(ctx, it); return; }
  if (it.vx && it.vh && !it.shape && it.rad) { outlineCurved(ctx, it, it.rad); return; }
  const pts = polyPoints(it), rad = it.rad ?? (it.shape === 'star' ? starRound(it) : 0);
  if (!rad) {
    ctx.moveTo(pts[0].x, pts[0].y);
    for (const p of pts.slice(1)) ctx.lineTo(p.x, p.y);
    ctx.closePath();
    return;
  }
  traceRoundedPolygon(ctx, pts, rad);
}

/** A mind map node's buttons: "+" for a branch of its own and the others, chevrons to fold, the
 *  arrow to move it; for the one picked, or the one the pointer has rested on. */
/** The blue of a table's "+" (the panels' lit ink), for a mind map node's too. */
const plusInk = () => (typeof document !== 'undefined' && getComputedStyle(document.documentElement).getPropertyValue('--fmt-on-ink').trim()) || '#0080FF';

function drawMindButtons(ctx: CanvasRenderingContext2D, it: Item, s: Scene) {
  const { cam } = s;
  if (s.plusFade > 0) {
    // (Not those the lit ring where its branches leave it would be under: see drawRing.)
    const ringAt = !s.selection.has(it.id) && s.hotPlus?.startsWith(`ring:${it.id}:`) ? branchBase(it, s.hotPlus.split(':')[2] as Way) : null;
    for (const b of mindButtons(s.mindControls?.(it) ?? it, s.get, cam.z)) {
      if (ringAt && Math.hypot(b.x - ringAt.x, b.y - ringAt.y) < ringRadius(cam.z, s.byFinger) * 2.5) continue;
      // As a table's "+": smaller and faint until the pointer comes over it.
      const hot = s.hotPlus === buttonKey(b), r = hot ? b.r : b.r * 0.9;
      ctx.globalAlpha = (hot ? 1 : 0.5) * s.plusFade;
      ctx.fillStyle = plusInk();
      ctx.beginPath();
      ctx.arc(b.x, b.y, r, 0, Math.PI * 2);
      ctx.fill();
      // The plus or arrow on a faint circle is drawn stronger than the circle, so it stands out
      // half as far from white as it would at the circle's strength.
      ctx.globalAlpha = (hot ? 1 : 0.75) * s.plusFade;
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = (hot ? 2 : 1.5) * b.r / 9;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      if (b.kind === 'move' && (b.y < it.y || b.y > it.y + it.h)) {
        // Over a node led down (or under one led up): an arrow pointing up (or down), away from it.
        const d = b.y < it.y ? -1 : 1;
        ctx.moveTo(b.x, b.y - d * r * 0.5); ctx.lineTo(b.x, b.y + d * r * 0.5);
        ctx.moveTo(b.x - r * 0.4, b.y + d * r * 0.1); ctx.lineTo(b.x, b.y + d * r * 0.5); ctx.lineTo(b.x + r * 0.4, b.y + d * r * 0.1);
      } else if (b.kind === 'move') {
        // An arrow pointing away from the node.
        const d = b.x < it.x ? -1 : 1;
        ctx.moveTo(b.x - d * r * 0.5, b.y); ctx.lineTo(b.x + d * r * 0.5, b.y);
        ctx.moveTo(b.x + d * r * 0.1, b.y - r * 0.4); ctx.lineTo(b.x + d * r * 0.5, b.y); ctx.lineTo(b.x + d * r * 0.1, b.y + r * 0.4);
      } else if (b.kind === 'fold') {
        // A chevron pointing back at the node, for folding its branches away.
        const [dx, dy] = { down: [0, -1], up: [0, 1], left: [1, 0], right: [-1, 0] }[b.way ?? 'right'];
        const tip = { x: b.x + dx * r * 0.25, y: b.y + dy * r * 0.25 }, back = r * 0.45;
        ctx.moveTo(tip.x - dx * back - dy * back, tip.y - dy * back - dx * back);
        ctx.lineTo(tip.x, tip.y);
        ctx.lineTo(tip.x - dx * back + dy * back, tip.y - dy * back + dx * back);
      } else {
        ctx.moveTo(b.x - r * 0.45, b.y); ctx.lineTo(b.x + r * 0.45, b.y);
        ctx.moveTo(b.x, b.y - r * 0.45); ctx.lineTo(b.x, b.y + r * 0.45);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
}

/** Mind cards use a light fill and a paired strong branch colour unless explicitly overridden. */
function drawMind(ctx: CanvasRenderingContext2D, it: Item, s: Scene, editing: boolean) {
  // Dimmed in the dark theme like the other fills.
  const { theme } = s, edge = mindEdgeColor(it, s.get);
  // Its map's "Конфигурация" (on its central topic): cards (else the text alone), strips.
  const root = mindRoot(it, s.get), card = !root.mnb, strip = !root.mns && !root.mrd;
  ctx.beginPath();
  ctx.roundRect(it.x, it.y, it.w, it.h, corner(it));
  ctx.globalAlpha = fillOpacity(it);
  const key = displayedMindFill(it, s.get, root);
  const fill = key.startsWith('#') ? key : FILLS[key];
  const automatic = mindColorsVisible(root);
  if (card && (automatic || key !== 'none')) {
    // The shadow: black at 7%, 2 blurred, 1 down, growing with the zoom like the node.
    const k = s.cam.z * s.dpr;
    ctx.shadowColor = 'rgba(0, 0, 0, .07)';
    ctx.shadowBlur = 2 * k;
    ctx.shadowOffsetY = 1 * k;
    // Paint manual fills once so the node opacity also applies to the background.
    ctx.fillStyle = automatic || !fill || key.toLowerCase() === '#ffffff' ? theme.surface : tone(theme, 'mindFill', fill);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    if (automatic && fill && key !== 'none') { ctx.fillStyle = tone(theme, 'mindFill', fill); ctx.fill(); }
  }
  if (it.parent && strip) {
    const parent = s.get(it.parent), width = 3;
    const onRight = parent && mindWay(it, parent) === 'left' && mindLeftEdge(root) === 'right';
    ctx.save();
    ctx.clip();
    ctx.fillStyle = tone(theme, 'mindEdge', edge);
    ctx.fillRect(onRight ? it.x + it.w - width : it.x, it.y, width, it.h);
    ctx.restore();
  }
  if (mindOutlineVisible(root, it, s.get)) {
    ctx.globalAlpha = it.so ?? 1;
    ctx.lineWidth = it.parent ? 1.5 : 3;
    ctx.strokeStyle = tone(theme, 'mindEdge', edge);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  // A node a branch is being dragged onto shows it by an edge dashed in its colour, the same dashes
  // as the dragged arrow's, 6px on and off on screen.
  if (s.mindMove?.target?.id === it.id) {
    ctx.setLineDash([6 / s.cam.z, 6 / s.cam.z]);
    ctx.lineWidth = 2;
    ctx.strokeStyle = tone(theme, 'mindEdge', edge);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  if (!editing) drawText(ctx, it, textPad(it), theme.ink, true, s, textPadY(it));
  for (const [way, n] of s.folded?.get(it.id) ?? []) drawFoldBadge(ctx, it, s, way, n);
}

/** The count and stub share the hidden branch's colour. */
function drawFoldBadge(ctx: CanvasRenderingContext2D, it: Item, s: Scene, way: Way, n: number) {
  const { cam } = s, fade = zoomFade('fold', cam.z, s.selection.has(it.id));
  if (!fade) return;
  const key = `${it.id}:${way}`;
  const b = foldBadge(it, way, cam.z, n, s.slide?.get(key) ?? 0);
  const unit = b.h / 18;
  ctx.globalAlpha *= fade;
  const child = s.get(s.foldSources?.get(key) ?? '') ?? it;
  const badgeColor = branchInk(child, s);
  ctx.strokeStyle = badgeColor;
  ctx.lineWidth = it.parent ? 1.125 : 2.25;
  ctx.beginPath();
  if (way === 'up') { ctx.moveTo(b.x, it.y); ctx.lineTo(b.x, b.y + b.h / 2); }
  else if (way === 'down') { ctx.moveTo(b.x, it.y + it.h); ctx.lineTo(b.x, b.y - b.h / 2); }
  else if (way === 'right') { ctx.moveTo(it.x + it.w, b.y); ctx.lineTo(b.x - b.w / 2, b.y); }
  else { ctx.moveTo(it.x, b.y); ctx.lineTo(b.x + b.w / 2, b.y); }
  ctx.stroke();
  ctx.globalAlpha = fade;
  ctx.beginPath();
  ctx.roundRect(b.x - b.w / 2, b.y - b.h / 2, b.w, b.h, b.h / 2);
  ctx.fillStyle = badgeColor;
  ctx.fill();
  ctx.font = font(10 * unit, 500);
  ctx.fillStyle = isDark(badgeColor, s.theme.dark) ? '#FFFFFF' : TEXT_COLORS.graphite;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(n), b.x, b.y + 0.5 * unit);
  ctx.globalAlpha = 1;
}

type Branch = { it: Item; up: Item };

/** Paint each branch after the last frame below both endpoints, before either
 * node covers its ends. Branches with no frame below stay behind all items. */
function branchLayers(s: Scene): Map<number, Branch[]> {
  const floor = new Map<string, number>(), layers = new Map<number, Branch[]>();
  let start = 0;
  s.items.forEach((it, i) => {
    if (it.type === 'frame' && !it.fold) start = i + 1;
    if (it.type === 'mind') floor.set(it.id, start);
  });
  if (!floor.size) return layers;
  for (const it of s.items) {
    if (it.type !== 'mind' || !it.parent) continue;
    const up = s.get(s.mindDrop?.id === it.id ? s.mindDrop.parent : it.parent);
    if (!up) continue;
    const index = Math.min(floor.get(it.id)!, floor.get(up.id) ?? 0);
    const batch = layers.get(index);
    if (batch) batch.push({ it, up });
    else layers.set(index, [{ it, up }]);
  }
  return layers;
}

function branchInk(it: Item, s: Scene) {
  if (it.mindLineHex) return tone(s.theme, 'mindLine', it.mindLineHex);
  const base = branchColor(it, s.get);
  return s.theme.previewColor?.('branch', base) ?? branchLineColor(base, s.theme);
}

function drawBranches(ctx: CanvasRenderingContext2D, s: Scene, sceneFor: SceneFor, branches: Branch[], edges: Map<string, number>, changed: Set<string>, virtual: Set<string>, mixed: boolean) {
  ctx.save();
  ctx.lineCap = 'round';
  for (const { it, up } of branches) {
    if (changed.has(it.id) && s.mindDrop?.id !== it.id) continue;
    const [a, c1, c2, b] = branchCurve(up, it, edges);
    const id = mindLinkId(it.id), selected = (s.lasso?.picked ?? s.selection).has(id);
    const picked = virtual.has(id) && (selected ? !mixed : s.hotLink === id || s.related?.links.has(id));
    const ink = picked && !s.linksAsThey ? SELECT_COLOR : branchInk(it, sceneFor(it.id));
    ctx.globalAlpha = it.mindLineOpacity ?? 1;
    ctx.strokeStyle = ink;
    // (Out of a central topic as thick as further on.)
    ctx.lineWidth = BRANCH_W;
    ctx.beginPath();
    // Leave room for folding at the parent. Only left-aligned rows may need a tail at the child.
    const from = branchFrom(up, mindWay(it, up));
    ctx.moveTo(from.x, from.y);
    if (from.x !== a.x || from.y !== a.y) ctx.lineTo(a.x, a.y);
    ctx.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, b.x, b.y);
    if (b.x > it.x + it.w) ctx.lineTo(it.x + it.w, b.y);
    ctx.stroke();
  }
  ctx.restore();
}

/** The fold control sits over both automatic branches and individually styled lines. */
function drawRing(ctx: CanvasRenderingContext2D, s: Scene, drawnLinks: Link[]) {
  if (!s.hotPlus?.startsWith('ring:')) return;
  const [, id, way] = s.hotPlus.split(':');
  const parent = s.get(id);
  if (!parent) return;
  // The last stroke on a shared stem is visible. Edited lines are drawn over automatic branches.
  let child: Item | undefined, line: Link | undefined;
  for (const it of s.items) {
    if (it.type === 'mind' && it.parent === id && mindWay(it, parent) === way) child = it;
  }
  if (!child) return;
  for (const l of drawnLinks) {
    if (!l.mindStart || !l.mind || l.from !== id) continue;
    const node = s.get(l.mind);
    if (node && mindWay(node, parent) === way) line = l;
  }
  const p = branchBase(parent, way as Way);
  ctx.save();
  ctx.beginPath();
  ctx.arc(p.x, p.y, ringRadius(s.cam.z, s.byFinger), 0, Math.PI * 2);
  ctx.globalAlpha = 1;
  ctx.fillStyle = s.theme.bg;
  ctx.fill();
  ctx.globalAlpha = line ? line.lo ?? 1 : child.mindLineOpacity ?? 1;
  ctx.strokeStyle = line ? linkLook(line, s.theme).color : branchInk(child, s);
  ctx.lineWidth = s.byFinger ? Math.max(BRANCH_W, 2 / s.cam.z) : BRANCH_W;
  ctx.stroke();
  ctx.restore();
}

/** Blue of the audio note's play button and of the played part of its waveform. */
const PLAY_COLOR = '#0080FF';

/** A card with a play button, the recording's waveform (blue as far as it has played) and its length. */
function drawAudio(ctx: CanvasRenderingContext2D, it: Item, s: Scene) {
  const { theme } = s, k = it.h / 64;
  ctx.beginPath();
  ctx.roundRect(it.x, it.y, it.w, it.h, it.h / 2);
  ctx.fillStyle = theme.surface;
  ctx.fill();
  const b = audioButton(it), played = audioProgress(it.id, it.dur ?? 0);
  ctx.beginPath();
  ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
  ctx.fillStyle = PLAY_COLOR;
  ctx.fill();
  drawIcon(ctx, played !== null ? 'pause-l' : 'play-l', b.x - 12 * k, b.y - 12 * k, 24 * k, '#fff');
  // Waveform between the button and the time.
  const peaks = it.peaks?.length ? it.peaks : Array(48).fill(0.3);
  const left = it.x + 64 * k, right = it.x + it.w - 62 * k, step = (right - left) / peaks.length;
  peaks.forEach((p, i) => {
    const h = Math.max(3 * k, p * it.h * 0.5);
    ctx.fillStyle = played !== null && i / peaks.length < played ? PLAY_COLOR : theme.muted;
    ctx.globalAlpha = played !== null && i / peaks.length < played ? 1 : 0.45;
    ctx.beginPath();
    ctx.roundRect(left + i * step + step * 0.2, b.y - h / 2, step * 0.6, h, step * 0.3);
    ctx.fill();
  });
  ctx.globalAlpha = 1;
  ctx.font = font(13 * k, 500);
  ctx.fillStyle = theme.muted;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillText(clock(played !== null ? played * (it.dur ?? 0) : it.dur ?? 0), it.x + it.w - 24 * k, b.y);
}

/** How round a table's corners are, in board units. */
const TABLE_RADIUS = 8;

/** Cast one shadow from the filled frame, or from the outline of a hollow one. */
function paintFramePath(ctx: CanvasRenderingContext2D, it: Item, s: Scene, look: ReturnType<typeof frameAppearance>, folded: boolean) {
  const { theme, cam } = s;
  const fill = (!it.comp || folded) && fillOpacity(it) > 0 && look.fill;
  if (fill) {
    ctx.globalAlpha = fillOpacity(it);
    ctx.fillStyle = fill;
    paintShadow(ctx, it, cam.z * s.dpr, 'fill');
  }
  if (it.comp) {
    ctx.globalAlpha = 0.75;
    ctx.strokeStyle = STROKE_COLORS.red;
    ctx.lineWidth = 1.5 / cam.z;
  } else {
    ctx.lineWidth = folded ? 1 / cam.z : frameStrokeWidth(cam.z);
    ctx.globalAlpha = look.opacity;
    const key = frameStrokeKey(it);
    const override = theme.previewColor?.('frameEdge', key.startsWith('#') ? key : STROKE_COLORS[key] ?? '');
    ctx.strokeStyle = look.stroke === null ? 'transparent' : look.stroke === 'ink' ? theme.ink : override ?? look.stroke;
  }
  if (fill) ctx.stroke();
  else paintShadow(ctx, it, cam.z * s.dpr, 'stroke');
  ctx.globalAlpha = 1;
}

/** A folded frame: a bar like a mind map's central topic, its title inside and its buttons at the end. */
function drawFolded(ctx: CanvasRenderingContext2D, it: Item, s: Scene, editing: boolean) {
  const { theme } = s;
  const onTimeline = s.items.some((f) => !!f.tl && f.members?.includes(it.id));
  const buttons = frameButtons(it, onTimeline);
  const look = frameAppearance(it, theme.dark, theme.previewFill?.(it, s.get));
  ctx.beginPath();
  ctx.roundRect(it.x, it.y, it.w, it.h, look.radius);
  paintFramePath(ctx, it, s, look, true);
  if (!editing && it.text) {
    ctx.font = font(FOLD_FS, 500);
    ctx.fillStyle = theme.ink;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    // On a timeline it shortens before the magnifier, then disappears when even a letter and «…» don't fit.
    const title = oneLine(it.text, foldedTitleWidth(it, onTimeline), FOLD_FS, 500);
    if (!title.startsWith('…')) ctx.fillText(title, it.x + FOLD_PAD, it.y + it.h / 2);
  }
  // (Half seen, all of it under the pointer.)
  for (const b of buttons) { ctx.globalAlpha = s.hotPlus === `fb:${it.id}:${b.kind}` ? 1 : 0.5; drawIcon(ctx, b.icon, b.x, b.y, b.s, theme.icon); ctx.globalAlpha = 1; }
}

export function drawMarks(ctx: CanvasRenderingContext2D, it: Item, theme: Theme, page?: number, stroke?: InkStroke | null) {
  const preview = stroke?.highlightDoc && stroke.highlightDoc === (it.inDoc ?? it.id) ? stroke : null;
  if (!it.docMarks?.length && !preview) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(it.x, it.y, it.w, it.h);
  ctx.clip();
  for (const { pts, mark } of markPaths(it, page))
    strokeInk(ctx, { pts, color: mark.color ?? 'ink', width: mark.sw, op: mark.fo, hl: !!mark.hl, rawInk: mark.rawInk }, theme);
  if (preview) strokeInk(ctx, preview, theme);
  ctx.restore();
}

/** A grid on the panel colour with round corners and each cell's text; the cell being edited is
 *  left to the overlay. */
function drawTable(ctx: CanvasRenderingContext2D, it: Item, s: Scene, editingCell: number | null) {
  const { theme, cam } = s;
  const r = Math.min(TABLE_RADIUS, it.w / 2, it.h / 2);
  const outline = () => { ctx.beginPath(); ctx.roundRect(it.x, it.y, it.w, it.h, r); };
  // Everything inside keeps within the round corners.
  ctx.save();
  outline();
  ctx.clip();
  ctx.fillStyle = theme.surface;
  ctx.fillRect(it.x, it.y, it.w, it.h);
  // Cells filled with a colour of their own.
  it.cellFmt?.forEach((f, i) => {
    const bg = f?.bg;
    if (typeof bg !== 'string') return;
    const r = cellRect(it, i);
    ctx.globalAlpha = typeof f?.bgo === 'number' ? f.bgo : 1;
    // (A document's header grey, «Таблица в документе», as the theme has it: its own colour in each, not dimmed.
    // Those made with it before it went with the theme, #EEF0F7, so too.)
    ctx.fillStyle = bg === 'doc' || bg.toUpperCase() === '#EEF0F7' ? theme.docHead ?? '#EEF0F7' : tone(theme, 'cells', bg.startsWith('#') ? bg : FILLS[bg] ?? FILLS.blue, theme.tones.backgrounds);
    ctx.fillRect(r.x, r.y, r.w, r.h);
  });
  ctx.globalAlpha = 1;
  drawMarks(ctx, it, theme, undefined, s.stroke);
  // The grid in the table's line colour (like a shape's outline; the usual is the panels' line grey).
  const lineOf = (c?: string) => c === 'none' ? null : c ? (c === 'ink' ? theme.ink : tone(theme, 'grid', c.startsWith('#') ? c : STROKE_COLORS[c] || theme.line)) : theme.line;
  const runs = gridRuns(it);
  const paintLines = (outside: boolean) => {
    ctx.lineWidth = 1 / cam.z;
    ctx.lineCap = 'butt';
    let last: string | undefined, opacity = -1;
    for (const run of runs) {
      if (run.outside !== outside || !run.opacity || run.color === 'none') continue;
      if (last !== run.color || opacity !== run.opacity) {
        if (last !== undefined) ctx.stroke();
        ctx.beginPath();
        last = run.color;
        opacity = ctx.globalAlpha = run.opacity;
        ctx.strokeStyle = lineOf(last) ?? theme.line;
      }
      const path = gridPath(run, it.x, it.y, it.w, it.h, r);
      ctx.moveTo(path[0][0], path[0][1]);
      for (let j = 1; j < path.length; j++) {
        const [a, b, c, d, e, f] = path[j];
        if (c === undefined) ctx.lineTo(a, b);
        else ctx.bezierCurveTo(a, b, c, d, e, f);
      }
    }
    if (last !== undefined) ctx.stroke();
    ctx.globalAlpha = 1;
  };
  paintLines(false);
  // Lines under the pointer or picked to drag, in blue.
  const marked = s.tableLines.filter((l) => l.id === it.id), fading = (s.fadingLines ?? []).filter((f) => f.line.id === it.id);
  if (marked.length || fading.length) {
    const cols = colsOf(it), rows = rowsOf(it), upto = (a: number[], i: number) => a.slice(0, i + 1).reduce((t, v) => t + v, 0);
    ctx.strokeStyle = SELECT_COLOR;
    ctx.lineWidth = 2 / cam.z;
    // (The one under the pointer coming in, see Scene.hotLine.)
    const hot = s.hotLine?.line;
    for (const [l, k] of [...marked.map((l) => [l, null] as const), ...fading.map((f) => [f.line, f.k] as const)]) {
      ctx.globalAlpha = k ?? (hot && hot.id === l.id && hot.axis === l.axis && hot.index === l.index ? s.hotLine!.k : 1);
      ctx.beginPath();
      if (l.axis === 'col') { const lx = it.x + upto(cols, l.index); ctx.moveTo(lx, it.y); ctx.lineTo(lx, it.y + it.h); }
      else { const ly = it.y + upto(rows, l.index); ctx.moveTo(it.x, ly); ctx.lineTo(it.x + it.w, ly); }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  // Picked cells: a blue edge just inside each, nothing more.
  if (s.pickedCells?.id === it.id && !s.paramsPreview?.has(it.id)) {
    ctx.strokeStyle = SELECT_COLOR;
    ctx.lineWidth = 2 / cam.z;
    for (const i of s.pickedCells.cells) {
      const r = cellRect(it, i), inset = 1 / cam.z;
      ctx.strokeRect(r.x + inset, r.y + inset, r.w - inset * 2, r.h - inset * 2);
    }
  }
  const n = colsOf(it).length * rowsOf(it).length, doc = it.inDoc ? s.get(it.inDoc) : undefined;
  // (Past its document's letters, as the page case has them: see DOC_SKELETON.)
  const skeleton = !!doc && (doc.fs ?? 16) * cam.z < DOC_SKELETON;
  const labels = it.calendar ? calendarLabels(it.calendar, currentLocale()) : null;
  for (let i = 0; i < n; i++) {
    // Labels stay visible while typing. No cell or table text style is inherited.
    if (labels?.[i]) {
      const box = cellRect(it, i), { fs } = calendarCell(box, i);
      const label: Item = { id: it.id, type: 'table', z: it.z, ...box, text: labels[i],
        fs, fw: 500, va: 'top', to: i < 7 ? (theme.dark ? 0.72 : 0.46) : (theme.dark ? 0.9 : 0.7) };
      const ink = i % 7 < 5 ? theme.ink : theme.dark ? '#ff9687' : TEXT_COLORS.red;
      drawText(ctx, label, Math.min(16, box.w / 10), ink, true, s, Math.min(8, box.h / 6));
    }
    const text = cellText(it, i);
    // (Its Markdown drawn as what it marks, «Markdown полностью»: typed in as it is.)
    // (In a document zoomed out past its letters, as its text then: faint bars, «Таблица в документе».)
    if (text && i !== editingCell) (skeleton ? drawCellSkeleton : drawText)(ctx, mdCell(cellItem(it, i)), textPad(it), theme.ink, true, s, textPadY(it));
  }
  ctx.restore();
  ctx.save();
  paintLines(true);
  ctx.restore();
}

/** A pen or highlighter line, smoothed by curving through the midpoints between its points (or straight
 *  from one to the next); as opaque as it's set, a highlighter's by default see-through. */
export function inkStrokeColor(color: string, theme: Theme): string {
  const key = resolveInk(color, theme.dark);
  const c = key.startsWith('#') ? key : INK_COLORS[key] || STROKE_COLORS[key];
  return key !== color ? c : c ? tone(theme, 'pen', c) : theme.ink;
}

export function strokeInk(ctx: CanvasRenderingContext2D, { pts, color, width, hl, op, sharp, rawInk }: InkStroke, theme: Theme, nodes?: PathNode[], item?: Item) {
  if (!pts.length) return;
  ctx.save();
  ctx.globalAlpha = op ?? (hl ? MARKER_OPACITY : 1);
  if (item?.shapeLine === 'arrow') {
    // Fixed-size callouts are projected before drawing. Their original width stays in iw.
    const unit = item.feedbackCard && item.iw ? item.w / item.iw : 1;
    const edge = arrowStroke(item);
    fillArrow(ctx, pts, inkStrokeColor(color, theme), standaloneArrow(item)
      ? { stroke: edge === '#FFFFFF' ? edge : strokeOf(item, theme) ?? 'none', opacity: arrowOpacity(item) }
      : { unit });
    ctx.restore();
    return;
  }
  ctx.strokeStyle = inkStrokeColor(color, theme);
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  if (nodes) {
    for (let i = 1; i < nodes.length; i++) {
      const a = nodes[i - 1], b = nodes[i], arc = arcBetween(a.p, b.p, a.bend);
      if (arc) ctx.arc(arc.x, arc.y, arc.radius, arc.start, arc.start + arc.sweep, arc.sweep < 0);
      else ctx.bezierCurveTo(a.o.x, a.o.y, b.i.x, b.i.y, b.p.x, b.p.y);
    }
  } else {
    for (let i = 1; i < pts.length - 1; i++) {
      if (sharp || rawInk) { ctx.lineTo(pts[i].x, pts[i].y); continue; }
      ctx.quadraticCurveTo(pts[i].x, pts[i].y, (pts[i].x + pts[i + 1].x) / 2, (pts[i].y + pts[i + 1].y) / 2);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last.x, last.y);
  }
  if (item?.inkDash) ctx.setLineDash(dashPattern(item, width));
  if (item?.inkHeads) {
    const path = nodes ? inkPoints(item) : pts;
    const last = path.length - 1;
    if (last < 1) { ctx.stroke(); ctx.restore(); return; }
    const heads = { start: item.inkHeads !== 'end', end: item.inkHeads !== 'start',
      startTip: item.startTip, endTip: item.endTip, tipScale: item.tipScale };
    const head = (a: Point, b: Point, scale: number) => {
      const wings = arrowPoints(a, b, scale);
      ctx.moveTo(wings[2].x, wings[2].y);
      ctx.lineTo(b.x, b.y);
      ctx.lineTo(wings[4].x, wings[4].y);
    };
    // Pen strokes and their decorations scale with the board.
    const angle = (i: number, j: number) => Math.atan2(path[i].y - path[j].y, path[i].x - path[j].x);
    strokeWithTips(ctx, heads, 1, path[0], angle(0, 1), path[last], angle(last, last - 1), (start, end, scale) => {
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      if (start) head(path[1], path[0], scale);
      if (end) head(path[last - 1], path[last], scale);
      ctx.stroke();
    });
  } else ctx.stroke();
  ctx.restore();
}

/** Link line width on screen, whatever the zoom; thinner once zoomed far out. */
export const linkWidth = (z: number) => (z < 0.3 ? 1 : 1.7);

/** A scaling connector is drawn at its original board size. The camera handles
 * the zoom once, for the whole stroke, its markers, dashes and insets. */
export const linkZoom = (z: number, scale?: boolean) => scale && labOn('lineScale') ? 1 : z;

/** Which ends of a line have an arrowhead. */
export interface Heads extends TipStyle {
  start: boolean; end: boolean;
  startBarAngle?: number; endBarAngle?: number;
}
const END: Heads = { start: false, end: true };

/** Apply both marker masks to a single stroke. Only the open arrows belong to the stroke itself. */
function strokeWithTips(ctx: CanvasRenderingContext2D, heads: Heads, z: number, a: Point, aAngle: number,
  b: Point, bAngle: number, stroke: (start: boolean, end: boolean, scale: number) => void) {
  const enabled = labOn('lineTips'), scale = enabled ? tipPercent(heads.tipScale) / 100 : 1;
  const first = enabled && heads.start && heads.startTip, last = enabled && heads.end && heads.endTip;
  const shaft = () => stroke(heads.start && !first, heads.end && !last, scale);
  const withEnd = () => last ? paintTip(ctx, last, scale, b, heads.endBarAngle ?? bAngle, z, shaft) : shaft();
  if (first) paintTip(ctx, first, scale, a, heads.startBarAngle ?? aAngle, z, withEnd);
  else withEnd();
}

/** An open chevron like the undo icon's: two round-capped arms at 45° back from `tip`, along `ang`. */
function head(ctx: CanvasRenderingContext2D, tip: Point, ang: number, arm: number) {
  ctx.moveTo(tip.x - arm * Math.cos(ang - Math.PI / 4), tip.y - arm * Math.sin(ang - Math.PI / 4));
  ctx.lineTo(tip.x, tip.y);
  ctx.lineTo(tip.x - arm * Math.cos(ang + Math.PI / 4), tip.y - arm * Math.sin(ang + Math.PI / 4));
}

/** How long a line's arrowhead arms are, on the screen: by its width as usual; given a thickness of
 *  its own, the usual size up to 3 px, then growing only a little. */
const headArm = (px: number, thick?: number) => (thick === undefined ? px * 3.8 : 1.7 * 3.8 + Math.max(0, thick - 3) * 0.9);
/** Its dashes on the screen: their round ends eat into the gaps, so a thick line's are a little wider. */
const dashesFor = (dash: number[], px: number) => dash.map((d, i) => (i % 2 ? d + Math.max(0, px - 1.7) * 1.3 : d));

/** Position the round tips once. Moving the last control point with the tip
 * changes the whole curve, so crossings and painting must use this same path. */
function linkStroke(shape: LinkShape | Bezier, width: number, heads: Heads = END, lineZ = 1, corners: LineCorners = {}) {
  const curve = Array.isArray(shape) ? shape : shape.curve;
  const pts = Array.isArray(shape) ? shape : shape.pts;
  const path = curve ?? pts, last = path.length - 1;
  const a = path[0], b = path[last], c1 = path[1], c2 = path[last - 1];
  const from = !curve || c2.x !== b.x || c2.y !== b.y ? c2 : c1.x !== b.x || c1.y !== b.y ? c1 : a;
  const back = !curve || c1.x !== a.x || c1.y !== a.y ? c1 : c2.x !== a.x || c2.y !== a.y ? c2 : b;
  const ang = Math.atan2(b.y - from.y, b.x - from.x), ang0 = Math.atan2(a.y - back.y, a.x - back.x);
  const sx = heads.end ? Math.cos(ang) * width / 2 : 0, sy = heads.end ? Math.sin(ang) * width / 2 : 0;
  const tip = heads.end ? { x: b.x - sx, y: b.y - sy } : b;
  const tip0 = heads.start ? { x: a.x - Math.cos(ang0) * width / 2, y: a.y - Math.sin(ang0) * width / 2 } : a;
  const cubic: Bezier | undefined = curve ? [tip0, c1, { x: c2.x - sx, y: c2.y - sy }, tip] : undefined;
  const vertices = curve ? [tip0, tip] : [tip0, ...pts.slice(1, -1), tip];
  const radii = vertices.length > 2 ? cornerSizes(vertices, corners).radii : undefined;
  return { pts: vertices, curve: cubic, ang, ang0, heads, width, lineZ, radii };
}
type LinkStroke = ReturnType<typeof linkStroke>;

/** The side of a target at `to` a link from `from` comes into: the one facing back along its way. */
function facing(from: Point, to: Point): Side {
  const dx = to.x - from.x, dy = to.y - from.y;
  return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'left' : 'right') : dy > 0 ? 'top' : 'bottom';
}

function linkArrow(ctx: CanvasRenderingContext2D, stroke: LinkStroke, color: string, z: number, dash: number[] = [], thick?: number) {
  const { pts, curve, ang, ang0, heads, width } = stroke;
  const tip0 = pts[0], tip = pts[pts.length - 1];
  const px = thick ?? linkWidth(z), arm = headArm(px, thick) * linkEndScale(z) / z;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.setLineDash(dashesFor(dash, px).map((d) => d / z));
  ctx.beginPath();
  ctx.moveTo(tip0.x, tip0.y);
  if (curve) {
    const [, c1, c2] = curve;
    ctx.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, tip.x, tip.y);
  } else {
    for (let i = 1; i < pts.length - 1; i++) {
      const p = pts[i], n = pts[i + 1];
      ctx.arcTo(p.x, p.y, n.x, n.y, stroke.radii![i - 1]);
    }
    ctx.lineTo(tip.x, tip.y);
  }
  strokeWithTips(ctx, heads, z, tip0, ang0, tip, ang, (start, end, scale) => {
    // Solid lines share a stroke with their arrows to keep translucent joins even.
    if (dash.length) { ctx.stroke(); ctx.setLineDash([]); ctx.beginPath(); }
    if (end) head(ctx, tip, ang, arm * scale);
    if (start) head(ctx, tip0, ang0, arm * scale);
    if (!dash.length || start || end) ctx.stroke();
  });
  ctx.setLineDash([]);
}

/** A link's colour (the usual grey unset) and dashes. */
function linkLook(l: Link, theme: Theme): { color: string; dash: number[] } {
  const c = l.color && l.color !== 'gray' ? (l.color.startsWith('#') ? l.color : STROKE_COLORS[l.color] || (l.color === 'ink' ? theme.ink : '')) : '';
  return {
    color: theme.previewColor?.(l.mind ? 'mindLine' : 'link', c || STROKE_COLORS.gray)
      ?? (theme.dark && !l.mind && c ? darkSwatch('link', c) : undefined)
      ?? (c ? shade(c, theme.tones.accents) : theme.link),
    dash: l.dash ? dashPattern(l) : [],
  };
}

function drawSmartRotate(ctx: CanvasRenderingContext2D, it: Item, z: number, off: number, color: string, active: boolean, visibility: number) {
  turned(ctx, it, () => {
    ctx.save();
    ctx.globalAlpha = visibility * (active ? 1 : .5);
    ctx.translate(it.x - off, it.y - off);
    ctx.scale(1 / z, 1 / z);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.8;
    ctx.lineJoin = ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(7, 7, 13, Math.PI, 1.5 * Math.PI);
    ctx.moveTo(-8.7, 4.5); ctx.lineTo(-6, 7.5); ctx.lineTo(-3.3, 4.8);
    ctx.moveTo(4.5, -8.7); ctx.lineTo(7.5, -6); ctx.lineTo(4.8, -3.3);
    ctx.stroke();
    ctx.restore();
  });
}

function outline(ctx: CanvasRenderingContext2D, it: Item, z: number, color: string, dash: number[] = [], width = 2, least = 0) {
  const off = 3 / z;
  ctx.strokeStyle = color;
  ctx.lineWidth = width / z;
  ctx.setLineDash(dash.map((d) => d / z));
  // Follows the item's corners, pushed out by the same gap.
  const r = corner(it);
  ctx.beginPath();
  turned(ctx, it, () => ctx.roundRect(it.x - off, it.y - off, it.w + off * 2, it.h + off * 2, Math.max(r ? r + off : 0, least / z)));
  ctx.stroke();
  ctx.setLineDash([]);
}

/**
 * Board background from the Figma "Table" frame: a 140° gradient pinned to the screen,
 * and a line grid on the board (from "Ato / Pattern lines": a line every 18.5 units,
 * every fourth one darker), coarser as you zoom out so it never turns into noise.
 */
function drawBackground(ctx: CanvasRenderingContext2D, s: Scene) {
  const { cam, theme, width: W, height: H } = s;
  // Same geometry as CSS linear-gradient(140deg, ...): the line runs through the centre and spans the corners.
  const ang = 139.9 * Math.PI / 180, dx = Math.sin(ang), dy = -Math.cos(ang);
  const half = (Math.abs(W * dx) + Math.abs(H * dy)) / 2;
  const g = ctx.createLinearGradient(W / 2 - dx * half, H / 2 - dy * half, W / 2 + dx * half, H / 2 + dy * half);
  g.addColorStop(0.114, theme.grad[0]);
  g.addColorStop(0.707, theme.grad[1]);
  g.addColorStop(0.995, theme.grad[2]);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  const kind = gridKind();
  if (kind === 'none') return;
  const opacity = theme.dark ? darkCanvas.grid : 1;
  if (kind === 'dots') { drawGridDots(ctx, s, opacity); return; }
  // A plain grid: its lines all alike; ruled: only across, further apart, as on lined paper. Both half as
  // big again as the double grid's, the line between their steps as they're zoomed out too.
  if (kind === 'grid' || kind === 'ruled') {
    const step = gridStep(kind, cam.z);
    const px = step * cam.z;
    ctx.fillStyle = `rgba(${theme.grid}, ${opacity * (kind === 'ruled' ? 0.04 : 0.024)})`;
    if (kind === 'grid') for (let i = Math.floor(-cam.x / px); i * px + cam.x < W; i++) ctx.fillRect(Math.round(i * px + cam.x), 0, 1, H);
    for (let j = Math.floor(-cam.y / px); j * px + cam.y < H; j++) ctx.fillRect(0, Math.round(j * px + cam.y), W, 1);
    return;
  }
  const step = gridStep(kind, cam.z);
  const big = step * 4, px = step * cam.z;
  const firstX = Math.floor(-cam.x / cam.z / step), firstY = Math.floor(-cam.y / cam.z / step);
  for (const major of [false, true]) {
    ctx.fillStyle = `rgba(${theme.grid}, ${opacity * (major ? 0.032 : 0.016)})`;
    for (let i = firstX; i * px + cam.x < W; i++) {
      const isMajor = Math.abs(Math.round(i * step / big) * big - i * step) < 1e-6;
      if (isMajor === major) ctx.fillRect(Math.round(i * px + cam.x), 0, 1, H);
    }
    for (let j = firstY; j * px + cam.y < H; j++) {
      const isMajor = Math.abs(Math.round(j * step / big) * big - j * step) < 1e-6;
      if (isMajor === major) ctx.fillRect(0, Math.round(j * px + cam.y), W, 1);
    }
  }
}

const DOTS_R = 1;
function drawGridDots(ctx: CanvasRenderingContext2D, s: Scene, opacity: number) {
  const { cam, theme, width: W, height: H } = s;
  const step = gridStep('dots', cam.z);
  const px = step * cam.z;
  ctx.fillStyle = `rgba(${theme.grid}, ${opacity * gridDotsOpacity(theme.dark)})`;
  ctx.beginPath();
  for (let i = Math.floor(-cam.x / px); i * px + cam.x < W + DOTS_R; i++) {
    for (let j = Math.floor(-cam.y / px); j * px + cam.y < H + DOTS_R; j++) {
      const x = i * px + cam.x, y = j * px + cam.y;
      ctx.moveTo(x + DOTS_R, y);
      ctx.arc(x, y, DOTS_R, 0, Math.PI * 2);
    }
  }
  ctx.fill();
}

let linkLayer: HTMLCanvasElement | null = null;

/** Another layer, for links faded through frames of their own (see drawLinks). */
let groupLayer: HTMLCanvasElement | null = null;

/** An item's outline on a path, turned as it is. */
function outlineOn(path: Path2D, it: Item): void {
  const own = new Path2D();
  if (it.type === 'ellipse') {
    own.moveTo(it.x + it.w, it.y + it.h / 2);
    own.ellipse(it.x + it.w / 2, it.y + it.h / 2, it.w / 2, it.h / 2, 0, 0, Math.PI * 2);
  } else if (it.type === 'polygon') outlinePolygon(own, it);
  else own.roundRect(it.x, it.y, it.w, it.h, it.tl ? 10 : corner(it));
  const a = angleOf(it), c = center(it);
  path.addPath(own, a ? new DOMMatrix().translate(c.x, c.y).rotate((a * 180) / Math.PI).translate(-c.x, -c.y) : undefined);
}

/**
 * A connector sits immediately below its attached objects. Only objects above it fade it to 8%.
 * Frames (timelines too) have a separate rule: links are grouped by the frames
 * holding their ends, each group cut through all but those. Instances and components show no card of
 * their own, so nothing fades through them but what's in them.
 */
function drawLinks(ctx: CanvasRenderingContext2D, s: Scene, sceneFor: SceneFor, view: Rect, shapes: (LinkStroke | null)[], mixed: boolean, gaps?: LineGaps, titleMask?: Path2D) {
  const { cam, dpr } = s;
  const W = ctx.canvas.width, H = ctx.canvas.height;
  const layer = (c: HTMLCanvasElement | null) => {
    const l = c ?? document.createElement('canvas');
    if (l.width !== W || l.height !== H) { l.width = W; l.height = H; }
    return l;
  };
  linkLayer = layer(linkLayer);
  groupLayer = layer(groupLayer);
  const lc = linkLayer.getContext('2d')!, gc = groupLayer.getContext('2d')!;
  lc.setTransform(1, 0, 0, 1, 0, 0);
  lc.clearRect(0, 0, W, H);
  const seen = s.items.filter(it => it.type !== 'ink' && !it.inst && !it.comp && !it.hid
    && !(it.host && s.get(it.host)?.hid) && rectsIntersect(boxOf(it), view));
  const frames = seen.filter(it => it.type === 'frame' && !it.fold);
  const masks = seen.filter(it => it.type !== 'frame' || it.fold);
  // The frames holding a link's ends (the middle of the item it's from or to inside the frame), not
  // the ends themselves: a line between two timelines fades crossing either.
  // (By what holds it, a frame in a frame too; else, held by none, those it's in the middle of: one over
  // another, a timeline taken over another, holds not what's under it.)
  const parentOf = new Map<string, string>(), drawnAt = new Map(s.items.map((it, i) => [it.id, i]));
  for (const f of s.items) if (f.type === 'frame') for (const m of f.members ?? []) parentOf.set(m, f.id);
  const holding = (id: string) => {
    const it = s.get(id);
    if (!it) return [];
    const up: string[] = [];
    for (let p = parentOf.get(id); p && !up.includes(p); p = parentOf.get(p)) up.push(p);
    if (up.length) return up;
    const c = center(it);
    return frames.filter((f) => f.id !== id && pointInRect(c, f)).map((f) => f.id);
  };
  const depths = s.links.map(l => linkDepth(l, drawnAt, s.get));
  const groups = new Map<string, number[]>();
  for (const [k, l] of s.links.entries()) {
    if (!shapes[k]) continue;
    const key = [...new Set([...holding(l.from), ...holding(l.to)])].sort().join();
    const group = groups.get(key);
    if (group) group.push(k);
    else groups.set(key, [k]);
  }
  for (const [key, ks] of groups) {
    gc.setTransform(1, 0, 0, 1, 0, 0);
    gc.globalCompositeOperation = 'source-over';
    gc.globalAlpha = 1;
    gc.clearRect(0, 0, W, H);
    gc.setTransform(dpr * cam.z, 0, 0, dpr * cam.z, dpr * cam.x, dpr * cam.y);
    // Walk up the stack once per frame group, without a full-size canvas per connector.
    ks.sort((a, b) => depths[a] - depths[b]);
    let m = 0;
    while (m < masks.length && drawnAt.get(masks[m].id)! < depths[ks[0]]) m++;
    for (const [index, k] of ks.entries()) {
      const l = s.links[k], shape = shapes[k]!, lineZ = shape.lineZ;
      const holes = gaps?.get(l.id);
      if (holes) { gc.save(); clipGaps(gc, view, holes); }
      const look = linkLook(l, sceneFor(l.from, l.to).theme);
      gc.globalAlpha = l.lo ?? 1;
      const selected = (s.lasso?.picked ?? s.selection).has(l.id);
      const highlight = selected ? !s.linksAsThey && !(mixed && l.mind) : s.related?.links.has(l.id);
      linkArrow(gc, shape, highlight ? SELECT_COLOR : look.color, lineZ, look.dash, l.lw);
      // The one under the pointer a little bluer.
      if (l.id === s.hotLink && !s.selection.has(l.id)) {
        gc.globalAlpha = 0.4 * (l.lo ?? 1);
        linkArrow(gc, shape, SELECT_COLOR, lineZ, look.dash, l.lw);
      }
      if (holes) gc.restore();
      gc.globalAlpha = 1;
      const next = index + 1 < ks.length ? depths[ks[index + 1]] : Infinity;
      if (next === depths[k]) continue;
      gc.save();
      gc.globalCompositeOperation = 'destination-out';
      const cut = new Path2D();
      while (m < masks.length && drawnAt.get(masks[m].id)! < next) {
        const it = masks[m++];
        if (it.type === 'text' || it.hd) {
          // Only the glyphs and header icons obscure a line, never the surrounding whitespace.
          gc.save();
          turned(gc, it, () => drawItem(gc, it, sceneFor(it.id)));
          gc.restore();
        } else outlineOn(cut, it);
      }
      gc.globalAlpha = 0.92;
      gc.fill(cut);
      gc.restore();
    }
    // Unrelated frames fade crossings. A frame over a link's own frame hides it entirely.
    const own = new Set(key ? key.split(',') : []), over = new Path2D();
    const low = Math.min(...[...own].map((id) => drawnAt.get(id) ?? Infinity));
    for (const f of frames) if (!own.has(f.id) && (!own.size || (drawnAt.get(f.id) ?? 0) > low)) outlineOn(over, f);
    gc.globalCompositeOperation = 'destination-out';
    gc.globalAlpha = own.size ? 1 : 0.92;
    gc.fill(over);
    lc.drawImage(groupLayer, 0, 0);
  }
  // Links are composited last. Keep them off plaques without repainting over higher objects.
  if (titleMask) {
    lc.save();
    lc.globalCompositeOperation = 'destination-out';
    lc.fillStyle = '#000';
    lc.fill(titleMask);
    lc.restore();
  }
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(linkLayer, 0, 0);
  ctx.restore();
}


/** «Полукруги на рамке»: the layer the copy a click would make is drawn on (see drawScene). */
let ghostLayer: HTMLCanvasElement | null = null;

/** «Канбан»: cards taken up, drawn on a layer of their own (drawing sets its own opacities) and laid on at
 *  70%, each a little tilted about its middle (as a table's row taken out, see labs/tableMove.ts). */
let liftLayer: HTMLCanvasElement | null = null;
const LIFT_TILT = -(4 / 3) * Math.PI / 180, LIFT_ALPHA = 0.7;
function drawLifted(ctx: CanvasRenderingContext2D, s: Scene, sceneFor: SceneFor, ids: Set<string>, tilt = LIFT_TILT, alpha = LIFT_ALPHA): void {
  const c = ctx.canvas;
  if (!liftLayer || liftLayer.width !== c.width || liftLayer.height !== c.height) { liftLayer = document.createElement('canvas'); liftLayer.width = c.width; liftLayer.height = c.height; }
  const g = liftLayer.getContext('2d');
  if (!g) return;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, c.width, c.height);
  for (const id of ids) {
    const it = s.get(id);
    if (!it) continue;
    const m = center(it);
    g.setTransform(ctx.getTransform());
    g.translate(m.x, m.y);
    g.rotate(tilt);
    g.translate(-m.x, -m.y);
    drawItem(g, it, sceneFor(id));
  }
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = alpha;
  ctx.drawImage(liftLayer, 0, 0);
  ctx.restore();
}

/** Mind map nodes in maps with round ends («Круглые края»), worked out once per drawing (see corner). */
let roundMinds = new Set<string>();

/** Painting another page must not register its links as clickable regions on the live board. */
export function drawSlide(ctx: CanvasRenderingContext2D, scene: Scene): void {
  const hits = textLinkRects;
  textLinkRects = [];
  try { drawScene(ctx, { ...scene, noBackground: true }); }
  finally { textLinkRects = hits; }
}

/** Slides keep the light canvas colours without switching the surrounding interface. */
export function paperTheme(theme: Theme): Theme {
  if (!theme.dark) return theme;
  return { ...theme, dark: false, tones: boardTones(false), bg: '#F5F6F7', surface: '#FFFFFF', ink: '#333333',
    muted: '#5D6575', line: '#D3D8E0', icon: '#454545', stickyInk: '#333333', link: '#A9B0BB',
    shapeStroke: 'rgba(20, 25, 40, .45)', docHead: '#EEF0F7', accent: '#0080FF', pick: '#0080FF',
    frame: 'rgba(255, 255, 255, .6)',
    previewColor: undefined, previewFill: undefined };
}

type SceneFor = (id: string, otherEnd?: string) => Scene;

/** Only internal connectors belong to the slide. Board links retain their usual colours. */
function slidePaint(s: Scene): SceneFor {
  if (!s.theme.dark) return () => s;
  const members = new Set<string>();
  for (const it of s.items) {
    if (it.slides?.length) for (const id of it.members ?? []) members.add(id);
  }
  if (!members.size) return () => s;
  expandSlideMembers([members], s.items, s.links, s.get);
  const paper = { ...s, theme: paperTheme(s.theme) };
  return (id, otherEnd) => members.has(id) && (!otherEnd || members.has(otherEnd)) ? paper : s;
}

export function drawScene(ctx: CanvasRenderingContext2D, s: Scene): void {
  const { cam, theme, dpr } = s;
  if (s.live) {
    const now = performance.now(), drop = s.kanbanDrop;
    const handle = s.hotShapeGrip ?? (s.hotHandle ? 'corner' : null);
    const arrow = handle?.startsWith('arrow:');
    turnHover(handleTurns, arrow ? null : handle, now, HANDLE_TURN);
    turnHover(arrowHandleTurns, arrow ? handle : null, now, ARROW_HANDLE_TURN);
    turnHover(dropTurns, drop ? `${drop.id}:${drop.col}` : null, now, DROP_FADE);
    turnHover(kanbanPlusTurns, kanbanPlusTargets(s.hotPlus), now, KANBAN_PLUS_FADE);
    turnHover(paramsTurns, s.paramsPreview ?? null, now, PARAMS_FADE);
    turnHover(tickTurns, s.hotPlus?.startsWith('todo:check:') ? s.hotPlus : null, now, TICK_FADE);
    // The plus and the page menu share one row and one hover animation.
    const add = s.hotPlus?.replace(/^todo:pageMore:/, 'todo:add:');
    turnHover(todoAddTurns, add?.startsWith('todo:add:') ? add : null, now, TODO_ADD_FADE);
  }
  roundMinds = new Set(s.items.some((i) => i.mrd) ? s.items.filter((i) => i.type === 'mind' && mindRoot(i, s.get).mrd).map((i) => i.id) : []);
  if (!s.noBackground) textLinkRects = [];
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (!s.noBackground) drawBackground(ctx, s);

  ctx.setTransform(dpr * cam.z, 0, 0, dpr * cam.z, dpr * cam.x, dpr * cam.y);
  const view: Rect = { x: -cam.x / cam.z - 50, y: -cam.y / cam.z - 50, w: s.width / cam.z + 100, h: s.height / cam.z + 100 };

  ctx.lineCap = 'round';
  ctx.globalAlpha = 1;
  // Hovering the fold control should not also turn the branch underneath it blue.
  if (s.hotLink && s.hotPlus?.startsWith('ring:')) s = { ...s, hotLink: null };
  const layers = branchLayers(s);
  const edges = layers.size ? branchEdges(s.items, s.get) : null;
  // Keep captured branches editable in the line menu, but highlight only the nodes in a mixed selection.
  const pickedIds = s.lasso?.picked ?? s.selection;
  const mixed = pickedIds.size > 1 && s.links.length > 0 && [...pickedIds].some(id => s.get(id));
  const changed = new Set<string>(), virtual = new Set<string>();
  for (const l of s.links) if (l.mind) {
    if (l.mindVirtual) virtual.add(l.id);
    else changed.add(l.mind);
  }
  const now0 = performance.now(), lifted = s.live && s.lifted?.length ? new Set(s.lifted) : null;
  const titles = frameTitleVisible(cam.z) ? frameTitleLayers(s.items, s.editingId) : undefined;
  const sceneFor = slidePaint(s);
  const titleMask = titles?.size && s.links.length ? new Path2D() : undefined;
  // Pen lines and connectors share crossings. Both use the final routes after
  // spreading elbows (mind branches intentionally keep their common stem).
  const drawnLinks = s.links.filter((l) => !l.mindVirtual && !(l.mind && s.mindDrop?.id === l.mind))
    .map((l) => l.mind && edges ? { ...l, mindEdge: edges.get(l.mind) } : l);
  // At inserted objects the new margin replaces the usual joint spacing.
  const shapes = drawnLinks.map(l => {
    const shape = linkShape(l, s.get, l.mind ? undefined : 0);
    if (!shape) return null;
    const lineZ = linkZoom(cam.z, l.scaleWithZoom), width = linkWidth(lineZ);
    return { ...shape, lineZ, width, spacing: width * 2 / lineZ };
  });
  spreadElbows(shapes.filter((sh, k): sh is NonNullable<typeof sh> => !!sh && !drawnLinks[k].mind && !drawnLinks[k].via?.length),
    linkWidth(cam.z) * 2 / cam.z);
  const strokes = shapes.map((shape, i) => {
    if (!shape) return null;
    const l = drawnLinks[i], { lineZ, width } = shape;
    const visible = l.mind ? shape : insetLink(shape, l, s.get, lineZ, width);
    const heads: Heads = linkHeads(l);
    if (heads.start && heads.startTip === 'bar') heads.startBarAngle = barAngle(s.get(l.from), shape.pts[0], l.fromSide);
    if (heads.end && heads.endTip === 'bar') heads.endBarAngle = barAngle(s.get(l.to), shape.pts[shape.pts.length - 1], l.toSide);
    return linkStroke(visible, (l.lw ?? width) / lineZ, heads, lineZ, l.style === 'elbow' ? l : undefined);
  });
  const feedback: Item[] = [];
  const gaps = lineGaps(s.items, s.get, drawnLinks, strokes, view, cam.z, linkWidth(cam.z), lifted);
  for (let i = 0; i <= s.items.length; i++) {
    for (const frame of titles?.get(i) ?? []) {
      if (s.slideLayer && frame.id !== s.slideLayer.id) continue;
      if (lifted?.has(frame.id) || s.docDrop?.id === frame.id) continue;
      const b = boxOf(frame);
      if (!rectsIntersect({ x: b.x - 40, y: b.y - 40, w: b.w + 80, h: b.h + 80 }, view)) continue;
      ctx.save();
      turned(ctx, frame, () => drawFrameTitle(ctx, frame, sceneFor(frame.id), titleMask));
      ctx.restore();
    }
    if (i === s.items.length) break;
    const it = s.items[i];
    if (edges && !s.slideLayer?.id) {
      const branches = layers.get(i);
      if (branches) drawBranches(ctx, s, sceneFor, branches, edges, changed, virtual, mixed);
    }
    if (s.slideLayer && it.id !== s.slideLayer.id) continue;
    const b = hugsContents(it) ? sceneBounds(it, s) : boxOf(it), box = it.type === 'frame' ? { x: b.x - 40, y: b.y - 40, w: b.w + 80, h: b.h + 80 } : b;
    if (lifted?.has(it.id) || s.docDrop?.id === it.id) continue;
    // Hidden («Скрыть объект», src/labs), or in an instance hidden: not drawn (its frame shows it, picked).
    if (it.hid || (it.host && s.get(it.host)?.hid)) continue;
    // A free circle can remain in view while its scale is offscreen.
    if (rectsIntersect(it.shadow ? paintedBox(it, box) : box, view) || (it.opinion &&
      (s.opinionDrag?.id === it.id || opinionCircles(it).some(m => {
        const p = fromLocal(it, m);
        return rectsIntersect({ x: p.x - m.r, y: p.y - m.r, w: 2 * m.r, h: 2 * m.r }, view);
      })))) {
      if (s.feedback?.has(it.host ?? it.id)) {
        feedback.push(it);
        continue;
      }
      // («Канбан»: a card gliding to its place in a column, drawn on its way there.)
      const glide = s.live ? glideOffset(it.id, now0) : null;
      const holes = gaps.get(it.id);
      if (glide || holes) ctx.save();
      if (holes) clipGaps(ctx, view, holes);
      if (glide) ctx.translate(glide.x, glide.y);
      // The instance title sits above its contents' board-aligned bounds, including turned copies.
      const scene = sceneFor(it.id);
      if (it.inst) drawItem(ctx, it, scene);
      else turned(ctx, it, () => drawItem(ctx, it, scene, it.type === 'frame'));
      if (glide || holes) ctx.restore();
    }
  }
  if (lifted) drawLifted(ctx, s, sceneFor, lifted);
  // («Таблица в документе»: one dragged over a sheet, over all, at 60%, not tilted.)
  if (s.live && s.docDrop?.id) drawLifted(ctx, s, sceneFor, new Set([s.docDrop.id]), 0, 0.6);
  // «Канбан»: where a card being dragged would go in, a blue line between the cards there (only between two).
  // («Таблица в документе»: where a table'd go in a sheet's text, so too, but a pixel thin, at half.)
  if (s.kanbanDrop?.y != null || s.docDrop) {
    const d = (s.docDrop ?? s.kanbanDrop) as { x: number; w: number; y: number };
    ctx.save();
    if (s.docDrop?.id) ctx.globalAlpha = 0.5;
    ctx.beginPath();
    ctx.moveTo(d.x, d.y);
    ctx.lineTo(d.x + d.w, d.y + (s.docDrop?.h ?? 0));
    ctx.lineWidth = (s.docDrop?.id ? 1 : s.docDrop ? 1.5 : 2) / cam.z;
    ctx.lineCap = 'round';
    ctx.strokeStyle = SELECT_COLOR;
    ctx.stroke();
    ctx.restore();
  }

  // («Полукруги на рамке», src/labs: the copy a click on the ball out would make, at 40%, easing in and out;
  // shown while «Предложить создать элемент» is on.)
  const alone = s.selection.size === 1 ? s.get([...s.selection][0]) : undefined;
  const gh = s.live && !s.placement ? ghostNow(alone && s.ghostTab && labOn('suggestCopy') && tabsFor(alone, s.editingId ?? null, s.cam.z) ? alone.id : null, s.ghostTab ?? null) : null;
  const ghostOf = s.placement ?? (gh && s.get(gh.id));
  if (ghostOf) {
    // (Drawn on a layer of its own and laid on at 40%: drawing it sets its own opacities.)
    const d = gh ? towardOffset(ghostOf, gh.side, s.items) : { x: 0, y: 0 }, c = ctx.canvas;
    if (d && (!ghostLayer || ghostLayer.width !== c.width || ghostLayer.height !== c.height)) { ghostLayer = document.createElement('canvas'); ghostLayer.width = c.width; ghostLayer.height = c.height; }
    const g = d && ghostLayer?.getContext('2d');
    if (d && ghostLayer && g) {
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, c.width, c.height);
      g.setTransform(ctx.getTransform());
      g.save();
      drawItem(g, { ...ghostOf, id: `${ghostOf.id}~ghost`, x: ghostOf.x + d.x, y: ghostOf.y + d.y }, s);
      // (An instance's contents with it: alone it's only its title.)
      if (s.placement?.calendar) for (const note of calendarStickers(ghostOf)) drawItem(g, note, s);
      if (ghostOf.inst) for (const h of s.items) if (h.host === ghostOf.id) drawItem(g, { ...h, id: `${h.id}~ghost`, x: h.x + d.x, y: h.y + d.y }, s);
      g.restore();
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = gh ? 0.4 * gh.k : 0.5;
      ctx.drawImage(ghostLayer, 0, 0);
      ctx.restore();
    }
  }
  if (drawnLinks.length && !s.slideLayer?.id) drawLinks(ctx, { ...s, links: drawnLinks }, sceneFor, view, strokes, mixed, gaps, titleMask);
  // Paint only once, after the last connector, to preserve translucent fills.
  for (const it of feedback) {
    if (it.inst) drawItem(ctx, it, sceneFor(it.id));
    else turned(ctx, it, () => drawItem(ctx, it, sceneFor(it.id)));
  }
  // Every component's tick, right of it: an instance in its place, the component put away.
  for (const it of s.items) {
    // (Its title being typed in too: done with it there and then.)
    if (!it.comp || it.stowed) continue;
    const fade = zoomFade('comp', cam.z, !!it.standsIn || s.selection.has(it.id));
    if (!fade) continue;
    const z = cam.z, p = instancePlus(framedBox(it, s), z);
    ctx.fillStyle = STROKE_COLORS.red;
    ctx.globalAlpha = 0.75 * fade;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = fade;
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2 / z;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(p.x - p.r * 0.45, p.y + p.r * 0.02); ctx.lineTo(p.x - p.r * 0.1, p.y + p.r * 0.36); ctx.lineTo(p.x + p.r * 0.45, p.y - p.r * 0.3);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  // A link picked alone: its nodes, and where new ones can be pulled out (the middles of its stretches).
  const pickedLink = !s.marquee && s.selection.size === 1 ? s.links.find((l) => s.selection.has(l.id)) : undefined, ps = pickedLink && linkShape(pickedLink, s.get);
  const insertion = ps && s.pickingJoint ? freeMiddle(ps, 12 / cam.z) : undefined;
  if (insertion) {
    const p = insertion;
    ctx.save();
    ctx.beginPath();
    ctx.arc(p.x, p.y, 10 / cam.z, 0, Math.PI * 2);
    ctx.fillStyle = theme.surface;
    ctx.fill();
    ctx.strokeStyle = SELECT_COLOR;
    ctx.lineWidth = linkWidth(cam.z) / cam.z;
    ctx.setLineDash([3 / cam.z, 3 / cam.z]);
    ctx.stroke();
    ctx.restore();
  } else if (pickedLink && ps) {
    const { nodes, middles } = linkHandles(pickedLink, ps, cam.z);
    ctx.lineWidth = 1.5 / cam.z;
    for (const m of middles) {
      const b = linkMiddleHandleBox(pickedLink, ps, m, cam.z);
      ctx.beginPath();
      if (b.pill) ctx.roundRect(b.x, b.y, b.w, b.h, Math.min(b.w, b.h) / 2);
      else ctx.arc(m.p.x, m.p.y, 4 / cam.z, 0, Math.PI * 2);
      paintLineHandle(ctx, theme);
    }
    for (const n of nodes) {
      ctx.beginPath();
      ctx.arc(n.x, n.y, 5 / cam.z, 0, Math.PI * 2);
      ctx.fillStyle = theme.surface;
      ctx.fill();
      ctx.lineWidth = 2 / cam.z;
      ctx.strokeStyle = SELECT_COLOR;
      ctx.stroke();
    }
  }
  for (const stroke of s.pendingInk ?? []) strokeInk(ctx, stroke, theme);
  if (s.stroke && !s.stroke.highlightDoc) strokeInk(ctx, s.stroke, theme);
  if (s.guides.length) {
    ctx.strokeStyle = theme.muted;
    ctx.globalAlpha = 0.3;
    ctx.lineWidth = 1 / cam.z;
    ctx.setLineDash([4 / cam.z, 4 / cam.z]);
    ctx.beginPath();
    for (const g of s.guides) { ctx.moveTo(g.x1, g.y1); ctx.lineTo(g.x2, g.y2); }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  }

  for (const p of s.peers) {
    for (const id of p.selection) {
      const it = s.get(id);
      if (it) outline(ctx, smartFrame(framedBox(it, s)), cam.z, p.color, [6, 4], 2, PICK_RAD);
    }
  }

  drawRing(ctx, s, drawnLinks);
  // The buttons of a mind map node the pointer has rested on, in place of the picked one's.
  const always = (id: string) => !!s.rootPlus?.ids.includes(id);
  const resting = s.plusOn ? s.get(s.plusOn) : undefined;
  if (resting && !always(resting.id)) drawMindButtons(ctx, resting, s);
  const leaving = s.plusLeaving && s.get(s.plusLeaving.id);
  if (leaving && !always(leaving.id)) drawMindButtons(ctx, leaving, { ...s, plusFade: s.plusLeaving!.fade, hotPlus: null, chevronless: null });
  // Central topics' "+"s, always (picked or not).
  for (const id of s.rootPlus?.ids ?? []) {
    const it = s.get(id), hot = s.hotPlus?.startsWith(`root:${id}:`) ? s.hotPlus.slice(`root:${id}:`.length) : null;
    if (it) drawMindButtons(ctx, it, { ...s, plusFade: s.rootPlus!.fade, hotPlus: hot });
  }
  if (s.underPicks) { ctx.save(); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); s.underPicks(ctx); ctx.restore(); }
  // Fade the outline and tabs only. The resize corner immediately belongs to the new selection.
  const now = performance.now();
  if (s.live) for (const id of picked) if (!s.selection.has(id) && !unpicked.has(id)) unpicked.set(id, { at: now, dots: id === pickedAlone });
  for (const id of s.selection) unpicked.delete(id);
  if (s.activeDeck) unpicked.delete(s.activeDeck);
  // (Dragged, it shows as not picked: nothing to fade out once it's let go and so unpicked.)
  if (s.live) picked = new Set(s.dragging ? [] : s.selection);
  if (s.live && s.activeDeck && !s.selection.has(s.activeDeck)) picked.add(s.activeDeck);
  // Clicking away from Parameters must not flash a second deselection outline.
  if (s.live && s.paramsPreview) for (const id of s.paramsPreview) picked.delete(id);
  if (s.live) pickedAlone = s.selection.size === 1 && s.showHandle && !s.dragging ? [...s.selection][0] : null;
  if (s.live) for (const [id, u] of unpicked) {
    // (A task gliding open or closed, as it's drawn now.)
    const k = (now - u.at) / PICK_OUT, got = s.get(id), framed = got && framedBox(got, s);
    const it = framed && (s.smartDrawing ? smartSelectionFrame(framed, cam.z) : smartFrame(framed));
    if (k >= 1 || !it) { unpicked.delete(id); continue; }
    // (Not what's put away meanwhile: an instance its component's brought out in place of, say.)
    if (it.type === 'mind' || it.host || it.comp || got.stowed || (it.shapeLine && u.dots)) continue;
    ctx.globalAlpha = PICK_FRAME * (1 - k);
    outline(ctx, it, cam.z, theme.pick, [], PICK_LINE, PICK_RAD);
    if (u.dots) {
      const tabs = it.inst ? got : it;
      if (!s.smartDrawing && !framed?.rot && tabsFor(tabs, null, cam.z)) drawTabs(ctx, tabs, cam.z, theme.pick, PICK_FRAME * (1 - k), null);
    }
    ctx.globalAlpha = 1;
  }
  // The faint frame of what's dragged, coming and going (let go and unpicked, going there).
  if (s.live && dragTurn.hot !== !!s.dragMoved) dragTurn = { hot: !!s.dragMoved, from: dotLit(dragTurn, now, dragTurn.hot ? DRAG_IN : DRAG_OUT), at: now };
  if (s.live && s.dragMoved) dragged = [...s.selection];
  const dragLit = s.live ? dotLit(dragTurn, now, dragTurn.hot ? DRAG_IN : DRAG_OUT) : 1;
  if (s.live && !s.dragging && dragLit > 0) for (const id of dragged) {
    const got = s.selection.has(id) ? undefined : s.get(id), framed = got && framedBox(got, s);
    const it = framed && (s.smartDrawing ? smartSelectionFrame(framed, cam.z) : smartFrame(framed));
    if (!it || it.type === 'mind' || it.host || it.comp || got.stowed || it.shapeLine) continue;
    ctx.globalAlpha = DRAG_FRAME * dragLit;
    outline(ctx, it, cam.z, theme.pick, [], PICK_LINE, PICK_RAD);
    ctx.globalAlpha = 1;
  }
  // Context outlines stay at full selection opacity even while a child is dragged.
  const contextOutline = (id: string) => {
    const got = s.selection.has(id) ? undefined : s.get(id), it = got && framedBox(got, s);
    if (!it || it.pt) return;
    ctx.globalAlpha = PICK_FRAME;
    ctx.save();
    hiddenUnder(ctx, it, s, view);
    outline(ctx, it, cam.z, theme.pick, [], PICK_LINE, PICK_RAD);
    ctx.restore();
    ctx.globalAlpha = 1;
  };
  if (s.activeDeck) contextOutline(s.activeDeck);
  if (s.related) for (const id of s.related.items) {
    if (id !== s.activeDeck) contextOutline(id);
  }
  for (const id of s.lasso?.picked ?? s.selection) {
    const got = s.get(id), framed = got && framedBox(got, s);
    const it = framed && (s.smartDrawing ? smartSelectionFrame(framed, cam.z, s.smartTurnStart) : smartFrame(framed));
    // («Канбан»: a card taken up, tilted, shows no frame: the column lit and the blue line show where it goes.)
    if (!it || s.nodesOf === id || (s.live && s.lifted?.includes(id))) continue;
    // The two end grips and hover-only bend handle are drawn in drawEditedPath.
    if (it.shapeLine && !it.host && s.showHandle && !s.lasso && !s.smartDrawing) continue;
    const preview = s.live && paramsTurns.get(id);
    const visibility = preview ? 1 - dotLit(preview, now, PARAMS_FADE) : 1;
    if (!visibility) continue;
    // Only the central topic gets an individual selection outline.
    // (An instance framed by its contents, its red title over them; a component's red edge is its frame.)
    // («Масштаб таймлайна»: its step being changed, orange.)
    const pick = s.scaling === id ? SCALE_COLOR : theme.pick;
    if (s.lasso || ((it.type !== 'mind' || !it.parent || s.selection.size > 1) && !it.comp)) {
      ctx.globalAlpha = visibility * (s.dragging ? DRAG_FRAME * dragLit : PICK_FRAME);
      ctx.save();
      hiddenUnder(ctx, it, s, view);
      outline(ctx, it, cam.z, pick, [], PICK_LINE, PICK_RAD);
      ctx.restore();
      ctx.globalAlpha = 1;
    }
    // Dragged: the frame alone, faint (see Scene.dragging).
    if (s.dragging || s.lasso) continue;
    // (A picture of the board has it as it is, and leaves the one on the board alone.)
    const handleFade = s.live ? handleOpacity('corner', now) : s.hotHandle ? PICK_HOT_FADE : PICK_FADE;
    // Mind topics size themselves. The root also accepts ordinary connectors.
    if (s.showHandle && it.type === 'mind') {
      if (!s.smartDrawing && !framed?.rot && tabsFor(it, s.editingId ?? null, cam.z)) {
        ctx.save();
        hiddenUnder(ctx, it, s, view);
        drawTabs(ctx, s.mindControls?.(it) ?? it, cam.z, pick, PICK_FRAME, s.tabAims ?? null);
        ctx.restore();
      }
      if (!s.plusOn && !s.rootPlus?.ids.includes(it.id)) drawMindButtons(ctx, it, s);
    } else if (s.showHandle && s.editingId !== id && it.host) {
      // What's in an instance stays where the instance puts it.
    } else if (s.showHandle && s.editingId !== id && it.inst) {
      // The selection frame already includes the instance's relative constraint offset.
      const off = 3 / cam.z;
      ctx.globalAlpha = handleFade * visibility;
      drawResizeHandle(ctx, theme, { x: it.x + it.w + off, y: it.y + it.h + off }, !!s.byFinger, cam.z);
      ctx.globalAlpha = 1;
      // Tab drawing and hit testing both resolve the frame from the original instance.
      ctx.save();
      hiddenUnder(ctx, it, s, view);
      if (!s.smartDrawing && !framed?.rot && tabsFor(got, s.editingId ?? null, cam.z)) drawTabs(ctx, got, cam.z, theme.pick, PICK_FRAME * visibility, s.tabAims ?? null);
      ctx.restore();
    } else if (s.showHandle && s.editingId !== id && s.linesOnly !== id) {
      // (Not over what lies over its corner: see coveredAt. A component's at its edge, what it holds or its own.)
      // A folded frame keeps this corner too; its gesture changes width only (see press.ts).
      const off = (s.smartDrawing ? smartHandleOffset(!!s.byFinger) : 3) / cam.z, hidden = !it.rot && !it.comp && coveredAt(s.items, it, { x: it.x + it.w, y: it.y + it.h });
      ctx.globalAlpha = hidden ? 0 : handleFade * visibility;
      turned(ctx, it, () => drawResizeHandle(ctx, theme, { x: it.x + it.w + off, y: it.y + it.h + off }, !!s.byFinger, cam.z, pick));
      ctx.globalAlpha = 1;
      if (s.smartDrawing && (it.smartShape || (it.type === 'ink' && it.sharp)))
        drawSmartRotate(ctx, it, cam.z, smartRotateOffset(!!s.byFinger) / cam.z, theme.pick, s.smartTurnStart !== undefined || s.hotSmartRotate === id, visibility);
      // («Полукруги на рамке», src/labs: its half circles instead.)
      // (Under what lies over it, as its frame: all of it at its own height.)
      ctx.save();
      hiddenUnder(ctx, it, s, view);
      // (Orange, its step to be changed: none.)
      if (!s.smartDrawing && !framed?.rot && tabsFor(it, s.editingId ?? null, cam.z) && s.scaling !== id) drawTabs(ctx, it, cam.z, pick, PICK_FRAME * visibility, s.tabAims ?? null);
      ctx.restore();
    }
  }
  // With the line tool, the half circles of the item under the pointer, whatever it is (the old dots no more).
  const dotted = s.linkDots ? s.get(s.linkDots) : undefined;
  if (dotted && (s.allDots ? dotsUnder(dotted, s.selection) : s.linkTool || !(s.selection.size === 1 && s.selection.has(dotted.id)))) drawTabs(ctx, s.mindControls?.(dotted) ?? dotted, cam.z, theme.pick, PICK_FRAME, aimsOut(s.hotDot));
  if (dotted && s.linkCursor && usesContour(dotted)) {
    const pin = s.hotDot ? contourFromSide(dotted, s.hotDot, s.linkCursor.box) : contourAt(dotted, s.linkCursor, cam.z, s.linkCursor.box);
    drawContour(ctx, dotted, cam.z, SELECT_COLOR, pin !== 'auto' ? contourPort(dotted, pin, s.linkCursor) : undefined);
  }
  // And with "Связи инструментом", every other one's in sight.
  if (s.allDots) {
    const m = 20 / cam.z, view = { x: -cam.x / cam.z - m, y: -cam.y / cam.z - m, w: s.width / cam.z + m * 2, h: s.height / cam.z + m * 2 };
    for (const it of s.items) if (it.id !== dotted?.id && dotsAlways(it, s.selection) && rectsIntersect(view, boxOf(it))) drawTabs(ctx, s.mindControls?.(it) ?? it, cam.z, theme.pick, PICK_FRAME, null);
  }

  if (s.mindMove) {
    const { from, to } = s.mindMove;
    linkArrow(ctx, linkStroke([from, from, to, to], linkWidth(cam.z) / cam.z), SELECT_COLOR, cam.z, [6, 6]);
  }

  if (s.linkPreview) {
    const lineZ = linkZoom(cam.z, s.linkPreview.scaleWithZoom), width = linkWidth(lineZ);
    const { from, fixed, fromSide, fromAt, fromContour, via, to, target: hovered, style } = s.linkPreview;
    const heads: Heads = { ...s.linkPreview.heads ?? END };
    if (hovered && !usesContour(hovered)) outline(ctx, hovered, cam.z, SELECT_COLOR, [4, 4]);
    // Returning to the fixed end: follow the pointer instead of snapping back onto the same box.
    const target = hovered?.id === from.id ? null : hovered;
    let curve: Bezier;
    // Drawn the way it will run: straight or in right angles, as the last one was made to.
    // Pulled from a link dot, it starts at the dot (and ends on what it's led to, as it'll be made).
    // (Where along its side it starts, a link led on from a place of its own there.)
    const along = fromAt ?? 0.5;
    const dot = !fixed && fromSide ? dotGap(from, fromSide) / cam.z : 0;
    // Over an item: the side it's going into, and where along it (its middle when near that).
    const toContour = target ? contourAt(target, to, cam.z, s.linkPreview.box) : undefined;
    const { left, right } = target
      ? contourPorts(from, target, fromContour, toContour, via)
      : { left: fixed ? undefined : contourPort(from, fromContour, to), right: undefined };
    const anchor = right ?? (target ? anchorAt(target, to, 10 / cam.z) : null);
    const ps = left?.side ?? fromSide ?? (fixed ? anchorAt(from, fixed, 0).side : nearestSide(from, target ? center(target) : to));
    const p = left?.point ?? fixed ?? linkSidePoint(from, ps, dot, fromSide ? along : 0.5);
    const q = right?.point ?? (target && anchor ? linkSidePoint(target, anchor.side, 0, anchor.at) : to);
    if (heads.start && heads.startTip === 'bar') heads.startBarAngle = barAngle(from, p, ps);
    if (heads.end && heads.endTip === 'bar' && target) heads.endBarAngle = barAngle(target, q, anchor?.side);
    if (style && style !== 'arc') {
      const qs = anchor ? anchor.side : facing(p, to);
      const pts = style === 'straight' ? [p, q] : elbowRoute(p, ps, q, qs);
      linkArrow(ctx, linkStroke({ pts }, width / lineZ, heads, lineZ, style === 'elbow' ? s.linkPreview.corners : undefined), SELECT_COLOR, lineZ, [6, 6]);
    } else if (style === 'arc') {
      // An arc: out of its side, into where it's led any way.
      curve = curveBetween(p, ps, q, null, angleOf(from));
    } else if (left || right || fromSide || (anchor && anchor.at !== 0.5)) {
      curve = curveBetween(p, ps, q, anchor?.side ?? null, angleOf(from), target ? angleOf(target) : 0);
    } else {
      const end = target ? edgePoint(target, center(from)) : to, start = fixed ?? edgePoint(from, end);
      curve = [start, start, end, end];
    }
    if (!style || style === 'arc') linkArrow(ctx, linkStroke(curve!, width / lineZ, heads), SELECT_COLOR, lineZ, [6, 6]);
    if (target && right && usesContour(target)) drawContour(ctx, target, cam.z, SELECT_COLOR, right);
    if (!fixed && left && usesContour(from)) drawContour(ctx, from, cam.z, SELECT_COLOR, left);
  }

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (s.movingTaskId) {
    const task = s.get(s.movingTaskId);
    if (task?.type === 'task') {
      // Membership is updated on release. Use the timeline under the task now.
      const mid = center(task), tl = s.items.find(i => i.tl && pointInRect(mid, i));
      if (tl) {
        const shown = taskDateRange(tl, task), dark = s.theme.dark;
        // Same screen scale as frame titles, but keep the full date range above the task.
        const scale = cam.z * frameTitleScale(cam.z), pad = FRAME_TITLE_PAD * scale;
        ctx.save();
        ctx.font = font(FRAME_TITLE_FS * scale, 500);
        const label = {
          x: task.x * cam.z + cam.x,
          y: task.y * cam.z + cam.y - (FRAME_TITLE_GAP + FRAME_TITLE_H) * scale,
          w: ctx.measureText(shown).width + 2 * pad, h: FRAME_TITLE_H * scale,
        };
        drawPlaque(ctx, { label, shown, scale, pad }, s.theme.surface,
          dark ? '#858A91' : '#AAAAAA', dark ? '#393D45' : '#EEEEEE', 1);
        ctx.restore();
      }
    }
  }
  if (s.marquee) {
    const m = s.marquee;
    const x = m.x * cam.z + cam.x, y = m.y * cam.z + cam.y;
    ctx.fillStyle = SELECT_COLOR + '22';
    ctx.strokeStyle = SELECT_COLOR;
    ctx.lineWidth = 1;
    ctx.fillRect(x, y, m.w * cam.z, m.h * cam.z);
    ctx.strokeRect(x + 0.5, y + 0.5, m.w * cam.z, m.h * cam.z);
  }

  if (s.lasso && s.lasso.points.length > 1) {
    const [start, ...rest] = s.lasso.points;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(start.x * cam.z + cam.x, start.y * cam.z + cam.y);
    for (const p of rest) ctx.lineTo(p.x * cam.z + cam.x, p.y * cam.z + cam.y);
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = SELECT_COLOR;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }

  // Other people's cursors, drawn at screen size (Figma "Component 6"): the arrow in their colour,
  // turned −5.78°, and their name on a pill of it below and right, both at 90%.
  for (const p of s.peers) {
    if (!p.cursor) continue;
    const x = p.cursor.x * cam.z + cam.x, y = p.cursor.y * cam.z + cam.y;
    if (x < -20 || y < -20 || x > s.width + 20 || y > s.height + 20) continue;
    ctx.globalAlpha = 0.9;
    const arrow = cursorPath ??= new Path2D(cursorSvg.match(/\sd="([^"]+)"/)![1]);
    ctx.save();
    ctx.translate(x + 2 + CURSOR_W / 2, y + 5 + CURSOR_H / 2);
    ctx.rotate((-5.78 * Math.PI) / 180);
    ctx.scale(0.9, 0.9);
    ctx.translate(-CURSOR_W / 2, -CURSOR_H / 2);
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.5 / 0.9;
    ctx.lineJoin = 'round';
    ctx.setLineDash([]);
    ctx.fillStyle = p.color;
    ctx.fill(arrow);
    ctx.globalAlpha = s.theme.dark ? 0.5 : 1;
    ctx.stroke(arrow);
    ctx.restore();
    ctx.font = font(10, 500, 'inter');
    const tw = ctx.measureText(p.name).width;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.roundRect(x + 17, y + 17, tw + 14, 20, [4, 10, 10, 10]);
    ctx.fill();
    ctx.fillStyle = isDark(p.color) ? '#fff' : '#000';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(p.name, x + 24, y + 29.7);
    ctx.globalAlpha = 1;
  }
}

/** The cursor's arrow from Figma (src/canvas/cursor.svg), and its size there. */
const CURSOR_W = 17.9245, CURSOR_H = 17.4262;
let cursorPath: Path2D | undefined;
