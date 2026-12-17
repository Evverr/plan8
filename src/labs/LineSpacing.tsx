import { LINE_HEIGHT } from '../canvas/text';
import type { Editor } from '../editor/editor';
import type { Item } from '../model/types';
import { NumberField } from '../ui/NumberField';
import { sharedValue } from './sharedParams';

export function LineSpacing({ editor, targets, onChange }: {
  editor: Editor;
  targets: Item[];
  onChange: (value: number) => void;
}) {
  // Round only the control. Existing boards keep their exact 1.28 until edited.
  const value = sharedValue(targets, it => it.lh ?? LINE_HEIGHT);
  return (
    <span className="params-spacing">
      <span>Интервал</span>
      <NumberField editor={editor} label="Межстрочный интервал" min={0.5} max={5} step={0.1}
        mixed={value === undefined} value={Math.round((value ?? LINE_HEIGHT) * 10) / 10} onChange={onChange} />
    </span>
  );
}
