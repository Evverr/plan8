import type { CSSProperties } from 'react';
import type { Editor } from '../editor/editor';
import { currentLocale } from '../i18n/english';
import { roundTenth, type Item } from '../model/types';
import { penWidth, withPenWidth } from '../labs/paths';

export function PenWidth({ editor, lines, set }: { editor: Editor; lines: Item[]; set?: (patch: Partial<Item>) => void }) {
  const change = (width: number) => editor.board.transact(() => {
    for (const line of lines) {
      const it = editor.board.get(line.id);
      if (!it || (!it.sharp && !it.smartShape)) continue;
      const patch = withPenWidth(it, width);
      if (set) set(patch);
      else editor.board.update(it.id, patch);
    }
  });
  return <WidthSlider editor={editor} value={penWidth(lines[0])} change={change} label="Толщина линии, px" />;
}

export function WidthSlider({ editor, value: rawValue, change, label, mixed }: {
  editor: Editor; value: number; change: (width: number) => void; label: string; mixed?: boolean;
}) {
  const value = roundTenth(rawValue);
  const min = 0.1, max = Math.max(64, Math.ceil(value));
  return <label className="pen-width">
    <span>Толщина</span>
    <input type="range" min={min} max={max} step={0.1} value={value} aria-label={label}
      style={{ '--p': ((value - min) / (max - min) * 100) + '%' } as CSSProperties}
      onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); editor.beginChange(); }}
      onLostPointerCapture={() => editor.endChange()}
      onChange={e => change(Number(e.target.value))} />
    <span>{mixed ? '—' : `${value.toLocaleString(currentLocale())} px`}</span>
  </label>;
}
