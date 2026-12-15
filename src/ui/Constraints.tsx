import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Editor } from '../editor/editor';
import type { Item } from '../model/types';
import { pickedGroup } from '../labs/groups';
import { componentBounds, instanceBounds } from '../canvas/geometry';
import { nearestConstraintPoint, nestedRule } from '../model/components';
import { isLocked } from '../labs/labs';
import { PanelIcon } from './PanelIcon';
import { useEscape } from './useEscape';

const points = [
  'Левый верхний угол', 'Середина верхней стороны', 'Правый верхний угол',
  'Середина левой стороны', 'Центр объекта', 'Середина правой стороны',
  'Левый нижний угол', 'Середина нижней стороны', 'Правый нижний угол',
];

export const openParent = (editor: Editor, id: string) =>
  editor.board.list().find(f => f.comp && !f.stowed && f.members?.includes(id));

export function constraintButton(editor: Editor) {
  let comp = editor.compHere ? editor.board.get(editor.compHere) : undefined;
  if (!comp?.comp || comp.stowed) return;
  // The text toolbar can represent several objects with a single synthetic item.
  // Always use the actual selection, confined to the component being edited.
  const items = editor.selectedItems().filter(item => !isLocked(item));
  if (!items.length || items.some(item => item.host || item.inst?.startsWith('@'))) return;
  // When the child itself is open, its pin belongs to the parent slot.
  if (items.some(i => i.id === comp?.id)) {
    comp = openParent(editor, comp.id);
    if (!comp) return;
  }
  const inside = editor.carried([comp]);
  if (!items.every(item => inside.has(item.id))) return;
  return <Constraints key={items.map(item => item.id).join(',')} editor={editor} items={items} comp={comp} />;
}

function Constraints({ editor, items, comp }: { editor: Editor; items: Item[]; comp: Item }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null), pop = useRef<HTMLDivElement>(null);
  useEscape(open, () => setOpen(false));
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    window.addEventListener('pointerdown', close, true);
    return () => window.removeEventListener('pointerdown', close, true);
  }, [open]);
  useLayoutEffect(() => {
    if (!open || !pop.current) return;
    const el = pop.current;
    const fit = () => {
      el.style.marginLeft = '0';
      const r = el.getBoundingClientRect();
      el.style.marginLeft = Math.max(8 - r.left, Math.min(0, innerWidth - 8 - r.right)) + 'px';
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [open]);
  const all = open ? editor.board.list() : [];
  const parent = open ? instanceBounds(comp, all) : comp;
  const group = open && pickedGroup(all, new Set(items.map(i => i.id)));
  const targets = group ? [{
    slot: comp, box: componentBounds(items.map(i => i.inst || i.comp ? { ...i, ...instanceBounds(i, all), type: 'rect' as const } : i)) ?? parent,
    nested: false, rule: comp.groupPins?.[group.g],
  }] : open ? items.map(item => {
    const nested = !!(item.inst || item.comp);
    const slot = (item.standsIn && editor.board.get(item.standsIn)) || item;
    const box = nested ? instanceBounds(item, all) : item;
    const rule = nested ? nestedRule(slot, box, parent) : slot.constraints;
    return { slot, box, nested, rule };
  }) : [];
  const apply = (ruleFor: (target: typeof targets[number]) => Item['constraints']) => editor.board.transact(() => {
    for (const target of targets) {
      const { slot, nested } = target, rule = ruleFor(target);
      if (group) {
        const pins = { ...comp.groupPins };
        if (rule) pins[group.g] = rule;
        else delete pins[group.g];
        editor.board.update(comp.id, { groupPins: Object.keys(pins).length ? pins : undefined });
        continue;
      }
      const nestedAuto = nested && !rule || undefined;
      if (rule?.point !== slot.constraints?.point || rule?.size !== slot.constraints?.size || nestedAuto !== slot.nestedAuto)
        editor.board.update(slot.id, { constraints: rule, nestedAuto });
    }
  });
  const choose = (size: 'fixed' | 'scale') => apply(({ rule, box }) => ({
    point: rule?.point ?? nearestConstraintPoint(box, parent), size,
  }));
  return <div className="op-wrap" ref={wrap}>
    <button className={open ? 'ib on' : 'ib'} title="Привязки" aria-label="Привязки" aria-expanded={open} onClick={() => setOpen(!open)}>
      <PanelIcon name="constraints" />
    </button>
    {open && <div className="op-pop constraint-pop" role="dialog" aria-label="Привязки" ref={pop} data-nosort>
      <div className="constraint-grid" role="group" aria-label="Точка привязки">
        {points.map((name, point) => <button key={point} aria-label={name} aria-pressed={targets.every(t => t.rule?.point === point)}
          onClick={() => apply(t => ({ point, size: t.rule?.size ?? 'fixed' }))}><i /></button>)}
      </div>
      <div className="constraint-sizes" role="group" aria-label="Размер">
        <button aria-pressed={targets.every(t => !t.rule)} onClick={() => apply(() => undefined)}>Автоматически</button>
        <button aria-pressed={targets.every(t => t.rule?.size === 'fixed')} onClick={() => choose('fixed')}>Фиксированный размер</button>
        <button aria-pressed={targets.every(t => t.rule?.size === 'scale')} onClick={() => choose('scale')}>Вместе с контейнером</button>
      </div>
    </div>}
  </div>;
}
