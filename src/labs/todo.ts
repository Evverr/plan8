import { resizedAt, toLocal, type Point } from '../canvas/geometry';
import { boardImage } from '../canvas/pictures';
import type { Theme } from '../canvas/renderer';
import { oneLine, widthOf } from '../canvas/task';
import { font, wrapText } from '../canvas/text';
import type { Editor } from '../editor/editor';
import { interfaceText, currentLocale } from '../i18n/english';
import { drawIcon, ICON_BY_ID } from '../icons/icons';
import { luminance, shade } from '../model/color';
import { boardTones, darkSwatch, darkTodo, textContrast } from '../model/boardColors';
import { frameFillColor } from '../model/frame';
import { FILLS, uid, type Item } from '../model/types';
import { GLIDE_MS, glideLeft } from './kanban';
import { pageShown, showPage } from './docPage';
import circle from './todo/circle.svg';
import plus from './todo/plus.svg';

type Rows = NonNullable<Item['todo']>;
export const TODO_SIZE = { w: 376, h: 480 };
const DEFAULT_STRIPE = .9;
export const newTodo = (): Partial<Item> => ({ ...TODO_SIZE, todo: [], text: '', color: '#ffffff', rad: 10, sc: 'green', so: DEFAULT_STRIPE, sw: 2, nt: false });
export const TODO_STEP = 40;
// Keep some room for the label even on a narrow card.
export const todoIndent = (width: number, depth = 0) => Math.min(depth * 27, Math.max(0, width - 148));
const activeCircle = boardImage(circle), add = boardImage(plus);
// The source circle already has 60% alpha.
const RING_ALPHA = .6;
// The second contour is the tick cut out of the completed circle.
const checked = ICON_BY_ID.get('circle-check-solid')!.paths[0].d;
let tick: Path2D | undefined;
export const TODO_TOP = 22, TODO_LEFT = 5;
const LINE = 17, MENU = 40;
const HEADING_GAP = 12, FIRST_HEADING_GAP = -2, HEADING_LINE = 22;
const BEFORE_DIVIDER = 6, AFTER_DIVIDER = 8;
const HEADING_X = 23;
type Heading = { top: number; height: number; labels: string[] };
const BRANCH_X = 31, BRANCH_Y = 42.5, COUNT_X = 50;
const checkLeft = (done = false) => BRANCH_X - (done ? 9 : 10) - 3;

// When indentation is capped, use the gap below the parent ring instead of covering the child's ring.
function chevronAt(width: number, rows: Rows, parent: number, childTop: number) {
  const offset = todoIndent(width, rows[parent].depth);
  const compact = todoIndent(width, rows[parent + 1].depth) - offset < 22;
  return { x: TODO_LEFT + offset + BRANCH_X, y: childTop + (compact ? -4 : 16), compact };
}

// A row exists on the board only after it has been filled in. Edit by id so that a
// concurrent deletion or insertion above the field can't change a different task.
export type TodoDraft = { after: string; depth: number };

export function todoIndex(rows: Rows, id?: string, draft?: TodoDraft) {
  if (id) return rows.findIndex(row => row.id === id);
  if (!draft) return rows.length;
  const anchor = rows.findIndex(row => row.id === draft.after);
  return anchor < 0 ? -1 : anchor + 1;
}

export function afterBranch(rows: Rows, i: number) {
  const depth = rows[i].depth ?? 0;
  let end = i + 1;
  while (end < rows.length && (rows[end].depth ?? 0) > depth) end++;
  return end;
}

const startsGroup = (row: Rows[number]) => !row.depth && (!!row.heading || !!row.breakBefore);
const emptyGroup = (row?: Rows[number]) => !!row?.heading && !row.text && !row.depth;

function groupEnd(rows: Rows, start: number) {
  let end = start + 1;
  while (end < rows.length && !startsGroup(rows[end])) end++;
  return end;
}

function bareTask(row: Rows[number]) {
  if (!row.heading && !row.breakBefore) return row;
  const task = { ...row };
  delete task.heading;
  delete task.breakBefore;
  return task;
}

export function editTodo(rows: Rows, id: string | undefined, value: string, action: 'save' | 'delete' | 'duplicate', draft?: TodoDraft): Rows {
  const text = value.trim(), i = todoIndex(rows, id, draft);
  if (i < 0 || (!id && (action === 'delete' || !text))) return rows;
  if (action === 'save' && id && rows[i].text === text) return rows;
  const next = rows.slice();
  if (!id) next.splice(i, 0, { id: uid(), text, done: false, depth: draft?.depth ?? 0 });
  else next[i] = { ...rows[i], text };
  const end = afterBranch(next, i);
  if (action === 'delete' || !text) {
    // Only an explicit deletion removes the branch. Clearing a label keeps its children.
    if (action === 'delete') next.splice(i, end - i);
    else {
      for (let j = i + 1; j < end; j++) next[j] = { ...next[j], depth: next[j].depth! - 1 };
      next.splice(i, 1);
    }
    if (startsGroup(rows[i])) {
      if (next[i] && !startsGroup(next[i])) {
        next[i] = { ...next[i], heading: rows[i].heading, breakBefore: rows[i].breakBefore };
      } else if (rows[i].heading) {
        next.splice(i, 0, { id: rows[i].id, heading: rows[i].heading, text: '', done: false });
      }
    }
  } else if (action === 'duplicate') {
    next.splice(end, 0, ...next.slice(i, end).map(row => ({ ...bareTask(row), id: uid() })));
  }
  return next;
}

