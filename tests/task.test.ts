import { describe, expect, it } from 'vitest';
import { nextStatus, progressOf, statusOf } from '../src/canvas/task';
import * as taskCanvas from '../src/canvas/task';
import { applyTaskMenuChange, keepOpen, setView, taskTextPatch } from '../src/model/task';
import * as taskModel from '../src/model/task';
import { Board } from '../src/model/board';
import type { Item } from '../src/model/types';

const task = (extra: Partial<Item> = {}): Item => ({ id: 't', type: 'task', x: 0, y: 0, w: 293, h: 52, z: 0, text: 'Купить', ...extra });

describe('tasks', () => {
  it('shows the same configured blocks in both saved open states', () => {
    const card = task({ desc: 'Список покупок', subs: [{ t: 'Хлеб' }], tpp: true, tdu: true });
    const layout = taskCanvas.taskLayout({ ...card, tv: 'full' });
    expect(layout.desc).toBeDefined();
    expect(layout.subs).toBeDefined();
    expect(layout.rows?.map(row => row.key)).toEqual(['boss', 'doer', 'due']);
    expect(taskCanvas.taskLayout({ ...card, tv: 'desc' })).toEqual(layout);
  });

  it('offers light grey instead of graphite in the task colour palette', () => {
    const swatches = (taskModel as typeof taskModel & { taskColorSwatches?: () => Array<[string, string]> }).taskColorSwatches;

    expect(swatches).toBeTypeOf('function');
    expect(swatches!().map(([key]) => key)).toEqual(['gray', 'red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink']);
    expect(swatches!()[0]).toEqual(['gray', '#DBDBDB']);
  });

  it('uses the card edge for the unfinished ring but keeps progress and completion blue', () => {
    const draw = (status: 'todo' | 'doing' | 'done') => {
      const strokes: string[] = [], fills: string[] = [];
      const ctx = {
        strokeStyle: '', fillStyle: '', lineWidth: 0, lineCap: '', lineJoin: '',
        save() {}, restore() {}, beginPath() {}, arc() {}, moveTo() {}, lineTo() {},
        stroke() { strokes.push(this.strokeStyle); }, fill() { fills.push(this.fillStyle); },
      };
      taskCanvas.drawStatus(ctx as unknown as CanvasRenderingContext2D, 20, 20, status, { surface: '#fff', ink: '#111', muted: '#777', dark: false, z: 1, px: 1 }, 0.5,
        'rgba(127,208,123, 0.45)');
      return { strokes, fills };
    };

    expect(draw('todo')).toEqual({ strokes: ['rgba(127,208,123, 0.45)'], fills: [] });
    expect(draw('doing')).toEqual({ strokes: ['rgba(127,208,123, 0.45)', '#0080FF'], fills: [] });
    expect(draw('done')).toEqual({ strokes: ['#fff'], fills: ['#0080FF'] });
  });

  it('uses the new light-theme tint and edge while preserving the dark-theme look', () => {
    const paint = (taskCanvas as typeof taskCanvas & {
      taskPaint?: (color: string | undefined, status: 'todo' | 'doing' | 'done', dark: boolean) => { strong: string; tint: string; edge: string };
    }).taskPaint;

    expect(paint).toBeTypeOf('function');
    expect(paint!('blue', 'todo', false)).toEqual({
      strong: '#55ACFB',
      tint: 'rgb(230, 243, 254)',
      edge: 'rgba(85,172,251, 0.45)',
    });
    expect(paint!('blue', 'todo', true)).toEqual({
      strong: '#55ACFB',
      tint: 'rgb(46, 60, 77)',
      edge: 'rgba(85,172,251, 0.35)',
    });
  });

  it('keeps the selected task colour when the task is completed', () => {
    const paint = (taskCanvas as typeof taskCanvas & {
      taskPaint?: (color: string | undefined, status: 'todo' | 'doing' | 'done', dark: boolean) => { strong: string; tint: string; edge: string };
    }).taskPaint;

    expect(paint).toBeTypeOf('function');
    expect(paint!('red', 'done', false)).toEqual({
      strong: '#E0572E',
      tint: 'rgb(250, 230, 224)',
      edge: 'rgba(224,87,46, 0.45)',
    });
  });

  it('applies one menu change to every selected task and undoes the whole change at once', () => {
    const b = new Board();
    b.add(task({ id: 'a', tv: 'desc' }));
    b.add(task({ id: 'b' }));
    b.add({ id: 'note', type: 'sticky', x: 0, y: 0, w: 160, h: 160, z: 0, text: 'Не задача', color: 'yellow', fs: 16 });
    b.undoManager.stopCapturing();

    expect(applyTaskMenuChange(b, ['a', 'note', 'b'], { nd: true })).toBe(2);
    expect(b.get('a')).toMatchObject({ nd: true, tv: 'full' });
    expect(b.get('b')).toMatchObject({ nd: true });
    expect(b.get('note')?.nd).toBeUndefined();

    b.undo();
    expect(b.get('a')).toMatchObject({ tv: 'desc' });
    expect(b.get('a')?.nd).toBeUndefined();
    expect(b.get('b')?.nd).toBeUndefined();
  });

  it('are done or to do by their ring; a task ticked off before is done', () => {
    expect([nextStatus('todo'), nextStatus('doing'), nextStatus('done')]).toEqual(['done', 'done', 'todo']);
    expect(statusOf(task({ done: true }))).toBe('done');
    expect(statusOf(task())).toBe('todo');
  });

  it('with subtasks, are as far on as they are', () => {
    const subs = (...done: boolean[]) => done.map((d) => ({ t: 'П', done: d || undefined }));
    expect([progressOf(task()), progressOf(task({ subs: subs(true, false, false, false) }))]).toEqual([null, 0.25]);
    expect([statusOf(task({ st: 'done', subs: subs(false) })), statusOf(task({ subs: subs(true, false) })), statusOf(task({ subs: subs(true, true) }))]).toEqual(['todo', 'doing', 'done']);
  });

  it('opened, lie 500 over everything, the last opened over the others, what comes after under them; closed (kept open or not), back where they lay', () => {
    const b = new Board();
    b.add(task({ id: 'a', z: 1 }));
    b.add(task({ id: 'b', z: 2 }));
    b.add(task({ id: 's', type: 'sticky', z: 3 }));
    setView(b, b.get('b')!, 'full');
    setView(b, b.get('a')!, 'desc');
    keepOpen(b, 'a');
    expect(b.get('b')!.z).toBe(503);
    b.add(task({ id: 'n', type: 'sticky', z: b.maxZ() + 1 }));
    expect(b.list().map((i) => i.id).join()).toBe('s,n,b,a');
    setView(b, b.get('a')!, undefined);
    setView(b, b.get('b')!, undefined);
    expect(b.list().map((i) => `${i.id}${i.z}`).join()).toBe('a1,b2,s3,n4');
  });

  it('keep what is typed in each part; an empty subtask goes', () => {
    const t = task({ subs: [{ t: 'Первая' }, { t: 'Вторая', done: true }] });
    expect(taskTextPatch(t, null, 'Купить')).toBe(null);
    expect(taskTextPatch(t, null, 'Продать')).toEqual({ text: 'Продать' });
    expect(taskTextPatch(t, 0, 'Два литра')).toEqual({ desc: 'Два литра', keep: true });
    expect(taskTextPatch(t, 0, '   ')).not.toHaveProperty('keep');
    expect(taskTextPatch(task({ desc: 'Два литра' }), 0, 'Три литра')).toEqual({ desc: 'Три литра' });
    expect(taskTextPatch(task({ desc: 'Два литра', keep: true }), 0, '')).toEqual({ desc: undefined });
    expect(taskTextPatch(t, 2, 'Вторая!')).toEqual({ subs: [{ t: 'Первая' }, { t: 'Вторая!', done: true }] });
    expect(taskTextPatch(t, 1, ' ')).toEqual({ subs: [{ t: 'Вторая', done: true }] });
    expect(taskTextPatch(task({ subs: [{ t: '' }] }), 1, '')).toEqual({ subs: undefined });
  });
});
