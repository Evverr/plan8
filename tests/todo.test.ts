import { describe, expect, it } from 'vitest';
import { editTodo, editTodoHeading, newTodo, todoLayout, todoCount, todoPatch, todoHot, todoDrop, moveTodo } from '../src/labs/todo';
import type { Item } from '../src/model/types';

const card = { id: 'list', type: 'rect', x: 20, y: 50, z: 1, ...newTodo() } as Item;
const rows = [{ id: 'a', text: 'Хлеб', done: false }, { id: 'b', text: 'Молоко', done: true }];

describe('Список дел', () => {
  it('keeps the first placeholder and empty drafts out of the shared rows', () => {
    expect(card.todo).toEqual([]);
    expect(editTodo([], undefined, '  ', 'save')).toEqual([]);
    expect(editTodo(rows, undefined, '  ', 'save')).toBe(rows);
    expect(editTodo(rows, undefined, '  Кофе  ', 'save')[2]).toMatchObject({ text: 'Кофе', done: false });
    expect(editTodo(rows.slice(0,1), 'a', '', 'delete')).toEqual([]);
  });

  it('keeps a copy next to its source and preserves the status of the edited item', () => {
    const copy = editTodo(rows, 'b', 'Сыр', 'duplicate');
    expect(copy.map(r => r.text)).toEqual(['Хлеб', 'Сыр', 'Сыр']);
    expect(copy[2].id).not.toBe('b');
    expect(copy[1].done).toBe(true);
    expect(editTodo(copy, 'b', '', 'delete').map(r => r.id)).toEqual(['a', copy[2].id]);
    expect(rows[1].text).toBe('Молоко');
  });

  it('does not overwrite a different row if the original moved or disappeared', () => {
    expect(editTodo(rows, 'missing', 'New', 'save')).toBe(rows);
    const after = editTodo(rows.slice(1), 'b', 'Сыр', 'save');
    expect(after).toEqual([{id: 'b', text: 'Сыр', done: true}]);
  });

  it('inserts a child before the next row and keeps branches intact when copied or promoted', () => {
    const withChild = editTodo(rows, undefined, 'Булка', 'save', {after: 'a', depth: 1});
    expect(withChild.map(r => r.text)).toEqual(['Хлеб', 'Булка', 'Молоко']);
    const copy = editTodo(withChild, 'a', 'Хлеб', 'duplicate');
    expect(copy.map(r => r.depth ?? 0)).toEqual([0, 1, 0, 1, 0]);
    expect(new Set(copy.map(r => r.id)).size).toBe(5);
    const promoted = editTodo(withChild, 'a', '', 'delete');
    expect(promoted[0]).toMatchObject({ text: 'Булка', depth: 0 });
  });

  it('counts the full branch and restores subgroups in their previous state', () => {
    const nested = Array.from({length:12}, (_,i) => ({
      id: String(i), text: 'Child', done: false, depth: i ? 2 : 1, collapsed: i === 0,
    }));
    const tree: NonNullable<Item['todo']> = [{ ...rows[0], collapsed: true }, ...nested, rows[1]];
    const closed = todoLayout(tree);
    expect(closed.lines.map(line => line.i)).toEqual([0,13]);
    expect(closed.lines[0].count).toBe(12);
    const list = { ...card, todo: tree };
    expect(todoHot(list, {x:59, y:106})).toBe('todo:expand:list:0');
    expect(todoHot(list, {x:70, y:112})).toBe('todo:expand:list:0');
    expect(todoHot(list, {x:59, y:87})).toBe('todo:check:list:0');
    expect(todoHot(list, {x:99, y:131})).toBe('todo:expand:list:0');
    expect(todoHot(list, {x:99, y:132})).toBe('todo:text:list:13');
    expect(todoHot(list, {x:43, y:88})).toBe('todo:check:list:0');
    expect(todoHot(list, {x:42, y:88})).toBeNull();
    expect(todoHot(list, {x:44, y:148})).toBe('todo:check:list:13');
    expect(todoHot(list, {x:43, y:148})).toBeNull();
    expect(todoCount(12)).toBe('12 подпунктов');
    expect(todoCount(21)).toBe('21 подпункт');
    expect(todoCount(22)).toBe('22 подпункта');
    tree[0].collapsed = false;
    expect(todoHot(list, {x:59, y:106})).toBe('todo:fold:list:0');
    expect(todoHot(list, {x:70, y:112})).toBe('todo:fold:list:0');
    expect(todoHot(list, {x:67, y:128})).toBe('todo:check:list:1');
    expect(todoHot(list, {x:66, y:128})).toBe('todo:fold:list:0');
    expect(todoLayout(tree).lines.map(l => l.count)).toEqual([0,11,0]);
  });

  it('keeps the chevron under its parent and clear of a narrow child checkbox', () => {
    const compact = { ...card, w:160, todo:[rows[0], {...rows[1], depth:1}, {...rows[0],id:'c',depth:2}] };
    const [, child, grandchild] = todoLayout(compact.todo, compact.w).lines;
    expect(todoHot(compact,{x:56,y:compact.y + child.top - 4})).toBe('todo:fold:list:0');
    expect(todoHot(compact,{x:68,y:compact.y + child.top + 16})).toBe('todo:check:list:1');
    expect(todoHot(compact,{x:68,y:compact.y + grandchild.top - 4})).toBe('todo:fold:list:1');
    expect(todoHot(compact,{x:68,y:compact.y + grandchild.top + 16})).toBe('todo:check:list:2');
  });

  it('wraps at the current width, moves targets and preserves a chosen height', () => {
    const todo = [{ ...rows[0], text: 'Один\nДва\nТри' }, rows[1]];
    const list = { ...card, ...todoPatch({ ...card, h: 150 }, todo) };
    expect(list.h).toBe(179);
    expect(todoHot(list, {x:90, y:120})).toBe('todo:text:list:0');
    expect(todoHot(list, {x:list.x + list.w - 40, y:106})).toBe('todo:more:list:0');
    expect(todoHot(list, {x:list.x + list.w - 40, y:120})).toBeNull();
    expect(todoHot(list, {x:59, y:161})).toBe('todo:check:list:1');
    expect(todoPatch(list, rows).h).toBe(150);
    const long = [{ ...rows[0], text: 'Длинный пункт '.repeat(6).trim() }];
    const narrow = todoLayout(long, 180), wide = todoLayout(long, 360);
    expect(narrow.height).toBeGreaterThan(wide.height);
    expect(narrow.lines[0].labels.join(' ')).toBe(long[0].text);
  });

  it('spaces the first and later headings separately and never shows one on a subitem', () => {
    const result = todoLayout([{ ...rows[0], heading: 'Утро' }, { ...rows[1], heading: 'Не видно', depth: 1 },
      { ...rows[0], id: 'c', heading: 'Вечер' }]);
    const [first, child, later] = result.lines;
    expect(first.heading!.top).toBe(20);
    expect(later.heading!.top - later.blockTop).toBe(12);
    for (const line of [first, later]) expect(line.top - line.heading!.top - line.heading!.height).toBe(14);
    expect(child.heading).toBeUndefined();
  });

  it('starts with rounded corners and a translucent green stripe', () => {
    expect(newTodo()).toMatchObject({ w: 376, h: 480, rad: 10, sc: 'green', so: .6, sw: 2 });
  });

  it('duplicates the full section and removes only the heading when requested', () => {
    const original = [{...rows[0], heading: 'Дела', collapsed: true}, {...rows[1], depth: 1},
      {...rows[1], id: 'c', depth: 2}, {...rows[0], id: 'd'}, {...rows[0], id: 'e', heading: 'Потом'}];
    const copy = editTodoHeading(original, 0, 'Дела', 'duplicate');
    expect(copy.map(r => r.id).slice(-1)).toEqual(['e']);
    expect(new Set(copy.map(r => r.id)).size).toBe(9);
    expect(copy.slice(4,8).map(({id, ...rest}) => rest)).toEqual(original.slice(0,4).map(({id, ...rest}) => rest));
    const cleared = editTodoHeading(copy, 4, 'Дела', 'delete');
    expect(cleared[4].heading).toBeUndefined();
    expect(cleared.map(r => r.id)).toEqual(copy.map(r => r.id));
    expect(cleared[0].heading).toBe('Дела');
  });

  it('reorders whole branches without detaching hidden descendants or changing parent', () => {
    const tree = [rows[0], { ...rows[0], id: 'c', depth: 1, collapsed: true },
      { ...rows[1], id: 'd', depth: 2 }, { ...rows[1], id: 'e', depth: 1 }, rows[1]];
    const move = (row: string, dy: number) => {
      const drag = { type: 'todoDrag' as const, id: card.id, row, part: 'text' as const, start: { x:100, y:130 }, dy, resume:false, reorder:true };
      return moveTodo(tree, todoDrop({ ...card, todo: tree }, drag)!).map(r => r.id);
    };
    expect(move('a', 300)).toEqual(['b', 'a', 'c', 'd', 'e']);
    expect(move('c', 300)).toEqual(['a', 'e', 'c', 'd', 'b']);
    expect(move('e', -300)).toEqual(['a', 'e', 'c', 'd', 'b']);
    expect(move('b', -300)).toEqual(['b', 'a', 'c', 'd', 'e']);
  });

  it('leaves an add button in an emptied section and accepts a whole branch back', () => {
    const tree = [{...rows[0], heading: 'Дом'}, {...rows[1], id:'c', depth:1}, {...rows[1], heading:'Офис'}];
    const drag = { type:'todoDrag' as const, id:card.id, row:'a', part:'text' as const,
      start:{x:100,y:135}, dy:100, resume:false, reorder:true };
    const drop = todoDrop({...card, todo:tree}, drag)!;
    expect(drop.inside).toBe(2);
    const moved = moveTodo(tree, drop);
    expect(moved.map(r=>[r.heading,r.text])).toEqual([['Дом',''],['Офис','Хлеб'],[undefined,'Молоко'],[undefined,'Молоко']]);
    expect(moved[2].depth).toBe(1);
    expect(todoHot({...card, todo:moved}, {x:56,y:134})).toBe('todo:add:list:0');
    const back = moveTodo(moved, todoDrop({...card, todo:moved}, {...drag, dy:-40})!);
    expect(back).toEqual(tree);
    expect(editTodo(moved, moved[0].id, 'Новая', 'save')[0]).toMatchObject({heading:'Дом',text:'Новая'});
    expect(editTodoHeading(moved, 0, '', 'delete')[0].heading).toBe('Офис');
  });

  it('distinguishes a standalone drop from a drop onto the next category', () => {
    const tree = [{...rows[0], heading:'Дом'}, {...rows[1], heading:'Офис'}, {...rows[0], id:'c'}];
    const drag = { type:'todoDrag' as const, id:card.id, row:'c', part:'text' as const,
      start:{x:100,y:275}, dy:-113, resume:false, reorder:true };
    const between = moveTodo(tree, todoDrop({...card,todo:tree},drag)!);
    expect(between.map(row => row.id)).toEqual(['a','c','b']);
    expect(between[1].breakBefore).toBe(true);
    const [first, plain] = todoLayout(between).lines;
    expect(plain.top - first.top - first.height).toBe(20);
    expect(editTodoHeading(between,0,'Дом','duplicate').map(row=>row.text)).toEqual(['Хлеб','Хлеб','Хлеб','Молоко']);
    const inside = moveTodo(tree, todoDrop({...card,todo:tree},{...drag,dy:-90})!);
    expect(inside.map(row => row.id)).toEqual(['a','c','b']);
    expect(inside[1].heading).toBe('Офис');
    expect(inside[2].heading).toBeUndefined();
    const below = moveTodo(tree, todoDrop({...card, todo:tree}, {...drag, dy:60})!);
    expect(below[2].breakBefore).toBe(true);
    expect(todoLayout(below).lines[2].top - todoLayout(below).lines[1].top).toBe(52);
  });

  it('keeps the plus reachable when the list grows', () => {
    const todo = Array.from({ length: 11 }, (_, i) => ({ ...rows[0], id: String(i) }));
    const list = { ...card, ...todoPatch(card, todo) };
    const layout = todoLayout(todo);
    expect(list.h).toBe(layout.height);
    expect(layout.height - layout.plusTop - 23).toBe(20);
    const empty = todoLayout([...todo, { id: 'empty', text: '', heading: 'Потом', done: false }]);
    expect(empty.height - empty.lines[empty.lines.length - 1].top - 23).toBe(20);
    expect(list.h).toBeGreaterThan(card.h);
    expect(todoHot(list, {x:59, y:87})).toBe('todo:check:list:0');
    expect(todoHot(list, {x:92, y:85})).toBe('todo:text:list:0');
    expect(todoHot(list, {x:59, y:87+todo.length*40})).toBe('todo:add:list:11');
  });
});
