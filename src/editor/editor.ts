import { diagramShape } from '../labs/diagramShapes';
import { contourFromSide } from '../labs/contourLinks';
import { selectionPreview } from '../device';
import { releaseNativePen } from '../labs/nativePen';
import { offlineApp } from '../offline';
import { LOCAL, type Board } from '../model/board';
import type { Item, ItemType, Link, LinkStyle, Side } from '../model/types';
import { cardLayout } from '../model/card';
import { alignOf, CARD_EMOJIS, CYLINDER_STYLE, specialShapeSize, DEFAULTS, EDITABLE, fillable, HAS_FONT, isOrdinaryFrame, kanbanOf, strokable, uid } from '../model/types';
import type { PathNode, Point, Rect } from '../canvas/geometry';
import { boundsOf, boxOf, center, hitLink, instanceBounds, linkBox, normRect, pointInRect, resizedAt, resizedFrom, setInstanceBox } from '../canvas/geometry';
import { clearTextCache, dotsMoving, drawScene, inkStrokeColor, readTheme, strokeInk, type Camera, type Peer, type Scene, type Theme } from '../canvas/renderer';
import { FREE_TEXT, naturalTextSize, textContentSize, widthForTextStyle, lineLabelBox, fitHeight, foldedSize, font, fontOf, itemTextHeight, mindHeight, mindSize } from '../canvas/text';
import { frameColorPatch } from '../model/frame';
import { onEmojiLoad } from '../emoji/emoji';
import { onPictureLoad, type Picture } from '../canvas/pictures';
import { calendarStickers, MONTH_NAMES, newCalendar, readMonth } from '../model/calendar';
import { freshTable, withCount, withTableFormat, type TableLine } from '../model/table';
import type { AudioNote } from '../canvas/audio';
import { growTimelines } from '../labs/tlGrow';
import { fitNewItem } from '../labs/fitNewItem';
import { addChild, branchEdges, paintMindStroke, descendants, foldedAway, folding, makeRoom, paintMindFill, spreadCousins, tidyBranches, type Way } from '../model/mind';
import { mindJoints, mindLink } from '../model/mindLinks';
import { mindControlItem, rootBranches } from '../labs/mindRootPlus';
import { readJSON, writeJSON } from '../storage';
import { authorName } from '../labs/nicknameProfile';
import { bindTrackpadPinch, cameraFor, clamp, fittedTo, flyTo, freeArea, minZoomFor, SafariTrackpad, stopFlight, wheelMove, zoomedAt } from './camera';
import { copiesOf } from './copies';
import { canUnframe, canWrap, componentAbove, overlapsFrame, carried, hiddenIn, linksIn, membersOf, peekView, pileHidden, pileParents, pileOrder, floatsAbove, stackLayer, settled, stacked, unseen } from './frames';
import { draggedLink } from './cardLinks';
import { componentLayout, contents, copyId, firstInstance, freeInstanceText, hasComponents, instanceTextBox, planInstanceSync } from '../model/components';
import { DOC_NAME_ICON, HEADER_DESC, HEADER_NAME, HEADER_W, headerDescription, headerFit, headerHeight, headerLayout, headerTitle, setHeaderTyping, pickedTies, tidyTies, tiedAt, withTies } from '../labs/header';
import { remapLinks, remapLinkLabel, setPara, type TextLink } from '../model/textLinks';
import { clearInlineOverrides, ordinaryText } from '../labs/inlineText';
import { DAY, dayKey, dayOf, lastsOnTimeline, TL_PAD, timelineSize } from '../canvas/timeline';
import { doodleSize } from '../canvas/doodles';
import { shapePatch, shapeStyle } from './shapeStyle';
import { lassoPreview } from '../labs/lasso';
import { cancelGesture, finishSmartLine, endGesture, inkLine, moveGesture, previewComponentDrag, updateLineTarget, updateMindTarget, type Gesture, type PendingLine } from './gestures';
import { updateCursor } from './hover';
import { CLIP_MARK, onKeyDown, onPaste } from './keys';
import { addMindNode, mindFit, refitMind, removeMindNode, undoMindNode, type MindAdd } from './mindOps';
import { dragByFinger, press, selectByFinger } from './press';
import { opacityPatch, type Paint } from './opacity';
import { canAlignVertically, multiTextItems } from '../labs/multi';
import { formatTableCells, formatCells, pickCell, restOn, sameLine, setTableLines } from './tables';
import { inRailGap } from '../ui/railGap';
import { penColor, DEFAULT_PENS, isPoly, MIND_TOPIC, readPens, type InkStyle, type Pens, type PenTool, type Tool } from './tools';
import { bindDrawingEditor, savePens } from './drawingSettings';
import { pushedBelow } from '../labs/textPush';
import { arrowCopyAt, foldedIn } from '../labs/arrowCopy';
import { holdZoomBox } from '../labs/zoomBox';
import { moveMindInserts, rejoined } from '../labs/linkJoint';
import { linkHeads, relinkTips } from '../labs/lineTips';
import { croppingId } from '../labs/imageCrop';
import { dotsOn, pickedRelated } from '../labs/linkTool';
import { showGrips } from '../labs/tableMove';
import { duplicateTableLines, trackTableCopies } from '../labs/tableCopy';
import { activePresentation, activeSlide, presentationFrame, presentationVersion } from '../labs/presentation';
import { copyCellBlock, pasteCellBlock } from '../labs/tableCellsCopy';
import { carryCellFormat, noteCellFormat } from '../labs/tableLook';
import { holds as mindTidyOn, startMindTidy } from '../labs/tidyMind';
import { clearComments, selectableComments, removeSelectedComments } from '../labs/comments';
import { heldInPlace, isLocked, labOn, myId, subscribeLabs } from '../labs/labs';
import { penSize } from '../labs/penScale';
import { grouped, ungrouped, withGroups } from '../labs/groups';
import { keepMyObject, myObjects } from '../labs/myObjects';
import { cancelNib, finishNib, nibPoints } from '../labs/nib';
import { addFeedbackArrow, FEEDBACK_RED, feedbackTipAt, feedbackView, fitFeedback, syncFeedbackStroke } from '../labs/feedbackArrow';
import { standaloneArrow } from '../labs/taperedArrow';
import { moveNode, nodeEditing, shapedBy } from '../labs/paths';
import { moveLineCorner } from '../labs/lineCornerHandles';
import { hiddenByLayers, layersVersion, newItemLayer } from '../labs/layers';
import { clearDocLines, pagesTurned, setDocObjects } from '../labs/docPage';
import { flipping } from '../labs/pageSwipe';
import { inkSpaceItems } from '../labs/docInkSpace';
import { docDropAt, inDocLimit, offPage, tidyDocObjects } from '../labs/docObjects';
import { interfaceText, subscribeLocale } from '../i18n/english';
import { addPad, PAD_IN, PAD_TOP } from '../labs/stickyPad';
import { zoomsWithKey } from '../labs/wheelZoom';
import { codeFit, scrollCode, CODE_NEW, CODE_FS, CODE_LANG, CODE_RAD } from '../labs/codeBlock';
import { FORM_H, FORM_RAD, FORM_W } from '../labs/formObject';
import { requestWebObject, webDraft } from '../labs/embed';
import { newOpinion, opinionRefillFrame } from '../labs/opinion';
import { newTodo, TODO_SIZE, todoView, pressTodo, type TodoDraft } from '../labs/todo';
import { POLL_RAD, POLL_W, pollLayout } from '../labs/poll';
import { FIRST_STAGES, dropTarget, kanbanSize, newCardBox, snaps, tidyKanbans } from '../labs/kanban';
import { closeTask, fitTask, freshTask, refitTasks, renewTasks, taskTextPatch } from '../model/task';
import { setTaskRedraw } from '../canvas/task';
import { TouchNavigation, TouchInput } from './touch';
import { aimsOut, outSide, setTabsRedraw, tabAnchor, towardOffset, type TabAims } from '../labs/sideTabs';

export { DRAW_TOOLS, INK_RANGE, INK_SIZES, SHAPE_TOOLS } from './tools';
export type { InkStyle, PenSet, Pens, PenTool, Tool } from './tools';

/** How the last link was made to run, kept per browser: new links run the same way. */
const LINK_STYLE_KEY = 'planx-link-style';
/** The mind map "+" buttons' wait after a node is picked, and their fade in, in ms. */
const PLUS_DELAY = 330, PLUS_FADE = 300;
/** What was copied, kept in this browser for every board and tab (on the system's clipboard, see CLIP_MARK). */
const CLIP_KEY = 'planx-clipboard';
const stickyWriter = () => authorName()?.trim() || undefined;

/** What the editor needs from the collaboration layer. Optional, so the editor also runs alone. */
export interface Presence {
  me?: { name: string; color: string };
  thumbnail?: string;
  setCursor(p: Point | null): void;
  setSelection(ids: string[]): void;
  peers(): Peer[];
  subscribe(fn: () => void): () => void;
}

export interface UIState {
  tool: Tool;
  selection: string[];
  editingId: string | null;
  /** The table cell being edited, when editingId is a table. */
  editingCell: number | null;
  /** Items are being moved or resized by hand right now. */
  moving: boolean;
  /** What's picked is still being picked: a box being drawn, or something just pressed, not let go yet. */
  picking: boolean;
  /** What's picked shown without its panel: a line being led out of it, it dragged, or moved by the arrow
   *  keys (see setNudged). */
  away: boolean;
  cam: Camera;
  zoomLocked: boolean;
  pens: Pens;
  /** Cells picked in the one selected table (by index, row by row). */
  cells: number[];
  /** Whether there's anything of this person's to undo, or to redo. */
  canUndo: boolean;
  canRedo: boolean;
}

/**
 * Owns the canvas: turns pointer and keyboard input into board changes and redraws when anything
 * changes. React only draws the chrome around it.
 *
 * The work is spread over the modules next to this one (press, gestures, hover, frames, tables,
 * mindOps, keys, camera, copies); the fields and methods marked "shared" are for them, not the UI.
 */
/** How long a cursor asked for waits before it's shown (see Editor.setCursor), in ms. */
const CURSOR_WAIT = 60;
/** How long a table line lit under the pointer takes to come in blue, in ms. */
const LINE_FADE = 200;
/** How long a table line picked no more takes going back from blue. */
const LINE_UNFADE = 150;
/** How long a pad's holder under the pointer takes to fade, and to go back, in ms. */
const PAD_GLOW = 118, PAD_UNGLOW = 150;
/** How far a copy made by Ctrl+D stands off what it's a copy of. */
const DUPLICATE_GAP = 24;

/** How far off level the items of a column or row may stand (Ctrl+D), of their width (a column) or
 *  height (a row): put by hand, roughly. */
const LINE_SLACK = 0.2;

/** The column (axis y: one under another, left edges level, roughly) or row (x: side by side, tops level,
 *  roughly) of items like `it` (of its kind and size) it stands in, in order, with two or more in it; none else. */
function lineOf(it: Item, all: Item[], axis: 'x' | 'y'): (Item[] & { axis: 'x' | 'y' }) | null {
  const like = all.filter((o) => o.type === it.type && !o.host && Math.abs(o.w - it.w) <= 2 && Math.abs(o.h - it.h) <= 2
    && (axis === 'y' ? Math.abs(o.x - it.x) <= it.w * LINE_SLACK : Math.abs(o.y - it.y) <= it.h * LINE_SLACK));
  const start = (o: Item) => (axis === 'y' ? o.y : o.x), size = (o: Item) => (axis === 'y' ? o.h : o.w);
  // Next to one another: the gap between two no bigger than one of them.
  const next = (o: Item, d: 1 | -1) => like.filter((k) => k !== o && (d > 0 ? start(k) >= start(o) + size(o) && start(k) - start(o) - size(o) <= size(o)
    : start(o) >= start(k) + size(k) && start(o) - start(k) - size(k) <= size(o))).sort((p, q) => d * (start(p) - start(q)))[0];
  const line = [it];
  for (let o = next(it, -1); o && !line.includes(o); o = next(o, -1)) line.unshift(o);
  for (let o = next(it, 1); o && !line.includes(o); o = next(o, 1)) line.push(o);
  return line.length > 1 ? Object.assign(line, { axis }) : null;
}

/** Heights bottom to top, each over the last (two at the same, a copy's and its original's say, apart:
 *  else they'd never change places). */
const rising = (z: number[]): number[] => z.reduce<number[]>((out, v) => [...out, out.length && v <= out[out.length - 1] ? out[out.length - 1] + 1 : v], []);

export class Editor {
  board: Board;
  presence?: Presence;
  cam: Camera = { x: 0, y: 0, z: 1 };
  zoomLocked = false;
  tool: Tool = 'select';
  lineFromShapes: boolean | 'arrow' = false;
  feedbackArrow = false;
  private newFeedbackLine?: string;
  hotFeedback?: string;
  hotShapeLine?: string;
  hotShapeGrip?: string;
  private beforeEraser: Tool = 'pen';
  selection = new Set<string>();
  selectedComments = new Set<string>();
  pickForLink: string | null = null;
  lineDraft: { id: string; link: Link } | null = null;
  editingId: string | null = null;
  editingCell: number | null = null;
  todoDraft?: TodoDraft;
  todoPart?: 'more' | 'heading' | 'headingMore' | 'pageMore' | 'insertAfter';
  get editingTodoHeading() { return this.todoPart === 'heading' || this.todoPart === 'headingMore'; }
  todoText?: string;
  moving = false;
  picking = false;
  /** A line being led out of something (see UIState.away). */
  linking = false;
  /** After an arrow-key move or callout drag, keep the frame faint and the panel away until the next press. */
  nudged = false;
  pens: Pens = readPens();
  // The filled arrow has its own colours. Picking one must not recolour the pen or thin line.
  private arrowPen: Pens['pen'] = {
    active: DEFAULT_PENS.pen.presets.findIndex(p => p.color === 'red'),
    presets: DEFAULT_PENS.pen.presets.map(p => p.color === 'red' ? { ...p, op: .9 } : p),
  };
  /** The drawing paragraph still receiving strokes. Local to this editor. */
  docDrawingId?: string;
  /** Where the caret's put as typing starts: all of it picked, at its end, or («Документ») on a plain line
   *  of its own over its text or under it (a double click there). */
  editCaret: { afterDrawing: string } | 'all' | 'end' | 'above' | 'below' | Point | TextLink = 'all';
  get editLinkLabel(): TextLink | undefined {
    return typeof this.editCaret === 'object' && 's' in this.editCaret ? this.editCaret : undefined;
  }

  // Shared with the editor's modules.
  canvas: HTMLCanvasElement | null = null;
  pendingLine?: PendingLine;
  gesture: Gesture | null = null;
  pointers = new Map<number, Point>();
  spaceDown = false;
  /** The component being changed here, and where a press off it was (see press.ts). */
  compHere: string | null = null;
  offComponent: (Point & { id: string }) | null = null;
  lastTap: { id: string; t: number; entering?: boolean; at?: Point; pointer?: string } = { id: '', t: 0 };
  /** The last press on the empty board, for a double one there to show everything. */
  lastEmpty = { t: 0, x: 0, y: 0 };
  // Each visit starts with Show all, once both board contents and viewport are available.
  needsFit = true;
  hotDot: Side | null = null;
  /** «Полукруги на рамке» (src/labs/sideTabs.ts): the ball under the pointer, and how much each shows. */
  hotTab: Side | null = null;
  tabAims: TabAims | null = null;
  /** With the line tool, the item showing its link dots (see lineToolHover). */
  linkDots: string | null = null;
  linkCursor?: Point & { box: boolean };
  /** Shared: the link under the pointer, faintly lit. */
  hotLink: string | null = null;
  /** A pad of stickers whose holder (not its top sticker) is under the pointer. */
  hotPad: string | null = null;
  /** Fade the holder outline out on hover and back in on leave. */
  private padGlows = new Map<string, { from: number; to: 0 | 1; since: number }>();
  private padGlow(id: string, now: number): number {
    const g = this.padGlows.get(id);
    if (!g) return 0;
    const t = Math.min(1, (now - g.since) / (g.to ? PAD_GLOW : PAD_UNGLOW)), e = 1 - (1 - t) * (1 - t);
    return g.from + (g.to - g.from) * e;
  }
  /** The pad whose holder is under the pointer: its outline fades, the one before goes back, both eased. */
  setHotPad(id: string | null): void {
    if (id === this.hotPad) return;
    const now = performance.now();
    if (this.hotPad) this.padGlows.set(this.hotPad, { from: this.padGlow(this.hotPad, now), to: 0, since: now });
    if (id) this.padGlows.set(id, { from: this.padGlow(id, now), to: 1, since: now });
    this.hotPad = id;
    this.requestRender();
  }
  /** «Связи» on ("Связи инструментом", src/labs): the links under the pointer, lit, and what they join. */
  related: { links: Set<string>; items: Set<string> } | null = null;
  /** Preview while the popup is open. Keep the result after an edit until the next selection. */
  linkParamsOpen = false;
  readonly paramsPreview = new Set<string>();
  private styledLinks: Set<string> | null = null;
  get linksAsThey(): boolean {
    return this.linkParamsOpen || this.styledLinks === this.selection;
  }
  previewLinkStyle(): void {
    this.styledLinks = this.selection;
    this.requestRender();
  }
  /** The mind map node button under the pointer (see buttonKey). */
  hotPlus: string | null = null;
  releasedOpinion: string | null = null;
  /** How far each folded mind map node's count (by `id:way`) has moved out from the "+" to the chevron's
   *  place, and on its way back, from how far and since when (see slideOut). */
  private slides = new Map<string, { v: number; from?: number; since?: number }>();
  /** Shared: the same, eased, as last drawn. */
  slid = new Map<string, number>();
  /** Shared: the mind map node whose branches are being made one after another by Tab while typed in
   *  (it began with one), and whether the typing that just ended went on in the next of them. */
  tabRun: string | null = null;
  tabStep = false;
  /** Things gliding to new places (by id): from where, since when (see glide). */
  private glides = new Map<string, Point>();
  private glideFrom = 0;
  /** Shared: the node and way (`id:way`) a "+" has just given its first branches: no chevron there
   *  till the node is picked again, so nothing new turns up by the "+" while it's clicked on. */
  chevronless: string | null = null;
  /** Whether the last press was a finger's: small things to grab (the resize handle, the link dots,
   *  the turning corner, a mind map node's buttons) then reach 40 px across, not their own size. */
  readonly touch = new TouchInput();
  get byFinger(): boolean { return this.touch.active; }
  /** The table line under the pointer, and the lines picked with Shift to be dragged together. */
  hotLine: TableLine | null = null;
  private picked: TableLine[] = [];
  get pickedLines(): TableLine[] { return this.picked; }
  /** (Picked no more: each going back from blue to its own colour over LINE_UNFADE, see lineFades.) */
  set pickedLines(ls: TableLine[]) {
    const now = performance.now();
    for (const l of this.picked) if (!ls.some((n) => sameLine(n, l))) this.lineFades.push({ line: l, since: now });
    this.lineFades = this.lineFades.filter((f) => !ls.some((n) => sameLine(n, f.line)));
    this.picked = ls;
    if (this.lineFades.length) this.requestRender();
  }
  /** Table lines picked no more, going back from blue, and since when. */
  lineFades: { line: TableLine; since: number }[] = [];
  /** The table line the mouse rests on: it can be taken hold of once it's been there half a second
   *  (till then a press there takes the table), which is when it lights up. */
  lineRest: { line: TableLine; armed: boolean; lit: boolean; timer: number } | null = null;
  /** The table whose lines are taken at once (one of them was waited for), and when the pointer was last on it. */
  /** A table one of whose lines is picked: only its lines moved then, its cells picked no more, none of its
   *  controls (handle, half circles, «+», pills). */
  linesOnly(it: Item | null | undefined): boolean {
    return it?.type === 'table' && this.pickedLines.some((l) => l.id === it.id);
  }

  /** The table a line's been dragged on: its lines ready under the pointer at once (lit with their cursor),
   *  till it's picked no more (see restOn). */
  linesWarm: string | null = null;
  /** Shared: how new links run (see LINK_STYLE_KEY). */
  linkStyle = readJSON<LinkStyle | null>(LINK_STYLE_KEY) ?? undefined;
  /** Cells picked in the selected table: a click on a cell of a table already selected picks it,
   *  Shift-click picks the box from there to another, Cmd-click adds or drops one. */
  cells: number[] = [];
  /** Transient dimensions and Alt-drop previews are local to this editor, outside undo and sync. */
  private tableDrafts = new Map<string, Item>();
  private cellDrop?: { id: string; cells: number[] };
  previewTables(items: Item[], cells?: number[]) {
    this.tableDrafts = new Map(items.map(it => [it.id, it]));
    this.cellDrop = items.length && cells ? { id: items[0].id, cells } : undefined;
    this.requestRender();
  }
  tablePreview(id: string) { return this.tableDrafts.get(id); }
  /** The cell a Shift-click range is counted from: the one last clicked on its own. */
  cellAnchor: number | null = null;
  /** Drawn over the board after it, at screen scale (the features on trial, src/labs): each returns
   *  true while it's still moving and wants another frame. */
  overlays = new Set<(ctx: CanvasRenderingContext2D) => boolean | void>();
  /** Drawn as overlays are (on the screen), but under the selection frames. */
  underlays = new Set<(ctx: CanvasRenderingContext2D) => void>();

  private ctx: CanvasRenderingContext2D | null = null;
  private theme: Theme | null = null;
  get canvasTheme(): Theme { return this.theme ?? readTheme(); }
  // Local colour preview for this canvas only.
  previewScene: typeof drawScene | null = null;
  private width = 0;
  private height = 0;
  private dpr = 1;
  private fullscreenAnchor: { normal: Point; current: Point | null; width: number; height: number; exiting: boolean } | null = null;
  private clipboard: string | null = null;
  // ClipboardEvent has no modifier keys. Capture the shortcut before the text editor handles it.
  plainPaste = false;
  /** Where the pointer is on the canvas (on screen), for Ctrl+V to paste there (and "Перо"); null once it's left. */
  pointerAt: Point | null = null;
  private draggingFromOutside = false;

  private placementTool() {
    return isPoly(this.tool) || ['rect', 'ellipse', 'frame', 'sticky', 'pad', 'table', 'task', 'mind', 'page',
      'text', 'code', 'kanban', 'calendar', 'timeline', 'form', 'header', 'poll', 'embed', 'presentation', 'mermaid', 'opinion', 'todo'].includes(this.tool);
  }

  /** A transient drawing only. It never takes an id, a layer, an undo step or a presence update. */
  placementPreview(): Item | undefined {
    if (!this.pointerAt || this.draggingFromOutside || this.gesture || this.editingId || this.looking || this.spaceDown || this.byFinger || !this.placementTool()) return;
    const rect = this.canvas?.getBoundingClientRect();
    if (rect && inRailGap(rect.left + this.pointerAt.x, rect.top + this.pointerAt.y)) return;
    return this.placementItem(this.tool, this.toWorld(this.pointerAt.x, this.pointerAt.y));
  }

  /** Keep the pointer eight screen pixels inside a ready-sized rectangle at any zoom. */
  rectPlacementOrigin(at: Point, zoom = this.cam.z): Point {
    const inset = 8 / zoom;
    return { x: at.x - inset, y: at.y - inset };
  }

  placementItem(t: Tool, at: Point, zoom = this.cam.z): Item {
    const make = (type: ItemType, data: Partial<Item> = {}) => {
      const it = this.itemDraft(type, 0, 0, data, true);
      it.x = Math.round(at.x - it.w / 2);
      it.y = Math.round(at.y - it.h / 2);
      return it;
    };
    if (t === 'text') {
      const it = make('text', { ...FREE_TEXT, text: interfaceText('Текст') });
      it.x = Math.round(at.x - 4);
      it.y = Math.round(at.y - 14);
      Object.assign(it, naturalTextSize(it));
      return it;
    }
    if (t === 'timeline') {
      const now = new Date(), start = new Date(now.getFullYear(), now.getMonth(), 1);
      return make('frame', { ...timelineSize(start), tl: dayKey(start), text: 'Таймлайн', members: [] });
    }
    if (t === 'presentation') return make('frame', presentationFrame('preview'));
    if (t === 'kanban') return make('frame', { ...kanbanSize(FIRST_STAGES.length), kb: FIRST_STAGES.map(s => ({ ...s })), text: 'Канбан', members: [] });
    if (t === 'form') return make('rect', { w: FORM_W, h: FORM_H, rad: FORM_RAD, form: true, fv: ['', ''], text: '' });
    if (t === 'embed' || t === 'mermaid') return make('rect', webDraft(t));
    if (t === 'opinion') return make('rect', newOpinion());
    if (t === 'todo') return make('rect', newTodo());
    if (t === 'poll') {
      const it = make('rect', { poll: true, pd: true, pq: '', po: ['', ''], text: '', w: POLL_W, rad: POLL_RAD });
      it.h = Math.round(pollLayout(it).h);
      it.y = Math.round(at.y - it.h / 2);
      return it;
    }
    if (t === 'header') {
      const it = make('rect', { hd: true, text: HEADER_NAME, desc: HEADER_DESC, icon: 'kanban', color: 'blue', sc: 'none', w: HEADER_W });
      it.h = headerHeight(it);
      it.y = Math.round(at.y - it.h / 2);
      return it;
    }
    if (t === 'code') return make('rect', { ...CODE_NEW, code: CODE_LANG, text: '', fs: CODE_FS, ff: 'mono', ta: 'left', va: 'top', rad: CODE_RAD });
    if (t === 'pad') return make('sticky', { pad: true, nt: true, text: '', w: DEFAULTS.sticky.w + PAD_IN * 2, h: DEFAULTS.sticky.h + PAD_TOP + PAD_IN });
    if (t === 'task') return freshTask(this.board, make('task'), at);
    if (t === 'calendar') return make('table', newCalendar());
    if (t === 'table') return make('table', freshTable());
    if (t === 'mind') {
      const it = make('mind', { text: MIND_TOPIC });
      Object.assign(it, mindSize(it));
      it.x = Math.round(at.x - it.w / 2);
      it.y = Math.round(at.y - it.h / 2);
      return it;
    }
    const it = isPoly(t) ? make('polygon', { shape: t, ...specialShapeSize(t) }) : make(t as ItemType);
    if ((isPoly(t) || t === 'rect' || t === 'ellipse') && shapeStyle().square) {
      it.w = it.h = Math.max(it.w, it.h);
      it.x = Math.round(at.x - it.w / 2);
      it.y = Math.round(at.y - it.h / 2);
    }
    if (t === 'rect') Object.assign(it, this.rectPlacementOrigin(at, zoom));
    return it;
  }
  hotLock?: string;
  revealedLock?: string;