// A new section starts with just the chosen branch. Renaming keeps its existing members.
// Use the same boundaries for the local draft and the saved list.
function setHeading(rows: Rows, i: number, heading: string) {
  const row = rows[i];
  rows[i] = { ...row, heading };
  delete rows[i].breakBefore;
  if (row.heading) return;
  const end = afterBranch(rows, i);
  if (rows[end] && !startsGroup(rows[end])) rows[end] = { ...rows[end], breakBefore: true };
}

export function editTodoHeading(rows: Rows, i: number, value: string, action: 'save' | 'delete' | 'duplicate'): Rows {
  const row = rows[i], title = action === 'delete' ? '' : value.trim();
  if (!row || row.depth || (action !== 'duplicate' && title === (row.heading ?? ''))) return rows;
  const next = rows.slice();
  if (!title) {
    const end = groupEnd(rows, i);
    const followsSection = i > 0 && !!rows.slice(0, i).reverse().find(startsGroup)?.heading;
    // Without this heading the following standalone tasks no longer need a second gap.
    if (rows[end]?.breakBefore && (!emptyGroup(row) || !followsSection)) next[end] = bareTask(rows[end]);
    if (emptyGroup(row)) next.splice(i, 1);
    else {
      next[i] = bareTask(row);
      if (followsSection) next[i].breakBefore = true;
    }
  } else {
    setHeading(next, i, title);
    if (action === 'duplicate') {
      const end = groupEnd(next, i);
      next.splice(end, 0, ...next.slice(i, end).map(r => ({ ...r, id: uid() })));
    }
  }
  return next;
}

// Indices always refer to the stored sequence. A closed branch uses just one
// small line for its count, regardless of the number of levels beneath it.
export function todoLayout(rows: Rows, width = TODO_SIZE.w) {
  const lines: { i: number; top: number; blockTop: number; heading?: Heading; parent?: number; count: number; labels: string[]; height: number }[] = [];
  let top = TODO_TOP;
  for (let i = 0; i < Math.max(1, rows.length);) {
    const row = rows[i];
    const parent = i && (row.depth ?? 0) > (rows[i - 1].depth ?? 0) ? i - 1 : undefined;
    const count = row?.collapsed ? afterBranch(rows, i) - i - 1 : 0;
    const blockTop = top;
    if (i && row?.breakBefore && !row.heading) top += 12; // 20px after a category, including the usual 8px gap.
    let heading: Heading | undefined;
    if (row?.heading !== undefined && !row.depth) {
      const labels = wrapText(row.heading, width - TODO_LEFT - HEADING_X - MENU - 7, t => widthOf(t, 18, 400));
      top += i === 0 ? FIRST_HEADING_GAP : HEADING_GAP;
      heading = { top, height: 12 + HEADING_LINE * labels.length, labels };
      top += heading.height + BEFORE_DIVIDER + AFTER_DIVIDER;
    }
    // Match the textarea's left edge, menu strip and inner padding (including its border).
    const room = width - TODO_LEFT - todoIndent(width, row?.depth) - 50 - MENU - 7;
    const text = row?.text ?? interfaceText('Сделать');
    const labels = room < 32 ? [oneLine(text, room, 14, 400)]
      : wrapText(text, room, t => widthOf(t, 14, 400));
    const extra = LINE * (labels.length - 1);
    lines.push({ i, top, blockTop, heading, parent, count, labels, height: 32 + extra });
    top += TODO_STEP + extra + (count ? 20 : 0);
    i += count + 1;
  }
  const lastEmpty = emptyGroup(rows.at(-1));
  // The visible plus ends 23px below its row's top. Leave 20px beneath it.
  const lastPlusTop = lastEmpty ? lines[lines.length - 1].top : top;
  return { lines, plusTop: top, lastEmpty, height: lastPlusTop + 23 + 20 };
}

export function todoCount(n: number) {
  if (currentLocale() === 'en') return n + (n === 1 ? ' subitem' : ' subitems');
  const last = n % 10, teens = n % 100 >= 11 && n % 100 <= 14;
  return n + ' ' + (!teens && last === 1 ? 'подпункт' : !teens && last >= 2 && last <= 4 ? 'подпункта' : 'подпунктов');
}

// Like a document, each viewer can turn pages independently.
export function todoRows(it: Item): Rows {
  const page = it.todoPages?.length ? pageShown(it) : 0;
  return page ? it.todoPages![page - 1] : it.todo!;
}

export function canAddTodoPage(rows: Rows) {
  return rows.filter(row => row.text.trim()).length >= 8;
}

export function hasTodoPageMenu(it: Item, rows: Rows) {
  return pageShown(it) > 0 || canAddTodoPage(rows);
}

export function addTodoPage(editor: Editor, id: string) {
  const it = editor.board.get(id);
  if (!it?.todo || !canAddTodoPage(todoRows(it))) return;
  const todoPages = [...(it.todoPages ?? []), []];
  editor.board.update(id, { todoPages });
  editor.finishTodo();
  showPage(id, todoPages.length);
  editor.startEditing(id, 0, 'end');
}

export function deleteTodoPage(editor: Editor, id: string, page: number) {
  const it = editor.board.get(id);
  if (!it?.todo || !it.todoPages || page < 1 || page !== pageShown(it)) return;
  const todoPages = it.todoPages.filter((_, n) => n !== page - 1);
  editor.board.update(id, fitTodoPages(it, { todoPages }));
  showPage(id, page - 1);
  editor.finishTodo();
}

