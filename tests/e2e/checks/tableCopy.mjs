import { expect, sleep, until } from '../lib.mjs';

export const checks = {
  async 'copy a cell block with Command and Alt-drag and expand the target'(p) {
    await p.waitForPanels();
    await p.ev(`(() => {
      const e = planx.editor;
      e.cam = { x: 0, y: 0, z: 1 };
      e.camChanged();
      e.board.add(e.newItem('table', 300, 300, { id: 't', cols: [120, 120, 120], rows: [50, 50, 50],
        w: 360, h: 150, cells: [...'abcdefghi'], cellFmt: [null, { bg: 'red', fw: 700 }] }));
      e.setSelection(['t']);
      // Keep the test out of the system clipboard.
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
        writeText: async value => { window.testCopy = value; }
      } });
    })()`);
    await p.click([360, 325]);
    await p.mouse('mousePressed', 480, 375, 8);
    await p.mouse('mouseReleased', 480, 375, 8);
    expect(await p.ev('planx.editor.cells.join()'), 'range selected').toBe('0,1,3,4');
    await p.key('c', 'KeyC', 67, 4);
    expect(await p.ev(`(() => {
      const clipboardData = new DataTransfer();
      window.dispatchEvent(new ClipboardEvent('copy', { clipboardData, cancelable: true }));
      return clipboardData.getData('text/plain') === window.testCopy;
    })()`), 'native copy and shortcut carry the same block').toBe(true);
    await p.click([600, 425]);
    await p.ev(`(() => {
      const data = new DataTransfer();
      data.setData('text/plain', window.testCopy);
      window.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data }));
    })()`);
    expect(await p.ev('planx.editor.cells.join()'), 'block pasted at bottom right').toBe('10,11,14,15');
    expect(await p.ev("planx.board.get('t').cellFmt[11].fw"), 'text weight copied').toBe(700);
    await p.key('z', 'KeyZ', 90, 4);
    await p.click([480, 325]);
    await p.drag([480, 325], [600, 425], { modifiers: 1 });
    expect(await p.ev("planx.board.get('t').cells.join('')"), 'one cell copied').toBe('abcdefghb');
    expect(await p.ev("planx.board.get('t').cellFmt[8].bg"), 'fill copied').toBe('red');
    expect(await p.ev('planx.board.list().length'), 'no table duplicate').toBe(1);
  },
  async 'duplicate whole rows and columns in place'(p) {
    await p.ev(`(() => {
      const e = planx.editor;
      e.cam = { x: 0, y: 0, z: 1 };
      e.camChanged();
      e.board.add(e.newItem('table', 300, 300, { id: 't', cols: [100, 120, 140], rows: [40, 40, 40],
        w: 360, h: 120, cells: [...'abcdefghi'], cellFmt: [null, { bg: 'red', fw: 700 }] }));
      e.setSelection(['t']);
    })()`);
    const cells = () => p.ev("planx.board.get('t').cells.join('')");
    const select = async indices => {
      await p.ev(`(() => { const e = planx.editor; e.cells = [${indices}]; e.cellAnchor = e.cells[0]; e.emit(); e.requestRender(); })()`);
      await sleep(320);
    };
    const undo = () => p.key('z', 'KeyZ', 90, 4);
    await select([1, 4, 7]);
    const button = '.panel button[aria-label^="Дублировать столбец"]';
    await until(() => p.rect(button), 'column action');
    await p.click(await p.at(button));
    expect(await cells(), 'panel duplicates the column to the right').toBe('abbcdeefghhi');
    expect(await p.ev("planx.board.get('t').cellFmt[2].bg"), 'fill copied').toBe('red');
    await undo();
    await p.key('ArrowLeft', 'ArrowLeft', 37, 1);
    expect(await p.ev('planx.editor.cells.join()'), 'copy selected on the left').toBe('1,5,9');
    await undo();
    await select([3, 4, 5]);
    await p.key('d', 'KeyD', 68, 4);
    expect(await cells(), 'Command+D duplicates the row below').toBe('abcdefdefghi');
    await undo();
    await p.drag([455, 360], [455, 301], { modifiers: 1 });
    expect(await cells(), 'Alt-drag from cells to the top').toBe('defabcdefghi');
    await undo();
    await p.mouse('mouseMoved', 350, 320);
    await p.mouse('mouseMoved', 350, 300);
    await p.drag([350, 297], [660, 300], { modifiers: 1 });
    expect(await cells(), 'Alt-drag a grip to the end').toBe('abcadefdghig');
    expect(await p.ev('planx.board.list().length'), 'one table').toBe(1);
  },
};