  revealLock(id: string) {
    this.stopEditing();
    this.setSelection([]);
    this.revealedLock = labOn('lockIcon') ? id : undefined;
    this.lastTap = { id: '', t: 0 };
    this.requestRender();
  }
  /** The last Ctrl+V: where, and how many times there in a row (each a step further). */
  private pasted: { x: number; y: number; n: number } | null = null;
  private raf = 0;
  private sceneDirty = false;
  private inkCtx: CanvasRenderingContext2D | null = null;
  private inkProgress?: { pts: Point[]; count: number; x: number; y: number; z: number; d: number;
    color: string; width: number; theme: Theme };
  private ui: UIState;
  private uiListeners = new Set<() => void>();
  private lastCursorSent = 0;
  /** When the buttons of the mind map node picked now start to fade in (a moment after it's picked
   *  or let go), and what was picked then. */
  private plusKey = '';
  private plusFrom = 0;
  /** Shared: the mind map node the pointer is on (or on its buttons); its buttons fade in as a picked
   *  one's do, after the same wait (see hover.ts). */
  mindHover: string | null = null;
  /** Nodes added by a "+" before or after one that stays put (`from`, its buttons under the pointer): the last of
   *  them, to lay its parent's branches out evenly once `from` is picked no more («Ровная ветка после плюсов»). */
  mindSpread: { from: string; node: string } | null = null;
  /** The pointer on the picked item's handle (or a little round it). */
  hotHandle = false;
  hotSmartRotate?: string;
  /** The node whose buttons were last drawn and how far faded in; those going away as they fade out. */
  private plusShown: { id: string; fade: number } | null = null;
  private plusLeaving: { id: string; from: number; at: number } | null = null;
  private plusTimer = 0;
  /** What's in sight, worked out once for each change of the board (it's asked for on every move
   *  of the pointer and every frame drawn). */
  private sight: { version: number; lv: number; pt: number; hidden: Set<string>; layered: Set<string>; folded: Map<string, Map<Way, number>>; foldSources: Map<string, string>; shown: Item[]; feedback: Item[]; order: Map<string, number>; links: Link[] } | null = null;
  /** Steps undone along with the board's though they aren't on it (the panels put back as by
   *  default), each at the place in the board's history it was taken. */
  private outside: Array<{ undo: () => void; depth: number; along?: boolean }> = [];

  constructor(board: Board, opts: { presence?: Presence } = {}) {
    // (Links meet an instance by its contents.)
    setInstanceBox((it) => (this.gesture?.type === 'drag' && this.gesture.componentPreview?.get(it.id)) || instanceBounds(it, this.board.list()));
    this.board = board;
    // What's put in a document's text («Таблица в документе», src/labs) found on this board.
    setDocObjects((id) => this.board.get(id));
    this.presence = opts.presence;
    this.ui = this.snapshot();
    trackTableCopies(this);
    // The undo and redo buttons follow the history.
    const history = () => {
      const s = this.snapshot();
      if (s.canUndo !== this.ui.canUndo || s.canRedo !== this.ui.canRedo) this.emit();
    };
    for (const ev of ['stack-item-added', 'stack-item-popped', 'stack-cleared'] as const) board.undoManager.on(ev, history);
    // Tasks of before made the tasks of now, and every task as tall as its contents (see model/task.ts),
    // once the board's come in, as it's changed here, and once the fonts have. (Not as others change it:
    // a window measuring otherwise, say a tab left open with another font, and this one would set it back
    // and forth for good.)
    let renew = 0;
    const later = () => { clearTimeout(renew); renew = setTimeout(() => { renewTasks(board, this.editingId); this.renewMinds(); }, 300) as unknown as number; };
    const opened = Date.now();
    board.doc.on('afterTransaction', (tr: { local: boolean }) => { if (tr.local || Date.now() - opened < 3000) later(); });
    if (typeof document !== 'undefined') void document.fonts?.ready.then(later);
  }

  /** Mind map nodes as tall as before (15 above and below their text) made as tall as now (8): for good,
   *  the same on every screen that does it. */
  private renewMinds(): void {
    const old = this.board.list().filter((it) => it.type === 'mind' && it.id !== this.editingId && it.text && Math.abs(it.h - mindHeight(it, 15)) <= 1);
    if (old.length) this.board.forGood(() => old.forEach((it) => this.board.update(it.id, { h: mindHeight(it) })));
  }

  /* ---------- React bridge ---------- */

  getUI = (): UIState => this.ui;

  subscribeUI = (fn: () => void): (() => void) => {
    this.uiListeners.add(fn);
    return () => this.uiListeners.delete(fn);
  };

  private snapshot(): UIState {
    return { tool: this.tool, selection: [...this.selection], editingId: this.editingId, editingCell: this.editingCell, moving: this.moving, picking: this.picking, away: this.linking || this.nudged || (this.moving && this.gesture?.type === 'drag'), cam: { ...this.cam }, zoomLocked: this.zoomLocked, pens: this.pens,
      cells: this.cells, canUndo: this.board.undoManager.undoStack.length > 0 || this.outside.length > 0, canRedo: this.board.undoManager.redoStack.length > 0 };
  }

  /** What's picked is still being picked, or no longer (the panels wait for that: see App). */
  setPicking(picking: boolean): void {
    if (this.picking === picking) return;
    this.picking = picking;
    this.emit();
  }

  /** A line being led out of what's picked, or no longer (its panel away meanwhile). */
  setLinking(on: boolean): void {
    if (this.linking === on) return;
    this.linking = on;
    this.emit();
  }

  /** Keep a moved selection without its panel (see `nudged`). */
  setNudged(on: boolean): void {
    if (this.nudged === on) return;
    this.nudged = on;
    this.emit();
    this.requestRender();
  }

  /** Shared: items are being moved or resized by hand, or no longer. */
  setMoving(moving: boolean): void {
    if (this.moving === moving) return;
    this.moving = moving;
    this.emit();
  }

  /* "История" (src/labs): another board (a point in this one's history) on the canvas in this one's place, to
     look at: all that reads the board reads that, and what might change it changes only that. The camera,
     tool and selection are back as they were afterwards. */
  private own: { board: Board; cam: Camera; tool: Tool; selection: string[] } | null = null;
  get looking(): boolean { return !!this.own; }

  /** Shows this board in place of the real one, or (none) the real one again. */
  showBoard(other: Board | null): void {
    if (other && !this.own) {
      this.stopEditing();
      this.gesture = null;
      this.setPicking(false);
      this.own = { board: this.board, cam: this.cam, tool: this.tool, selection: [...this.selection] };
    }
    const was = this.own;
    if (!was) return;
    this.board = other ?? was.board;
    this.sight = null;
    if (other) {
      this.selection = new Set();
      this.setTool('hand');
    } else {
      this.own = null;
      this.cam = was.cam;
      this.camChanged();
      this.selection = new Set(was.selection.filter((id) => this.board.get(id) || this.board.getLink(id)));
      this.setTool(was.tool);
    }
    document.documentElement.toggleAttribute('data-looking', !!this.own);
    this.emit();
    this.requestRender();
  }

  /** Shared: tells the UI what's changed. */
  emit(): void {
    this.ui = this.snapshot();
    this.uiListeners.forEach((fn) => fn());
  }

  /* ---------- lifecycle ---------- */

  mount(canvas: HTMLCanvasElement, inkPreview?: HTMLCanvasElement): () => void {
    this.canvas = canvas;
    this.inkCtx = inkPreview?.getContext('2d') ?? null;
    this.ctx = canvas.getContext('2d');
    // (A task's parts lit under the pointer ease there and back, drawn again meanwhile.)
    setTaskRedraw(() => this.requestRender());
    setTabsRedraw(() => this.requestRender());
    this.theme = readTheme();
    const offs: Array<() => void> = [bindDrawingEditor(this)];
    const on = <K extends keyof HTMLElementEventMap>(el: HTMLElement | Window, ev: K, fn: (e: HTMLElementEventMap[K]) => void, opts?: AddEventListenerOptions) => {
      el.addEventListener(ev, fn as EventListener, opts);
      offs.push(() => el.removeEventListener(ev, fn as EventListener, opts));
    };
    const navigation = new TouchNavigation();
    // Only freehand tools need palm rejection. Two-finger navigation is shared.
    const stylusTools = new Set<Tool>(['pen', 'marker', 'smart', 'eraser']);
    const filterTouch = (e: PointerEvent) => e.pointerType === 'touch' && stylusTools.has(this.tool) && labOn('stylusOnly');
    const fingerPress = (id: number, p: { x: number; y: number }) => {
      const rect = canvas.getBoundingClientRect();
      return new PointerEvent('pointerdown', {
        clientX: rect.left + p.x, clientY: rect.top + p.y, pointerType: 'touch',
        pointerId: id, isPrimary: true, buttons: 1, bubbles: true, cancelable: true,
      });
    };
    // A tablet can jump from one location to another without a pointermove.
    const clearLinkHover = () => {
      if (!this.hotLink && !this.related) return;
      this.hotLink = null;
      this.related = null;
      this.requestRender();
    };
    let tapPress: PointerEvent | undefined;
    // Touches on toolbar buttons and menus still follow their normal route.
    on(window, 'pointerdown', (e) => {
      if (e.target === canvas && e.pointerType === 'touch') clearLinkHover();
      if (e === tapPress || e.target !== canvas || !filterTouch(e)) return;
      e.stopImmediatePropagation();
      if (this.byFinger && this.pointers.size && this.gesture) {
        press(this, e);
        return;
      }
      navigation.down(this, e);
    }, { capture: true, passive: false });
    on(canvas, 'pointerdown', (e) => {
      if (e === tapPress) return;
      if (e.pointerType === 'touch' && !this.pointers.size) {
        this.touch.use(e);
        this.touch.heldForSelection = false;
        navigation.down(this, e, () => press(this, e));
        return;
      }
      navigation.clear();
      press(this, e);
    });
    on(canvas, 'contextmenu', (e) => {
      if (filterTouch(e as PointerEvent) || navigation.paired) {
        e.preventDefault();
        e.stopPropagation();
      }
    });
    // Touch actions on link balls finish on pointerup. The new copy's toolbar
    // can then land under the finger and receive a second, synthetic click.
    let suppressTabClick = false;
    on(canvas, 'touchend', (e) => {
      if (suppressTabClick && e.cancelable) e.preventDefault();
      suppressTabClick = false;
    }, { passive: false });
    // Chrome reports the system click count on mousedown, after pointerdown (whose detail is 0).
    // Keep the first press timestamp even when the OS allows a slower double click than our timer.
    on(canvas, 'mousedown', (e) => {
      // A touch tap may send a compatibility mousedown after pointerup has
      // already opened the editor. Its default focus change dismisses the IME.
      if (e.button === 0 && this.byFinger && this.editingId) e.preventDefault();
      const g = this.gesture;
      if (e.button === 0 && e.detail === 2 && g?.type === 'drag') {
        if (g.parentPress && this.lastTap.pointer === 'mouse') g.dbl = true;
        if (g.pageMargin && g.pageDouble !== undefined) g.dbl = true;
      }
    });
    on(canvas, 'pointermove', (e) => {
      if (navigation.tracks(e.pointerId)) {
        const start = navigation.move(this, e);
        if (start && dragByFinger(this, e, start)) navigation.clear();
        if (!this.pointers.has(e.pointerId)) return;
      } else if (filterTouch(e) && !this.pointers.has(e.pointerId)) return;
      this.onPointerMove(e);
    });
    on(canvas, 'pointerleave', (e) => {
      if (filterTouch(e)) return;
      this.pointerAt = null;
      if (this.placementTool() || this.hotFeedback || this.hotShapeLine || this.hotShapeGrip || this.tabAims) this.requestRender();
      this.hotFeedback = undefined;
      this.hotShapeLine = undefined;
      this.hotShapeGrip = undefined;
      this.tabAims = null;
    });
    const release = (e: PointerEvent) => {
      if (e.type === 'pointerup') navigation.commitSingle(e);
      if (navigation.tracks(e.pointerId)) {
        const tap = navigation.release(this, e);
        if (!tap) return;
        const { x, y } = tap.point, rect = canvas.getBoundingClientRect();
        const coords = { clientX: rect.left + x, clientY: rect.top + y, bubbles: true, cancelable: true };
        const down = fingerPress(e.pointerId, tap.point);
        tapPress = down;
        try { canvas.dispatchEvent(tapPress); } finally { tapPress = undefined; }
        this.touch.heldForSelection = false;
        if (tap.menu) {
          finishSmartLine(this);
          canvas.dispatchEvent(new MouseEvent('contextmenu', { ...coords, button: 2 }));
        } else selectByFinger(this, this.toWorld(x, y));
        return;
      }
      if (e.pointerType === 'touch' && e.type === 'pointerup') suppressTabClick = this.gesture?.type === 'tab';
      this.onPointerUp(e);
    };
    on(canvas, 'pointerup', release);
    on(canvas, 'pointercancel', release);
    on(canvas, 'lostpointercapture', (e) => navigation.up(e.pointerId));
    on(canvas, 'pointerleave', (e) => {
      clearLinkHover();
      if (filterTouch(e)) return;
      this.presence?.setCursor(null);
      if (this.hotSmartRotate) { this.hotSmartRotate = undefined; this.requestRender(); }
      if (this.hotLock) { this.hotLock = undefined; this.requestRender(); }
      this.releasedOpinion = null;
      if (this.hotPlus?.startsWith('todo:')) { this.hotPlus = null; this.emit(); this.requestRender(); }
      restOn(this, null);
      if (this.hotDot || this.hotLine || this.linkDots || this.hotHandle) { this.hotDot = null; this.hotLine = null; this.linkDots = null; this.hotHandle = false; this.requestRender(); }
    });
    on(canvas, 'wheel', (e) => this.wheel(e), { passive: false });
    // Over the fields laid on the board (a form's, a poll's, text typed in): a pinch zooms the board, not
    // the whole page (which threw them off their places); a form's or a poll's, a scroll moves it too.
    // (What scrolls itself, a document typed in, keeps its scroll.)
    on(window, 'wheel', (e) => {
      const t = e.target as Element | null;
      if (t === canvas || !t?.closest?.('.form-field, .text-edit, .rich-edit')) return;
      if (e.ctrlKey || t.closest('.form-field')) this.wheel(e);
      if (e.ctrlKey) e.preventDefault();
    }, { passive: false });
    offs.push(bindTrackpadPinch(this, canvas, this.trackpad, () => navigation.paired || this.pointers.size >= 2 || this.gesture?.type === 'pinch'));
    const flushLine = () => finishSmartLine(this);
    window.addEventListener('pagehide', flushLine);
    offs.push(() => window.removeEventListener('pagehide', flushLine));
    const updateModifiers = (e: KeyboardEvent) => {
      this.setCmd(e.metaKey || e.ctrlKey);
      const g = this.gesture;
      if (g?.type === 'lineCorner' && g.together !== this.cmdHeld) {
        moveLineCorner(this, g, g.last ?? g.start, this.cmdHeld);
        this.requestRender();
      }
      if (g?.type === 'pathNode' && g.original?.shapeLine === 'arrow' && this.tool === 'select'
          && this.pointerAt && !e.repeat && ['Meta', 'Control', 'Shift'].includes(e.key)) {
        moveNode(this, g, this.toWorld(this.pointerAt.x, this.pointerAt.y), e);
        this.requestRender();
      }
      if ((g?.type === 'link' || (g?.type === 'relink' && g.going)) && !!g.box !== e.altKey) {
        updateLineTarget(this, g, this.cmdHeld, undefined, e.altKey);
        this.requestRender();
      } else if (!g && this.tool === 'link' && this.pointerAt && e.key === 'Alt') {
        updateCursor(this, this.toWorld(this.pointerAt.x, this.pointerAt.y), e.altKey);
      }
      if (g?.type === 'draw' && !g.smart && this.pointerAt && !!g.line !== e.shiftKey) {
        g.line = e.shiftKey ? inkLine(g.pts[0], this.toWorld(this.pointerAt.x, this.pointerAt.y)) : undefined;
        this.requestInkRender();
      }
      if (this.gesture?.type === 'lasso' && this.gesture.addOnly !== e.shiftKey) {
        this.gesture.addOnly = e.shiftKey;
        this.requestRender();
      }
    };
    on(window, 'keydown', (e) => { if (!this.gesture) finishSmartLine(this); updateModifiers(e); onKeyDown(this, e); });
    on(window, 'keydown', e => {
      this.plainPaste = (e.metaKey || e.ctrlKey) && e.shiftKey && e.code === 'KeyV';
    }, { capture: true });
    // Browser menu and embedded views can provide a copy event without Clipboard API access.
    on(window, 'copy', e => {
      const target = e.target as HTMLElement | null;
      if (!this.cells.length || this.looking || e.defaultPrevented || !e.clipboardData ||
          target?.isContentEditable || target?.closest?.('input, textarea, select') || window.getSelection()?.isCollapsed === false) return;
      const data = this.cellCopyData();
      if (!data) return;
      e.preventDefault();
      e.clipboardData.setData('text/plain', CLIP_MARK + data);
      this.rememberCopy(data);
    });
    on(window, 'paste', e => { onPaste(this, e); this.plainPaste = false; });
    on(window, 'keyup', () => { this.plainPaste = false; }, { capture: true });
    on(window, 'keyup', (e) => { updateModifiers(e); if (e.code === 'Space') this.setSpace(false); if (e.code === 'KeyZ') holdZoomBox(false); });
    on(window, 'blur', () => { this.plainPaste = false; this.setCmd(false); this.setSpace(false); holdZoomBox(false); });
    on(window, 'fullscreenchange', () => {
      this.syncFullscreenOrigin();
      // On macOS the outer window can finish moving without another resize.
      const anchor = this.fullscreenAnchor;
      if (anchor && !anchor.exiting) window.setTimeout(() => {
        if (this.fullscreenAnchor === anchor && !anchor.exiting) this.syncFullscreenOrigin();
      }, 850);
    });
    on(window, 'resize', () => {
      this.syncFullscreenOrigin();
      this.resize();
    });
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const onTheme = () => { this.theme = readTheme(); this.requestRender(); };
    mq.addEventListener('change', onTheme);
    offs.push(() => mq.removeEventListener('change', onTheme));
    const themeObs = new MutationObserver(onTheme);
    themeObs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    offs.push(() => themeObs.disconnect());
    offs.push(this.board.subscribe(() => this.onBoardChange()));
    // «Канбан»: after a change made here (a task opened, typed in, something deleted), its cards in
    // place again; not while something's dragged (that's done once it's let go), nor for others' changes
    // (they lay theirs out, the same).
    const doc = this.board.doc, tidy = (tr: { origin: unknown }) => {
      // (An undo here too: a kanban stretched back, its cards with it.)
      if ((tr.origin === LOCAL || tr.origin === this.board.undoManager) && !this.gesture && labOn('kanban')) queueMicrotask(() => tidyKanbans(this.board));
      // A header tied to a kanban or timeline (src/labs/header.ts) over its corner, as it's moved too.
      if (tr.origin === LOCAL || tr.origin === this.board.undoManager) queueMicrotask(() => tidyTies(this.board));
      // A table put in a document's text where its room there is («Таблица в документе», src/labs), not while something's dragged.
      if ((tr.origin === LOCAL || tr.origin === this.board.undoManager) && !this.gesture) queueMicrotask(() => tidyDocObjects(this.board));
    };
    doc.on('afterTransaction', tidy);
    offs.push(() => doc.off('afterTransaction', tidy));
    offs.push(onEmojiLoad(() => this.requestRender()));
    offs.push(subscribeLocale(() => this.requestRender()));
    // (Tasks as tall as their titles then come out, «Заголовок задачи в три строки».)
    // (What's in sight worked out anew, «Кучки» turned on or off.)
    offs.push(subscribeLabs(() => { this.sight = null; this.refitTasks(); this.requestRender(); }));
    offs.push(onPictureLoad(() => this.requestRender()));
    const presence = this.presence;
    if (presence) {
      let peers = presence.peers();
      offs.push(presence.subscribe(() => {
        const next = presence.peers();
        // Don't redraw the board for our own pen's cursor broadcast.
        if (next === peers && this.gesture?.type === 'draw') return;
        peers = next;
        this.requestRender();
      }));
    }
    // (A document's sheets laid out again too, «Документ», src/labs.)
    document.fonts?.ready.then(() => { clearTextCache(); clearDocLines(); this.sight = null; this.requestRender(); });
    // Fonts picked for text load when first drawn.
    const onFonts = () => { clearTextCache(); clearDocLines(); this.sight = null; this.requestRender(); };
    document.fonts?.addEventListener('loadingdone', onFonts);
    offs.push(() => document.fonts?.removeEventListener('loadingdone', onFonts));
    this.resize();
    this.onBoardChange();
    return () => {
      finishSmartLine(this);
      offs.forEach((off) => off());
      cancelAnimationFrame(this.raf);
      this.raf = 0;
      if (this.gesture?.type === 'draw' && this.gesture.native) releaseNativePen(this.gesture.native);
      this.inkCtx = null;
      this.inkProgress = undefined;
      this.ctx = null;
      this.fullscreenAnchor = null;
      this.touch.cancelHold();
      navigation.clear();
      this.canvas = null;
    };
  }

  private viewportOrigin(): Point {
    // A borderless window can report the new screen-sized content while its
    // outer bounds still describe the old window. Account for a camera cutout.
    const { width, height, availHeight, availLeft = 0, availTop = 0 } =
      window.screen as Screen & { availLeft?: number; availTop?: number };
    if (document.fullscreenElement && window.innerWidth === width &&
        window.innerHeight >= availHeight && window.innerHeight <= height &&
        (window.outerWidth !== width || window.outerHeight !== window.innerHeight)) {
      const inset = height - availHeight;
      const top = availTop >= 0 && availTop <= inset ? 0 : availTop - inset;
      return { x: availLeft, y: window.innerHeight === height ? top : availTop };
    }
    return { x: window.screenX, y: window.screenY + Math.max(0, window.outerHeight - window.innerHeight) };
  }

  async enterFullscreen(event: MouseEvent): Promise<void> {
    // A real click gives the content origin including the browser's toolbar and borders.
    const normal = event.detail && (event.screenX || event.screenY)
      ? { x: event.screenX - event.clientX, y: event.screenY - event.clientY } : this.viewportOrigin();
    this.fullscreenAnchor = { normal, current: null, width: window.innerWidth, height: window.innerHeight, exiting: false };
    try {
      await document.documentElement.requestFullscreen();
    } catch {
      this.fullscreenAnchor = null;
    }
  }

  private syncFullscreenOrigin(): void {
    const anchor = this.fullscreenAnchor;
    if (!anchor) return;
    const full = document.fullscreenElement === document.documentElement;
    if (!full && !anchor.current) return;
    // Toolbar and window bounds can change in separate steps. Compensate only
    // for the movement since the last step, preserving any pan or zoom on exit.
    const from = anchor.current ?? anchor.normal;
    const restored = !full && window.innerWidth === anchor.width && window.innerHeight === anchor.height;
    const to = restored ? anchor.normal : this.viewportOrigin();
    anchor.current = to;
    if (restored) this.fullscreenAnchor = null;
    else if (!full && !anchor.exiting) {
      // A different display or a changed toolbar can prevent an exact size match.
      anchor.exiting = true;
      window.setTimeout(() => {
        if (this.fullscreenAnchor === anchor) this.fullscreenAnchor = null;
      }, 500);
    }
    this.shiftViewport(from.x - to.x, from.y - to.y);
  }

  shiftViewport(dx: number, dy: number): void {
    if (!dx && !dy) return;
    this.cam = { ...this.cam, x: this.cam.x + dx, y: this.cam.y + dy };
    this.emit();
    this.requestRender();
  }

