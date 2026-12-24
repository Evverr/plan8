import type { Editor } from '../editor/editor';
import { moveCellMarks } from '../model/docMarks';
import type { Item } from '../model/types';
import { cellText, colsOf, rowsOf, wholeLines } from '../model/table';
import { inDocLimit } from './docObjects';
import { isLocked, labOn } from './labs';

type Lines = NonNullable<ReturnType<typeof wholeLines>>;
export const MAX_CELLS = 10000;
const copyKey = Symbol('table copy selection');

/** Cell numbers depend on the column count. Keep both selections with the local undo step only. */
export function trackTableCopies(ed: Editor) {
  const history = ed.board.undoManager;
  history.on('stack-item-popped', ({ stackItem, type }) => {
    const copy = stackItem.meta.get(copyKey);
    if (!copy) return;
    const undo = type === 'undo';
    (undo ? history.redoStack : history.undoStack).at(-1)?.meta.set(copyKey, copy);
    if (ed.selection.size !== 1 || !ed.selection.has(copy.id) || ed.cells !== (undo ? copy.after : copy.before)) return;
    ed.cells = undo ? copy.before : copy.after;
    ed.cellAnchor = undo ? copy.anchor : ed.cells[0];
    ed.emit();
    ed.requestRender();
  });
}

export function copyableLines(it: Item, cells: number[]): Lines | null {
  if (!cells.length || it.type !== 'table' || it.calendar || isLocked(it) || !labOn('tableCopy')) return null;
  const n = colsOf(it).length, m = rowsOf(it).length;
  // A one-row or one-column table can be extended even when the only line is selected.
  if ((n === 1 || m === 1) && cells.length === n * m && cells.every(i => i >= 0 && i < n * m)) {
    return { axis: m === 1 ? 'row' : 'col', lines: [0] };
  }
  return wholeLines(it, cells);
}

/** Insert at a boundary in the original grid. Both text and formatting follow the same index map. */
export function withCopies(it: Item, { axis, lines }: Lines, at: number) {
  const cols = colsOf(it), rows = rowsOf(it), col = axis === 'col', sizes = col ? cols : rows;
  const n = cols.length + (col ? lines.length : 0), m = rows.length + (col ? 0 : lines.length);
  if (!lines.length || at < 0 || at > sizes.length || lines.some(i => i < 0 || i >= sizes.length) || n * m > MAX_CELLS) return null;
  const order = sizes.map((_, i) => i);
  order.splice(at, 0, ...lines);
  const next = order.map(i => sizes[i]), total = next.reduce((sum, v) => sum + v, 0);
  const cells: string[] = [], fmt: NonNullable<Item['cellFmt']> = [], selected: number[] = [];
  for (let r = 0; r < m; r++) for (let c = 0; c < n; c++) {
    const line = col ? c : r, src = col ? r * cols.length + order[c] : order[r] * n + c;
    const copy = line >= at && line < at + lines.length, format = it.cellFmt?.[src] ?? null;
    if (copy) selected.push(r * n + c);
    cells.push(cellText(it, src));
    fmt.push(copy && format ? structuredClone(format) : format);
  }
  const patch: Partial<Item> = {
    ...moveCellMarks(it, axis, i => i >= at ? i + lines.length : i),
    ...(col ? { cols: next, w: total } : { rows: next, h: total }),
    cells, cellFmt: fmt.some(Boolean) ? fmt : undefined,
  };
  return { patch, selected };
}

export function insertCopies(ed: Editor, it: Item, source: Lines, at: number) {
  if (ed.selection.size !== 1 || !ed.selection.has(it.id) || it.type !== 'table' || it.calendar || isLocked(it)) return;
  commitTableCopy(ed, it, withCopies(it, source, at));
}

export function commitTableCopy(ed: Editor, it: Item, result: ReturnType<typeof withCopies>) {
  const patch = result && inDocLimit(it, result.patch);
  if (!result || !patch) {
    const text = result ? 'Таблица не помещается на странице.' : 'В таблице может быть до 10 000 ячеек.';
    window.dispatchEvent(new CustomEvent('planx:toast', { detail: { text, bottom: true } }));
    return;
  }
  if (!ed.selection.has(it.id)) ed.setSelection([it.id]);
  const before = ed.cells, anchor = ed.cellAnchor, previous = ed.board.undoManager.undoStack.at(-1);
  ed.board.update(it.id, patch);
  const step = ed.board.undoManager.undoStack.at(-1);
  if (step && step !== previous) step.meta.set(copyKey, { id: it.id, before, anchor, after: result.selected });
  ed.cells = result.selected;
  ed.cellAnchor = ed.cells[0];
  ed.pickedLines = [];
  ed.emit();
  ed.requestRender();
}

/** A perpendicular arrow must not fall through to copying the entire table. */
export function duplicateTableLines(ed: Editor, dx = 0, dy = 0): boolean {
  if (ed.selection.size !== 1 || !ed.cells.length || ed.editingId) return false;
  const it = ed.selectedItems()[0];
  if (!it) return false;
  const source = copyableLines(it, ed.cells);
  if (!source) return false;
  const { axis, lines } = source;
  if (axis === 'col' ? dy : dx) return true;
  insertCopies(ed, it, source, dx < 0 || dy < 0 ? lines[0] : lines[lines.length - 1] + 1);
  return true;
}