// Share the local draft's position between painting, hover, and hit testing.
export function todoView(ed: Editor, it: Item) {
  const i = ed.editingCell;
  if (!it.todo || ed.editingId !== it.id || i === null || ed.todoPart === 'pageMore') return it;
  const todo = todoRows(it).slice();
  // The empty page already has a first line. Keep the plus on that same field until typing starts.
  if (!todo.length && !ed.todoText) return it;
  if (ed.editingTodoHeading && todo[i])
    setHeading(todo, i, ed.todoText ?? todo[i].heading ?? '');
  else if (ed.todoDraft || i >= todo.length)
    todo.splice(i, 0, { id: '', text: ed.todoText ?? '', done: false, depth: ed.todoDraft?.depth ?? 0 });
  else if (ed.todoText !== undefined) todo[i] = { ...todo[i], text: ed.todoText };
  else return it;
  return { ...it, ...todoPatch(it, todo) };
}

// Use the tallest page so turning a page never moves the controls under the list.
export function todoHeight(it: Item, width = it.w) {
  let h = todoLayout(it.todo!, width).height;
  for (const rows of it.todoPages ?? []) h = Math.max(h, todoLayout(rows, width).height);
  return h;
}

export function todoBase(it: Item) {
  if (it.todoH !== undefined) return it.todoH;
  return it.h > TODO_SIZE.h && it.h === todoHeight(it) ? TODO_SIZE.h : it.h;
}

export function todoPatch(it: Item, todo: Rows): Partial<Item> {
  const page = it.todoPages?.length ? pageShown(it) : 0;
  return fitTodoPages(it, page ? { todoPages: it.todoPages!.map((rows, n) => n === page - 1 ? todo : rows) } : { todo });
}

function fitTodoPages(it: Item, patch: Pick<Item, 'todo' | 'todoPages'>): Partial<Item> {
  const todoH = todoBase(it);
  const h = Math.max(todoH, todoHeight({ ...it, ...patch }));
  return h === it.h ? patch : { ...patch, todoH, h, ...resizedAt(it, it.w, h) };
}

type TodoHit = { i: number; part: 'text' | 'check' | 'add' | 'fold' | 'expand' | 'more' | 'pageMore' | 'heading' | 'headingMore'; onContent?: boolean };
export type TodoDrag = {
  type: 'todoDrag'; id: string; start: Point; row?: string; part: TodoHit['part'];
  reorder: boolean; resume: boolean; dy?: number; dx?: number; outside?: boolean;
  shifts?: Map<string, Shift>; until?: number; preview?: Preview;
  opened?: Set<string>; peek?: { id: string; timer: ReturnType<typeof setTimeout> };
  zoom?: number;
};

function partAt(it: Item, world: Point): TodoHit | undefined {
  const p = toLocal(it, world), x = p.x - it.x, y = p.y - it.y;
  const rows = todoRows(it), { lines, plusTop, lastEmpty } = todoLayout(rows, it.w);
  if (x < 0 || x > it.w) return;
  const addHit = (i: number): TodoHit => ({
    i, part: x >= it.w - MENU && hasTodoPageMenu(it, rows) ? 'pageMore' : 'add',
  });
  if (!lastEmpty && Math.abs(y - plusTop - 16) <= 16) return addHit(rows.length);
  for (const {i, top, heading, count, parent, height, labels} of lines) {
    const indent = TODO_LEFT + todoIndent(it.w, rows[i]?.depth);
    if (heading && y >= heading.top && y < heading.top + heading.height) {
      if (x >= it.w - MENU && rows[i].heading && y < heading.top + 35.2) return { i, part: 'headingMore' };
      const n = Math.max(0, Math.min(heading.labels.length - 1, Math.floor((y - heading.top - 6) / HEADING_LINE)));
      const left = indent + HEADING_X;
      return { i, part: 'heading', onContent: x >= left - 7 && x <= left + widthOf(heading.labels[n], 18, 400) + 4 };
    }
    // Keep the connector clickable through 3px below the bend, just above the first child’s ring.
    if (!count && rows[i + 1] && (rows[i + 1].depth ?? 0) > (rows[i].depth ?? 0)
      && y >= top + 32 && y < top + height - 32 + BRANCH_Y + 3 && x >= indent + BRANCH_X - 7
      && x < indent + (y < top + height ? 43 : COUNT_X)) return { i, part: 'fold' };
    // The whole strip opens the branch, but only the count drags its children.
    if (count && y >= top + 32 && y < top + height + 28 && x >= indent + BRANCH_X - 7
      && x < (y < top + height ? indent + 43 : it.w - 12)) {
      const labelX = x - indent - COUNT_X;
      const onLabel = labelX >= -5 && labelX <= widthOf(todoCount(count), 12, 400) + 5;
      return { i, part: 'expand', onContent: onLabel || undefined };
    }
    if (y < top || y > top + height) continue;
    if (emptyGroup(rows[i])) return addHit(i);
    if (parent !== undefined && y < top + 32) {
      const chevron = chevronAt(it.w, rows, parent, top);
      if (!chevron.compact && x >= chevron.x - 12 && x < chevron.x + 11) return { i: parent, part: 'fold' };
    }
    if (x < 43 + indent) {
      if (y < top + 32 && x >= indent + checkLeft(rows[i]?.done)) return { i, part: 'check', onContent: true };
      return rows[i]?.text ? { i, part: 'text', onContent: false } : undefined;
    }
    if (x >= it.w - MENU && rows[i]?.text && y < top + 35.2) return { i, part: 'more' };
    const n = Math.max(0, Math.min(labels.length - 1, Math.floor((y - top - 7) / LINE)));
    const onContent = !rows[i]?.text || x <= indent + 50 + widthOf(labels[n], 14, 400) + 4;
    return { i, part: 'text', onContent };
  }
}