  private resize(): void {
    if (!this.canvas) return;
    this.dpr = window.devicePixelRatio || 1;
    this.width = this.canvas.clientWidth;
    this.height = this.canvas.clientHeight;
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.fitOnOpen();
    this.requestRender();
  }

  private fitOnOpen(): void {
    if (!this.needsFit || !this.width || !this.height || !this.board.list().length) return;
    this.needsFit = false;
    this.fit();
  }

  private onBoardChange(): void {
    if (this.pickForLink && !this.board.getLink(this.pickForLink)) this.pickForLink = null;
    if (this.lineDraft && !this.board.get(this.lineDraft.id)) {
      this.lineDraft = null;
      this.board.endGesture();
    }
    // Drop selection of things someone else deleted.
    let changed = false;
    let visibleLinks: Set<string> | undefined;
    for (const id of this.selection) {
      if (this.board.get(id)) continue;
      const link = this.board.getLink(id);
      if (link?.mind) visibleLinks ??= new Set(this.shownLinks().map(l => l.id));
      if (!link || (link.mind && (isLocked(this.board.get(link.mind)) || !visibleLinks?.has(id)))) {
        this.selection.delete(id);
        changed = true;
      }
    }
    if (this.docDrawingId && !this.board.get(this.docDrawingId)?.inDoc) { this.docDrawingId = undefined; changed = true; }
    if (this.editingId && !this.board.get(this.editingId)) { this.editingId = null; changed = true; }
    if (changed) { this.presence?.setSelection([...this.selection]); this.emit(); }
    this.fitOnOpen();
    // Opened (or first come from the server): its tasks as tall as their titles come out here.
    if (!this.tasksFitted && this.board.list().length) { this.tasksFitted = true; queueMicrotask(() => this.refitTasks()); }
    // Instances follow their components, whoever changed them (see model/components.ts).
    if (!this.syncing && hasComponents(this.board.list())) {
      this.syncing = true;
      queueMicrotask(() => {
        // Keep the flag set during our own writes. Otherwise each change queues
        // another microtask, starving paint, input and IndexedDB on a cycle.
        try {
          this.syncNow();
        } finally {
          this.syncing = false;
        }
      });
    }
    this.requestRender();
  }

  private syncing = false;

  /** Brings the instances in step with their components now (otherwise it's done just after a change). */
  syncNow(): void {
    // Keep an empty label large enough to click and fill in again.
    const passes = planInstanceSync(this.board.itemsForSync(), this.board.linkList(), fitHeight, labOn('textPush'),
      it => it.text ? textContentSize(it) : naturalTextSize(it));
    if (passes.length) this.board.sync(passes);
  }

  /** The component being changed (out, not put away): the one picked or holding what's picked, else one
   *  brought out in an instance's place, else any out. */
  componentInEdit(): Item | undefined {
    const out = this.board.list().filter((c) => c.comp && !c.stowed);
    if (!out.length) return undefined;
    return this.pickedComponent(out) ?? out.find((c) => c.standsIn) ?? out[out.length - 1];
  }

  /** Of these components, the one picked or holding what's picked. */
  private pickedComponent(out: Item[]): Item | undefined {
    if (!this.selection.size) return undefined;
    // When both levels are open, the inner editor owns its contents and tick.
    const direct = out.find(c => this.selection.has(c.id));
    if (direct) return direct;
    const picked = [...this.selection];
    let match: { component: Item; held: Map<string, Point> } | undefined;
    for (const c of out) {
      if (match && !match.held.has(c.id)) continue;
      const held = this.carried([c]);
      if (picked.some(id => held.has(id))) match = { component: c, held };
    }
    return match?.component;
  }

  /** A click off the component being changed here: done with it, as by its tick; what the click picked stays picked. */
  private finishComponentHere(id: string): void {
    // Selecting a sibling may already have moved focus to the parent.
    const c = this.board.get(id);
    if (this.compHere === id) this.compHere = null;
    if (!c?.comp || c.stowed) return;
    const held = this.carried([c]), keep = [...this.selection].filter((id) => !held.has(id));
    if (this.editingId) this.stopEditing();
    this.addInstance(c.id);
    this.setSelection(keep);
  }

  /** Escape is local: never finish a component simply because another editor has it open. */
  finishComponent(scope: 'local' | 'any' = 'any'): boolean {
    const c = scope === 'local' ? this.compHere && this.board.get(this.compHere) : this.componentInEdit();
    if (!c || !c.comp || c.stowed) return false;
    if (this.editingId) this.stopEditing();
    this.addInstance(c.id);
    return true;
  }

  /** A component's arrow ("Объекты", src/labs): asked for a name, then made one of the board's own
   *  objects and turned into an instance where it stands. */
  askObject(id: string): void {
    const comp = this.board.get(id);
    if (!comp?.comp) return;
    if (this.editingId) this.stopEditing();
    window.dispatchEvent(new CustomEvent('planx:confirm', { detail: {
      text: 'Добавить в «Мои объекты»? Он будет в меню «Объекты» на любой доске в этом браузере.', action: 'Добавить', input: this.board.get(id)?.text ?? '', placeholder: 'Название объекта',
      ok: (name?: string) => this.makeObject(id, name?.trim() || 'Объект'),
    } }));
  }

  /** Makes a component one of the board's own objects under `name` ("Объекты документа"), kept in this
   *  browser's "Мои объекты" too, and (being changed) an instance of it where it stands; put away already,
   *  its instances stay as they are. */
  makeObject(id: string, name: string): void {
    const away = !!this.board.get(id)?.stowed;
    this.board.beginGesture();
    this.board.update(id, { text: name, obj: true });
    this.keepObject(id);
    if (!away) this.addInstance(id);
    this.board.endGesture();
  }

  /** The board's own objects ("Объекты документа"): its components made so, here or by others. */
  objects(): Item[] {
    return this.board.list().filter((i) => i.comp && i.obj && !i.cardTemplate);
  }

  /** A component kept in this browser's "Мои объекты" (a snapshot of it, with all it holds); said so
   *  when the browser won't hold it. */
  keepObject(id: string): void {
    const comp = this.board.get(id);
    if (!comp?.comp) return;
    const lib = keepMyObject(comp.text || 'Объект', this.snapshotOf(comp));
    if (lib) this.board.update(id, { lib });
    else window.dispatchEvent(new CustomEvent('planx:toast', { detail: { text: 'Не поместилось в «Мои объекты»: в браузере нет места' } }));
  }

  /** A component (first) with all it holds, and the components of instances in it (and theirs), with
   *  the links among them, as copied. */
  private snapshotOf(comp: Item): string {
    const all = this.board.list(), byId = new Map(all.map((i) => [i.id, i])), got = new Map<string, Item>();
    const todo = [comp];
    while (todo.length) {
      const c = todo.pop()!;
      for (const i of [c, ...contents(c, byId, all)]) {
        if (got.has(i.id)) continue;
        got.set(i.id, i);
        const of = i.inst ? byId.get(i.inst) : undefined;
        if (of && !got.has(of.id)) todo.push(of);
      }
    }
    const items = this.withCopies([...got.values()]), ids = new Set(items.map((i) => i.id));
    return JSON.stringify({ items, links: this.board.linkList().filter((l) => ids.has(l.from) && ids.has(l.to)) });
  }

  /** One of "Мои объекты" put on the board, as one of the board's own: an instance of its component
   *  here if the board has it already, or else a copy of the component (put away, with all it holds)
   *  and an instance of that; its middle at screen point `at` (the screen's middle if not given). */
  placeMyObject(lib: string, at?: Point): void {
    const here = this.board.list().find((i) => i.comp && i.lib === lib);
    if (here) { this.addObject(here.id, at); return; }
    const kept = myObjects().find((o) => o.id === lib);
    let data: { items: Item[]; links?: Link[] };
    try { data = JSON.parse(kept?.data ?? ''); } catch { return; }
    const main = data.items?.[0];
    if (!kept || !main?.comp) return;
    // The component where its instance will stand, put away there.
    const sp = at ?? { x: this.width / 2, y: this.height / 2 }, c = this.toWorld(sp.x, sp.y);
    const dx = Math.round(c.x - main.x - main.w / 2), dy = Math.round(c.y - main.y - main.h / 2);
    const src = data.items.map((i) => ({ ...i, x: i.x + dx, y: i.y + dy }));
    const links = (data.links ?? []).map((l) => (l.via ? { ...l, via: l.via.map((p) => ({ x: p.x + dx, y: p.y + dy })) } : l));
    this.board.beginGesture();
    const { map } = this.insertCopies(src, links, 0, true);
    for (const i of src) if (i.comp) this.board.update(map.get(i.id)!, { stowed: true, standsIn: undefined, first: undefined, ...(i.id === main.id && { lib, obj: true, text: kept.name }) });
    this.addObject(map.get(main.id)!, at);
    this.board.endGesture();
  }

  /** An instance of one of the board's own objects, its middle at screen point `at` (the screen's middle
   *  if not given), picked. */
  addObject(id: string, at?: Point): void {
    const comp = this.board.get(id);
    if (!comp?.comp) return;
    const sp = at ?? { x: this.width / 2, y: this.height / 2 }, c = this.toWorld(sp.x, sp.y);
    const w = comp.fold?.w ?? comp.w, h = comp.fold?.h ?? comp.h;
    const it = this.newItem('frame', Math.round(c.x - w / 2), Math.round(c.y - h / 2), { w, h, inst: id, text: comp.text, members: [], born: Date.now() });
    this.board.add(it);
    fitNewItem(this, it);
    this.setTool('select');
    this.setSelection([it.id]);
  }

  /** A timeline's step (1, 2, 4 or 6 times a day's usual width), the card staying as wide: what's on it
   *  keeps its day, moved along with it (one undo step). */
  setTimelineStep(id: string, k: number): void {
    const tl = this.board.get(id);
    if (!tl?.tl) return;
    this.scaleTimeline(tl, (tl.members ?? []).map((m) => this.board.get(m)).filter((i): i is Item => !!i), k, false);
  }

  addPresentation(c: Point): void {
    if (!labOn('presentation') || this.looking) return;
    const draft = presentationFrame(uid());
    const it = this.newItem('frame', c.x - draft.w / 2, c.y - draft.h / 2, draft);
    // An empty first slide must not take existing objects underneath it.
    this.board.add(it);
    this.setTool('select');
    this.setSelection([it.id]);
  }

  /** A timeline (`tl`, as it was) at step `k`, what was on it (`held`, as it was) along: each keeping its
   *  day; with `wide`, as many days as it had, the card as much wider («Масштаб таймлайна», Cmd and its right
   *  side), else the card as wide (fewer days, or more). */
  scaleTimeline(tl: Item, held: Item[], k: number, wide: boolean): void {
    const from = tl.x + TL_PAD, r = k / (tl.ts ?? 1), was = dayOf(tl), now = DAY * k;
    // «Длительности на таймлайне» (src/labs): a task, folded frame or rectangle lasts its days, from the
    // half day it starts on to the one it ends on (a task opened, as wide as it closes to).
    const halves = (v: number) => Math.round((v / was) * 2) / 2;
    this.board.transact(() => {
      this.board.update(tl.id, { ts: k === 1 ? undefined : k, ...(wide && { w: TL_PAD * 2 + (tl.w - TL_PAD * 2) * r }) });
      for (const it of held) {
        if (labOn('tlDurations') && lastsOnTimeline(it)) {
          const days = Math.max(0.5, halves(it.type === 'task' && it.tv ? it.cw ?? it.w : it.w)), w = days * now;
          this.board.update(it.id, { x: from + halves(it.x - from) * now, ...(it.type === 'task' && it.tv ? { cw: w } : { w }) });
        } else this.board.update(it.id, { x: Math.round(from + (it.x - from) * r) });
      }
    });
  }

  /** A timeline ("Объекты", src/labs): this month and the next, its middle at `c`; what lies on it is
   *  taken in, as a new frame takes it. */
  addTimeline(c: Point): void {
    const now = new Date(), start = new Date(now.getFullYear(), now.getMonth(), 1), size = timelineSize(start);
    const it = this.newItem('frame', Math.round(c.x - size.w / 2), Math.round(c.y - size.h / 2), { ...size, tl: dayKey(start), text: 'Таймлайн', members: [] });
    this.board.beginGesture();
    this.addItem(it);
    // A header over it («Титул в объектах», src/labs).
    if (labOn('headerObject')) this.addHeader(c, { item: it, title: 'Таймлайн', icon: 'timeline', color: 'green' });
    this.board.endGesture();
    this.setTool('select');
    this.setSelection([it.id]);
  }

  /** «Форма» (src/labs/formObject.ts), centred on `c`, picked (its fields over it). */
  addForm(c: Point): void {
    const it = this.newItem('rect', Math.round(c.x - FORM_W / 2), Math.round(c.y - FORM_H / 2), { w: FORM_W, h: FORM_H, rad: FORM_RAD, form: true, fv: ['', ''], text: '' });
    this.addItem(it);
    this.setTool('select');
    this.setSelection([it.id]);
  }

  addOpinion(c: Point): void {
    const data = newOpinion();
    this.addItem(this.newItem('rect', Math.round(c.x - data.w / 2), Math.round(c.y - data.h / 2), data));
    this.setTool('select');
    this.setSelection([]);
  }

  addTodo(c: Point): void {
    this.addItem(this.newItem('rect', c.x - TODO_SIZE.w / 2, c.y - TODO_SIZE.h / 2, newTodo()));
    this.setTool('select');
    this.setSelection([]);
  }

  /** «Голосование» (src/labs/poll.ts), centred on `c`, being set up by whoever put it there, picked. */
  addPoll(c: Point): void {
    const draft = { poll: true, pd: true, pq: '', po: ['', ''], pa: myId(), text: '', rad: POLL_RAD };
    const h = Math.round(pollLayout({ ...draft, x: 0, y: 0, w: POLL_W, h: 0 } as Item).h);
    const it = this.newItem('rect', Math.round(c.x - POLL_W / 2), Math.round(c.y - h / 2), { ...draft, w: POLL_W, h });
    this.addItem(it);
    this.setTool('select');
    this.setSelection([it.id]);
  }

  addCalendar(c: Point): void {
    const data = newCalendar();
    const it = this.newItem('table', c.x - data.w / 2, c.y - data.h / 2, data);
    this.board.beginGesture();
    this.addItem(it);
    this.addHeader(c, { item: it, title: MONTH_NAMES[readMonth(data.calendar).month], icon: DOC_NAME_ICON, color: 'ink' });
    for (const { x, y, w, h, color, fs, text, va } of calendarStickers(it)) {
      this.addItem(this.newItem('sticky', x, y, { w, h, color, fs, text, va, calendarOwner: it.id }));
    }
    this.board.endGesture();
    this.setTool('select');
    this.setSelection([it.id]);
  }

  /** «Канбан» (src/labs/kanban.ts), centred on `c`, with its first stages, picked; a header over it
   *  («Титул в объектах»). */
  addKanban(c: Point): void {
    const size = kanbanSize(FIRST_STAGES.length);
    const it = this.newItem('frame', Math.round(c.x - size.w / 2), Math.round(c.y - size.h / 2), { ...size, kb: FIRST_STAGES.map((s) => ({ ...s })), text: 'Канбан', members: [] });
    this.board.beginGesture();
    this.addItem(it);
    if (labOn('headerObject')) this.addHeader(c, { item: it, title: 'Канбан', icon: 'kanban', color: 'blue' });
    this.board.endGesture();
    this.setTool('select');
    this.setSelection([it.id]);
  }

  /** Tasks as tall as they come out (see refitTasks), the kanbans they're in laid out again. */
  private tasksFitted = false;
  private refitTasks(): void {
    if (refitTasks(this.board) && labOn('kanban')) tidyKanbans(this.board);
    // (Headers tied to kanbans and timelines as they're drawn now, «Титул в объектах», src/labs.)
    tidyTies(this.board);
  }

  /** «Канбан» (src/labs): a new task where its «Создать задачу» is, under the first stage's cards, typed in;
   *  on a timeline too («Создать задачу на таймлайне»). */
  addKanbanTask(f: Item, column?: number): void {
    const b = newCardBox(f, (id) => this.board.get(id), column);
    if (!b) return;
    // (In a kanban, with no ring: «Чекбокс у задачи», src/labs.)
    const it = this.newItem('task', b.x, b.y, { w: b.w, h: b.h, ...(f.kb && { nck: true }) });
    if (f.tl) {
      // On a timeline two, joined: the second from the first's middle, two thirds of a task lower, named; the
      // line out of the first's bottom into its left side.
      const next = this.newItem('task', b.x + b.w / 2, b.y + b.h + Math.round(b.h * 2 / 3), { w: b.w, h: b.h, text: 'Вторая задача' });
      next.z = it.z + 1;
      this.board.transact(() => {
        this.board.add(it);
        this.board.add(next);
        this.board.addLink({ id: uid(), from: it.id, to: next.id, fromSide: 'bottom', fromAt: 0.25, toSide: 'left', style: 'elbow' });
      });
      this.settle([it.id, next.id]);
    } else if (column !== undefined) {
      this.board.transact(() => {
        this.board.add(it);
        this.board.update(f.id, { members: [...(f.members ?? []), it.id] });
      });
      tidyKanbans(this.board);
    } else this.addItem(it);
    this.setTool('select');
    this.setSelection([it.id]);
    this.startEditing(it.id);
  }

  /** A new task put in a kanban: with no ring («Чекбокс у задачи», src/labs). */
  ringless(it: Item): void {
    if (it.type === 'task' && kanbanOf(this.board.list(), it.id)) this.board.update(it.id, { nck: true });
  }

  /** «Титул в объектах» (src/labs/header.ts), centred on `c`, picked; or, `over` given, over its
   *  left, its title and icon theirs (as Женя's over a timeline or kanban), what's picked left as it is. */
  addHeader(c: Point, over?: { item: Item; title: string; icon: string; color: string }): Item {
    // (Over one, tied to it, with no description.)
    const look = { hd: true, text: over?.title ?? HEADER_NAME, ...(over ? { tie: over.item.id } : { desc: HEADER_DESC }), icon: over?.icon ?? 'kanban', color: over?.color ?? 'blue', sc: 'none' };
    const h = headerHeight({ id: '', type: 'rect', x: 0, y: 0, w: HEADER_W, h: 0, z: 0, ...look });
    const at = over ? tiedAt({ ...look, h } as Item, over.item) : null, x = at ? at.x : Math.round(c.x - HEADER_W / 2), y = at ? at.y : Math.round(c.y - h / 2);
    const it = this.newItem('rect', x, y, { ...look, w: HEADER_W, h });
    this.addItem(it);
    if (!over) {
      this.setTool('select');
      this.setSelection([it.id]);
    }
    return it;
  }

  /** Edit the title above the item, creating a linked, iconless header on first use. */
  editItemTitle(id: string, initialTitle: string): void {
    const item = this.board.get(id);
    if (!item) return;
    const existing = this.board.list().find((h) => h.hd && h.tie === id);
    const title = existing ?? this.addHeader(item, { item, title: initialTitle, icon: DOC_NAME_ICON, color: 'ink' });
    this.startEditing(title.id, null, 'all');
  }

  requestRender(): void {
    this.sceneDirty = true;
    this.requestInkRender();
  }

  // One frame for both layers: a board change always wins over an ink-only update.
  // On pen-up the saved stroke appears in the same frame that removes the preview.
  requestInkRender(immediate = false): void {
    if (this.raf || !this.ctx) return;
    // Paint the latest stylus samples in this input callback. A pending board
    // redraw still owns both layers, especially when committing a stroke.
    if (immediate && this.inkCtx && !this.sceneDirty) {
      this.renderInkPreview();
      return;
    }
    this.raf = requestAnimationFrame(() => {
      this.raf = 0;
      // A document highlight belongs below the letters even while the pen is down.
      if (this.sceneDirty || !this.inkCtx || (this.gesture?.type === 'draw' && this.gesture.highlightDoc)) {
        this.sceneDirty = false;
        this.render();
      }
      this.renderInkPreview();
    });
  }

  private renderInkPreview(): void {
    const ctx = this.inkCtx, g = this.gesture;
    if (!ctx || !this.canvas || !this.theme) return;
    const layer = ctx.canvas;
    if (g?.type !== 'draw' || g.highlightDoc || g.native) {
      this.inkProgress = undefined;
      if (layer.width && !layer.hidden) {
        if (offlineApp) {
          ctx.resetTransform();
          ctx.clearRect(0, 0, layer.width, layer.height);
        }
        layer.hidden = true;
      }
      // Reuse the buffer between strokes, but release it when leaving the drawing tools.
      if (layer.width && this.tool !== 'pen' && this.tool !== 'marker' && this.tool !== 'smart') layer.width = 0;
      return;
    }
    if (layer.width !== this.canvas.width || layer.height !== this.canvas.height) this.inkProgress = undefined;
    if (layer.width !== this.canvas.width) layer.width = this.canvas.width;
    if (layer.height !== this.canvas.height) layer.height = this.canvas.height;
    if (layer.hidden) layer.hidden = false;
    const { x, y, z } = this.cam, d = this.dpr;
    const style = this.drawStyle(g.tool, g.smart);
    const pts = g.line ?? g.pts, prev = this.inkProgress;
    // An opaque raw pen only appends straight segments. Curves and translucent strokes
    // must be repainted as one path to avoid seams or a darker overlap.
    const append = offlineApp && style.rawInk && !style.hl && !g.line && (style.op ?? 1) === 1;
    const resume = append && prev && prev.pts === pts && prev.count <= pts.length &&
      prev.x === x && prev.y === y && prev.z === z && prev.d === d &&
      prev.width === style.width && prev.color === style.color && prev.theme === this.theme;
    if (resume && prev.count === pts.length) return;
    if (!resume) {
      ctx.resetTransform();
      ctx.clearRect(0, 0, layer.width, layer.height);
    }
    ctx.setTransform(d * z, 0, 0, d * z, d * x, d * y);
    strokeInk(ctx, { pts: resume ? pts.slice(prev.count - 1) : pts, ...style }, this.theme);
    this.inkProgress = append ? { pts, count: pts.length, x, y, z, d, width: style.width, color: style.color, theme: this.theme } : undefined;
  }

