import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import type { Editor, Tool } from '../editor/editor';
import { currentLocale, interfaceText as t } from '../i18n/english';
import { STICKY_DEFAULT } from '../model/types';
import type { PickerTab } from '../ui/IconPicker';
import { PanelHeading } from '../ui/PanelHeading';
import { PanelIcon, type PanelIconName } from '../ui/PanelIcon';
import { railItemNow } from '../ui/panels/RailItemsContext';
import { popupText } from '../ui/popupText';
import { SHAPES, shapeAvailable } from '../ui/ShapePanel';
import { addCode } from './codeBlock';
import { useLabs } from './labs';
import { LINE_STYLES } from './LinePanel';
import { myObjects } from './myObjects';
import { availableObjects, ObjectIcon } from './ObjectsMenu';
import { quickMatches, type QuickChoice } from './quickChoices';
import { SearchField } from './SearchField';

interface Props {
  editor: Editor;
  anchor: DOMRect;
  onClose: () => void;
  onPicker: (tab: PickerTab) => void;
}
interface Choice extends QuickChoice { id: string; icon: ReactNode; create: () => void }

function choicesFor(editor: Editor, labs: ReturnType<typeof useLabs>, onPicker: Props['onPicker']) {
  const choices: Choice[] = [];
  const center = () => ({ x: (editor.canvas?.clientWidth ?? innerWidth) / 2, y: (editor.canvas?.clientHeight ?? innerHeight) / 2 });
  const add = (id: string, icon: PanelIconName, name: string, create: () => void, ...aliases: string[]) =>
    choices.push({ id, icon: <PanelIcon name={icon} />, label: t(name), aliases: aliases.map(t), create });
  const drop = (tool: Tool) => () => editor.dropItem(tool, center());
  add('sticky', 'sticker', 'Стикер', () => editor.addSticky(STICKY_DEFAULT, center()), 'Заметка', 'Sticky note');
  if (labs.stickyPad) add('pad', 'collection', 'Стопка стикеров', drop('pad'));
  add('text', 'text', 'Текст', drop('text'));
  add('task', 'circle-check', 'Задача', drop('task'));
  for (const [tool, icon, label] of SHAPES.filter(shapeAvailable)) {
    add(tool, icon, tool === 'flowDocument' ? 'Документ (фигура)' : label.replace(/ \([A-Z]\)$/, ''), drop(tool), 'Фигуры', ...(
      tool === 'ellipse' ? ['Круг', 'Овал'] : tool === 'rect' ? ['Квадрат'] : []));
  }
  if (labs.docPage) add('page', 'file', 'Документ', drop('page'));
  add('mind', 'branch', 'Майнд-карта', drop('mind'));
  add('table', 'columns', 'Таблица', drop('table'));
  if (labs.objects) {
    for (const [tool, icon, name] of availableObjects()) {
      choices.push({ id: tool, icon: <ObjectIcon id={icon} />, label: t(name), aliases: [t('Объекты'), ...(tool === 'embed' ? ['iframe'] : tool === 'mermaid' ? [t('Диаграммы Mermaid')] : [])], create: drop(tool) });
    }
    add('card', 'topic', 'Карточка', () => editor.addCard(center()), 'Объекты');
    const mine = myObjects(), kept = new Set(mine.map(o => o.id));
    for (const o of mine) choices.push({ id: 'mine-' + o.id, label: o.name, icon: <PanelIcon name="package" />,
      aliases: [t('Мои объекты')], create: () => editor.placeMyObject(o.id, center()) });
    for (const c of editor.objects()) {
      if (c.lib && kept.has(c.lib)) continue;
      choices.push({ id: 'doc-' + c.id, label: c.text || t('Объект'), icon: <PanelIcon name="component" />,
        aliases: [t('Объекты документа')], create: () => editor.addObject(c.id, center()) });
    }
  }
  add('frame', 'frame', 'Фрейм', drop('frame'));
  add('pen', 'pen', 'Ручка', () => editor.setTool('pen'));
  add('marker', 'highlighter', 'Маркер', () => editor.setTool('marker'), 'Фломастер');
  if (labs.nib) add('nib', 'pen-nib', 'Перо', () => editor.setTool('nib'), 'Линия');
  add('smart', 'design', 'Смарт-рисование', () => editor.setTool('smart'));
  if (labs.formula) add('formula', 'function', 'Формулы', () => editor.openFormula());
  if (labs.lineTool) for (const [style, icon, name] of LINE_STYLES) {
    add(icon, icon, name, () => { editor.setSelection([]); editor.setLinkStyle(style); editor.setTool('link'); }, 'Линия');
  }
  add('image', 'image', 'Картинка', () => railItemNow('image')?.onDropToBoard?.(center()), 'Изображение');
  add('audio', 'microphone', 'Аудиозаметка', () => railItemNow('audio')?.onDropToBoard?.(center()));
  add('emoji', 'smile', 'Эмодзи', () => onPicker('emoji'));
  add('stickers', 'collection', 'Стикеры', () => onPicker('stickers'));
  add('icons', 'apps', 'Иконки', () => onPicker('icons'));
  if (labs.codeBlock) add('code', 'code', 'Код', () => addCode(editor, center()), 'Блок кода');
  if (labs.comments) add('comment', 'note-comment', 'Комментарий', () => editor.setTool('comment'));
  return choices;
}