export function todoHot(it: Item, w: Point) {
  const hit = partAt(it, w);
  // Keep the dots reachable across the gap without highlighting the label.
  if (hit?.onContent === false) return `todo:${hit.part}Gap:${it.id}:${hit.i}`;
  return hit ? `todo:${hit.part}:${it.id}:${hit.i}` : null;
}

export function pressTodo(ed: Editor, it: Item, w: Point, before?: Item, resume = false) {
  const view = before?.id === it.id ? before : it;
  const hit = partAt(view, w);
  if (!hit || hit.onContent === false) return false;
  // A press commits the previous field first. Its empty draft might just have vanished.
  const beforeRows = todoRows(view), id = beforeRows[hit.i]?.id;
  const adding = hit.part === 'add' || hit.part === 'pageMore';
  const rows = todoRows(it), i = id ? rows.findIndex(row => row.id === id) : adding ? rows.length : hit.i;
  if (i < 0 || (!id && !adding && rows.length < beforeRows.length)) return !resume;
  // Wait for release before toggling the circle or opening the field.
  ed.gesture = { type: 'todoDrag', id: it.id, start: w, row: rows[i]?.id, part: hit.part === 'check' && !rows.length ? 'text' : hit.part,
    reorder: !!rows[i] && !!hit.onContent, resume };
  return true;
}

type Shift = { from: number; to: number; at: number };
function shiftAt(shift: Shift | undefined, now: number) {
  return shift ? shift.to + (shift.from - shift.to) * glideLeft(now - shift.at) : 0;
}

// A section starts at a heading, or where the first standalone task follows a heading.
type Group = { start: number; end: number; heading?: string };
type Destination = { to: number; inside?: number };
type Drop = Destination & {
  from: number; end: number; top: number; height: number; section: boolean; outside: boolean;
  depth: number; target?: number; owner?: number;
};

function groupsOf(rows: Rows) {
  const groups: Group[] = [];
  for (let start = 0; start < rows.length;) {
    const end = groupEnd(rows, start);
    groups.push({ start, end, heading: rows[start].heading });
    start = end;
  }
  return groups;
}

type Layout = ReturnType<typeof todoLayout>;
const bottomOf = (line: Layout['lines'][number]) => line.top + line.height + (line.count ? 20 : 0);

// Hit test the original rectangles so the animation can't move a boundary under a stationary pointer.
function destination(rows: Rows, layout: Layout, width: number, x: number, y: number, section: boolean): Destination {
  const visible = new Map(layout.lines.map(line => [line.i, line]));
  for (const group of groupsOf(rows)) {
    const { start, end, heading } = group;
    const first = visible.get(start)!;
    if (heading) {
      const top = first.heading!.top;
      if (y < top) return { to: start };
      let last = end - 1;
      while (!visible.has(last)) last--;
      const bottom = bottomOf(visible.get(last)!);
      if (y > bottom) continue;
      if (section || x < TODO_LEFT + 14 || x > width - 12)
        return { to: y < (top + bottom) / 2 ? start : end };
      for (let i = start; i < end; i = afterBranch(rows, i)) {
        const line = visible.get(i)!;
        if (emptyGroup(rows[i]) || y < line.top + line.height / 2) return { to: i, inside: start };
      }
      return { to: end, inside: start };
    }
    for (let i = start; i < end; i = afterBranch(rows, i)) {
      const line = visible.get(i)!;
      if (y < line.top + line.height / 2) return { to: i };
    }
  }
  return { to: rows.length };
}

// Expanding a branch while hovering is local until a drop actually needs it open.
function dragRows(it: Item, drag: TodoDrag) {
  const rows = todoRows(it);
  return drag.opened?.size ? rows.map(r => r.collapsed && drag.opened!.has(r.id) ? { ...r, collapsed: false } : r) : rows;
}

function sectionAt(rows: Rows, i: number) {
  for (; i >= 0; i--) if (startsGroup(rows[i])) return rows[i].heading ? i : undefined;
}