  private render(): void {
    if (!this.ctx || !this.theme) return;
    refitMind(this);
    const g = this.gesture;
    let marquee = g?.type === 'marquee' ? g.rect : g?.type === 'place' && g.to ? normRect(g.at, g.to) : null;
    if (g?.type === 'marquee' && g.rect && g.transitionStart !== undefined) {
      const preview = selectionPreview(g.start, g.rect, g.transitionStart, this.cam.z);
      if (preview) { marquee = preview; this.requestRender(); }
      else g.transitionStart = undefined;
    }
    // «Канбан»: where a card being dragged over one would go in.
    // («Таблица в документе», src/labs: a table, formula or text dragged half over a sheet or more, see-through, a blue line where it'd go in.)
    // (Not a table taken with its whole document, see press.ts: it goes nowhere in it.)
    const dragged = g?.type === 'drag' && g.moved && !g.whole && labOn('docTable') ? this.board.get(g.id) : undefined;
    const docSpot = dragged && g?.type === 'drag' && (dragged.type === 'table' || this.selection.has(dragged.id)) ? docDropAt(this.board, dragged, g) : null;
    const drop = g?.type === 'drag' && g.moved && labOn('kanban') ? dropTarget(this.board.list(), this.board.get(g.id), new Set(g.orig.keys())) : null;
    let linkPreview = null;
    if (g?.type === 'link') {
      const from = this.board.get(g.from), target = g.target ? this.board.get(g.target) : undefined;
      if (from) linkPreview = { from: linkBox(from), box: g.box, fromContour: g.fromContour ?? contourFromSide(from, g.fromSide), fromSide: g.fromSide, fromAt: g.fromSide ? tabAnchor(this.mindControls(from), g.fromSide) : undefined, to: g.to, target: target ? linkBox(target) : null, style: this.linkStyle };
    }
    // An arrow being led to another item is drawn from its start to the pointer (or the item under it).
    const relinked = g?.type === 'relink' ? draggedLink(this.board, g.id) : undefined;
    if (g?.type === 'relink' && relinked && g.going) {
      // Keep the stationary end anchored even when dropping here would delete the line.
      const fromEnd = !!g.start;
      const from = this.board.get(fromEnd ? relinked.to : relinked.from), side = fromEnd ? relinked.toSide : relinked.fromSide;
      const at = fromEnd ? relinked.toAt : relinked.fromAt;
      // (An instance or a component by what it holds, as its lines run: see linkBox.)
      const target = g.target ? this.board.get(g.target) : undefined;
      // A loose end keeps its identity. The preview is drawn from the fixed end.
      const changingItem = target && target.id !== (fromEnd ? relinked.from : relinked.to);
      const heads = linkHeads(changingItem
        ? { ...relinked, ...relinkTips(relinked, fromEnd) } : relinked);
      if (!changingItem && fromEnd) {
        [heads.start, heads.end] = [heads.end, heads.start];
        [heads.startTip, heads.endTip] = [heads.endTip, heads.startTip];
      }
      if (from) linkPreview = { from: linkBox(from), box: g.box, fromContour: fromEnd ? relinked.toContour : relinked.fromContour, via: fromEnd ? relinked.via?.slice().reverse() : relinked.via, fromSide: side ?? null, fromAt: at, fixed: g.fixed, heads, to: g.to, target: target ? linkBox(target) : null, style: relinked.style, scaleWithZoom: relinked.scaleWithZoom,
        corners: { elbowRadius: relinked.elbowRadius, elbowCorners: fromEnd ? relinked.elbowCorners?.slice().reverse() : relinked.elbowCorners } };
    }
    // Restart the buttons' fade when editing ends, even if the same node stays selected.
    const plusOn = this.plusOn();
    const plusKey = `${[...this.selection].join()}|${plusOn ?? ''}|${this.moving}|${this.editingId ?? ''}`;
    if (plusKey !== this.plusKey) {
      // The buttons shown till now fade out, twice as fast as they came.
      const was = this.plusShown && this.board.get(this.plusShown.id);
      if (was && this.plusShown!.fade > 0) this.plusLeaving = { id: was.id, from: this.plusShown!.fade, at: performance.now() };
      this.plusKey = plusKey;
      this.chevronless = null;
      const delay = !plusOn && this.selection.size === 1 && this.plusNode() ? 0 : PLUS_DELAY;
      this.plusFrom = performance.now() + delay;
      clearTimeout(this.plusTimer);
      this.plusTimer = window.setTimeout(() => this.requestRender(), delay);
    }
    const plusFade = this.plusFade(), target = this.plusNode()?.id;
    if (plusFade > 0 && plusFade < 1) this.requestRender();
    this.plusShown = target ? { id: target, fade: plusFade } : null;
    const l = this.plusLeaving, leaving = !this.editingId && l && l.id !== target ? l.from * (1 - (performance.now() - l.at) / (PLUS_FADE / 2)) : 0;
    if (leaving > 0) this.requestRender();
    else this.plusLeaving = null;
    const glide = this.gliding();
    // "Связи инструментом" (src/labs) with «Связи» on: the picked one's dots as ever, the links under the pointer lit.
    const dotsMode = labOn('linkTool') && dotsOn() && this.tool === 'select';
    // (A table line lit under the pointer coming in blue, eased; again till it's there.)
    const hotT = Math.min(1, (performance.now() - this.hotLineSince) / LINE_FADE), hotK = 1 - (1 - hotT) * (1 - hotT);
    if (this.hotLine && hotT < 1) this.requestRender();
    // (Those picked no more, going out of blue, eased; again till they're gone.)
    const now = performance.now();
    if (g?.type === 'todoDrag' && (g.until ?? 0) > now) this.requestRender();
    this.lineFades = this.lineFades.filter((f) => now - f.since < LINE_UNFADE);
    const fadingLines = this.lineFades.filter((f) => !sameLine(f.line, this.hotLine)).map((f) => { const t = (now - f.since) / LINE_UNFADE; return { line: f.line, k: (1 - t) * (1 - t) }; });
    if (fadingLines.length) this.requestRender();
    // (A sheet's page turning, «Листать документ правой кнопкой»; again till it's done.)
    if (flipping()) this.requestRender();
    // (Pad outlines fading or going back; again till they're there.)
    const padGlow = new Map<string, number>();
    for (const [id, f] of this.padGlows) {
      const k = this.padGlow(id, now);
      if (k !== f.to) this.requestRender();
      else if (!f.to) { this.padGlows.delete(id); continue; }
      padGlow.set(id, k);
    }
    const draft = this.typed;
    const editing = draft && draft.id === this.editingId ? this.board.get(draft.id) : undefined;
    const label = draft && editing && freeInstanceText(editing) ? this.instanceTextDraft(editing, draft.text) : undefined;
    const paint = this.theme.dark && this.previewScene ? this.previewScene : drawScene;
    const shown = this.tableDrafts.size ? this.shown().map(it => this.tablePreview(it.id) ?? it) : this.shown();
    const items = this.homed(this.withTyped(glide ? shown.map(glide) : shown, label));
    paint(this.ctx, {
      feedback: this.feedbackView().anchors,
      items: g?.type === 'inkSpace' ? inkSpaceItems(items, g) : items,
      // (Only once it's going: taken hold of, it stays as it is till then.)
      links: relinked && g?.type === 'relink' && g.going ? this.shownLinks().filter((l) => l.id !== relinked.id) : this.shownLinks(),
      hotLink: g ? null : this.hotLink,
      movingTaskId: g?.type === 'resize' || (g?.type === 'drag' && g.moved) ? g.id : undefined,
      todoHeading: this.editingTodoHeading,
      opinionMe: this.presence?.me && { ...this.presence.me, thumbnail: this.presence.thumbnail },
      opinionDrag: g?.type === 'opinionDrag' ? g : undefined,
      opinionRefills: opinionRefillFrame(this, now),
      todoDrag: g?.type === 'todoDrag' && g.dy !== undefined ? g : undefined,
      componentBoxes: g?.type === 'drag' ? g.componentPreview : undefined,
      padGlow,
      linksAsThey: this.linksAsThey,
      get: (id) => {
        if (label?.id === id) return label;
        const it = this.tablePreview(id) ?? this.viewItem(id);
        return it && glide ? glide(it) : it;
      },
      cam: this.cam,
      theme: this.theme,
      width: this.width,
      height: this.height,
      dpr: this.dpr,
      selection: this.selection,
      activeDeck: activePresentation(this, shown)?.id,
      pickingJoint: !!this.pickForLink,
      editingId: this.editingId,
      nodesOf: nodeEditing() ?? croppingId(),
      marquee,
      lasso: g?.type === 'lasso' ? lassoPreview(this, g.points, g.addOnly, g.tip) : undefined,
      linkPreview,
      // Other people's cursors, unless switched off ("Нововведения").
      peers: labOn('cursors') ? this.presence?.peers() ?? [] : (this.presence?.peers() ?? []).map((p) => ({ ...p, cursor: null })),
      smartDrawing: this.tool === 'smart',
      hotSmartRotate: this.hotSmartRotate,
      smartTurnStart: g?.type === 'rotate' && g.smart ? g.rot0 : undefined,
      showHandle: this.selection.size === 1 && this.hasSelectionHandles(this.board.get([...this.selection][0])),
      byFinger: this.byFinger,
      hotDot: this.hotDot,
      tabAims: this.byFinger ? aimsOut(this.touch.expanded) : this.tabAims,
      // (Not once a link's being pulled out of it.)
      placement: this.placementPreview(),
      ghostTab: this.tool === 'smart' || this.byFinger || g?.type === 'link' ? null : outSide(this.tabAims),
      hotHandle: this.hotHandle,
      hotShapeGrip: this.tool === 'select' ? this.hotShapeGrip : undefined,
      paramsPreview: this.paramsPreview,
      linkCursor: this.tool === 'link' && !this.gesture ? this.linkCursor : undefined,
      linkDots: this.tool === 'link' && !this.gesture ? this.linkDots : null,
      linkTool: labOn('linkTool') && !dotsMode,
      // (Nothing under the pointer: those of the picked lines, kept till something else is picked.)
      scaling: g?.type === 'resize' && g.scale ? g.id : this.cmdHeld && !g && labOn('tlScale') && this.selection.size === 1 && this.board.get([...this.selection][0])?.tl ? [...this.selection][0] : null,
      related: dotsMode && !this.gesture ? this.related ?? pickedRelated(this.shownLinks().filter((l) => this.selection.has(l.id))) : null,
      hotPlus: this.releasedOpinion && this.hotPlus === this.releasedOpinion ? null : this.byFinger ? this.touch.ring ?? (this.hotPlus?.startsWith('ring:') ? null : this.hotPlus) : this.hotPlus,
      plusFade,
      plusOn,
      rootPlus: labOn('rootPlus') ? { fade: this.rootPlusFade(), ids: this.shown().filter((i) => this.alwaysPlus(i)).map((i) => i.id) } : null,
      mindControls: this.mindControls,
      plusLeaving: leaving > 0 ? { id: l!.id, fade: leaving } : null,
      folded: this.folded(),
      foldSources: this.inSight().foldSources,
      slide: this.slideOut(plusFade),
      chevronless: this.chevronless,
      mindDrop: g?.type === 'drag' && g.moved && g.mindTo ? { id: g.id, parent: g.mindTo } : null,
      mindMove: g?.type === 'mindMove' ? { from: g.from, to: g.to, target: g.target ? this.board.get(g.target) ?? null : null } : null,
      tableLines: this.hotLine ? [...this.pickedLines, this.hotLine] : this.pickedLines,
      linesOnly: this.pickedLines[0]?.id ?? null,
      fadingLines,
      hotLine: this.hotLine && !this.pickedLines.some((l) => sameLine(l, this.hotLine)) ? { line: this.hotLine, k: hotK } : null,
      editingCell: this.editingCell,
      live: true,
      underPicks: this.underlays.size ? (c) => this.underlays.forEach((d) => { c.save(); d(c); c.restore(); }) : undefined,
      guides: g?.type === 'drag' || g?.type === 'pathNode' ? g.guides ?? [] : [],
      // (Only what this press picked: what was picked already keeps its frame and handle as it's moved.)
      // (Picked before and dragged: as one picked by the drag while it goes, its frame and handle back once
      // let go. Moved by the arrow keys, as dragged too.)
      dragging: (g?.type === 'drag' && (!!g.fresh || g.moved)) || this.nudged,
      dragMoved: (g?.type === 'drag' && g.moved) || this.nudged,
      kanbanDrop: drop,
      docDrop: g?.type === 'inkSpace' ? g.guide : docSpot && dragged ? { id: dragged.id, x: docSpot.x, y: docSpot.y, w: docSpot.w, h: docSpot.h } : null,
      // («Канбан»: a card taken up over one, or out of one, a little tilted, see-through.)
      lifted: g?.type === 'drag' && g.moved && (drop || (labOn('kanban') && kanbanOf(this.board.list(), g.id)))
        ? [...g.orig.keys()].filter((id) => { const it = this.board.get(id); return !!it && snaps(it); }) : undefined,
      pickedCells: this.cellDrop ?? (this.cells.length && this.selection.size === 1 ? { id: [...this.selection][0], cells: this.cells } : null),
      pendingInk: this.pendingLine?.strokes,
      stroke: g?.type === 'draw' && !g.native && (!this.inkCtx || g.highlightDoc)
        ? { pts: g.line ?? g.pts, ...this.drawStyle(g.tool, g.smart), highlightDoc: g.highlightDoc } : null,
    });
    let again = false;
    for (const draw of this.overlays) {
      this.ctx.save();
      if (draw(this.ctx)) again = true;
      this.ctx.restore();
    }
    if (again || dotsMoving()) this.requestRender();
  }

  /** The mind map node the pointer rests on, when it isn't the one picked alone. (Not with the link dots
   *  out, "Связи инструментом" in src/labs: it shows its dots instead. Nor with «Текст майнд-карты двойным
   *  кликом», src/labs: only the picked one's show.) */
  private plusOn(): string | null {
    if (labOn('mindDblEdit')) return null;
    const it = this.mindHover ? this.board.get(this.mindHover) : undefined;
    if (!it || it.type !== 'mind' || it.host || isLocked(it) || this.gesture) return null;
    return this.selection.size === 1 && this.selection.has(it.id) ? null : it.id;
  }

  /** Shared: the mind map node whose buttons show: the one the pointer rests on, or the one picked alone. */
  plusNode(): Item | undefined {
    const on = this.plusOn();
    if (on) return this.board.get(on);
    const one = this.selection.size === 1 ? this.board.get([...this.selection][0]) : undefined;
    return one?.type === 'mind' && !isLocked(one) ? one : undefined;
  }

  /** «Плюсы центральной темы всегда» (src/labs): whether a node is a central topic showing its "+"s always:
   *  one with no branches yet (with one, they show once it's picked, as anyone's). */
  alwaysPlus(it: Item | undefined): boolean {
    return !!it && labOn('rootPlus') && it.type === 'mind' && !it.parent && !it.host && !isLocked(it)
      && !rootBranches(this.board, it.id);
  }

  mindControls = (it: Item): Item => mindControlItem(this.board, it);

  /** Keep root buttons during dragging, hide them while typing or adjusting the layout. */
  rootPlusFade(): number {
    return this.editingId || mindTidyOn(this) ? 0 : 1;
  }

  /** Shared: how far the selected mind map node's "+" buttons have faded in, 0…1. */
  plusFade(hitSelected = false): number {
    if (this.moving || !this.rootPlusFade()) return 0;
    // The selected node accepts a press even on the first frame of its fade.
    return hitSelected ? 1 : clamp((performance.now() - this.plusFrom) / PLUS_FADE, 0, 1);
  }

  /** Shared: how far (in board units) a small thing of radius `px` on screen reaches for the pointer:
   *  for a finger, at least 20 screen pixels. */
  reach(px: number): number {
    return this.touch.reach(px) / this.cam.z;
  }

  /* ---------- camera ---------- */

  toWorld(sx: number, sy: number): Point {
    return { x: (sx - this.cam.x) / this.cam.z, y: (sy - this.cam.y) / this.cam.z };
  }

  /** Screen position of a board point, for overlays such as the text editor. */
  toScreen(p: Point): Point {
    return { x: p.x * this.cam.z + this.cam.x, y: p.y * this.cam.z + this.cam.y };
  }

  /** Keep manual navigation for this visit only. */
  camChanged(): void {
    this.needsFit = false;
    this.requestRender();
    this.emit();
  }

  setZoomLocked(locked: boolean): void {
    if (this.zoomLocked === locked) return;
    if (locked) stopFlight();
    this.zoomLocked = locked;
    this.emit();
  }

  zoomAt(sx: number, sy: number, factor: number): void {
    if (this.zoomLocked) return;
    this.cam = zoomedAt(this.cam, sx, sy, factor, this.minZoom());
    this.camChanged();
  }

  zoomCenter(factor: number): void {
    this.zoomAt(this.width / 2, this.height / 2, factor);
  }

  /** Brings everything on the board into view, in the part of the screen the panels leave free,
   *  with 5% of it left empty at each side. */
  fit(): void {
    if (this.zoomLocked) return;
    const b = boundsOf(this.shown());
    this.cam = b ? fittedTo(b, freeArea(this.width, this.height, this.canvas?.getBoundingClientRect() ?? { left: 0, top: 0 }), this.minZoom())
      : { x: this.width / 2, y: this.height / 2, z: 1 };
    this.camChanged();
  }

  /** The part of the board that's on screen, in board coordinates. */
  viewRect(): Rect {
    const p = this.toWorld(0, 0);
    return { x: p.x, y: p.y, w: this.width / this.cam.z, h: this.height / this.cam.z };
  }

  /** Moves the board so that this point is in the middle of the screen, keeping the zoom. */
  centerOn(p: Point): void {
    this.cam = { ...this.cam, x: this.width / 2 - p.x * this.cam.z, y: this.height / 2 - p.y * this.cam.z };
    this.camChanged();
  }

  /** How far out the board may be zoomed now: 8%, or as far as everything on it shows, down to 4%. */
  minZoom(): number {
    return minZoomFor(boundsOf(this.board.list()), this.width, this.height);
  }

  private readonly trackpad = new SafariTrackpad();

  /** Wheel and trackpad: zoom or scroll the board. `sp` is the screen point zooming keeps still,
   *  the pointer by default; the board map passes the middle of the screen. */
  wheel(e: WheelEvent, sp: Point = this.local(e), mode: 'auto' | 'zoom' = 'auto'): void {
    e.preventDefault();
    // Native gesturechange already applies the pinch, including over a code block.
    if (this.trackpad.pinching) return;
    if (mode === 'auto') {
      // Over a block of code that doesn't fit ("Код", src/labs), its code scrolls.
      const code = this.shown().filter((i) => i.code && pointInRect(this.toWorld(sp.x, sp.y), i)).pop();
      if (code && scrollCode(code, e, this.cam.z)) { this.requestRender(); return; }
    }
    // A panel forwarding a zoom should neither scroll objects behind it nor invert Cmd.
    const withKey = mode === 'zoom' ? e.metaKey || e.ctrlKey : zoomsWithKey();
    const m = wheelMove(e, this.cam, this.trackpad.zoomByKey(e, withKey));
    if ('zoom' in m) this.zoomAt(sp.x, sp.y, m.zoom);
    else {
      this.cam = { ...this.cam, x: this.cam.x - m.pan[0], y: this.cam.y - m.pan[1] };
      this.camChanged();
    }
  }

  /* ---------- tools & selection ---------- */

  togglePencilEraser(): void {
    if (this.looking || this.gesture || this.editingId || this.spaceDown) return;
    this.setTool(this.tool === 'eraser' ? this.beforeEraser : 'eraser');
  }

  setTool(tool: Tool, source?: 'shapes' | 'shapeArrow' | 'feedbackArrow'): void {
    if (tool !== 'pen' && tool !== 'marker' && tool !== 'eraser') this.docDrawingId = undefined;
    if (this.gesture?.type === 'opinionDrag' || this.gesture?.type === 'todoDrag' || (tool !== 'lasso' && this.gesture?.type === 'lasso')) cancelGesture(this);
    this.hotSmartRotate = undefined;
    finishSmartLine(this);
    this.pickForLink = null;
    this.touch.clear();
    // A figure being drawn with "Перо" is done as a line, another tool taken.
    const feedback = tool === 'nib' && source === 'feedbackArrow' && labOn('feedbackArrow') && labOn('taperedArrow');
    const shapeLine = tool === 'nib' && (source === 'shapeArrow' || feedback ? 'arrow' : source === 'shapes');
    if (this.feedbackArrow && !feedback) this.stopEditing();
    if (nibPoints() && this.feedbackArrow !== feedback) cancelNib(this);
    else if ((tool !== 'nib' || shapeLine !== this.lineFromShapes) && nibPoints()) finishNib(this, false, false);
    this.hotFeedback = undefined;
    this.feedbackArrow = feedback;
    this.lineFromShapes = shapeLine;
    // «Фрейм вокруг выделенного» (src/labs): the frame tool (its button, F) with something picked, a frame
    // round that at once, it in it.
    if (tool === 'frame' && labOn('frameAround') && !this.editingId && this.selectedItems().length) {
      // (What's in a group isn't taken into a frame: nothing at all then, not the frame tool either.)
      if (this.selectedItems().some((i) => i.gp?.length)) return;
      this.frameSelection();
      return;
    }
    if (tool === 'eraser' && this.tool !== 'eraser') this.beforeEraser = this.tool;
    if (this.revealedLock) { this.revealedLock = undefined; this.requestRender(); }
    const preview = this.placementTool();
    this.tool = tool;
    if (preview || this.placementTool()) this.requestRender();
    if (this.canvas) this.canvas.dataset.tool = tool;
    this.emit();
  }

  /** Escape and the next drawing start both finish the first edit before checking its text. */
  escapeFeedback(): void {
    const textId = this.editingId;
    this.setTool('select');
    this.setSelection([]);
    this.discardEmptyFeedback(textId);
  }

  discardEmptyFeedback(textId: string | null): void {
    const line = this.newFeedbackLine && this.board.get(this.newFeedbackLine);
    this.newFeedbackLine = undefined;
    if (!line || !line.feedbackCard || !textId) return;
    const text = this.board.get(textId);
    if (text?.host === line.feedbackCard && !text.text?.trim()) {
      this.board.remove([line.id, line.feedbackCard]);
    }
  }

  /** "Перо" (src/labs): a figure through these nodes, a polygon of its own boxed around its outline. */
  addFigure(nodes: PathNode[]): void {
    this.addItem(this.newItem('polygon', 0, 0, { shape: undefined, ...shapedBy({ type: 'polygon', w: 1 }, nodes) }));
  }

  /** "Перо": a line through these nodes (straight or curved between them), as the pen ("Ручка") draws. */
  addLine(nodes: PathNode[], { select = true, shapeLine }: { select?: boolean; shapeLine?: Item['shapeLine'] } = {}): void {
    const arrow = shapeLine === 'arrow';
    const style = this.penStyle('pen', arrow);
    if (style.op === 0) return;
    const line = this.newItem('ink', 0, 0, { color: style.color, fo: style.op, sharp: arrow ? undefined : true, smartInk: false, shapeLine: shapeLine || undefined,
      ...shapedBy({ type: 'ink', w: 1, iw: 1, sw: arrow ? 0 : style.size / this.cam.z, shapeLine }, nodes) });
    if (arrow && this.feedbackArrow && nodes.length === 2) {
      addFeedbackArrow(this, line, nodes[0].p, nodes[1].p);
      this.newFeedbackLine = line.id;
      return;
    }
    this.addItem(line);
    if (select) {
      this.setTool('select');
      this.setSelection([line.id]);
    }
  }

  // Board units match screen pixels at 100%. Smart drawing always uses them.
  drawStyle(tool: PenTool, smart = false) {
    const { color, size, op, smoothing } = this.penStyle(tool);
    const width = smart || this.pens.scaleWithZoom ? size : size / this.cam.z;
    return { color, width, hl: tool === 'marker', op, rawInk: !smart && smoothing === 0 };
  }

  previewInkColor(color: string): string {
    return inkStrokeColor(color, this.canvasTheme);
  }

  penSet(tool: PenTool, arrow = this.lineFromShapes === 'arrow'): Pens['pen'] {
    return tool === 'pen' && arrow ? this.arrowPen : this.pens[tool];
  }

  penStyle(tool: PenTool, arrow = this.lineFromShapes === 'arrow'): InkStyle {
    const set = this.penSet(tool, arrow);
    const style = set.presets[set.active] ?? DEFAULT_PENS[tool].presets[0];
    if (tool !== 'pen') return style;
    const size = penSize(style.size, labOn('penScale'));
    // A zero-width stroke follows the same preview and save rules as transparent ink.
    const feedback = arrow && this.feedbackArrow;
    const color = feedback ? FEEDBACK_RED : penColor(style, set.active);
    return { ...style, size, color, op: size === 0 ? 0 : feedback ? .85 : style.op };
  }

  /** Picks a cell of the selected table (see tables.ts). */
  pickCell(i: number, how: 'one' | 'range' | 'toggle'): void { pickCell(this, i, how); }

  /** Fills the picked cells of the selected table with a colour ('none' takes it away). */
  setCellFill(color: string): void {
    formatCells(this, { bg: color === 'none' ? undefined : color });
  }

  /** Opacity (0…1) of the picked cells' fill, or every cell's when none is picked. */
  setCellOpacity(value: number): void {
    formatCells(this, { bgo: value >= 1 ? undefined : Math.round(value * 100) / 100 });
  }

  /** The selected table's lines: their colour ('gray' the usual, 'none' none) and opacity. */
  setTableLines(patch: { sc?: string; so?: number; vc?: string; vo?: number }): void { setTableLines(this, patch); }

  private updatePen(tool: PenTool, patch: Partial<Pens['pen']>): void {
    const set = { ...this.penSet(tool), ...patch };
    if (tool === 'pen' && this.lineFromShapes === 'arrow') {
      this.arrowPen = set;
      this.requestRender();
      return;
    }
    this.pens = { ...this.pens, [tool]: set };
    savePens(this.pens);
  }

  /** Draws with one of the pen's presets from now on. */
  pickPen(tool: PenTool, active: number): void {
    this.updatePen(tool, { active });
    // The nib shares the pen presets. Changing the stroke must keep the open contour.
    if ((this.tool === 'nib' || this.tool === 'smart') && tool === 'pen') this.emit();
    else this.setTool(tool);
  }

  setDrawingScale(scaleWithZoom: boolean): void {
    this.pens = { ...this.pens, scaleWithZoom };
    savePens(this.pens);
    this.emit();
  }

  setDrawingSmoothing(tool: PenTool, smoothing: number): void {
    const current = this.pens[tool];
    const presets = current.presets.map(p => ({ ...p, smoothing }));
    this.pens = { ...this.pens, [tool]: { ...current, presets } };
    savePens(this.pens);
    this.emit();
  }

  setPenStyle(tool: PenTool, i: number, patch: Partial<InkStyle>): void {
    if (patch.color && tool === 'pen' && i === 0) patch = { ...patch, explicitColor: true };
    const presets = this.penSet(tool).presets.map((p, j) => (j === i ? { ...p, ...patch } : p));
    this.updatePen(tool, { presets });
    this.emit();
  }

