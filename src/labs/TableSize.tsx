import { useState } from 'react';
import type { Editor } from '../editor/editor';
import type { Item } from '../model/types';
import { colsOf, rowsOf, withCounts } from '../model/table';
import { interfaceText as tr } from '../i18n/english';
import { NumberField } from '../ui/NumberField';
import { inDocLimit } from './docObjects';
import { isLocked } from './labs';
import { sharedValue } from './sharedParams';

const counts = (item: Item) => [colsOf(item).length, rowsOf(item).length];

export function TableSize({ editor, targets, apply }: {
  editor: Editor; targets: Item[]; apply: (change: (item: Item) => void) => void;
}) {
  const [draft, setDraft] = useState<(number | undefined)[]>([]);
  const [warning, setWarning] = useState('');
  const [error, setError] = useState('');
  const fields = ['Столбцы', 'Ряды'];
  const locked = (item: Item) => isLocked(item) || !!(item.host && isLocked(editor.board.get(item.host)));
  const disabled = targets.some(locked);
  const changed = targets.some(it => counts(it).some((n, i) => draft[i] !== undefined && draft[i] !== n));
  const save = () => {
    const patches = new Map<string, Partial<Item>>();
    const losses: [string, number, string][] = [];
    for (const target of targets) {
      const item = editor.board.get(target.id);
      if (!item || item.type !== 'table' || item.calendar || locked(item)) return;
      const [n, m] = counts(item);
      const cols = draft[0] ?? n, rows = draft[1] ?? m;
      if (cols === n && rows === m) continue;
      if (![cols, rows].every(v => Number.isInteger(v) && v >= 1) || cols * rows > 10000) {
        return setError('Введите целые числа от 1. В таблице может быть до 10 000 ячеек.');
      }
      const patch = inDocLimit(item, withCounts(item, cols, rows));
      if (!patch) return setError('Таблица не помещается на странице.');
      patches.set(item.id, patch);
      item.cells?.forEach((value, i) => {
        if (value && (i % n >= cols || Math.floor(i / n) >= rows)) losses.push([item.id, i, value]);
      });
    }
    // Recheck against the live board in case another participant filled a cell while we waited.
    if (losses.length && warning !== JSON.stringify(losses)) return setWarning(JSON.stringify(losses));
    apply(item => {
      const patch = patches.get(item.id);
      if (patch) editor.board.update(item.id, patch);
    });
    editor.cells = [];
    editor.cellAnchor = null;
    editor.pickedLines = [];
    editor.hotLine = null;
    editor.emit();
    editor.requestRender();
    setDraft([]); setWarning(''); setError('');
  };
  return <form className="params-group table-size" onSubmit={e => { e.preventDefault(); if (changed) save(); }}>
    <fieldset className="table-dimensions" disabled={disabled}>
      {fields.map((label, i) => {
        const value = draft[i] ?? sharedValue(targets, it => counts(it)[i]);
        return <div key={label}>
          <div className="params-label">{tr(label)}</div>
          <NumberField editor={editor} label={tr(label)} min={1} max={10000}
            value={value ?? counts(targets[0])[i]} mixed={value === undefined} onChange={n => {
              const next = draft.slice();
              next[i] = n;
              setDraft(next); setWarning(''); setError('');
            }} />
        </div>;
      })}
    </fieldset>
    {(warning || error) && <p role="alert">{tr(error || 'При уменьшении таблицы удалятся заполненные ячейки.')}</p>}
    <button type="submit" className={'btn primary' + (warning ? ' danger' : '')}
      disabled={!changed || disabled}>{tr(warning ? 'Удалить ячейки и применить' : 'Применить')}</button>
  </form>;
}