export function todoDrop(it: Item, drag: TodoDrag, rows = dragRows(it, drag), layout = todoLayout(rows, it.w)): Drop | undefined {
  const grabbed = rows.findIndex(r => r.id === drag.row);
  const visible = new Map(layout.lines.map(line => [line.i, line]));
  const line = visible.get(grabbed);
  if (!line || drag.dy === undefined) return;
  const section = drag.part === 'heading';
  const owner = drag.part === 'expand' ? grabbed : undefined;
  if (owner !== undefined && !line.count) return;
  const from = owner === undefined ? grabbed : grabbed + 1;
  const end = section ? groupEnd(rows, from) : afterBranch(rows, grabbed), depth = rows[from].depth ?? 0;
  const start = toLocal(it, drag.start);
  const y = start.y - it.y + drag.dy, x = start.x - it.x + (drag.dx ?? 0);
  const top = section ? line.blockTop : line.top;
  const height = (visible.get(end)?.blockTop ?? layout.plusTop) - top;
  const base = { from, end, top, height, section, depth, owner, outside: !!drag.outside };
  if (drag.outside) return { ...base, to: from };
  if (section) return { ...base, ...destination(rows, layout, it.w, x, y, true) };

  // Keep the edges for insertion. The middle of another task accepts a last child.
  const target = layout.lines.find(l => l.i !== owner && (l.i < from || l.i >= end) && rows[l.i].text &&
    y >= l.top + 8 && y <= l.top + l.height - 8 &&
    x >= TODO_LEFT + todoIndent(it.w, rows[l.i].depth) + 14 && x <= it.w - 12);
  if (target) {
    const i = target.i;
    return { ...base, target: i, to: afterBranch(rows, i), inside: sectionAt(rows, i), depth: (rows[i].depth ?? 0) + 1 };
  }

  // A half-step starts changing levels. Measure from the grab point, not the title's left edge.
  const dx = (drag.dx ?? 0) * (drag.zoom ?? 1);
  const levels = Math.sign(dx) * Math.floor((Math.abs(dx) + 12) / 24);
  if (owner !== undefined && !levels && y >= line.top && y < bottomOf(line) + 8)
    return { ...base, to: from, inside: sectionAt(rows, from) };
  if (!depth || levels || owner !== undefined) {
    const root = destination(rows, layout, it.w, x, y, false);
    // Between rows the bundle lands alongside its former parent by default.
    const wanted = Math.max(0, depth + (levels || (owner !== undefined ? -1 : 0)));
    if (wanted) {
      // Use the closest preceding branch, skipping the entire moving subtree.
      let prev: number | undefined;
      for (const l of layout.lines) {
        if (y < l.top + l.height / 2) break;
        if (l.i < from || l.i >= end) prev = l.i;
      }
      if (prev !== undefined && !emptyGroup(rows[prev]) && sectionAt(rows, prev) === root.inside) {
        while (prev > 0 && (rows[prev].depth ?? 0) > wanted) prev--;
        const level = rows[prev].depth ?? 0;
        const to = level >= wanted || rows[prev].collapsed ? afterBranch(rows, prev) : prev + 1;
        return { ...base, to, inside: root.inside, depth: Math.min(level + 1, wanted) };
      }
    }
    return { ...base, ...root, depth: 0 };
  }
  // Vertical movement alone preserves the original parent between sibling rows.
  let to = from;
  if (drag.dy > 0) {
    for (let i = end; i < rows.length && (rows[i].depth ?? 0) === depth; i = to) {
      const next = visible.get(i);
      if (!next || y < next.top + next.height / 2 - 4) break;
      to = afterBranch(rows, i);
    }
  } else {
    for (let i = from - 1; i >= 0 && (rows[i].depth ?? 0) >= depth; i--) {
      if ((rows[i].depth ?? 0) !== depth) continue;
      const prev = visible.get(i);
      if (!prev || y > prev.top + prev.height / 2 + 4) break;
      to = i;
    }
  }
  return { ...base, to, inside: sectionAt(rows, from) };
}

export function moveTodo(rows: Rows, drop: Drop, placeholder = uid): Rows {
  const { from, end, to, inside, section, outside, depth } = drop;
  const delta = depth - (rows[from].depth ?? 0);
  if (!outside && !delta && (to === from || to === end) && (section || inside === sectionAt(rows, from))) return rows;
  if (drop.owner !== undefined) {
    rows = rows.slice();
    rows[drop.owner] = { ...rows[drop.owner], collapsed: false };
  }
  const branch = rows.slice(from, end).map(row => {
    if (!delta) return row;
    const next: Rows[number] = { ...bareTask(row), depth: (row.depth ?? 0) + delta };
    if (!next.depth) delete next.depth;
    return next;
  });
  // A moved count stays folded under its new parent. Open ancestors so the drop is visible.
  if (!outside && depth) {
    let level = depth;
    for (let i = to - 1; i >= 0 && level; i--) {
      if (i >= from && i < end) continue;
      if ((rows[i].depth ?? 0) >= level) continue;
      const collapsed = drop.owner !== undefined && level === depth;
      level = rows[i].depth ?? 0;
      if (!!rows[i].collapsed !== collapsed) {
        rows = rows.slice();
        rows[i] = { ...rows[i], collapsed };
      }
    }
  }
  if (!rows.some(startsGroup)) {
    const todo = rows.slice();
    todo.splice(from, branch.length);
    if (!outside) todo.splice(to > from ? to - branch.length : to, 0, ...branch);
    return todo;
  }

  const groups = groupsOf(rows);
  const source = groups.find(group => group.start <= from && from < group.end)!;
  const result: Rows = [];
  let grouped = false;
  // Only the first row carries the section title. An empty category keeps its own plus.
  function append(tasks: Rows, heading?: string) {
    if (!tasks.length && !heading) return;
    const first = tasks.length ? bareTask(tasks[0]) : { id: placeholder(), text: '', done: false };
    result.push(heading ? { ...first, heading } : grouped ? { ...first, breakBefore: true } : first, ...tasks.slice(1));
    grouped = !!heading;
  }
  function remaining(a: number, b: number) {
    return rows.slice(a, b).filter((row, n) => (a + n < from || a + n >= end) && !emptyGroup(row)).map(bareTask);
  }
  let inserted = outside;
  for (const group of groups) {
    const { start, end: stop, heading } = group;
    if (!inserted && inside === undefined && to === start) {
      append(branch, section ? rows[from].heading : undefined);
      inserted = true;
    }
    if (section && group === source) continue;
    if (!inserted && (inside === start || (!heading && to > start && to < stop))) {
      const before = remaining(start, to), after = remaining(to, stop);
      if (section) {
        append(before);
        append(branch, rows[from].heading);
        append(after);
      } else append([...before, ...branch.map(bareTask), ...after], heading);
      inserted = true;
    } else if (heading && emptyGroup(rows[start])) {
      result.push(rows[start]);
      grouped = true;
    } else append(remaining(start, stop), heading);
  }
  if (!inserted) append(branch, section ? rows[from].heading : undefined);
  return result;
}

type Preview = { drop: Drop; rows: Rows; layout: Layout; index: number; marker: number; bounds?: { top: number; bottom: number } };