  setSelection(ids: Iterable<string>, groups = true, quiet = false, pins: Iterable<string> = []): void {
    this.revealedLock = undefined;
    this.styledLinks = null;
    this.selectedComments = new Set(pins);
    const was = [...this.selection];
    this.selection = new Set(ids);
    this.hotShapeLine = undefined;
    this.hotShapeGrip = undefined;
    // Picking something between two taps on blank space cancels double-tap to fit.
    if (this.selection.size || this.selectedComments.size) this.lastEmpty.t = 0;
    if (this.selection.size === 1) {
      const ring = 'ring:' + [...this.selection][0] + ':';
      if (this.touch.ring?.startsWith(ring)) this.touch.ring = null;
      if (this.hotPlus?.startsWith(ring)) this.hotPlus = null;
    }
    if (this.pickForLink && (this.selection.size !== 1 || !this.selection.has(this.pickForLink))) this.pickForLink = null;
    // (A table its lines were dragged on picked no more: they're waited for again, see linesWarm.)
    if (this.linesWarm && !this.selection.has(this.linesWarm)) this.linesWarm = null;
    // (Picked by the «…» by its title, «Троеточие у титула»: its panel faint till the pointer's on it.)
    // («Тихая панель», src/labs: so whatever's picked, by a click as well.)
    const was1 = was.length === this.selection.size && was.every((id) => this.selection.has(id));
    if (!was1 || quiet) this.quietPanel = quiet || labOn('quietPanel') ? [...this.selection].sort().join() || null : null;
    // («Полукруги на рамке», src/labs: worked out afresh for what's picked now, as the pointer next moves.)
    this.touch.clear();
    this.tabAims = null;
    this.hotTab = null;
    // Something in a group («Группы», src/labs) picked with all of it (but on its own, by a double click in it).
    if (groups && labOn('groups')) {
      this.selection = withGroups(this.board.list(), this.selection);
    }
    // A header tied to a kanban or timeline (src/labs/header.ts): never picked, that instead.
    this.selection = pickedTies(this.board.list(), this.selection);
    for (const id of this.selection) {
      const drawing = this.board.get(id);
      if (drawing?.docInk && drawing.inDoc) {
        this.selection.delete(id);
        if (!isLocked(this.board.get(drawing.inDoc))) this.selection.add(drawing.inDoc);
      }
    }
    // Select an independent object once, even when Select All or paste includes its parts.
    if (this.selection.size > 1) {
      for (const id of this.selection) {
        const host = this.board.get(id)?.host;
        if (host && this.selection.has(host) && this.board.get(host)?.objectLayout) this.selection.delete(id);
      }
    }
    // (Something else picked: moved by the arrow keys no longer, see `nudged`.)
    if (this.nudged && (was.length !== this.selection.size || was.some((id) => !this.selection.has(id)))) this.nudged = false;
    // The component being changed here is the last one worked in; someone else's stays theirs.
    const openComponents = this.board.list().filter(c => c.comp && !c.stowed);
    const here = this.pickedComponent(openComponents);
    if (here) this.compHere = here.id;
    else if (this.compHere && !openComponents.some(c => c.id === this.compHere)) this.compHere = null;
    // Nodes added by "+"s before or after one (it staying put, its "+" under the pointer): it picked no more, they
    // and their cousins one even column centred on their parents, gliding there (see spreadCousins).
    const spread = this.mindSpread;
    if (spread && !this.selection.has(spread.from)) {
      this.mindSpread = null;
      if (labOn('mindSpread') && this.board.get(spread.node)?.parent) this.glide(spreadCousins(spread.node, this.board.list(), labOn('mindOut')));
    }
    if (this.cells.length && (this.selection.size !== 1 || !this.selection.has(was[0]))) { this.cells = []; this.cellAnchor = null; }
    this.presence?.setSelection([...this.selection]);
    // An open task picked no more (a click elsewhere, Esc) closes, unless it's to stay open.
    for (const id of was) if (!this.selection.has(id)) closeTask(this.board, id);
    this.emit();
    this.requestRender();
  }

  selectedItems(): Item[] {
    return [...this.selection].map((id) => this.board.get(id)).filter((i): i is Item => !!i);
  }

  /** Shared: the space bar held (the board pans while it's down) or let go. */
  setSpace(down: boolean): void {
    this.spaceDown = down;
    if (this.canvas) this.canvas.classList.toggle('space', down);
  }

  /* ---------- operations ---------- */

  newItem(type: ItemType, x: number, y: number, extra: Partial<Item> = {}): Item {
    // Fitting the board once it loads is for boards opened with content, not for the first thing made on a new one.
    this.needsFit = false;
    return this.itemDraft(type, x, y, extra, false);
  }

  private itemDraft(type: ItemType, x: number, y: number, extra: Partial<Item>, preview: boolean): Item {
    const d = DEFAULTS[type];
    // A group goes under what's there; anything else, an instance (a task) too, over it.
    const z = preview ? 0 : type === 'frame' && !extra.inst ? this.board.minZ() - 1 : this.board.maxZ() + 1;
    // Shapes come out as set under the gear of their panel.
    const shape = type === 'rect' || type === 'ellipse' || type === 'polygon' ? shapePatch(type, shapeStyle()) : {};
    // The cylinder's top rim is part of its stroke. Keep it visible on creation.
    if (type === 'polygon' && extra.shape === 'cylinder') {
      shape.sc = CYLINDER_STYLE.sc;
      shape.color ??= CYLINDER_STYLE.color;
    }
    // As with the cylinder, internal marks are part of the outline.
    if (type === 'polygon' && diagramShape(extra.shape)?.lines.length) shape.sc = DEFAULTS.polygon.color;
    // In the layer picked ("Слои", src/labs).
    const ly = preview ? undefined : newItemLayer(this.board);
    // A plain frame (not a kanban, timeline, component or instance): opaque light grey with its paired outline.
    const frameStyle = type !== 'frame' ? {} : !extra.tl && !extra.kb && !extra.comp && !extra.inst
      ? { color: 'gray', sc: 'gray', so: 0.25 }
      : { color: undefined, sc: undefined, so: undefined };
    const author = type === 'sticky' && extra.text?.trim() ? stickyWriter() : undefined;
    const mind = type === 'mind' && !extra.parent ? this.board.mindDefaults() : {};
    return { ...d, ...mind, ...shape, ...frameStyle, ...(author && { stickyAuthor: author }), id: preview ? '~placement' : uid(), type, x: Math.round(x), y: Math.round(y), z, ...(ly ? { ly } : {}), ...extra } as Item;
  }

  openFormula(id?: string): void {
    if (this.looking || !labOn('formula') || (id && isLocked(this.board.get(id)))) return;
    this.setTool('select');
    window.dispatchEvent(new CustomEvent('planx:formula', { detail: { id } }));
  }

  /** Puts an icon in the middle of the screen (fanned out a little so several don't stack),
   *  or centred on a screen point when dropped there. */
  addIcon(icon: string, at?: Point): void {
    const c = this.toWorld(at?.x ?? this.width / 2, at?.y ?? this.height / 2);
    const n = at ? 0 : this.board.list().filter((i) => i.type === 'icon').length % 6;
    const it = this.newItem('icon', c.x - 32 + n * 12, c.y - 32 + n * 12, { icon });
    this.addItem(it);
    this.setTool('select');
    this.setSelection([it.id]);
  }

  /** A sticker of the given colour, like addIcon; it opens for typing as one placed with the sticker tool does. */
  addSticky(color: string, at?: Point): void {
    const c = this.toWorld(at?.x ?? this.width / 2, at?.y ?? this.height / 2);
    const d = DEFAULTS.sticky, n = at ? 0 : this.board.list().filter((i) => i.type === 'sticky').length % 6;
    const it = this.newItem('sticky', c.x - d.w / 2 + n * 12, c.y - d.h / 2 + n * 12, { color });
    this.addItem(it);
    this.setTool('select');
    this.setSelection([it.id]);
    this.startEditing(it.id);
  }

  newPicture(p: Picture, c: Point): Item {
    const max = Math.min(this.width, this.height) * 0.5 / this.cam.z;
    const k = Math.min(1 / this.cam.z, max / Math.max(p.w, p.h));
    const w = Math.max(16, Math.round(p.w * k)), h = Math.max(16, Math.round(p.h * k));
    return this.newItem('image', c.x - w / 2, c.y - h / 2, { w, h, src: p.src, ...(p.doc && { doc: p.doc, dn: p.dn }) });
  }

  /** Puts pictures centred in the middle of the screen or on a screen point, fanned out, at most
   *  half the screen across and never bigger than their own pixels; they end up selected. */
  addPictures(pics: Picture[], at?: Point): void {
    if (!pics.length) return;
    const c = this.toWorld(at?.x ?? this.width / 2, at?.y ?? this.height / 2);
    const items = pics.map((p, i) => this.newPicture(p, { x: c.x + i * 24, y: c.y + i * 24 }));
    this.board.beginGesture();
    items.forEach((it) => this.addItem(it));
    this.board.endGesture();
    this.setTool('select');
    this.setSelection(items.map((i) => i.id));
  }

  /** Puts a recorded audio note in the middle of the screen (or round screen point `at`), selected. */
  addAudio(note: AudioNote, at?: Point): void {
    const c = this.toWorld(at?.x ?? this.width / 2, at?.y ?? this.height / 2), d = DEFAULTS.audio;
    const it = this.newItem('audio', c.x - d.w / 2, c.y - d.h / 2, { src: note.src, dur: Math.round(note.dur * 10) / 10, peaks: note.peaks });
    this.addItem(it);
    this.setTool('select');
    this.setSelection([it.id]);
  }

  /** Like addIcon. */
  /** A game sticker (see canvas/doodles.ts), like addEmoji: a picture naming it, with its white outline. */
  addDoodle(id: string, at?: Point): void {
    const c = this.toWorld(at?.x ?? this.width / 2, at?.y ?? this.height / 2);
    const n = at ? 0 : this.board.list().filter((i) => i.doodle).length % 6, size = doodleSize(id), half = size / 2;
    const it = this.newItem('image', c.x - half + n * 12, c.y - half + n * 12, { w: size, h: size, doodle: id });
    this.addItem(it);
    this.setTool('select');
    this.setSelection([it.id]);
  }

  addEmoji(emoji: string, at?: Point): void {
    const c = this.toWorld(at?.x ?? this.width / 2, at?.y ?? this.height / 2);
    const n = at ? 0 : this.board.list().filter((i) => i.type === 'emoji').length % 6;
    // As big as in the picker, centred where it goes.
    const half = DEFAULTS.emoji.w / 2, it = this.newItem('emoji', c.x - half + n * 6, c.y - half + n * 6, { emoji });
    this.addItem(it);
    this.setTool('select');
    this.setSelection([it.id]);
  }

  deleteSelection(sure = false): void {
    // Locked items stay (and stay selected), and what's in a locked frame; what's in an instance goes only with it.
    // (A header and what it's tied to, src/labs/header.ts, only together.)
    // (With all a frame, kanban or timeline holds, «Кучки», src/labs.)
    const ids = new Set([...this.selection, ...this.pileOf(this.selectedItems()).map((i) => i.id)].filter((id) => !heldInPlace(this.board.get(id), this.board.list()) && !this.board.get(id)?.host));
    const pins = this.selectedComments.size
      ? selectableComments(this, this.shown()).filter(c => this.selectedComments.has(c.id))
      : [];
    if (!ids.size) {
      if (pins.length) this.board.transact(() => removeSelectedComments(this.board, pins));
      this.setSelection(this.selection);
      return;
    }
    // A component's last instance going takes the component with it, once that's been said yes to.
    const all = this.board.list();
    const orphaned = [...new Set(all.filter((i) => ids.has(i.id) && i.inst && !i.inst.startsWith('@')).map((i) => i.inst!))]
      .filter((c) => !all.some((i) => i.inst === c && !ids.has(i.id) && !i.stowed) && this.board.get(c)?.stowed);
    if (orphaned.length && !sure) {
      const copies = all.filter(i => ids.has(i.id) && i.inst && orphaned.includes(i.inst));
      const visible = copies.find(i => {
        const b = instanceBounds(i, all), p = this.toScreen(b);
        return !i.stowed && p.x < this.width && p.y < this.height && p.x + b.w * this.cam.z > 0 && p.y + b.h * this.cam.z > 0;
      });
      window.dispatchEvent(new CustomEvent('planx:confirm', { detail: {
        nearInstance: (visible ?? copies[0]).id,
        text: 'Это последняя копия компонента, и удалив её, мы удаляем компонент.', action: 'Удалить', ok: () => this.deleteSelection(true),
      } }));
      return;
    }
    for (const c of orphaned) {
      const comp = this.board.get(c);
      if (comp) for (const id of this.carried([comp]).keys()) ids.add(id);
      for (const i of all) if (i.inst === c) ids.add(i.id);
    }
    // A mind map node goes with everything branching from it, a folded frame with all it holds.
    const items = this.board.list(), folded = items.filter((i) => i.fold && ids.has(i.id));
    const held = folded.length ? [...this.carried(folded).keys()] : [];
    const going = [...ids, ...held, ...descendants(ids, items)].filter((id) => !heldInPlace(this.board.get(id), items));
    // What was put into a line going: the line made one again ("Узел на линии", src/labs).
    const lines = labOn('linkJoint') ? rejoined(this, new Set(going)) : [];
    // A line's unseen end («Линия в пустоту», src/labs) goes with its last line.
    const gone = new Set(going), left = this.board.linkList().filter((l) => !gone.has(l.id) && !gone.has(l.from) && !gone.has(l.to));
    for (const i of items) if (i.pt && !left.some((l) => l.from === i.id || l.to === i.id)) going.push(i.id);
    this.board.transact(() => {
      removeSelectedComments(this.board, pins);
      const reset = new Set([...ids].map((id) => this.board.getLink(id)?.mind).filter((id): id is string => !!id));
      for (const child of reset) this.board.resetMindLink(child);
      this.board.remove(going);
      lines.filter((l) => !l.mind || !reset.has(l.mind)).forEach((l) => this.board.addLink(l));
    });
    this.setSelection([...this.selection].filter((id) => !ids.has(id)));
  }

  /** Older callouts still contain the ordinary card's emoji in their saved layout. */
  isFeedbackEmoji(item: Item): boolean {
    return item.type === 'emoji' && !!item.host && this.feedbackView().cards.has(item.host);
  }

  cardParts(item?: Item) {
    if (!item?.inst || !(item.objectLayout?.frame ?? this.board.get(item.inst))?.cardTemplate) return;
    const children = (item.members ?? []).map(id => this.board.get(id));
    const shape = children.find(i => i?.type === 'rect');
    const text = children.find(i => i?.type === 'text');
    const emoji = children.find(i => i?.type === 'emoji');
    if (shape && text) return { shape, text, emoji };
  }

  styleItems(part: 'shape' | 'text'): Item[] {
    const items = this.selectedItems();
    if (part === 'text' && items.length > 1) return multiTextItems(items, id => this.board.get(id));
    return items.map(item => this.cardParts(item)?.[part] ?? item);
  }

  /** Built-in object. Its layout belongs to the card and never enters the document library. */
  newCard(center: Point, objectLayout = cardLayout()): Item {
    const {frame} = objectLayout, {w,h} = frame;
    return this.newItem('frame', Math.round(center.x - w / 2), Math.round(center.y - h / 2), {
      w, h, inst: '@object', text: frame.text, members: [], born: Date.now(),
      objectLayout, manualCardEmoji: false,
    });
  }

  addCard(at?: Point): void {
    const point = at ?? { x: this.width / 2, y: this.height / 2 };
    const card = this.newCard(this.toWorld(point.x, point.y));
    this.board.add(card);
    fitNewItem(this, card);
    this.setTool('select');
    this.setSelection([card.id]);
  }

  /** The solid diamond stands for the original, even when a panel addresses its
   *  displayed child. Stop at this level: an inner instance can have its own style. */
  updateAppearance(it: Item, patch: Partial<Item>): void {
    const board = this.board;
    const open = this.compHere ? board.get(this.compHere) : undefined;
    let target = it;
    let display = open?.standsIn ? board.get(copyId(open.standsIn, it.id)) : undefined;
    if (!display && it.host && it.from) {
      const host = board.get(it.host);
      const source = host?.inst && !host.objectLayout ? board.get(host.inst) : undefined;
      if (source?.comp && source.stowed && !source.obj && !isLocked(source)
          && (source.first === it.host || firstInstance(source, board.list())?.id === it.host)) {
        const part = board.get(it.from);
        if (part && it.id === copyId(it.host, part.id)) {
          target = part;
          display = it;
        }
      }
    }
    if (!display?.ovr?.some(key => key in patch)) return board.update(target.id, patch);
    // Store the old local value in the same undo step as its override flag.
    // The later sync alone would leave Undo with the new colour pinned.
    const keep = display.ovr.filter(key => !(key in patch));
    board.transact(() => {
      board.update(target.id, patch);
      board.update(display.id, patch);
      board.update(display.id, { ovr: keep.length ? keep : undefined });
    });
  }

  /** Keep a manually chosen emoji independent of the fill, including on duplicated cards. */
  setItemFill(it: Item, color: string, frameContrast = false): void {
    const host = it.host ? this.board.get(it.host) : undefined;
    const card = this.cardParts(host);
    this.board.transact(() => {
      this.updateAppearance(it, it.type === 'frame' ? frameColorPatch(color, frameContrast)
        : it.type === 'mind' ? paintMindFill(it, color, id => this.board.get(id)) : { color });
      if (!host || card?.shape.id !== it.id) return;
      if (it.color !== color && card.text.tc) this.board.update(card.text.id, { tc: undefined });
      if (!card.emoji) return;
      // Older cards did not record a manual choice. Preserve an emoji that differs from the old preset.
      const previous = CARD_EMOJIS.get(it.color?.toLowerCase() ?? '');
      const manual = host.manualCardEmoji ?? (!!previous && card.emoji.emoji !== previous);
      if (host.manualCardEmoji === undefined) this.board.update(host.id, { manualCardEmoji: manual });
      const emoji = CARD_EMOJIS.get(color.toLowerCase());
      if (!manual && emoji) this.board.update(card.emoji.id, { emoji });
    });
  }

  setColor(color: string, frameContrast = false): void {
    this.board.transact(() => {
      for (const it of this.styleItems('shape')) {
        if ((it.type === 'mind' || fillable(it)) && !(color === 'none' && it.type === 'sticky')) this.setItemFill(it, color, frameContrast);
      }
    });
  }

  /** Outline colour of the selected shapes and mind-map nodes; 'gray' is the usual outline. */
  setStroke(color: string, mindColor = color): void {
    this.board.transact(() => {
      // Given a colour after none, it's fully there.
      for (const it of this.styleItems('shape')) {
        if (it.type === 'mind') this.updateAppearance(it, paintMindStroke(it, mindColor, id => this.board.get(id)));
        else if (standaloneArrow(it)) this.updateAppearance(it, { sc: color });
        else if (strokable(it)) this.updateAppearance(it, {
          sc: color === 'gray' && it.type !== 'frame' && !it.smartShape ? undefined : color, ...(it.sc === 'none' && color !== 'none' && { so: undefined }),
        });
      }
    });
  }

  /** Opacity (0…1) of the selected items' fill or, for shapes and tasks, their outline. A run of
   *  calls between beginChange and endChange (a slider being dragged) is one undo step. */
  setOpacity(of: 'fill' | 'stroke' | 'text' | 'mark' | 'icon', value: number): void {
    this.board.transact(() => {
      for (const it of this.styleItems(of === 'text' || of === 'mark' ? 'text' : 'shape')) {
        if (of === 'icon' && it.type !== 'formula' && it.type !== 'icon' && it.type !== 'ink') continue;
        const patch = opacityPatch(it, of, value, id => this.board.get(id));
        if (patch && it.type === 'table' && (of === 'text' || of === 'mark')) this.setTableTextStyle(it, patch);
        else if (patch) this.updateAppearance(it, patch);
      }
    });
  }

  // Only set while the selection colour palette is visible.
  opacityTargets?: Paint[];

  setSelectionOpacity(value: number): void {
    const v = value === 1 ? undefined : value;
    this.board.transact(() => {
      const links = this.selectedLinks().filter(link => !link.mind || !this.opacityTargets);
      if (links.length) this.previewLinkStyle();
      for (const link of links) this.board.updateLink(link.id, { lo: v });
      for (const it of this.styleItems('shape')) {
        if (isLocked(it)) continue;
        if (it.type === 'table') {
          const targets = this.opacityTargets ?? ['fill'];
          if (targets.includes('fill')) formatTableCells(this, it, this.cells, { bgo: v });
          if (targets.includes('stroke')) this.board.update(it.id, { so: v });
          if (targets.includes('down')) this.board.update(it.id, { vo: value });
          continue;
        }
        const outline = it.smartShape || (strokable(it) && it.color === 'none' && it.sc !== 'none');
        const targets: (Paint | 'icon')[] = it.type === 'text' ? ['text']
          : fillable(it) || standaloneArrow(it) ? this.opacityTargets ?? [outline ? 'stroke' : 'fill']
          : ['icon'];
        for (const target of targets) {
          if (target === 'down') continue;
          const patch = opacityPatch(it, target, value, id => this.board.get(id));
          if (patch) this.updateAppearance(it, patch);
        }
      }
    });
  }

  beginChange(): void { this.board.beginGesture(); }
  endChange(): void { this.board.endGesture(); }

  setIconColor(color: string): void {
    this.board.transact(() => {
      for (const it of this.selectedItems()) if (it.type === 'icon' || it.type === 'formula') this.updateAppearance(it, { color });
    });
  }

  /** Colour selected drawings or the arrow addressed by its card's palette. */
  setInkColor(color: string, items = this.selectedItems()): void {
    this.board.transact(() => {
      for (const it of items) if (it.type === 'ink') {
        this.updateAppearance(it, { color });
        syncFeedbackStroke(this, it, color);
      }
    });
  }

  private setTableTextStyle(it: Item, patch: Partial<Item>): void {
    const cells = this.editingId === it.id && this.editingCell !== null ? [this.editingCell] : this.cells;
    if (!cells.length) {
      this.board.update(it.id, withTableFormat(it, patch));
      return;
    }
    formatTableCells(this, it, cells, patch);
    if (labOn('tableLook')) noteCellFormat(it.id, patch);
  }

  /** Changes how the selected items' text looks; an undefined field goes back to the default.
   *  Text items are re-measured to fit, and again once a newly picked font has loaded. */
  setTextStyle(patch: Partial<Item>, targets = this.styleItems('text')): void {
    // (A task's for its description.)
    const items = targets.filter(i => (HAS_FONT.includes(i.type) || i.type === 'task')
      && (!('va' in patch) || canAlignVertically(i)));
    const refit = (loaded = false) => this.board.transact(() => {
      for (const it of items) {
        // One being typed in is measured with what's typed, not yet in the board.
        const now = this.board.get(it.id), typed = this.typed?.id === it.id ? this.typed.text : undefined;
        // A face may finish loading after the user has already changed the style again.
        if (loaded && now && Object.keys(patch).some(key => now[key as keyof Item] !== patch[key as keyof Item])) continue;
        // (A mind map node, its whole size, its neighbours moved along: see fitMind. Measured as now set:
        // within the change, the board still has it as it was.)
        if (now?.type === 'mind') { this.fitMind({ ...now, ...patch }, typed ?? now.text ?? ''); continue; }
        const styled = now?.type === 'text' ? { ...now, ...clearInlineOverrides(now, patch),
          ...(typed !== undefined && { text: typed, ...this.typed?.ranges }) } : now;
        if (styled?.type === 'text' && styled.autoWidth) { this.fitFreeText(styled, typed); continue; }
        if (now?.type === 'text' && now.joint && now.lineLabel) {
          this.board.update(now.id, lineLabelBox({ ...now, ...patch }, typed ?? now.text ?? ''));
          continue;
        }
        if (styled?.type === 'text' && 'fs' in patch && ordinaryText(this, styled)) {
          this.fitFontSize(it, styled);
          continue;
        }
        if (now?.type === 'text' && styled && ('fw' in patch || 'fi' in patch) && !('fs' in patch)) {
          const measured = widthForTextStyle(it, styled, typed);
          const w = measured > now.w ? measured + 1 : now.w;
          const h = fitHeight(styled, typed, w)!;
          if (w !== now.w || h !== now.h) this.fitTo(styled, h, w);
          continue;
        }
        const h = now?.type === 'task' ? fitTask(now, typed !== undefined ? taskTextPatch(now, this.editingCell, typed) ?? {} : {}) : styled && fitHeight(styled, typed);
        if (now && h && h !== now.h) this.fitTo(now, h);
      }
    });
    this.board.transact(() => {
      for (const it of items) {
        // In a table, the cell being typed in takes it on its own; otherwise the whole table, every cell.
        // (A task's size is its description's, see descLook.)
        if (it.type === 'task' && 'fs' in patch) { const { fs, ...rest } = patch; this.board.update(it.id, { ...rest, dfs: fs }); }
        else if (it.type === 'table') this.setTableTextStyle(it, patch);
        else {
          const change = clearInlineOverrides(it, patch);
          const draft = this.typed;
          if (draft?.id === it.id && draft.ranges) {
            const edited = clearInlineOverrides({ ...it, ...draft.ranges, text: draft.text }, patch);
            if ('rs' in edited) draft.ranges.rs = edited.rs;
          }
          if ('tc' in patch || 'mk' in patch || 'to' in patch || 'mo' in patch) this.updateAppearance(it, change);
          else this.board.update(it.id, change);
        }
      }
      // Alignment and paint changes leave the size and position of each object intact.
      if (this.selection.size === 1 || ['ff', 'fs', 'fw', 'fi', 'ls', 'lh'].some(k => k in patch)) refit();
    });
    if (typeof document !== 'undefined' && document.fonts && (patch.ff || 'fw' in patch || 'fi' in patch)) {
      const faces = new Set<string>();
      for (const it of items) {
        const st = fontOf({ ...it, ...patch });
        faces.add(font(20, st.weight, st.family, st.italic));
      }
      const pending = [...faces].filter(f => !document.fonts.check(f));
      if (pending.length) void Promise.all(pending.map(f => document.fonts.load(f))).then(() => refit(true), () => {});
    }
  }