export function QuickCreate({ editor, anchor, onClose, onPicker }: Props) {
  const labs = useLabs(), locale = currentLocale();
  const [q, setQ] = useState(''), [active, setActive] = useState(0);
  const pop = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null);
  const choices = useMemo(() => choicesFor(editor, labs, onPicker), [editor, labs, locale, onPicker, editor.board.getVersion()]);
  const matches = useMemo(() => quickMatches(choices, q), [choices, q]);
  const selected = Math.min(active, matches.length - 1);
  const create = (choice: Choice) => { onClose(); choice.create(); };
  const changeQuery = (value: string) => {
    setQ(value);
    setActive(0);
    const list = pop.current?.querySelector('ul');
    if (list) list.scrollTop = 0;
  };
  useLayoutEffect(() => {
    const el = pop.current!;
    const place = () => {
      const button = document.querySelector('[data-quick-trigger]')?.getBoundingClientRect() ?? anchor;
      const below = button.top < innerHeight / 2;
      const offset = Math.max(8, (below ? button.bottom : innerHeight - button.top) + 10);
      el.style.top = below ? offset + 'px' : 'auto';
      el.style.bottom = below ? 'auto' : offset + 'px';
      el.style.maxHeight = Math.max(0, innerHeight - offset - 8) + 'px';
      // Keep the first letter 16 px left of the bolt's centre at every panel size.
      const title = el.querySelector('.panel-heading h2')!.firstChild!;
      const first = document.createRange();
      first.setStart(title, 0);
      first.setEnd(title, 1);
      const letter = first.getBoundingClientRect();
      const inset = letter.left + letter.width / 2 - el.getBoundingClientRect().left;
      el.style.left = Math.max(8, Math.min(button.left + button.width / 2 - inset - 16, innerWidth - el.offsetWidth - 8)) + 'px';
    };
    place();
    input.current?.focus();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [anchor]);
  useEffect(() => {
    const outside = (e: PointerEvent) => {
      if (e.target instanceof Element && !e.target.closest('.quick-pop, [data-quick-trigger]')) onClose();
    };
    window.addEventListener('pointerdown', outside, true);
    return () => window.removeEventListener('pointerdown', outside, true);
  }, [onClose]);
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing || !matches.length) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      create(matches[selected].choice);
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const next = (selected + (e.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length;
      setActive(next);
      pop.current?.querySelectorAll('li')[next]?.scrollIntoView({ block: 'nearest' });
    }
  };
  return (
    <div ref={pop} className="pop labs-pop search-pop quick-pop" role="dialog" aria-label="Быстрое создание" style={{right: 'auto'}}>
      <PanelHeading title={t('Быстрое создание')} onClose={onClose} />
      <SearchField id="quick-search" input={input} placeholder="Что создать?" value={q} onKeyDown={onKey} clearable={false}
        onChange={changeQuery} />
      {!q.trim() ? <p className="muted search-hint">{popupText('Начните вводить название фигуры, объекта или инструмента. Выберите вариант из списка или нажмите Enter.')}</p>
        : !matches.length ? <p className="muted">{popupText('Ничего не нашлось')}</p>
        : <ul className="search-list" role="listbox" translate="no">
          {matches.map(({choice, before, match, after}, i) => (
            <li key={choice.id} role="option" aria-selected={selected === i}>
              <button type="button" className={selected === i ? 'on' : ''} onPointerMove={() => setActive(i)} onClick={() => create(choice)}>
                {choice.icon}
                <span className="search-text">{before}<mark>{match}</mark>{after}</span>
              </button>
            </li>
          ))}
        </ul>}
    </div>
  );
}