export function stopTodoPeek(g: TodoDrag) {
  clearTimeout(g.peek?.timer);
  g.peek = undefined;
}

function hoverBranch(ed: Editor, g: TodoDrag, id?: string) {
  if (g.peek?.id === id) return;
  stopTodoPeek(g);
  if (!id) return;
  g.peek = { id, timer: setTimeout(() => {
    const it = ed.board.get(g.id);
    if (ed.gesture !== g || !it?.todo || g.peek?.id !== id) return;
    (g.opened ??= new Set()).add(id);
    trackTodo(it, g, undefined, ed);
    ed.requestRender();
  }, 600) };
}

// Project the actual result locally. Only release writes to the shared board.
export function trackTodo(it: Item, g: TodoDrag, world?: Point, ed?: Editor) {
  const current = dragRows(it, g), original = todoLayout(current, it.w);
  if (ed) g.zoom = ed.cam.z;
  if (world) {
    const p = toLocal(it, world), start = toLocal(it, g.start);
    g.dx = p.x - start.x;
    g.dy = p.y - start.y;
    g.outside = p.x < it.x || p.x > it.x + it.w || p.y < it.y || p.y > it.y + Math.max(it.h, original.height);
  }
  const drop = todoDrop(it, g, current, original);
  const target = drop?.target === undefined ? undefined : current[drop.target];
  if (ed) hoverBranch(ed, g, target?.collapsed && original.lines.some(l => l.i === drop?.target && l.count) ? target.id : undefined);
  if (!drop) { g.preview = undefined; return; }
  // Keep targets still. The count travels as one label without opening a gap for every child.
  if (drop.target !== undefined || drop.owner !== undefined) {
    const marker = (original.lines.find(l => l.i === drop.to)?.blockTop ?? original.plusTop) - 4;
    g.preview = { drop, rows: current, layout: original, index: drop.from, marker };
    g.shifts?.clear();
    return;
  }
  const rows = moveTodo(current, drop, () => '');
  const layout = todoLayout(rows, it.w);
  const index = rows.findIndex(row => row.id === g.row);
  const slot = layout.lines.find(line => line.i === index);
  const marker = slot ? (drop.section ? slot.blockTop : slot.top) - 4 : 0;
  g.preview = { drop, rows, layout, index, marker };
  if (drop.inside !== undefined && index >= 0 && !drop.depth) {
    const group = groupsOf(rows).find(s => s.start <= index && index < s.end)!;
    const lines = layout.lines.filter(l => l.i >= group.start && l.i < group.end);
    g.preview.bounds = { top: lines[0].heading!.top, bottom: bottomOf(lines[lines.length - 1]) };
  }
  const now = performance.now();
  const origins = new Map(original.lines.map(line => [current[line.i]?.id, line.top]));
  g.shifts ??= new Map();
  for (const line of layout.lines) {
    const id = rows[line.i]?.id, origin = origins.get(id);
    if (origin === undefined || !id) continue;
    const offset = line.top - origin, old = g.shifts.get(id);
    if ((old?.to ?? 0) === offset) continue;
    g.shifts.set(id, { from: shiftAt(old, now), to: offset, at: now });
    g.until = now + GLIDE_MS;
  }
}

export function releaseTodo(ed: Editor, it: Item, g: TodoDrag) {
  const rows = todoRows(it), i = g.row ? rows.findIndex(r => r.id === g.row) : rows.length;
  if (i < 0) return;
  if (g.dy !== undefined) {
    const drop = todoDrop(it, g);
    if (!drop) return;
    const todo = moveTodo(rows, drop);
    if (todo !== rows) ed.board.update(it.id, todoPatch(it, todo));
    if (g.outside) return true;
    if (g.resume) ed.startEditing(it.id, todo.findIndex(r => r.id === g.row), 'end', g.part === 'heading' ? 'heading' : undefined);
  } else if (g.part === 'check' || g.part === 'fold' || g.part === 'expand') {
    if (!rows[i]) return;
    const todo = rows.slice();
    todo[i] = g.part === 'check' ? { ...rows[i], done: !rows[i].done } : { ...rows[i], collapsed: g.part === 'fold' };
    ed.board.update(it.id, todoPatch(it, todo));
  } else ed.startEditing(it.id, i, 'end', g.part === 'more' || g.part === 'heading' || g.part === 'headingMore' || g.part === 'pageMore' ? g.part : undefined);
}

// Palette colours use the light frame tint. White follows the board surface.
function todoFill(color: Item['color'], dark: boolean) {
  if (!color || color.toLowerCase() === '#ffffff') return dark ? darkSwatch('todo', '#FFFFFF') : null;
  if (color === 'none') return null;
  if (color.startsWith('#')) return shade(color, boardTones(dark).backgrounds);
  return FILLS[color] ? frameFillColor(color, dark) : null;
}

export function todoDark(it: Item, darkBoard: boolean, fill = todoFill(it.color, darkBoard)) {
  return !fill || (it.fo ?? 1) < .5 ? darkBoard : luminance(fill) < textContrast.todo;
}