  /** Makes what a tool makes, at its usual size, at a screen point (a tool dragged off the
   *  rail onto the board). Text, tasks and frames open for typing, as when made with the tool. */
  dropItem(tool: Tool, at: Point): void {
    if (tool === 'presentation') return this.addPresentation(this.toWorld(at.x, at.y));
    if (tool === 'timeline') { this.addTimeline(this.toWorld(at.x, at.y)); return; }
    if (tool === 'form') { this.addForm(this.toWorld(at.x, at.y)); return; }
    if (tool === 'embed' || tool === 'mermaid') return requestWebObject(this, { kind: tool, at: this.toWorld(at.x, at.y) });
    if (tool === 'opinion') { this.addOpinion(this.toWorld(at.x, at.y)); return; }
    if (tool === 'todo') { this.addTodo(this.toWorld(at.x, at.y)); return; }
    if (tool === 'poll') { this.addPoll(this.toWorld(at.x, at.y)); return; }
    if (tool === 'calendar') { this.addCalendar(this.toWorld(at.x, at.y)); return; }
    if (tool === 'kanban') { this.addKanban(this.toWorld(at.x, at.y)); return; }
    if (tool === 'header') { this.addHeader(this.toWorld(at.x, at.y)); return; }
    // «Стопка стикеров» (src/labs): a pad of them.
    if (tool === 'pad') { addPad(this, this.toWorld(at.x, at.y)); return; }
    const type = (isPoly(tool) ? 'polygon' : tool) as ItemType;
    if (!DEFAULTS[type]) return;
    const extra: Partial<Item> = isPoly(tool) ? { shape: tool, ...specialShapeSize(tool), ...(tool === 'triangle' && { va: 'bottom' as const }) } : tool === 'table' ? freshTable() : tool === 'mind' ? { text: MIND_TOPIC } : {};
    if (type === 'text') Object.assign(extra, FREE_TEXT);
    if (type === 'mind') Object.assign(extra, mindSize({ ...DEFAULTS.mind, ...extra } as Item));
    const c = this.toWorld(at.x, at.y), d = { ...DEFAULTS[type], ...extra };
    if ((type === 'rect' || type === 'ellipse' || type === 'polygon') && shapeStyle().square) {
      d.w = d.h = Math.max(d.w, d.h);
      Object.assign(extra, { w: d.w, h: d.h });
    }
    if (tool === 'rect') Object.assign(extra, this.rectPlacementOrigin(c));
    const it = this.newItem(type, c.x - d.w / 2, c.y - d.h / 2, extra);
    if (type === 'frame' && overlapsFrame(it, this.shown())) return;
    if (type === 'text') it.h = itemTextHeight(it);
    if (type === 'task') Object.assign(it, freshTask(this.board, it, c));
    this.addItem(it);
    this.ringless(it);
    this.setTool('select');
    this.setSelection([it.id]);
    // A new table comes with its pills out ("Перестановка в таблице", src/labs).
    if (type === 'table' && labOn('tableMove')) showGrips(this, it.id);
    if (type === 'text' || type === 'task' || type === 'frame' || type === 'mind') this.startEditing(it.id);
  }

  /** Puts a frame around the selected items (one is enough) with all that goes with them (a mind map
   *  node's branches, what a frame holds), `pad` (40) units clear of them, and opens its title for typing
   *  as a new frame's is. Returns whether there was anything to frame. */
  frameSelection(extra: Partial<Item> = {}, pad = 40): boolean {
    const selected = this.selectedItems();
    if (!canWrap(this.board, selected, extra.comp ? 'component' : 'frame')) return false;
    const held = [...this.carried(selected).keys()].map((id) => this.board.get(id)).filter((i): i is Item => !!i);
    const b = boundsOf(held);
    if (!held.length || !b) return false;
    // Just under the lowest of them, not under everything: a frame they already sit in stays below.
    const z = Math.min(...held.map((i) => i.z)) - 0.5;
    // (Named «Фрейм», the name picked to be typed over.)
    const it = this.newItem('frame', b.x - pad, b.y - pad, { w: Math.round(b.w + pad * 2), h: Math.round(b.h + pad * 2), z, members: [], text: 'Фрейм', ...extra });
    // Only these go in: whatever else lies under the new frame stays out of it.
    this.board.beginGesture();
    // Inside an open component the new wrapper can be as large as its parent.
    // Preserve explicit membership instead of guessing the parent from area.
    const parent = extra.comp && this.board.list().find(f => f.comp && !f.stowed && selected.every(i => f.members?.includes(i.id)));
    if (parent) {
      const members = new Set(selected.map(i => i.id));
      this.board.transact(() => {
        this.board.add({ ...it, members: [...members] });
        this.board.update(parent.id, { members: [...parent.members!.filter(id => !members.has(id)), it.id] });
      });
    } else {
      this.board.add(it);
      this.settle([...held.map((i) => i.id), it.id], it.id);
    }
    this.board.endGesture();
    this.setTool('select');
    this.setSelection([it.id]);
    fitNewItem(this, it);
    this.startEditing(it.id, null, 'all');
    return true;
  }

  /** «Скрыть объект» (src/labs): what's picked out of sight (still picked, its frame showing it), or back. */
  setHidden(on: boolean): void {
    this.board.transact(() => this.selectedItems().forEach((it) => this.board.update(it.id, { hid: on || undefined })));
    this.requestRender();
  }

  canMakeComponent(): boolean {
    return canWrap(this.board, this.selectedItems(), 'component');
  }

  /** Makes a component of what's selected: a component round it, as a frame would be put round it but half as
   *  far off (20); a frame or a group picked, no more then (what was in it in the component); an empty frame
   *  picked on its own, one itself. */
  makeComponent(): boolean {
    if (!this.canMakeComponent()) return false;
    const sel = this.selectedItems(), one = sel.length === 1 ? sel[0] : null;
    // An open component is represented by its live instance inside the new one.
    if (sel.some(i => i.comp)) {
      this.board.beginGesture();
      const ids = sel.map(i => i.comp ? this.addInstance(i.id) ?? i.id : i.id);
      this.setSelection(ids);
      const made = this.frameSelection({ comp: true, text: 'Компонент' }, 20);
      this.board.endGesture();
      return made;
    }
    const frame = one?.type === 'frame' && !one.inst && !one.host ? one : null;
    const held = frame && !frame.comp && !frame.kb && !frame.tl ? membersOf(this.board, frame, this.board.list()).filter((id) => id !== frame.id) : [];
    // (A frame holding nothing, or a component already: one itself.)
    if (frame && !held.length) {
      this.board.update(frame.id, { comp: true, fold: undefined, ...(frame.fold && { w: frame.fold.w, h: frame.fold.h }) });
      this.compHere = frame.id;
      return true;
    }
    // A frame, or a group: no more, a component round what was in it (one undo step).
    const paths = !frame && sel.some((i) => i.gp?.length) ? ungrouped(this.board.list(), this.selection) : null;
    this.board.beginGesture();
    if (frame) {
      this.board.remove([frame.id]);
      this.settle(held);
      this.setSelection(held);
    }
    if (paths) this.board.transact(() => paths.forEach((gp, id) => this.board.update(id, { gp })));
    const made = this.frameSelection({ comp: true, text: 'Компонент' }, 20);
    this.board.endGesture();
    return made;
  }

  /** Cmd (or Control) held: a timeline picked alone framed orange, its step to be changed by its side («Масштаб таймлайна», src/labs). */
  cmdHeld = false;

  /** The cursor asked for, kept a moment before it's shown (CURSOR_WAIT): going along an edge, from it to a
   *  corner, it doesn't flicker; but while something's being dragged, as it's set. */
  private cursorWant = '';
  private cursorTimer = 0;
  setCursor(c: string, immediate = false): void {
    const el = this.canvas;
    if (!el || (!immediate && c === (this.cursorTimer ? this.cursorWant : el.style.cursor))) return;
    clearTimeout(this.cursorTimer);
    this.cursorTimer = 0;
    this.cursorWant = c;
    if (c === el.style.cursor) return;
    if (immediate) { el.style.cursor = c; return; }
    this.cursorTimer = window.setTimeout(() => { this.cursorTimer = 0; if (!this.gesture && this.canvas) this.canvas.style.cursor = this.cursorWant; }, CURSOR_WAIT);
  }

  /** A table line under the pointer, lit (see restOn), coming in blue over LINE_FADE; picked, at once. */
  hotLineSince = 0;
  setHotLine(l: TableLine | null, fade = true): void {
    if (sameLine(l, this.hotLine)) return;
    this.hotLine = l;
    this.hotLineSince = fade ? performance.now() : 0;
    this.requestRender();
  }
  /** What was picked (its ids, sorted, joined) by the «…» by its title («Троеточие у титула», src/labs), or by
   *  anything with «Тихая панель» on: its panel half seen till the pointer's once on it. */
  quietPanel: string | null = null;
  /** Whether `it` is a timeline picked alone, its step to be changed (Cmd held): no half circles then. */
  scalesTimeline(it: Item | undefined | null): boolean {
    return !!it?.tl && this.cmdHeld && labOn('tlScale') && this.selection.size === 1 && this.selection.has(it.id);
  }
  setCmd(on: boolean): void {
    if (on === this.cmdHeld) return;
    this.cmdHeld = on;
    const g = this.gesture;
    if (g?.type === 'link' || (g?.type === 'relink' && g.going)) {
      updateLineTarget(this, g, on);
      this.requestRender();
    }
    if (this.gesture?.type === 'drag') {
      updateMindTarget(this, this.gesture, on);
      if (this.gesture.memberOf) {
        previewComponentDrag(this, this.gesture, on);
        this.requestRender();
      }
    }
    if (this.selection.size === 1 && labOn('tlScale')) this.requestRender();
  }

  /** A component's frame set to `r`, what it holds staying put; its instances along, each as far as its
   *  frame's corner went, so what's in them stays put too (only as much room round it). `air`: room of its own
   *  (see Item.air), or none: hugging what it holds. */
  reframeComponent(id: string, r: Rect, air: boolean | undefined): void {
    const c = this.board.get(id);
    if (!c?.comp) return;
    const x = Math.round(r.x), y = Math.round(r.y), dx = x - c.x, dy = y - c.y;
    this.board.transact(() => {
      this.board.update(id, { x, y, w: Math.round(r.w), h: Math.round(r.h), air });
      if (dx || dy) for (const i of this.board.list()) if (i.inst === id) this.board.update(i.id, { x: i.x + dx, y: i.y + dy });
    });
  }

  /** «Ограничить по содержимому»: a component given room of its own hugging what it holds again (its
   *  instances too). */
  fitComponent(id: string): void {
    const c = this.board.get(id);
    if (!c?.comp) return;
    this.board.beginGesture();
    this.reframeComponent(id, instanceBounds({ ...c, air: undefined }, this.board.list()), undefined);
    this.board.endGesture();
  }

  /** Keep the same slot in the outer component as its child opens and closes. */
  private replaceComponentMember(from: string, to: string): void {
    for (const f of this.board.list()) {
      if (f.type !== 'frame' || f.inst || f.host || !f.members?.includes(from)) continue;
      this.board.update(f.id, { members: f.members.map(id => id === from ? to : id) });
    }
  }

  /** A component's tick: the component turns into an instance where it stands (the one it was brought
   *  out in place of, or a new one), picked, and is put away. */
  addInstance(id: string, closeChildren = true): string | undefined {
    const comp = this.board.get(id);
    if (!comp?.comp || comp.stowed) return;
    // Creation can finish in the same turn, before the title field mounts and
    // subscribes to commit-edit. Never reopen that field over the instance.
    if (this.editingId === id) {
      this.stopEditing();
      if (this.editingId === id) this.editingId = null;
    }
    const was = comp.standsIn ? this.board.get(comp.standsIn) : undefined;
    this.board.beginGesture();
    if (closeChildren) for (const child of comp.members ?? []) {
      if (child !== id && this.board.get(child)?.comp) this.addInstance(child, false);
    }
    let inst: string;
    if (was?.inst === id) {
      this.board.update(was.id, { stowed: undefined, x: comp.x, y: comp.y });
      inst = was.id;
    } else {
      const it = this.newItem('frame', comp.x, comp.y, { w: comp.fold?.w ?? comp.w, h: comp.fold?.h ?? comp.h, inst: id, text: comp.text, members: [], z: comp.z, born: Date.now(), constraints: comp.constraints, nestedAuto: comp.nestedAuto });
      this.board.add(it);
      inst = it.id;
    }
    // The one it turned into is its first instance, unless it has one still.
    const first = comp.first && this.board.get(comp.first)?.inst === id ? comp.first : inst;
    this.replaceComponentMember(id, inst);
    this.board.update(id, { stowed: true, standsIn: undefined, first });
    this.board.endGesture();
    this.setSelection([inst]);
    return inst;
  }

  /** An instance's diamond: its component comes out in its place, to be changed (the instance put away
   *  meanwhile; the component's tick turns it back into it). One out in another's place gives that one back. */
  editComponentAt(instId: string): void {
    const clicked = this.board.get(instId), comp = clicked?.inst ? this.board.get(clicked.inst) : undefined;
    if (!clicked || !comp?.comp) return;
    // Edit the first instance in place. A copy takes us to the original.
    const items = this.board.list(), first = firstInstance(comp, items) ?? clicked;
    // The first instance may itself live inside a closed component. Bring
    // that parent back onto the board before locating its child.
    const parents = pileParents(this.board, items);
    const ownerId = componentAbove(this.board, parents, parents.get(first.id));
    const owner = ownerId && this.board.get(ownerId);
    if (owner && owner.stowed && owner.id !== comp.id) {
      const parent = firstInstance(owner, items);
      if (parent) this.openComponent(owner, parent);
    }
    this.openComponent(comp, this.board.get(first.id) ?? first);
    if (first.id !== clicked.id) this.centerComponent(comp.id);
  }

  private openComponent(comp: Item, inst: Item): void {
    this.board.beginGesture();
    // Stretched as an instance, the component takes that size: what it holds laid out as the instance
    // has it, the instance no longer stretched beyond it.
    const g = inst.grow;
    if (g && (g.w || g.h)) {
      const items = this.board.list(), inside = contents(comp, new Map(items.map((i) => [i.id, i])), items);
      const layout = componentLayout(comp, inside, g);
      this.board.transact(() => {
        for (const it of inside) {
          // Generated parts follow their own instance on the next sync.
          if (it.host && layout.nested.has(it.host)) continue;
          const child = layout.nested.get(it.id);
          if (child && it.inst) {
            const { before, after } = child;
            const grow = { w: (it.grow?.w ?? 0) + after.w - before.w, h: (it.grow?.h ?? 0) + after.h - before.h };
            this.board.update(it.id, { x: it.x + after.x - before.x, y: it.y + after.y - before.y, grow: grow.w || grow.h ? grow : undefined });
            continue;
          }
          const at = layout.at(it);
          const h = it.type === 'text' && !layout.ruleFor(it) ? fitHeight({ ...it, ...at }) : null;
          this.board.update(it.id, { ...at, ...(h && { h }) });
        }
        this.board.update(comp.id, { w: (comp.fold?.w ?? comp.w) + g.w, h: (comp.fold?.h ?? comp.h) + g.h, ...(comp.fold && { fold: undefined }) });
        this.board.update(inst.id, { grow: undefined });
      });
    }
    const before = comp.standsIn ? this.board.get(comp.standsIn) : undefined;
    if (before && before.id !== inst.id) this.board.update(before.id, { stowed: undefined, x: comp.x, y: comp.y });
    // The component and all it holds moved to where the instance stands, unfolded.
    const now = this.board.get(comp.id)!, dx = inst.x - now.x, dy = inst.y - now.y;
    this.board.transact(() => {
      for (const [id, o] of this.carried([now])) this.board.update(id, { x: o.x + dx, y: o.y + dy });
      this.board.update(comp.id, { stowed: undefined, standsIn: inst.id, ...(now.fold && { fold: undefined, w: now.fold.w, h: now.fold.h }) });
      this.replaceComponentMember(inst.id, comp.id);
      this.board.update(inst.id, { stowed: true });
    });
    this.board.endGesture();
    this.setSelection([comp.id]);
  }

  /** An instance back as its component is: what was changed in it (its own text, colours…) let go. */
  resetCopy(instId: string): void {
    const copies = this.board.list().filter((i) => i.host === instId && i.ovr?.length);
    if (!copies.length) return;
    this.board.transact(() => copies.forEach((c) => this.board.update(c.id, { ovr: undefined })));
    this.syncNow();
  }

  /** Detaches the selected instances from their components: what's in each becomes ordinary items, as
   *  they are, their own text and colours too, with no frame round them, and they're left picked. */
  detachInstances(): void {
    const insts = this.selectedItems().filter((i) => i.inst);
    if (!insts.length) return;
    // What was in it stays where it is, its own now, without the instance's frame round it.
    const freed: string[] = [];
    // One step to undo, the items put in the frames they lie in included.
    this.board.beginGesture();
    this.board.transact(() => {
      for (const inst of insts) {
        for (const c of this.board.list().filter((i) => i.host === inst.id)) {
          this.board.update(c.id, { from: undefined, host: undefined, ovr: undefined });
          freed.push(c.id);
        }
        this.board.remove([inst.id]);
      }
    });
    this.settle(freed);
    this.board.endGesture();
    this.setSelection(freed);
  }

  /** «Титул в объектах» (src/labs/header.ts), «Отвязать от объекта»: each picked one its icon, title and
   *  description, each an item of its own where it was (the texts as boxes), picked. */
  /** Cmd+Shift+F or Cmd+Shift+G: the picked frames (plain ones: not a component, an instance, a kanban or a timeline) taken
   *  away, what they held left where it is, on the board or in the frame round them, picked; one step to undo. */
  unframe(): void {
    const frames = this.selectedItems().filter(canUnframe);
    if (!frames.length) return;
    const ids = new Set(frames.map((f) => f.id)), held = frames.flatMap((f) => membersOf(this.board, f, this.board.list())).filter((id) => !ids.has(id));
    this.board.beginGesture();
    this.board.remove([...ids]);
    this.settle(held);
    this.board.endGesture();
    this.setSelection(held);
  }

  detachHeaders(): void {
    // (Not one tied to a kanban or timeline: that stays one with it.)
    const heads = this.selectedItems().filter((i) => i.hd && !i.tie);
    if (!heads.length) return;
    const freed: Item[] = [];
    for (const it of heads) {
      const l = headerLayout(it), at = (r: { x: number; y: number }) => ({ x: Math.round(it.x + r.x), y: Math.round(it.y + r.y) });
      freed.push(this.newItem('icon', at(l.icon).x, at(l.icon).y, { w: l.icon.w, h: l.icon.h, icon: it.icon ?? 'kanban', color: it.color ?? 'blue' }));
      freed.push(this.newItem('text', at(l.title).x, at(l.title).y, { w: Math.round(l.title.w), h: Math.ceil(l.title.h), fs: 24, fw: 700, tb: true, text: headerTitle(it) }));
      if (it.desc) freed.push(this.newItem('text', at(l.desc).x, at(l.desc).y, { w: Math.round(l.desc.w), h: Math.ceil(l.desc.h), fs: 20, tb: true, text: headerDescription(it) }));
    }
    // One step to undo, the items put in the frames they lie in included.
    this.board.beginGesture();
    this.board.transact(() => {
      freed.forEach((f) => this.board.add(f));
      this.board.remove(heads.map((h) => h.id));
    });
    this.settle(freed.map((f) => f.id));
    this.board.endGesture();
    this.setSelection(freed.map((f) => f.id));
  }

  /** Picks instance `id`'s component (brought back, if it was put away) and brings it into view, gliding there. */
  goToComponent(id: string): void {
    const comp = this.board.get(this.board.get(id)?.inst ?? '');
    if (!comp?.comp || comp.obj) return;
    if (comp.stowed) return this.editComponentAt(id);
    this.setSelection([comp.id]);
    this.centerComponent(comp.id);
  }

  private centerComponent(id: string): void {
    const comp = this.board.get(id);
    if (!comp) return;
    const bounds = instanceBounds(comp, this.board.list());
    flyTo(this, cameraFor(this, bounds, 0.5, Math.max(this.cam.z, 1)));
  }

  /** Adds (+1) or removes (-1) the last column or row of the selected tables. */
  changeTable(axis: 'col' | 'row', delta: 1 | -1): void {
    this.board.transact(() => {
      // (One in a document's text, «Таблица в документе»: within its text and a page, see inDocLimit.)
      for (const it of this.selectedItems()) {
        const p = it.type === 'table' && !it.calendar ? inDocLimit(it, withCount(it, axis, delta)) : null;
        if (p) this.board.update(it.id, p);
      }
    });
  }

  /** The links selected. */
  selectedLinks(): Link[] {
    return [...this.selection].map((id) => this.board.getLink(id)).filter((l): l is Link => !!l);
  }

  /** How the selected links run: straight, in right angles, or (undefined) in a smooth curve. */
  setLinkStyle(style: LinkStyle | undefined): void {
    const links = this.selectedLinks();
    if (!links.length || links.some((l) => !l.mind)) {
      this.linkStyle = style;
      writeJSON(LINK_STYLE_KEY, style ?? null);
    }
    this.board.beginGesture();
    if (links.length) this.previewLinkStyle();
    for (const l of links) this.board.setLinkStyle(l.id, style);
    this.board.endGesture();
    this.emit();
    this.requestRender();
  }

  /** Ctrl+↑ (dir 1) or Ctrl+↓ (-1): each picked item a layer up or down, past the next one over (or
   *  under) it that isn't picked, those between keeping their order. */
  /** «Группы» (src/labs/groups.ts): what's picked made one group (within the one it's all in), or the
   *  group picked undone (a level of it: what's in it stays in the groups within it). */
  group(): void {
    const paths = grouped(this.board.list(), this.selectedItems().filter((i) => !i.host));
    if (!paths) return;
    this.board.transact(() => paths.forEach((gp, id) => this.board.update(id, { gp })));
    this.emit();
  }

  ungroup(): boolean {
    const paths = ungrouped(this.board.list(), this.selection);
    if (!paths) return false;
    const first = paths.keys().next().value;
    const removed = first && this.board.get(first)?.gp?.find(g => !paths.get(first)?.includes(g));
    this.board.transact(() => {
      paths.forEach((gp, id) => this.board.update(id, { gp }));
      if (removed) for (const item of this.board.list()) {
        if (!item.groupPins?.[removed]) continue;
        const pins = { ...item.groupPins };
        delete pins[removed];
        this.board.update(item.id, { groupPins: Object.keys(pins).length ? pins : undefined });
      }
    });
    this.emit();
    return true;
  }

  shiftZ(dir: 1 | -1): void {
    if (labOn('piles')) { this.shiftPiles(dir); return; }
    const list = this.board.list().filter((i) => !i.host), picked = new Set(this.selectedItems().map((i) => i.id));
    if (!picked.size) return;
    const z = list.map((i) => i.z), at = [...list];
    const kept = (i: Item) => i.type === 'task' && !!i.tv;
    const meet = (a: Item, b: Item) => { const p = boxOf(a), q = boxOf(b); return p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h; };
    for (const it of dir > 0 ? [...list].reverse() : list) {
      if (!picked.has(it.id)) continue;
      const i = at.indexOf(it);
      let j = i + dir;
      while (j >= 0 && j < at.length && (picked.has(at[j].id) || !meet(it, at[j]))) j += dir;
      // Nothing it lies over (or under) that way: up or down past the next one all the same.
      if (j < 0 || j >= at.length) { j = i + dir; while (j >= 0 && j < at.length && picked.has(at[j].id)) j += dir; }
      if (j < 0 || j >= at.length) continue;
      // (Opened tasks stay over everything else, see setView in model/task.ts: neither goes past the other.)
      if (kept(at[j]) !== kept(it)) continue;
      at.splice(i, 1);
      at.splice(j, 0, it);
    }
    const zs = rising(z);
    this.board.transact(() => at.forEach((it, k) => { if (it.z !== zs[k]) this.board.update(it.id, { z: zs[k] }); }));
  }

  /** These bottom to top, as drawn. */
  private ranked(items: Item[]): Item[] {
    const at = new Map(stacked(this.board, this.board.list()).map((it, i) => [it.id, i]));
    return [...items].sort((a, b) => (at.get(a.id) ?? 0) - (at.get(b.id) ?? 0));
  }

