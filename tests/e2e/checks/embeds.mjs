import { expect, sleep, until } from '../lib.mjs';

async function place(p, name) {
  await p.waitForPanels();
  await p.ev('planx.editor.cam = {x:0,y:0,z:1}; planx.editor.camChanged()');
  await p.click(await p.at('.tools [data-key="objects"]'));
  await p.click(await p.row(name));
  await p.click([600, 400]);
  await until(() => p.rect('.web-dialog'), name);
}

async function enter(p, selector, value) {
  await p.ev(`(() => {
    const field = document.querySelector(${JSON.stringify(selector)});
    const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value').set;
    setter.call(field, ${JSON.stringify(value)});
    field.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
}

async function params(p, x, y) {
  for (const type of ['mousePressed', 'mouseReleased']) {
    await p.cdp('Input.dispatchMouseEvent', { type, x, y, button: 'right', buttons: type === 'mousePressed' ? 2 : 0, clickCount: 1 });
  }
  await sleep(210);
  await p.click(await p.row('Параметры'));
}

const object = 'planx.board.list().find(it => it.webObject)?.webObject';
async function twice(p) {
  for (let n = 0; n < 2; n++) {
    await p.mouse('mousePressed', 600, 400);
    await p.mouse('mouseReleased', 600, 400);
    await sleep(65);
  }
  await sleep(220);
}

export const checks = {
  async 'Mermaid renders live, handles mistakes and reopens the saved source'(p) {
    await place(p, 'Текстовая диаграмма');
    expect(await p.ev("document.querySelector('.web-dialog h2').textContent"), 'Russian diagram name').toBe('Текстовая диаграмма');
    await enter(p, '.web-dialog textarea', 'noSuchDiagram\n hello');
    await until(() => p.rect('.diagram-preview [role=alert]'), 'invalid diagram message');
    expect(await p.ev("document.querySelector('.web-dialog .primary').disabled"), 'invalid diagram disabled').toBe(true);
    await enter(p, '.web-dialog textarea', 'flowchart LR\n A[План] --> B[Готово]');
    await until(() => p.rect('.diagram-preview img'), 'flowchart preview', 8000);
    await p.click(await p.at('.web-dialog .primary'));
    expect(await p.ev(object + ".preview.startsWith('data:image/png;base64,')"), 'rasterised locally').toBe(true);
    await twice(p);
    expect(await p.ev("document.querySelector('.web-dialog textarea')?.value"), 'editable on double-click').toBe('flowchart LR\n A[План] --> B[Готово]');
    await enter(p, '.web-dialog textarea', 'sequenceDiagram\n Alice->>Bob: Hi');
    await until(() => p.rect('.diagram-preview img'), 'sequence diagram');
    await p.click(await p.at('.web-dialog .primary'));
    expect(await p.ev(object + '.code'), 'edited diagram').toBe('sequenceDiagram\n Alice->>Bob: Hi');
    expect(await p.ev('planx.board.list().filter(i=>i.webObject).length'), 'same object').toBe(1);
  },

  async 'iframe uses only HTTPS src, requires interaction and leaves the board editable'(p) {
    await p.cdp('Network.enable');
    await p.cdp('Network.setBlockedURLs', { urls: ['*example.invalid*'] });
    await place(p, 'Встраивание');
    const value = '<iframe allow="camera" src="https://example.invalid/demo?a=1&amp;b=2" onload="alert(1)"></iframe>';
    for (const bad of ['javascript:alert(1)', '<iframe srcdoc="hi" src="https://example.invalid"></iframe>']) {
      await enter(p, '.web-dialog textarea', bad);
      expect(await p.ev("document.querySelector('.web-dialog .primary').disabled"), 'unsafe markup refused').toBe(true);
    }
    await enter(p, '.web-dialog textarea', value);
    await p.click(await p.at('.web-dialog .primary'));
    expect(await p.ev(object + '.url'), 'only src saved').toBe('https://example.invalid/demo?a=1&b=2');
    expect(await p.ev("document.querySelector('.live-site iframe')?.sandbox.value"), 'fixed sandbox').toBe('allow-scripts');
    await p.escape();
    await until(async () => !(await p.rect('.live-site')), 'back on canvas');
    await twice(p);
    expect(!!await p.rect('.live-site iframe'), 'opens by double-click').toBe(true);
    await p.ev(`(() => {
      const item = planx.board.list().find(i => i.webObject);
      planx.board.update(item.id, {webObject: {kind:'embed', url:'https://example.invalid/changed'}});
    })()`);
    await until(async () => !(await p.rect('.live-site')), 'changed addresses wait for another local activation');
    await sleep(400);
    await twice(p);
    await p.click(await p.at('.site-actions button'));
    await params(p, 600, 400);
    expect(!!await p.rect('.params-pop .shadow-toggle'), 'shadow available').toBe(true);
    await p.escape();
    await p.ev("import('/src/i18n/english.ts').then(m=>m.setLocale('en'))");
    await sleep(250);
    await place(p, 'Embed');
    expect(await p.ev("document.querySelector('.web-dialog label').textContent.includes('Link or iframe code')"), 'English editor').toBe(true);
    await p.escape();
    await p.ev("import('/src/i18n/english.ts').then(m=>m.setLocale('ru'))");
  },

  async 'table size from the context menu preserves cells and warns before deleting content'(p) {
    await p.waitForPanels();
    await p.ev(`(() => {
      const e = planx.editor;
      e.cam = {x:0,y:0,z:1}; e.camChanged();
      e.board.add(e.newItem('table', 300, 240, {id:'grid', cols:[120,120], rows:[48,48], w:240,h:96,cells:['A','B','C','D']}));
      e.setSelection([]);
    })()`);
    await params(p, 355, 278);
    const field = name => '.table-size input[aria-label="' + name + '"]';
    const submit = async () => p.click(await p.at('.table-size .primary'));
    const [x, y] = await p.at(field('Столбцы'));
    await p.drag([x, y], [x + 20, y], {steps: 5});
    await p.drag([x, y], [x - 8, y], {steps: 2});
    await p.click(await p.at(field('Ряды') + ' + .number-steps button:first-child'));
    expect(await p.ev("planx.board.get('grid').cells.length"), 'only applies the draft on submit').toBe(4);
    await submit();
    expect(await p.ev("planx.board.get('grid').cells[6]"), 'cell D kept at second row and column').toBe('D');
    expect(await p.ev("planx.board.get('grid').cells.length"), 'new dimensions').toBe(15);
    await enter(p, field('Ряды'), '1');
    await submit();
    expect(!!await p.rect('.table-size [role=alert]'), 'warns on data loss').toBe(true);
    expect(await p.ev("planx.board.get('grid').rows.length"), 'has not removed data').toBe(3);
    await p.ev(`(() => {
      const cells = [...planx.board.get('grid').cells];
      cells[7] = 'E';
      planx.board.update('grid', { cells });
    })()`);
    await submit();
    expect(await p.ev("planx.board.get('grid').cells[7]"), 'rechecks data added after the first warning').toBe('E');
    await submit();
    expect(await p.ev("planx.board.get('grid').rows.length"), 'removed after confirmation').toBe(1);
  },
};