export function drawTodo(ctx: CanvasRenderingContext2D, it: Item, theme: Theme, px: number, editing: number | null, hot: string | null, stripe: string | null, drag?: TodoDrag, editingHeading = false, todoLight?: (key: string) => number) {
  const original = todoRows(it), originalLayout = todoLayout(original, it.w);
  const preview = drag?.preview, drop = preview?.drop;
  const rows = preview?.rows ?? original, layout = preview?.layout ?? originalLayout;
  const key = it.color ?? '#ffffff';
  const fill = theme.previewColor?.('todo', key.startsWith('#') ? key : FILLS[key] ?? '') ?? todoFill(it.color, theme.dark);
  const dark = todoDark(it, theme.dark, fill), h = Math.max(it.h, layout.height);
  ctx.save();
  ctx.translate(it.x, it.y);
  ctx.beginPath();
  ctx.roundRect(0, 0, it.w, h, Math.max(0, Math.min(it.rad ?? 0, 24)));
  const surface = fill ?? theme.surface;
  if (it.color !== 'none') {
    ctx.save();
    ctx.globalAlpha *= it.fo ?? 1;
    ctx.fillStyle = surface;
    ctx.shadowColor = '#0000000f';
    ctx.shadowOffsetY = px;
    ctx.shadowBlur = 2 * px;
    ctx.fill();
    ctx.restore();
  }
  ctx.save();
  ctx.clip();
  if (stripe) {
    ctx.save();
    // Older lists used 60% or 75% for the default stripe.
    const automatic = it.so === DEFAULT_STRIPE || it.so === .75 || it.so === .6;
    ctx.globalAlpha *= theme.dark && automatic ? darkTodo.stripe : it.so ?? 1;
    ctx.fillStyle = stripe;
    ctx.fillRect(0, 0, it.sw ?? 2, h);
    ctx.restore();
  }
  ctx.font = font(14, 400, 'inter');
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  const icon = (img: HTMLImageElement | undefined, x: number, y: number, opacity = 1) => {
    if (!img?.naturalWidth) return;
    ctx.save();
    if (dark) ctx.filter = 'invert(1)';
    ctx.globalAlpha *= opacity;
    ctx.drawImage(img, x, y);
    ctx.restore();
  };
  const ink = dark ? '#fff' : '#000';
  const doneInk = theme.dark ? `rgba(255,255,255,${darkTodo.complete})` : '#ffffff99';
  const ringOpacity = (theme.dark ? darkTodo.ring : .25) / RING_ALPHA;
  let targetFrame: Path2D | undefined;
  const plus = (top: number, i: number) => {
    const lit = todoLight?.(`todo:add:${it.id}:${i}`) ?? 0;
    if (theme.dark && lit) {
      ctx.save();
      ctx.fillStyle = ink;
      ctx.globalAlpha *= darkTodo.row * lit;
      ctx.beginPath();
      ctx.roundRect(TODO_LEFT + 8, top, it.w - TODO_LEFT - 20, 32, 6);
      ctx.fill();
      ctx.restore();
    }
    icon(add, TODO_LEFT + 19, top + 4, !rows.length ? .12 : .35 + .30 * lit);
  };
  const paint = ({i, top: y, heading, parent, count, labels, height}: Layout['lines'][number], ghost = false) => {
    const row = (ghost ? original : rows)[i], indent = TODO_LEFT + todoIndent(it.w, row?.depth);
    const moving = preview && !ghost && preview.index >= 0 && i >= preview.index && i < preview.index + preview.drop.end - preview.drop.from;
    if (heading && (ghost ? drop?.section : !(moving && drop?.section))) {
      ctx.save();
      const x = indent + HEADING_X;
      ctx.font = font(18, 400, 'inter');
      ctx.fillStyle = dark ? '#e7eaf0' : '#333';
      heading.labels.forEach((label, n) => ctx.fillText(label, x, heading.top + 24 + n * HEADING_LINE));
      ctx.fillStyle = ink;
      ctx.globalAlpha *= .06;
      ctx.fillRect(x, y - AFTER_DIVIDER, it.w - x - 25, 1);
      ctx.restore();
    }
    if (moving) return;
    if (!ghost && i === drop?.target) {
      ctx.save();
      targetFrame = new Path2D();
      targetFrame.roundRect(indent + 14, y - 2, it.w - indent - 26, height + 4, 7);
      ctx.fillStyle = theme.pick;
      ctx.globalAlpha *= theme.dark ? darkTodo.row : .07;
      ctx.fill(targetFrame);
      ctx.restore();
    }
    if (emptyGroup(row) && (i !== editing || editingHeading)) { plus(y, i); return; }
    if (parent !== undefined && !(ghost && i === drop?.from)) {
      ctx.save();
      ctx.globalAlpha *= hot === `todo:fold:${it.id}:${parent}` ? .8 : .2;
      const chevron = chevronAt(it.w, ghost ? original : rows, parent, y);
      drawIcon(ctx, 'chevron-down-m', chevron.x - 10, chevron.y - 10, 20, ink);
      ctx.restore();
    }
    if (count && i !== drop?.owner) {
      ctx.save();
      ctx.translate(indent, y);
      const radius = row.done ? 9 : 10;
      const branchY = BRANCH_Y + height - 32;
      ctx.beginPath();
      ctx.moveTo(BRANCH_X, 15.55 + radius + 6);
      const endX = COUNT_X - 6;
      ctx.arcTo(BRANCH_X, branchY, endX, branchY, 5);
      ctx.lineTo(endX, branchY);
      ctx.lineWidth = 1;
      ctx.lineCap = 'butt';
      ctx.save();
      ctx.strokeStyle = ink;
      ctx.globalAlpha *= theme.dark ? darkTodo.joint : .1;
      ctx.stroke();
      ctx.restore();
      ctx.font = font(12, 400, 'inter');
      ctx.fillStyle = dark ? '#ffffff' : '#000000';
      ctx.globalAlpha *= hot === `todo:expand:${it.id}:${i}` ? 1 : .35;
      ctx.fillText(todoCount(count), COUNT_X, 46 + height - 32);
      ctx.restore();
    }
    const lit = row?.text && !row.done && todoLight?.(`todo:check:${it.id}:${i}`);
    if (lit) {
      ctx.save();
      ctx.translate(indent + 17.5, y + 2.05);
      ctx.scale(27 / 24, 27 / 24);
      tick ??= new Path2D(checked.slice(checked.lastIndexOf('M')));
      ctx.fillStyle = ink;
      ctx.globalAlpha *= .18 * lit;
      ctx.fill(tick);
      ctx.restore();
    }
    ctx.save();
    ctx.translate(indent, 0);
    if (row?.done) drawIcon(ctx, 'circle-check-solid', 17.5, y + 2.05, 27, theme.pick);
    else icon(activeCircle, 21, y + 5.55, ringOpacity);
    ctx.fillStyle = row?.done ? (dark ? doneInk : '#0008') : row ? (dark ? '#e7eaf0' : '#333') : dark ? '#ffffff55' : '#0003';
    // todoView includes live typing. Keep the same glyphs at fractional zoom even on focus.
    labels.forEach((label, n) => ctx.fillText(label, 50, y + 21 + n * LINE));
    if (row?.done) {
      ctx.fillStyle = dark ? '#ffffff' : '#000000';
      ctx.globalAlpha *= theme.dark ? darkTodo.strike : .1;
      labels.forEach((label, n) => ctx.fillRect(50, y + 16 + n * LINE, ctx.measureText(label).width, 1));
    }
    ctx.restore();
  };
  const now = performance.now();
  if (preview?.bounds && !drag?.outside) {
    const { top, bottom } = preview.bounds;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(TODO_LEFT + 14, top - 3, it.w - TODO_LEFT - 26, bottom - top + 6, 7);
    ctx.fillStyle = theme.pick;
    ctx.globalAlpha *= .06;
    ctx.fill();
    ctx.restore();
  }
  for (const line of layout.lines) {
    const shift = drag?.shifts?.get(rows[line.i]?.id);
    if (!shift || line.heading || rows[line.i]?.id === drag?.row) { paint(line); continue; }
    ctx.save();
    ctx.translate(0, shiftAt(shift, now) - shift.to);
    paint(line);
    ctx.restore();
  }
  if (!layout.lastEmpty) plus(layout.plusTop, rows.length);
  ctx.restore();
  if (drop && drag && preview) {
    // The drag image stays anchored to the original press even if a branch above it opens.
    const source = originalLayout.lines.find(line => line.i === (drop.owner ?? drop.from));
    if (!source) { ctx.restore(); return; }
    const left = TODO_LEFT + todoIndent(it.w, original[source.i]?.depth) + 14;
    const top = drop.section ? source.blockTop : source.top;
    ctx.save();
    ctx.font = font(14, 400, 'inter');
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    // Move only the preview below the pointer. Hit testing and the insertion line use the actual pointer.
    const grabY = toLocal(it, drag.start).y - it.y;
    const previewTop = drop.owner !== undefined ? source.top + source.height : top + 2;
    const offsetY = drop.section ? 0 : grabY - previewTop + 16;
    ctx.translate(!drop.section || drag.outside ? drag.dx ?? 0 : 0, drag.dy! + offsetY);
    if (drag.outside) {
      const cx = it.w / 2, cy = top + drop.height / 2;
      ctx.translate(cx, cy);
      ctx.rotate(-.065);
      ctx.translate(-cx, -cy);
    }
    const backing = (x: number, y: number, w: number, h: number) => {
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 6);
      ctx.fillStyle = surface;
      if (targetFrame) {
        ctx.shadowColor = '#0002';
        ctx.shadowBlur = px * 5;
        ctx.shadowOffsetY = px;
      } else ctx.globalAlpha *= .6;
      ctx.fill();
      ctx.restore();
    };
    if (drop.owner !== undefined) {
      const label = todoCount(drop.end - drop.from);
      const x = left - 14 + COUNT_X, y = source.top + source.height + 14;
      ctx.font = font(12, 400, 'inter');
      backing(x - 5, y - 14, ctx.measureText(label).width + 10, 20);
      ctx.fillStyle = ink;
      ctx.globalAlpha *= .7;
      ctx.fillText(label, x, y);
    } else {
      const branch = originalLayout.lines.filter(l => l.i >= drop.from && l.i < drop.end);
      let right = it.w - 12;
      if (!drop.section) {
        right = left;
        for (const line of branch) {
          const x = TODO_LEFT + todoIndent(it.w, original[line.i].depth) + 50;
          for (const label of line.labels) right = Math.max(right, x + ctx.measureText(label).width + 8);
          if (line.count) right = Math.max(right, x + widthOf(todoCount(line.count), 12, 400) + 8);
        }
      }
      backing(left, top + 2, right - left, drop.height - 12);
      ctx.globalAlpha *= targetFrame ? .75 : .5;
      for (const line of branch) paint(line, true);
    }
    ctx.restore();
  }
  if (targetFrame) {
    ctx.save();
    ctx.strokeStyle = theme.pick;
    ctx.globalAlpha *= .56;
    ctx.lineWidth = 1;
    ctx.stroke(targetFrame);
    ctx.restore();
  }
  const movingChildren = drop?.owner !== undefined && (drop.to !== drop.from || drop.depth !== original[drop.from]?.depth);
  if (drop && preview && !drop.outside && (drop.target !== undefined || movingChildren || rows !== original || drop.to === 0)) {
    const left = TODO_LEFT + todoIndent(it.w, drop.depth) + 14;
    ctx.fillStyle = theme.pick;
    ctx.fillRect(left, preview.marker - 1, it.w - left - 12, 2);
  }
  ctx.restore();
}