  /** «Кучки» (src/labs): shiftZ among what's in the same pile (or none), each with all its pile. */
  private shiftPiles(dir: 1 | -1): void {
    const list = this.board.list().filter((i) => !i.host), parents = pileParents(this.board, list), picked = new Set(this.selectedItems().map((i) => i.id));
    if (!picked.size) return;
    const kids = new Map<string | null, Item[]>();
    for (const it of pileOrder(this.board, list, parents)) { const p = parents.get(it.id) ?? null; kids.set(p, [...(kids.get(p) ?? []), it]); }
    const kept = (i: Item) => i.type === 'task' && !!i.tv;
    const meet = (a: Item, b: Item) => { const p = boxOf(a), q = boxOf(b); return p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h; };
    const overrides = new Map<string, boolean | undefined>();
    for (const at of kids.values()) {
      for (const it of dir > 0 ? [...at].reverse() : [...at]) {
        if (!picked.has(it.id)) continue;
        const i = at.indexOf(it);
        let j = i + dir;
        while (j >= 0 && j < at.length && (picked.has(at[j].id) || !meet(it, at[j]))) j += dir;
        if (j < 0 || j >= at.length) { j = i + dir; while (j >= 0 && j < at.length && picked.has(at[j].id)) j += dir; }
        if (j < 0 || j >= at.length || kept(at[j]) !== kept(it)) continue;
        at.splice(i, 1);
        at.splice(j, 0, it);
        // Crossing the boundary by hand puts the moved item in its neighbour’s band.
        for (let k = j - dir; k >= 0 && k < at.length; k -= dir) {
          const other = at[k];
          if (stackLayer(other) !== stackLayer(it) || kept(other) !== kept(it)) continue;
          const above = overrides.has(other.id) ? overrides.get(other.id) ?? !!other.doodle : floatsAbove(other);
          overrides.set(it.id, above === !!it.doodle ? undefined : above);
          break;
        }
      }
    }
    // Their places as they're now drawn, each pile together, given the same heights as before.
    const out: Item[] = [], put = (p: string | null) => (kids.get(p) ?? []).forEach((it) => { out.push(it); put(it.id); });
    put(null);
    const z = rising(list.map((i) => i.z).sort((a, b) => a - b));
    this.board.transact(() => out.forEach((it, k) => {
      const floatAbove = overrides.has(it.id) ? overrides.get(it.id) : it.floatAbove;
      if (it.z !== z[k] || it.floatAbove !== floatAbove) this.board.update(it.id, { z: z[k], floatAbove });
    }));
  }

  bringToFront(manual = true): void {
    let z = this.board.maxZ();
    // (Each with all its pile, «Кучки», src/labs, as they're drawn.)
    const items = this.ranked(this.pileOf(this.selectedItems()));
    this.board.transact(() => items.forEach((it) => this.board.update(it.id, { z: ++z, ...(manual && this.selection.has(it.id) ? { floatAbove: true } : {}) })));
  }

  sendToBack(): void {
    let z = this.board.minZ();
    const items = this.ranked(this.pileOf(this.selectedItems())).reverse();
    this.board.transact(() => items.forEach((it) => this.board.update(it.id, { z: --z, ...(this.selection.has(it.id) ? { floatAbove: false } : {}) })));
  }

  private cellCopyData() {
    if (!this.cells.length || this.editingId || this.selection.size !== 1 || !labOn('tableCopy')) return;
    const source = this.selectedItems()[0];
    const cellBlock = source && copyCellBlock(source, this.cells);
    if (!cellBlock) return;
    // A quick click on the destination after ⌘C is not a double-click to edit the table.
    this.lastTap = { id: '', t: 0 };
    return JSON.stringify({ cellBlock });
  }

  private rememberCopy(data: string) {
    this.clipboard = data;
    try { localStorage.setItem(CLIP_KEY, this.clipboard); } catch { /* too big or not allowed: this board's own then */ }
    this.pasted = null;
  }

  /** Keep copies here, in this browser (for another board or tab), and on the system clipboard. */
  copy(includeCells = true): boolean {
    const data = (includeCells && this.cellCopyData()) || this.copyData();
    if (!data) return false;
    this.rememberCopy(data);
    void navigator.clipboard?.writeText?.(CLIP_MARK + data).catch(() => {});
    return true;
  }

  /** What's picked, with the links among them, as copied. */
  private copyData(): string | null {
    // (A header and what it's tied to, src/labs/header.ts, only together.)
    // (With all a frame, kanban or timeline holds too, «Кучки», src/labs.)
    const items = this.withCopies(this.pileOf(this.selectedItems()));
    if (!items.length) return null;
    const ids = new Set(items.map((i) => i.id));
    return JSON.stringify({ items, links: this.board.linkList().filter((l) => ids.has(l.from) && ids.has(l.to)) });
  }

  /** What was copied: here, or on another board or tab of this browser. */
  private copied(): string | null {
    if (this.clipboard) return this.clipboard;
    try { return localStorage.getItem(CLIP_KEY); } catch { return null; }
  }

  /** Whether something's been copied, to paste. */
  hasClipboard(): boolean { return !!this.copied(); }

  /** Ctrl+V: what was copied (or `text`, copied elsewhere) pasted with its middle under the pointer, or
   *  in the middle of the screen with the pointer off the board; again at the same spot, a step further. */
  /** Text copied anywhere, pasted on the board as a text, under the pointer (in the screen's middle), picked. */
  pasteText(text: string, look: Pick<Item, 'ff' | 'fs' | 'rs'> = {}): void {
    const sp = this.pointerAt ?? { x: this.width / 2, y: this.height / 2 }, w = this.toWorld(sp.x, sp.y);
    const it = this.newItem('text', Math.round(w.x), Math.round(w.y), { text: text.replace(/\r\n?/g, '\n').trim(), w: 360, ...look });
    it.h = itemTextHeight(it);
    this.addItem(it);
    this.setSelection([it.id]);
  }

  pasteHere(text?: string): void {
    if (text) this.clipboard = text;
    const sp = this.pointerAt ?? { x: this.width / 2, y: this.height / 2 };
    const n = this.pasted && Math.hypot(this.pasted.x - sp.x, this.pasted.y - sp.y) < 4 ? this.pasted.n + 1 : 0;
    this.pasted = { ...sp, n };
    const w = this.toWorld(sp.x, sp.y), step = (30 * n) / this.cam.z;
    this.paste(0, { x: w.x + step, y: w.y + step });
  }

  /** Pastes what was copied `offset` from where it was, or with its middle at the board point `at`. */
  /** (`grow`: copies made beside what they're of, a timeline they're on grown to take them, «Таймлайн растёт».) */
  paste(offset = 30, at?: Point, grow = false): void {
    const clip = this.copied();
    if (!clip) return;
    let data: { items: Item[]; links: Link[]; cellBlock?: unknown };
    try { data = JSON.parse(clip); } catch { return; }
    if (data?.cellBlock) return pasteCellBlock(this, data.cellBlock);
    if (!Array.isArray(data?.items) || !data.items.length) return;
    data.links ??= [];
    const b = at && boundsOf(data.items);
    if (at && b) {
      const dx = Math.round(at.x - b.x - b.w / 2), dy = Math.round(at.y - b.y - b.h / 2);
      data.items = data.items.map((i) => ({ ...i, x: i.x + dx, y: i.y + dy }));
      data.links = data.links.map((l) => (l.via ? { ...l, via: l.via.map((p) => ({ x: p.x + dx, y: p.y + dy })) } : l));
      offset = 0;
    }
    // Into the layer picked ("Слои", src/labs), wherever they were cut or copied from.
    if (labOn('layers')) { const ly = newItemLayer(this.board); data.items = data.items.map((i) => ({ ...i, ly })); }
    const { items, links, map } = this.insertCopies(data.items, data.links, offset);
    if (grow && labOn('tlGrow')) growTimelines(this.board, data.items, map);
    // Copies land in the frame they're pasted into, unless they came with their own.
    const held = new Set(items.flatMap((i) => i.members ?? []));
    this.settle(items.filter((i) => !held.has(i.id)).map((i) => i.id));
    // Paste again lands one step further.
    if (!at) this.clipboard = JSON.stringify({ items, links });
    // (Picked, but what a folded frame among them holds: out of sight, no frames of their own nor a panel for it.)
    const away = foldedIn(items);
    // (Nor the tables in a document's text copied with it, «Таблица в документе»: they go with it anyway, and
    // those on its other pages, out of sight, would show their frames over the page it shows.)
    const docs = new Set(items.filter((i) => i.type === 'page').map((i) => i.id));
    const hiddenSlides = items.some(i => i.slides) ? this.hidden() : undefined;
    this.setSelection(items.filter(i => !away.has(i.id) && !hiddenSlides?.has(i.id) && !(i.inDoc && docs.has(i.inDoc))).map(i => i.id));
  }

  /** Puts copies of items, and of the links among them, on the board (see copiesOf). */
  private insertCopies(src: Item[], srcLinks: Link[], offset: number, whole = false) {
    const made = copiesOf(src, srcLinks, offset, this.board.maxZ(), whole);
    this.board.transact(() => {
      made.items.forEach((it) => this.board.add(it));
      made.links.forEach((l) => this.board.addLink(l));
    });
    return made;
  }

  /** Items with what the instances among them hold, so their copies keep what was changed in them. */
  private withCopies(items: Item[]): Item[] {
    const ids = new Set(items.map((i) => i.id));
    return [...items, ...this.board.list().filter((i) => i.host && ids.has(i.host) && !ids.has(i.id))];
  }

  /** Shared: Alt-drag leaves the dragged items where they are and drags copies of them instead. */
  dragCopies(orig: Map<string, Point>): Map<string, Point> {
    const items = this.withCopies([...orig.keys()].map((id) => this.board.get(id)).filter((i): i is Item => !!i));
    const ids = new Set(items.map((i) => i.id));
    const links = this.board.linkList().filter((l) => ids.has(l.from) && ids.has(l.to));
    const { items: copies, map } = this.insertCopies(items, links, 0);
    this.setSelection([...this.selection].map((id) => map.get(id)).filter((id): id is string => !!id));
    return new Map(copies.map((c) => [c.id, { x: c.x, y: c.y }]));
  }

  /** The copy of what's picked beside it, level with it: one in a column of its like (two or more one
   *  under another), the last of it, under it as far as the last two are apart; one in a row of them, past
   *  the row's last alike; else (one with its like under it too), right of it, 24 off. */
  /** «Линия в пустоту» (src/labs): an unseen point at `p` for a line's end let go on nothing; its id. */
  addLineEnd(p: Point): string {
    const it = this.newItem('rect', Math.round(p.x), Math.round(p.y), { w: 0, h: 0, color: 'none', sc: 'none', text: '', pt: true });
    this.board.add(it);
    return it.id;
  }

  /** «Полукруги на рамке» (src/labs): a copy of what's picked beside it that way (see towardOffset), picked. */
  duplicateToward(side: Side): void {
    const keep = this.clipboard, data = this.copyData();
    if (!data) return;
    const b = boundsOf((JSON.parse(data) as { items: Item[] }).items), one = this.selectedItems()[0];
    if (!b || !one) return;
    // (Nothing if that place is taken: a copy made before, say.)
    const d = towardOffset(one, side, this.shown());
    if (!d) return;
    const at = { x: b.x + b.w / 2 + d.x, y: b.y + b.h / 2 + d.y };
    this.clipboard = data;
    this.paste(0, at, true);
    this.clipboard = keep;
  }

  /** «Копия стрелками» (src/labs): Alt+arrow, a copy of what's picked that way (see arrowCopyAt), picked. */
  duplicateArrow(dx: number, dy: number): void {
    if (duplicateTableLines(this, dx, dy)) return;
    const keep = this.clipboard, data = this.copyData();
    if (!data) return;
    // (Past what's in sight only: not what folded frames hold, out of sight.)
    const hidden = this.hidden(), all = this.board.list().filter((i) => !hidden.has(i.id));
    const at = arrowCopyAt(all, (JSON.parse(data) as { items: Item[] }).items, this.selectedItems().filter((i) => !i.host), dx, dy);
    if (!at) return;
    this.clipboard = data;
    this.paste(0, at, true);
    this.clipboard = keep;
  }

  duplicate(): void {
    if (duplicateTableLines(this)) return;
    // Not copied: what was copied before stays to be pasted.
    const keep = this.clipboard, data = this.copyData();
    if (!data) return;
    const items = (JSON.parse(data) as { items: Item[] }).items, b = boundsOf(items);
    if (!b) return;
    const picked = this.selectedItems().filter((i) => !i.host), one = picked.length === 1 ? picked[0] : null;
    const line = one && (lineOf(one, this.board.list(), 'y') ?? lineOf(one, this.board.list(), 'x'));
    // (By what's seen of it: a folded frame by its bar, not what it holds.)
    const away = foldedIn(items), s = boundsOf(items.filter((i) => !away.has(i.id))) ?? b;
    let at = { x: s.x + s.w * 1.5 + DUPLICATE_GAP + (b.x + b.w / 2 - s.x - s.w / 2), y: b.y + b.h / 2 };
    // (Down a column only from its last: one with its like under it goes right of it, as one on its own.)
    if (one && line && (line.axis === 'x' || line[line.length - 1] === one)) {
      const [prev, last] = line.slice(-2), down = line.axis === 'y';
      const gap = down ? last.y - prev.y - prev.h : last.x - prev.x - prev.w;
      // (Its copy's own corner there, what's copied with it, an instance's contents past its frame say, where it is to that.)
      const cx = b.x + b.w / 2 - one.x, cy = b.y + b.h / 2 - one.y;
      at = down ? { x: last.x + cx, y: last.y + last.h + gap + cy } : { x: last.x + last.w + gap + cx, y: last.y + cy };
    }
    this.clipboard = data;
    this.paste(0, at, true);
    this.clipboard = keep;
  }

  /** Each explicit auto-layout resets both axes of spacing, in one undo step. */
  tidyMind(id: string): void {
    const moves = tidyBranches(id, this.board.list()), root = this.board.get(id);
    this.board.beginGesture();
    this.board.transact(() => {
      moveMindInserts(this, moves);
      moves.forEach((pt, k) => this.board.update(k, pt));
      // (Laid out afresh from its central topic: folding lays out round what's folded again.)
      if (root?.type === 'mind' && !root.parent && root.mhand) this.board.update(id, { mhand: undefined });
    });
    startMindTidy(this, id);
    this.board.endGesture();
  }

  clearBoard(): void {
    this.board.replaceAll([], []);
    // Comments go too, and come back with the board's undo (one Ctrl+Z for both).
    this.outside.push({ undo: clearComments(this.board), depth: this.board.undoManager.undoStack.length, along: true });
    this.setSelection([]);
    this.zoomCenter(1 / this.cam.z);
  }

  /** Adds a step outside the board: Ctrl+Z (or the undo button) undoes it once the board's later
   *  changes are undone. */
  addOutsideStep(undo: () => void): () => void {
    const step = { undo, depth: this.board.undoManager.undoStack.length };
    this.outside.push(step);
    this.emit();
    // Dismissing a temporary panel manually must not consume the next Undo.
    return () => {
      const at = this.outside.indexOf(step);
      if (at < 0) return;
      this.outside.splice(at, 1);
      if (!this.outside.length) this.emit();
    };
  }

  undo(): void {
    if (this.editingId) this.stopEditing();
    const last = this.outside[this.outside.length - 1];
    if (last?.along && this.board.undoManager.undoStack.length === last.depth) {
      this.board.undo();
      this.outside.pop();
      last.undo();
      return;
    }
    if (last && this.board.undoManager.undoStack.length <= last.depth) {
      this.outside.pop();
      last.undo();
      this.emit();
      return;
    }
    this.board.undo();
  }

  redo(): void {
    this.board.redo();
  }

  /* ---------- text editing ---------- */

  /** Opens an item's text for typing; for a table, one cell's (the first unless given). */
  startEditing(id: string, cell?: number | null, caret: Editor['editCaret'] = 'all', todoPart?: Editor['todoPart']): void {
    const it = this.board.get(id);
    if (it?.type === 'formula') { this.openFormula(id); return; }
    // (Nor a shape with no typing in it, «Без текста», nor a form: it's typed into by its fields.)
    if (!it || !EDITABLE.includes(it.type) || isLocked(it) || it.nt || it.form || it.poll || it.webObject || it.opinion || (it.todo && !labOn('todoList'))) return;
    // Commit the previous field before switching between title and description.
    if ((it.type === 'task' || it.hd) && this.editingId === id && this.editingCell !== (cell ?? null)) window.dispatchEvent(new Event('planx:commit-edit'));
    this.todoText = undefined;
    this.todoDraft = undefined;
    this.todoPart = todoPart;
    this.editCaret = caret;
    this.newFeedbackLine = undefined;
    this.editingId = id;
    if (it.type === 'mind') {
      this.hotLink = null;
      this.related = null;
      this.hotPlus = null;
      this.mindHover = null;
      this.touch.ring = null;
      this.setCursor('default', true);
    }
    this.editingCell = it.type === 'table' || it.todo ? cell ?? 0 : it.type === 'task' || it.hd ? cell ?? null : null;
    // An empty cell goes on as the last one was set ("Таблица помнит формат", src/labs).
    if (it.type === 'table' && labOn('tableLook')) carryCellFormat(this, it, this.editingCell!);
    // (A header tied to a kanban or timeline, src/labs/header.ts, never picked: typed in, nothing is.)
    // Edit the text in place while the selection outline stays on the entire card.
    const host = it.host ? this.board.get(it.host) : undefined;
    const target = host && this.cardParts(host)?.text.id === id ? host.id : id;
    this.selection = new Set(it.tie || it.todo ? [] : [target]);
    this.presence?.setSelection([...this.selection]);
    this.emit();
    this.requestRender();
  }

  finishTodo(next: number | null = null, draft?: TodoDraft): void {
    if (next === null) this.editingId = null;
    this.editingCell = next;
    this.editCaret = 'end';
    this.todoPart = undefined;
    this.todoText = undefined;
    this.todoDraft = draft;
    if (this.hotPlus?.startsWith('todo:')) this.hotPlus = null;
    this.emit();
    this.requestRender();
  }

  /** What's typed so far in the item being typed in (see previewText). */
  private typed: { id: string; text: string; stickyAuthor?: string; ranges?: Pick<Item, 'rs' | 'links'>; label?: { source: Item; item: Item }; feedback?: Item } | null = null;

  /** Move ranges on every edit so two changes on opposite sides of a word preserve its style. */
  textRanges(it: Item, text: string): Partial<Item> {
    const draft = this.typed?.id === it.id && this.typed.ranges && text !== it.text ? this.typed : null;
    const source = draft?.ranges ?? it, before = draft?.text ?? it.text ?? '';
    return { rs: remapLinks(before, text, source.rs), links: remapLinks(before, text, source.links) };
  }

  /** The canvas and the input share a local preview without publishing a half-typed override. */
  instanceTextDraft(it: Item, text: string): Item {
    const draft = this.typed?.id === it.id && this.typed.text === text ? this.typed : null;
    if (draft?.label?.source === it) return draft.label.item;
    const size = naturalTextSize({ ...it, ...(draft ? draft.ranges : this.textRanges(it, text)), text });
    const item = { ...it, ...instanceTextBox(it, size) };
    if (draft) draft.label = { source: it, item };
    return item;
  }

  /** Preview the sticky byline before committing the text.
   *  A task as it's drawn while typed in: with what's typed so far, so what's under the part being
   *  typed in moves down as it grows (a subtask emptied kept till it's done with). */
  private withTyped(items: Item[], label?: Item): Item[] {
    const t = this.typed, cell = this.editingCell;
    if (this.editingId && this.board.get(this.editingId)?.todo)
      return items.map(it => it.id === this.editingId ? todoView(this, it) : it);
    if (!t || t.id !== this.editingId || (cell && !t.text.trim())) return items;
    return items.map((it) => {
      if (it.id !== t.id) return it;
      if (label) return label;
      if (it.type === 'sticky') return { ...it, text: t.text, stickyAuthor: it.stickyAuthor ?? t.stickyAuthor };
      if (it.type !== 'task') return it;
      const patch = taskTextPatch(it, cell, t.text);
      return patch ? { ...it, ...patch } : it;
    });
  }

  /** How big a block of code may grow as it's typed or pasted in: to the screen's lower and right edges. */
  private codeRoom(it: Item): { w: number; h: number } {
    const end = this.toWorld(this.width, this.height);
    return { w: end.x - it.x, h: end.y - it.y };
  }

  /** Called by the text overlay with its final value. */
  commitText(id: string, text: string): void {
    const label = this.editingId === id ? this.editLinkLabel : undefined;
    const draft = this.typed?.id === id ? this.typed : null;
    if (draft) this.typed = null;
    const it = this.board.get(id);
    const cell = this.editingCell;
    if (this.editingId === id) { this.editingId = null; this.editingCell = null; }
    if (it) {
      // Trimming a file's final newline would turn opening and closing it into an edit and a refit.
      let value = it.code ? text : text.replace(/\s+$/, '');
      const trimBox = !it.tb && (!it.host || freeInstanceText(it)) && ordinaryText(this, it);
      // Keep the paragraph of the last embedded object, even when its text is empty.
      const placed = it.type === 'page' ? Math.max(0, ...(it.rs ?? []).filter((r) => r.o).map((r) => r.s)) : 0;
      if (placed > value.length) value = text.slice(0, placed);
      const labelChange = label && it.links && it.type !== 'page'
        ? { links: remapLinkLabel((it.type === 'task' ? it.desc : it.text) ?? '', value, it.links, label) } : {};
      if (it.hd) {
        // «Титул в объектах» (src/labs): its title or its description, as tall as they then take (tied to
        // a kanban or timeline, a line of title).
        setHeaderTyping(null);
        if (it.tie) value = value.replace(/\s*\n\s*/g, ' ');
        const patch: Partial<Item> = cell === 0 ? { desc: value } : { text: value }, h = headerFit(it, patch);
        if (value !== (cell === 0 ? it.desc ?? '' : it.text ?? '') || (draft && h !== it.h)) this.board.update(id, { ...patch, h });
      } else if (it.type === 'task') {
        // Its title, its description or a subtask (see model/task.ts); as tall as it then takes.
        // (Refit even with nothing new: it may have grown for what was typed past the end, now dropped.)
        const patch = taskTextPatch(it, cell, value), h = fitTask(it, patch ?? {});
        if (patch || h !== it.h) this.board.update(id, { ...patch, ...labelChange, h });
      } else if (it.type === 'table') {
        if (cell !== null && value !== (it.cells?.[cell] ?? '')) {
          const cells = [...(it.cells ?? [])];
          cells[cell] = value;
          this.board.update(id, { cells: Array.from(cells, (c) => c ?? '') });
        }
      } else if (it.type === 'text' && it.joint && it.lineLabel) {
        const original = this.lineDraft?.id === id ? this.lineDraft.link : null;
        if (original) this.lineDraft = null;
        this.board.transact(() => {
          if (!value.trim()) {
            const restore = original ? [] : rejoined(this, new Set([id]));
            this.board.remove([id]);
            if (original?.mindVirtual && original.mind) this.board.resetMindLink(original.mind);
            for (const l of restore) if (this.board.get(l.from) && this.board.get(l.to)) this.board.addLink(l);
          } else {
            this.board.update(id, { text: value, ...lineLabelBox(it, value),
              ...(it.links && { links: remapLinks(it.text ?? '', value, it.links) }), ...labelChange,
              ...(it.rs && { rs: remapLinks(it.text ?? '', value, it.rs) }) });
            this.settle([id]);
          }
        });
        if (original) {
          this.board.endGesture();
          if (!value.trim() && this.board.getLink(original.id)) this.setSelection([original.id]);
        }
      } else if (it.type === 'text' && !value.trim() && it.host) {
        // In an instance it stays, with nothing in it (its component would only make it again).
        this.board.transact(() => {
          if (it.text) this.board.update(id, { text: '', ...labelChange });
          fitFeedback(this, { ...it, text: '' });
        });
      } else if (it.type === 'text' && !value.trim()) {
        this.board.remove([id]);
        this.selection.delete(id);
      } else if (it.type === 'frame' && it.inst && !it.inst.startsWith('@') && this.board.get(it.inst)) {
        // An instance renamed («Переименовать»): its component, and with it all its instances (see
        // model/components.ts); nothing typed, as it was.
        if (value.trim() && value !== (it.text ?? '')) this.board.transact(() => { this.board.update(it.inst!, { text: value }); this.board.update(id, { text: value }); });
      } else if (trimBox && !it.host && value === it.text) {
        // Even unchanged text can have a wider box from a paste or a previous edit.
        const { w, h } = textContentSize(it);
        if (w !== it.w || h !== it.h) this.fitTo(it, h, w);
      } else if (value !== (it.text ?? '')) {
        // Links on parts of it move with what's typed (see model/textLinks.ts).
        const patch: Partial<Item> = { text: value, ...mindFit(this, it, value), ...(it.fold && { w: foldedSize(value).w }), ...(it.links && { links: remapLinks(it.text ?? '', value, it.links) }), ...(it.rs && { rs: remapLinks(it.text ?? '', value, it.rs) }) };
        if (it.type === 'sticky' && !it.stickyAuthor && !it.text?.trim() && value.trim()) patch.stickyAuthor = draft?.stickyAuthor ?? stickyWriter();
        if (draft?.ranges) {
          patch.rs = remapLinks(draft.text, value, draft.ranges.rs);
          patch.links = remapLinks(draft.text, value, draft.ranges.links);
        }
        // Trimming the temporary typing line turns the preceding newline into a
        // virtual one. A normal text range would disappear with that newline.
        if (it.type === 'page' && text === it.text && value.length === placed) {
          const last = it.rs?.find(r => r.o && r.s === placed);
          if (last?.o) patch.rs = setPara(value, patch.rs, placed, placed, 'o', last.o);
        }
        Object.assign(patch, labelChange);
        const styled = it.type === 'text' ? { ...it, ...patch } : it;
        const size = trimBox ? textContentSize(styled) : it.type === 'text' && it.autoWidth && !it.tb ? naturalTextSize(styled, value) : null;
        const h = size?.h ?? fitHeight(styled, value);
        if (h) Object.assign(patch, size ?? { h }, this.fitPosition(it, size?.w ?? it.w, h));
        if (it.code) Object.assign(patch, codeFit(it, value, this.codeRoom(it)));
        const moves = h ? pushedBelow(it, h - it.h, this.board.list()) : new Map<string, Point>();
        this.board.transact(() => {
          this.board.update(id, patch);
          fitFeedback(this, styled);
          moves.forEach((pt, k) => this.board.update(k, pt));
        });
        // A mind map node that grew makes room among its neighbours, as while it was typed in (those
        // of its level only).
        const dw = (patch.w ?? it.w) - it.w, dh = (patch.h ?? it.h) - it.h;
        if (it.type === 'mind' && (dw || dh)) {
          const moves = makeRoom(id, dw, dh, this.board.list());
          this.board.transact(() => moves.forEach((pt, k) => this.board.update(k, pt)));
        }
      } else if (it.host && this.feedbackView().cards.has(it.host)) {
        fitFeedback(this, it);
      } else if (it.ovr?.includes('h') && !it.ovr.includes('text')) {
        // A copy in an instance typed in and left as it was goes back to its component's height.
        this.board.update(id, { ovr: it.ovr.filter((k) => k !== 'h') });
      }
    }
    // Branches made one after another by Tab (centred on their node as they come): once the typing
    // ends there (and doesn't go on in the next one), Tab goes round them again.
    if (this.tabRun) {
      queueMicrotask(() => {
        if (this.tabStep) { this.tabStep = false; return; }
        this.tabRun = null;
        // («Ровная ветка после плюсов», src/labs: laid out as they came already, see addMindNode; only what
        // their text has changed.)
        if (this.board.get(id)?.parent) this.glide(labOn('mindSpread') ? spreadCousins(id, this.board.list(), labOn('mindOut')) : addChild(id, this.board.list(), labOn('mindOut')));
      });
    }
    this.emit();
    this.requestRender();
  }

  /** «Стопка стикеров» (src/labs): a sticker let go over its pad, gone from the board, drawn gliding back onto it
   *  (to `to`) over 300 ms. */
  private homing: { it: Item; to: Point; since: number } | null = null;
  homeSticker(it: Item, to: Point): void {
    this.homing = { it, to, since: performance.now() };
    this.requestRender();
  }
  private homed(items: Item[]): Item[] {
    const h = this.homing;
    if (!h) return items;
    const t = Math.min(1, (performance.now() - h.since) / 300), k = 1 - (1 - t) ** 3;
    if (t >= 1) { this.homing = null; return items; }
    this.requestRender();
    return [...items, { ...h.it, x: h.it.x + (h.to.x - h.it.x) * k, y: h.it.y + (h.to.y - h.it.y) * k }];
  }

  /** Moves things to new places, drawn gliding there from where they were over 300 ms. */
  glide(moves: Map<string, Point>): void {
    if (!moves.size) return;
    this.glides = new Map([...moves.keys()].map((id) => { const it = this.board.get(id)!; return [id, { x: it.x, y: it.y }]; }));
    this.glideFrom = performance.now();
    this.board.transact(() => moves.forEach((pt, k) => this.board.update(k, pt)));
    this.requestRender();
  }

  /** Where things gliding are drawn now: on the way from where they were to where they are. */
  private gliding(): ((it: Item) => Item) | null {
    if (!this.glides.size) return null;
    const t = Math.min(1, (performance.now() - this.glideFrom) / 300), k = 1 - (1 - t) ** 3;
    if (t >= 1) { this.glides.clear(); return null; }
    this.requestRender();
    return (it) => {
      const from = this.glides.get(it.id);
      return from ? { ...it, x: from.x + (it.x - from.x) * k, y: from.y + (it.y - from.y) * k } : it;
    };
  }

  private fitFreeText(it: Item, text?: string): void {
    const { w, h } = this.editingId === it.id ? naturalTextSize(it, text) : textContentSize(it);
    if (w !== it.w || h !== it.h) this.fitTo(it, h, w);
  }

  /** Keep the line breaks of a manually sized text block, including when only one word changes. */
  fitFontSize(before: Item, after: Item): void {
    if (after.autoWidth || !after.text) return;
    const measured = widthForTextStyle(before, after, after.text);
    const old = textContentSize({ ...before, text: after.text });
    // Scale the available line width with the base size. For a local edit only the
    // measured content changes. Preserve any extra room drawn below the text.
    const ratio = (after.fs ?? 20) / (before.fs ?? 20);
    const w = ratio === 1 ? measured + Math.max(0, before.w - old.w)
      : Math.max(measured, before.w * ratio);
    const h = itemTextHeight(after, after.text, w) + (before.tb ? Math.max(0, before.h - old.h) : 0);
    if (w !== after.w || h !== after.h) this.fitTo(after, h, w);
  }

  private fitPosition(it: Item, w: number, h: number) {
    if (it.type === 'text' && w !== it.w) {
      const align = alignOf(it), fraction = align === 'center' ? .5 : align === 'right' ? 1 : 0;
      return resizedFrom(it, w, h, (it.w - w) * fraction, 0);
    }
    return it.rot ? resizedAt(it, w, h) : {};
  }

  private fitTo(it: Item, h: number, w = it.w): void {
    const moves = pushedBelow(it, h - it.h, this.board.list());
    // A copy in an instance keeps the height it's typed to, as its component's sync would set it back
    // until its new text is in (see commitText).
    const own = it.host && !it.ovr?.includes('h') ? { ovr: [...(it.ovr ?? []), 'h'] } : {};
    this.board.transact(() => {
      this.board.update(it.id, { h, ...(w !== it.w && { w }), ...this.fitPosition(it, w, h), ...own });
      moves.forEach((pt, k) => this.board.update(k, pt));
    });
  }

  /** Live text while typing, so a text item or a task grows (or shrinks back) as you type and others see it. */
  previewText(id: string, text: string, typedRuns?: Item['rs']): void {
    let it = this.board.get(id);
    if (it?.type === 'sticky') {
      const previous = this.typed?.id === id ? this.typed : null;
      const author = it.stickyAuthor ?? previous?.stickyAuthor ?? (it.text?.trim() || !text.trim() ? undefined : stickyWriter());
      this.typed = { id, text, stickyAuthor: author };
      if (Boolean((previous?.text ?? it.text)?.trim()) !== Boolean(text.trim())) this.requestRender();
      return;
    }
    const ranges = it?.type === 'text' && (it.rs || it.links || typedRuns) ? this.textRanges(it, text) : undefined;
    if (ranges && typedRuns) ranges.rs = typedRuns.length ? typedRuns : undefined;
    this.typed = { id, text, ranges };
    // A new callout keeps its roomy input until the first commit. Reopened cards
    // follow the draft locally without adding a board edit for each keystroke.
    if (it?.type === 'text' && it.host && this.feedbackView().cards.has(it.host) && (it.text || this.board.get(it.host)?.grow)) {
      this.typed.feedback = { ...it, ...ranges, text };
      return this.requestRender();
    }
    if (it && ranges) it = { ...it, ...ranges, text };
    // «Титул в объектах» (src/labs): as tall as what's typed takes, its description under its title.
    if (it?.hd) {
      setHeaderTyping(id, this.editingCell, text);
      const h = headerFit(it);
      if (h !== it.h) this.board.update(id, { h });
      this.requestRender();
      return;
    }
    // A task as tall as what's typed in its part takes.
    if (it?.type === 'task') {
      const patch = taskTextPatch(it, this.editingCell, text) ?? {}, h = fitTask(it, { ...patch, ...(this.editingCell && !text.trim() && { subs: it.subs }) });
      if (h !== it.h) this.board.update(id, { h });
      return;
    }
    if (it?.type === 'text' && it.joint && it.lineLabel) {
      this.board.update(id, lineLabelBox(it, text));
      return;
    }
    // An instance previews its draft locally. Other clients still have the committed text
    // and would otherwise keep restoring its measured width while the author types.
    if (it && freeInstanceText(it)) return this.requestRender();
    if (it?.type === 'text' && it.autoWidth) return this.fitFreeText(it, text);
    const h = it && fitHeight(it, text);
    if (it && h && h !== it.h) this.fitTo(it, h);
    // A block of code ("Код", src/labs) grows with it.
    const fit = it?.code ? codeFit(it, text, this.codeRoom(it)) : null;
    if (fit) this.board.update(id, fit);
    if (it?.type === 'mind') this.fitMind(it, text);
  }

  /** A mind map node as big as its text takes (typed, or set bigger or smaller on the text panel): growing
   *  (a line taller, or wider under its parent), it moves its neighbours along, so nothing overlaps. */
  private fitMind(it: Item, text: string): void {
    const fit = mindFit(this, it, text), dw = (fit.w ?? it.w) - it.w, dh = (fit.h ?? it.h) - it.h;
    if (!dw && !dh && fit.x === it.x && fit.y === it.y) return;
    // Worked out with it at its new size, as it'll be.
    const moves = dw || dh ? makeRoom(it.id, dw, dh, this.board.list().map((i) => (i.id === it.id ? { ...i, ...fit } : i))) : new Map<string, Point>();
    this.board.transact(() => {
      this.board.update(it.id, fit);
      moves.forEach((pt, k) => this.board.update(k, pt));
    });
  }

  /** Adds a node to a mind map (see mindOps.ts). */
  addMindNode(fromId: string, kind: MindAdd, byPlus = false): void { addMindNode(this, fromId, kind, byPlus); }

  /** Takes away an emptied mind map node (see mindOps.ts). */
  removeMindNode(id: string): void { removeMindNode(this, id); }
  undoMindNode(id: string): void { undoMindNode(this, id); }

  /** Shared: typing stops (the overlay listens for this and commits its value). */
  stopEditing(): void {
    if (this.editingId) window.dispatchEvent(new CustomEvent('planx:commit-edit'));
  }

  /* ---------- frames and what's in sight ---------- */

  private inSight() {
    const version = this.board.getVersion(), lv = layersVersion(), pt = pagesTurned() + presentationVersion(this.board);
    if (this.sight?.version !== version || this.sight.lv !== lv || this.sight.pt !== pt) {
      const items = this.board.list(), hidden = hiddenIn(this.board, items);
      // Hidden layers ("Слои", src/labs): out of sight, their links too.
      const layered = hiddenByLayers(this.board, items);
      for (const id of layered) hidden.add(id);
      // A board title follows the object's visibility. Keep it out of document text while the table is embedded.
      for (const i of items) if (i.tie && (hidden.has(i.tie) || this.board.get(i.tie)?.inDoc)) hidden.add(i.id);
      // A table put in a document's text on a page it doesn't show, out of sight («Таблица в документе», src/labs).
      for (const i of items) if (i.inDoc && (hidden.has(i.inDoc) || offPage(i, (id) => this.board.get(id)))) hidden.add(i.id);
      for (const id of mindJoints(this.board.linkList(), hidden)) hidden.add(id);
      // How many nodes each folded mind map node hides, each way.
      const get = (id: string) => this.board.get(id), folded = new Map<string, Map<Way, number>>(), foldSources = new Map<string, string>();
      for (const i of items) {
        if (i.type !== 'mind' || (!i.collapsed && !i.foldedWays)) continue;
        const counts = new Map<Way, number>();
        for (const [way, ids] of foldedAway(i, items, get)) {
          counts.set(way, ids.length);
          // The first direct child supplies the colour when several branches share a badge.
          const child = ids.length ? get(ids[0]) : undefined;
          foldSources.set(i.id + ':' + way, (child ?? i).id);
        }
        folded.set(i.id, counts);
      }
      // (What can't be seen isn't in sight either: not picked, by a click or a box, nor shown all of.)
      // (Nor what a hidden pile holds, «Кучки», src/labs, its links neither.)
      const piled = pileHidden(items, (id) => this.board.get(id));
      // The card rectangle defines its bounds and hit area even with no visible paint.
      const shown = stacked(this.board, items.filter(i => !hidden.has(i.id) && !piled.has(i.id)
        && (!unseen(i) || (i.type === 'rect' && i.host && this.cardParts(this.board.get(i.host))?.shape.id === i.id))));
      const edges = branchEdges(shown, get), visible = new Set(shown.map((it) => it.id));
      const links = linksIn(this.board, items, hidden).filter((l) => !piled.has(l.from) && !piled.has(l.to)
        && !layered.has(l.from) && !layered.has(l.to)).map((l) => l.mind ? { ...l, mindEdge: edges.get(l.mind) } : l);
      const edited = new Set(links.map((l) => l.mind));
      const automatic = labOn('mindLines') ? shown.flatMap((child) => {
        const parent = child.type === 'mind' && child.parent && visible.has(child.parent) ? get(child.parent) : undefined;
        return parent?.type === 'mind' && !edited.has(child.id) ? [mindLink(child, parent, get, edges.get(child.id))] : [];
      }) : [];
      this.sight = { version, lv, pt, hidden, layered, folded, foldSources, shown, feedback: shown.filter(i => i.feedbackCard && visible.has(i.feedbackCard)), order: new Map(shown.map((it, i) => [it.id, i])), links: [...automatic, ...links] };
    }
    return this.sight;
  }

  /** Shared: everything folded frames hold and folded mind map nodes hide, out of sight. */
  hiddenLayerIds(): ReadonlySet<string> { return this.inSight().layered; }
  hidden(): Set<string> { return this.inSight().hidden; }

  /** Shared: how many nodes each folded mind map node hides, each way. */
  folded(): Map<string, Map<Way, number>> { return this.inSight().folded; }

  /** How far out each folded node's count is (0…1, by `id:way`): from the "+" (which shows only with
   *  the node's buttons) to the chevron's place, out with the picked node's buttons as they fade in,
   *  back as smoothly once they're gone. */
  private slideOut(plusFade: number): Map<string, number> {
    const now = performance.now(), out = new Map<string, number>();
    const picked = this.plusNode()?.id ?? null;
    for (const [id, ways] of this.folded()) {
      for (const way of ways.keys()) {
        const key = `${id}:${way}`, to = id === picked ? plusFade : 0, was = this.slides.get(key) ?? { v: to };
        let v = to;
        if (to < was.v) {
          const from = was.from ?? was.v, since = was.since ?? now;
          v = Math.max(to, from * (1 - (now - since) / PLUS_FADE));
          this.slides.set(key, { v, from, since });
          if (v > to) this.requestRender();
        } else this.slides.set(key, { v });
        out.set(key, v * v * (3 - 2 * v));
      }
    }
    this.slid = out;
    return out;
  }


  private projected?: ReturnType<typeof feedbackView>;
  feedbackView() {
    const { shown, feedback } = this.inSight();
    const zoom = feedback.length && labOn('fixedFeedback') ? this.cam.z : 1;
    const draft = this.typed?.id === this.editingId ? this.typed?.feedback : undefined;
    if (this.projected?.items !== shown || this.projected.zoom !== zoom || this.projected.draft !== draft) {
      this.projected = feedbackView(shown, feedback, zoom, draft);
    }
    return this.projected;
  }

  shown(): Item[] { return this.feedbackView().shown; }
  viewItem(id: string) { return this.feedbackView().byId.get(id) ?? this.board.get(id); }

  /** Callout cards fit their text. Their outline has no resize grip or connector tabs. */
  hasSelectionHandles(it: Item | null | undefined): it is Item {
    return !!it && !isLocked(it) && !(it.inst && this.feedbackView().cards.has(it.id));
  }

  /** Shared: the links as they're seen, those into folded frames led to their bars. */
  shownLinks(): Link[] { return this.inSight().links; }

  /** An item below both ends doesn't intercept clicks on the visible connector. */
  linkAt(p: Point, under: Item | null): Link | null {
    if (under && this.feedbackView().anchors.has(under.host ?? under.id)) return null;
    const { links, order } = this.inSight();
    const above = under && under.type !== 'frame' ? order.get(under.id) ?? Infinity : -1;
    if (above >= order.size - 1 && above >= 0) return null;
    return hitLink(links, id => this.board.get(id), p, this.cam.z, order, above);
  }

  /** Shared: what a frame holds. */
  membersOf(f: Item): string[] { return membersOf(this.board, f, this.board.list()); }

  /** Shared: these items with what the frames among them hold and the mind map branches, each with
   *  where it is now. */
  carried(sel: Item[]): Map<string, Point> { return carried(this.board, sel, this.board.list()); }

  /** These with their piles («Кучки», src/labs): all the frames, kanbans and timelines among them hold,
   *  and the headers tied to them (those always). */
  pileOf(items: Item[]): Item[] {
    const ids = labOn('piles') || items.some(it => it.slides) ? new Set(this.carried(items).keys()) : new Set(items.map((i) => i.id));
    return [...withTies(this.board.list(), ids)].map((id) => this.board.get(id)).filter((i): i is Item => !!i);
  }

  /** Shared: the selected items plus what the selected frames hold (but those locked in place). */
  dragSet(items: Item[], of: Set<string> = this.selection): Map<string, Point> {
    // What's in an instance moves only with it: one picked in it takes the whole instance along.
    // (A header and what it's tied to, src/labs/header.ts, only together.)
    const picked = withTies(items, of);
    const sel = new Map(items.filter((i) => picked.has(i.id)).map((i) => i.host ? this.board.get(i.host) : i)
      .filter((i): i is Item => !!i && !heldInPlace(i, items)).map((i) => [i.id, i]));
    // (And the tables put in the text of the documents carried, a frame's say, with them as they go: not
    // left behind till they're let go, «Таблица в документе».)
    for (const [id, line] of this.feedbackView().cards) {
      if (!sel.has(id) && !sel.has(line.id)) continue;
      if (sel.size === 1 && sel.has(id)) continue;
      const card = this.board.get(id);
      if (!card || heldInPlace(card, items) || heldInPlace(line, items)) {
        sel.delete(id); sel.delete(line.id);
      } else {
        sel.set(id, card); sel.set(line.id, line);
      }
    }
    const out = carried(this.board, [...sel.values()], items);
    for (const i of items) if (i.inDoc && out.has(i.inDoc) && !out.has(i.id)) out.set(i.id, { x: i.x, y: i.y });
    return out;
  }

  /** Shared: puts each of these items in the frame it lies in, or out of frames (see settled). */
  settle(ids: Iterable<string>, fresh?: string, componentBoxes?: ReadonlyMap<string, Rect>): void {
    const lists = settled(this.board, ids, fresh, componentBoxes);
    this.board.transact(() => lists.forEach((members, f) => {
      const deck = this.board.get(f);
      if (deck?.slides?.length) {
        const prior = new Set(deck.members);
        const slideId = activeSlide(this.board, deck);
        for (const id of members) if (!prior.has(id)) this.board.update(id, { slideId });
      }
      this.board.update(f, { members });
    }));
  }

  /** Shared: adds a newly made item: into the frame it's made in; a new frame takes in what lies inside it. */
  addItem(it: Item): void {
    this.board.add(it);
    this.settleNew(it.id);
  }

  /** Shared: a new item goes into the frame it's in; a new frame takes in what lies inside it. */
  settleNew(id: string): void {
    const it = this.board.get(id);
    if (!it) return;
    fitNewItem(this, it);
    if (it.type !== 'frame') { this.settle([id]); return; }
    const hidden = this.hidden();
    this.settle([...this.board.list().filter((i) => i.id !== id && !hidden.has(i.id) && pointInRect(center(i), it)).map((i) => i.id), id], id);
  }

  /** Folds a frame into a bar with its title, what it holds hidden away, or unfolds it again. */
  setFolded(id: string, fold: boolean): void {
    const f = this.board.get(id);
    if (f?.type !== 'frame' || !!f.fold === fold) return;
    // Old boards may contain a collapsed component. Always let it open again.
    if (fold && !isOrdinaryFrame(f)) return;
    if (fold) {
      // It keeps a list of what it holds from then on, so nothing new slips in under the bar.
      this.board.update(id, { fold: { w: f.w, h: f.h }, ...foldedSize(f.text ?? ''), members: this.membersOf(f) });
      const hidden = this.hidden();
      this.setSelection([...this.selection].filter((s) => !hidden.has(s)));
    } else {
      this.board.update(id, { w: f.fold!.w, h: f.fold!.h, fold: undefined });
    }
    this.requestRender();
  }

  /** Folds away all that grows from a mind map node's branches growing `way` (all of them, but a
   *  central topic's), or unfolds them again. */
  setCollapsed(id: string, way: Way, on: boolean): void {
    const it = this.board.get(id);
    if (it?.type !== 'mind') return;
    this.board.update(id, folding(it, way, on));
    if (on) {
      const hidden = this.hidden();
      this.setSelection([...this.selection].filter((s) => !hidden.has(s)));
    }
    this.requestRender();
  }

  /** What the look into a folded frame shows, in a w × h view (see peekView). */
  peekScene(id: string, w: number, h: number, dpr: number, pad = 24, padY = pad): Scene | null {
    return this.theme ? peekView(this.board, id, this.theme, w, h, dpr, pad, padY) : null;
  }

  /* ---------- pointer input ---------- */

  /**
   * Hand a drag started in a text field to the board, keeping the original press position.
   */
  dragFromText(id: string, from: { x: number; y: number }, e: PointerEvent): void {
    if (!this.canvas || this.gesture) return;
    const item = this.board.get(id);
    if (!item || isLocked(item)) return;
    const before = item.todo ? todoView(this, item) : undefined;
    this.stopEditing();
    const r = this.canvas.getBoundingClientRect(), start = this.toWorld(from.x - r.left, from.y - r.top);
    try { this.canvas.setPointerCapture(e.pointerId); } catch { /* the pointer's already gone */ }
    this.pointers.set(e.pointerId, this.local(e));
    const current = this.board.get(id);
    if (before && current?.todo && pressTodo(this, current, start, before, true)) {
      this.onPointerMove(e);
      return;
    }
    this.setSelection([id]);
    this.gesture = { type: 'drag', start, orig: this.dragSet(this.board.list()), moved: false, id, dbl: false };
    this.onPointerMove(e);
  }

  /** Shared: where an event is on the canvas, in screen pixels. */
  local(e: PointerEvent | WheelEvent): Point {
    const r = this.canvas!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  private onPointerMove(e: PointerEvent): void {
    if (!this.pointers.size) {
      const wasTouch = this.byFinger;
      this.touch.use(e);
      if (wasTouch !== this.byFinger) this.requestRender();
    }
    const sp = this.local(e);
    const w = this.toWorld(sp.x, sp.y);
    this.pointerAt = sp;
    // During a captured pen stroke the board doesn't need hover, link or placement checks.
    if (offlineApp && e.pointerType === 'pen' && this.gesture?.type === 'draw' && this.pointers.has(e.pointerId)) {
      this.pointers.set(e.pointerId, sp);
      moveGesture(this, this.gesture, e, sp, w);
      return;
    }
    // A drag that started on a rail carries its own preview, even over the canvas.
    this.draggingFromOutside = !!(e.buttons & 1) && !this.pointers.has(e.pointerId);
    this.sendCursor(w);
    const tip = this.gesture?.type === 'feedback' && this.gesture.part === 'tip' ? this.gesture.line.id
      : !this.gesture ? feedbackTipAt(this, w) : undefined;
    if (tip !== this.hotFeedback) { this.hotFeedback = tip; this.requestRender(); }
    updateCursor(this, w, e.altKey);
    // ("Перо" draws on to the pointer, the eraser's circle follows it.)
    if (nibPoints() || this.tool === 'eraser' || this.placementTool()) this.requestRender();
    if (!this.pointers.has(e.pointerId) || !this.gesture) return;
    this.pointers.set(e.pointerId, sp);
    moveGesture(this, this.gesture, e, sp, w);
  }

  private onPointerUp(e: PointerEvent): void {
    this.draggingFromOutside = false;
    if (!this.pointers.has(e.pointerId)) return;
    this.touch.cancelHold();
    this.pointers.delete(e.pointerId);
    const g = this.gesture, off = this.offComponent;
    this.offComponent = null;
    // A pinch ends when the last finger is off.
    if (g?.type === 'pinch') { if (!this.pointers.size) this.gesture = null; return; }
    if (g) {
      this.gesture = null;
      this.canvas?.classList.remove('panning');
      this.setMoving(false);
      endGesture(this, g, e);
      if (g.type === 'draw') this.requestRender();
      // Clear the date badge even when releasing the pointer makes no further board change.
      if ((g.type === 'drag' || g.type === 'resize') && this.board.get(g.id)?.type === 'task') this.requestRender();
      if ((g.type === 'rotate' && g.smart) || (g.type === 'pathNode' && g.original?.shapeLine && this.tool === 'select' && !this.byFinger)) {
        const p = this.local(e);
        updateCursor(this, this.toWorld(p.x, p.y), e.altKey);
      }
      this.setPicking(false);
      this.setLinking(false);
      // («Канбан»: what was let go in one, or out of one, in its place.)
      if (labOn('kanban')) tidyKanbans(this.board);
    }
    // Let go where it was pressed, off the component being changed: done with it (a drag isn't, to bring something into it).
    if (off && e.type !== 'pointercancel') {
      const sp = this.local(e);
      if (Math.hypot(sp.x - off.x, sp.y - off.y) < 4) this.finishComponentHere(off.id);
    }
  }

  private sendCursor(w: Point): void {
    const now = performance.now();
    if (!this.presence || now - this.lastCursorSent < 40) return;
    this.lastCursorSent = now;
    this.presence.setCursor({ x: Math.round(w.x), y: Math.round(w.y) });
  }
}
