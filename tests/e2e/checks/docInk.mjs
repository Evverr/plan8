import { expect, inFreshTab, sleep, until } from '../lib.mjs';

const pen = '.tools [data-key="draw"]';
const sheet = async (p, text) => {
  await p.waitForPanels();
  await p.ev(`(() => {
    const ed = planx.editor;
    ed.cam = { x: 0, y: 0, z: 1 };
    ed.camChanged();
    ed.board.add(ed.newItem('page', 220, 70, { id: 'sheet', text: ${JSON.stringify(text)} }));
  })()`);
};
const stored = p => p.ev("planx.board.list().filter(i => i.inDoc === 'sheet').map(i => i.docInk?.length).join(',')");
const text = p => p.ev("planx.board.get('sheet').text");
const typeBelow = async (p, message) => {
  await until(() => p.ev("document.activeElement.matches('.rich-edit')"), 'the document has keyboard focus', 3000);
  expect(await p.ev(`(() => {
    const n = getSelection().focusNode;
    return (n.nodeType === 3 ? n.parentElement : n).previousElementSibling?.dataset.o;
  })()`), 'caret immediately below the picture').toBeTruthy();
  await p.cdp('Input.insertText', { text: message });
  await p.click([1150, 350]);
};

export const checks = {
  async 'pen above a table follows inserted lines and highlights stay below the letters'(p) {
    await sheet(p, 'План поездки\nОбратный путь');
    await p.ev(`(async () => {
      const ed = planx.editor;
      const { withObject } = await import('/src/labs/docObjects.ts');
      const { newTable } = await import('/src/model/table.ts');
      const table = newTable(4, 5);
      table.cells[0] = 'Смета';
      ed.board.add(ed.newItem('table', 333, 180, { ...table, id: 'grid', inDoc: 'sheet',
        cellFmt: [{ bg: 'doc' }] }));
      ed.board.update('sheet', withObject({ text: ed.board.get('sheet').text }, 'grid', 0));
      ed.setTool('marker');
    })()`);
    const positions = () => p.ev(`(() => {
      const b = planx.board, drawing = b.list().find(i => i.docInk);
      return { table: b.get('grid').y, y: drawing?.y, h: drawing?.h, strokes: drawing?.docInk.length };
    })()`);
    await sleep(180);
    const start = await positions();
    const highlight = async (x, y) => {
      await p.mouse('mouseMoved', x, y);
      await p.mouse('mousePressed', x, y);
      await p.mouse('mouseMoved', x + 102, y);
      const legible = () => p.ev(`(() => {
        const ctx = planx.editor.canvas.getContext('2d');
        const data = ctx.getImageData(${x + 4}, ${Math.floor(y) - 6}, 68, 12).data;
        let letters = 0, yellow = 0;
        for (let i = 0; i < data.length; i += 4) {
          if (data[i] < 70 && data[i + 1] < 70 && data[i + 2] < 70) letters++;
          if (data[i] - data[i + 2] > 24) yellow++;
        }
        return letters > 8 && yellow > 100;
      })()`);
      await until(legible, 'marker preview under letters');
      await p.mouse('mouseReleased', x + 102, y);
      await sleep(100);
      expect(await legible(), 'saved mark under letters').toBe(true);
    };
    await highlight(334, 158);
    await highlight(341, start.table + 20);
    await p.ev("planx.editor.setTool('pen')");
    await p.drag([420, start.table + 125], [450, start.table + 32]);
    await p.drag([490, start.table + 48], [512, start.table + 110]);
    const before = await positions();
    expect(before.strokes, 'one document drawing with both strokes').toBe(2);
    expect(before.table, 'table below the whole drawing').toBeAtLeast(before.y + before.h);
    await p.ev("planx.editor.setTool('select'); planx.editor.startEditing('sheet', null, 'above')");
    await until(() => p.rect('.rich-edit'), 'edit above the drawing');
    await p.cdp('Input.insertText', { text: 'Вступление\n' });
    await p.click([1150, 350]);
    await sleep(180);
    const after = await positions();
    expect(after.y - before.y, 'drawing moved after typing').toBeAtLeast(20);
    expect(after.table - before.table, 'table and drawing moved together').toBeNear(after.y - before.y, .01);
    expect(await p.ev("planx.board.get('grid').docMarks.length"), 'table kept its highlight').toBe(1);
  },

  async 'highlight a word and a table cell, draw in the margin and erase the marks'(p) {
    await sheet(p, 'Пример текста\nВторая строка');
    const tool = name => p.ev(`planx.editor.setTool('${name}')`);
    const marks = id => p.ev(`planx.board.get('${id}').docMarks?.length ?? 0`);
    await tool('pen');
    await p.drag([280, 153], [292, 188]);
    expect(await marks('sheet'), 'left margin accepts ink').toBe(1);
    expect(await stored(p), 'margin does not push text').toBe('');
    await tool('marker');
    await p.drag([335, 158], [385, 158]);
    expect(await marks('sheet'), 'one word highlighted on the sheet').toBe(2);
    const edit = async () => {
      await tool('select');
      await p.ev("planx.editor.startEditing('sheet', null, 'above')");
      await until(() => p.rect('.rich-edit'), 'text ready for editing');
    };
    await edit();
    await p.ev("getSelection().selectAllChildren(document.querySelector('.rich-edit').firstElementChild)");
    await p.cdp('Input.insertText', { text: 'Итоговая проверка' });
    await p.click([1150, 350]);
    await p.ev(`(async () => {
      const ed = planx.editor;
      const {withObject} = await import('/src/labs/docObjects.ts');
      const {newTable} = await import('/src/model/table.ts');
      ed.board.add(ed.newItem('table', 333, 205, { id: 'grid', ...newTable(), inDoc: 'sheet' }));
      ed.board.update('sheet', withObject({ text: ed.board.get('sheet').text }, 'grid', 1));
    })()`);
    await sleep(150);
    const word = await p.ev(`import('/src/labs/docMarks.ts').then(m => m.markPaths(planx.board.get('sheet'))[1])`);
    expect(word.mark.anchor.e, 'only the replaced word stays marked').toBe(8);
    expect(word.pts.at(-1).x - word.pts[0].x, 'longer replacement gets a wider mark').toBeAtLeast(51);
    await tool('marker');
    const cell = () => p.ev(`import('/src/model/table.ts').then(m => m.cellRect(planx.board.get('grid'),4))`);
    const box = await cell();
    await p.drag([box.x + 12, box.y + 18], [box.x + 96, box.y + 18]);
    expect(await marks('grid'), 'table owns its mark').toBe(1);
    await edit();
    await p.cdp('Input.insertText', { text: 'Вступление\n' });
    await until(() => p.ev(`(() => {
      const c = document.querySelector('.rich-edit')?.previousElementSibling;
      if (!c) return false;
      const box = c.getBoundingClientRect();
      const pixel = y => c.getContext('2d').getImageData((360 - box.x) * c.width / box.width,
        (y - box.y) * c.height / box.height, 1, 1).data;
      return pixel(183)[0] - pixel(183)[2] > 15 && Math.abs(pixel(158)[0] - pixel(158)[2]) < 15;
    })()`), 'highlight follows its word while typing');
    await p.click([1150, 350]);
    await sleep(180);
    const moved = await cell();
    expect(moved.y - box.y, 'table moved with inserted text').toBeAtLeast(20);
    await p.ev("import('/src/labs/eraseArea.ts').then(m => m.setEraserStyle({whole:true}))");
    await tool('eraser');
    await p.drag([moved.x + 44, moved.y + 8], [moved.x + 44, moved.y + 30]);
    expect(await marks('grid'), 'eraser removes table mark').toBe(0);
    await p.drag([362, 173], [362, 192]);
    expect(await marks('sheet'), 'erasing moved highlight leaves margin note').toBe(1);
    expect(await text(p), 'text and table intact').toBe('Вступление\nИтоговая проверка\nВторая строка\n');
  },

  async 'pull a text line and draw in the reserved space without moving text again'(p) {
    await sheet(p, 'Введение\nСюда можно добавить рисунок\nПродолжение текста');
    await p.click(await p.at(pen));
    await p.click([347, 181]);
    expect(await stored(p), 'tap has no side effects').toBe('');
    await p.mouse('mousePressed', 347, 181);
    await p.mouse('mouseMoved', 347, 331);
    await sleep(180);
    expect(await p.ev('planx.editor.gesture?.type'), 'text gesture').toBe('inkSpace');
    expect(await stored(p), 'drag is local until release').toBe('');
    await p.mouse('mouseReleased', 347, 331);
    expect(await stored(p), 'no stray pen marks').toBe('0');
    const layout = () => p.ev(`import('/src/labs/docPage.ts').then(m => m.docLines(planx.board.get('sheet')).map(l => l.y))`);
    const before = await layout();
    expect(before[2] - before[1], 'room matches the drag').toBeNear(150, 0.1);
    await p.drag([430, 230], [610, 262]);
    expect(await stored(p), 'drawing uses the same space').toBe('1');
    expect(JSON.stringify(await layout()), 'no reflow inside').toBe(JSON.stringify(before));
    await p.click(await p.at(pen));
    await typeBelow(p, 'Подпись');
    expect(await text(p), 'typing continues before the original text').toBe('Введение\n\nПодпись\nСюда можно добавить рисунок\nПродолжение текста');
  },

  'touch: reserve space by finger or stylus and cancel safely on a second finger': inFreshTab(async p => {
    await sheet(p, 'Один\nДва');
    await p.click(await p.at(pen));
    await p.cdp('Emulation.setTouchEmulationEnabled', {enabled: true, maxTouchPoints: 5});
    const touch = (type, ...touchPoints) => p.cdp('Input.dispatchTouchEvent', { type, touchPoints });
    const start = { x: 345, y: 181, id: 1 }, end = { ...start, y: 281 };
    try {
      await touch('touchStart', start);
      await touch('touchMove', end);
      await touch('touchStart', end, { x: 500, y: 285, id: 2 });
      await touch('touchEnd');
      expect(await stored(p), 'pinch discards the draft').toBe('');
      for (const stylus of [false, true]) {
        await p.ev(`import('/src/labs/labs.ts').then(m => m.setLab('stylusOnly', ${stylus}))`);
        await touch('touchStart', start);
        await touch('touchMove', { ...start, y: 205 });
        await touch('touchMove', end);
        await touch('touchEnd');
        await sleep(100);
        expect(await stored(p), 'finger creates room without a stroke').toBe('0');
        expect(await text(p), 'touch moves the second line').toBe('Один\n\nДва');
        await p.ev('planx.board.undo()');
        expect(await text(p), 'one undo restores both lines').toBe('Один\nДва');
      }
      const stylus = (type, y) => p.cdp('Input.dispatchMouseEvent', {
        type, x: start.x, y, pointerType: 'pen', button: 'left', buttons: type === 'mouseReleased' ? 0 : 1,
      });
      await stylus('mousePressed', start.y);
      expect(await p.ev('planx.editor.gesture?.type'), 'stylus starts a line drag').toBe('inkSpace');
      await stylus('mouseMoved', end.y);
      await stylus('mouseReleased', end.y);
      expect(await stored(p), 'pen also creates space without drawing').toBe('0');
    } finally {
      await p.ev("import('/src/labs/labs.ts').then(m => m.setLab('stylusOnly', false))");
      await p.cdp('Emulation.setTouchEmulationEnabled', { enabled: false });
    }
  }),

  async 'finish a multi-stroke drawing with the pen and type beneath it'(p) {
    await sheet(p, 'До');
    await p.click(await p.at(pen));
    await p.drag([420, 240], [570, 305]);
    await p.drag([420, 305], [570, 240]);
    expect(await stored(p), 'one paragraph, two strokes before finishing').toBe('2');
    await p.click(await p.at(pen));
    await typeBelow(p, 'После');
    expect(await text(p), 'drawing between paragraphs').toBe('До\n\nПосле');
    await p.click([495, 273]);
    await p.click([495, 273]);
    expect(await p.ev('planx.editor.tool'), 'double click resumes the pen').toBe('pen');
    await p.drag([425, 325], [565, 325]);
    expect(await stored(p), 'added to the existing drawing').toBe('3');
    await p.click(await p.at(pen));
    await typeBelow(p, 'Вставка');
    expect(await text(p), 'old text intact').toBe('До\n\nВставка\nПосле');
    await p.click(await p.at(pen));
    await p.drag([1050, 430], [1130, 510]);
    expect(await p.ev("planx.board.list().filter(i => i.type === 'ink' && !i.inDoc).length"), 'ordinary canvas ink').toBe(1);
  },

  async 'draw in the blank right side and push the whole drawing down only on pen lift'(p) {
    await sheet(p, 'Сверху');
    await p.click(await p.at(pen));
    await p.drag([400, 220], [520, 325]);
    await p.click(await p.at(pen));
    await typeBelow(p, 'Снизу');
    const state = () => p.ev(`(async () => {
      const { docLines } = await import('/src/labs/docPage.ts');
      const sheet = planx.board.get('sheet'), lines = docLines(sheet);
      const block = planx.board.list().find(i => i.inDoc === sheet.id);
      return { top: lines[0].y, below: lines.at(-1).y, h: block.h,
        marks: block.docInk.map(s => [block.x + s.pts[0], block.y + s.pts[1]]) };
    })()`);
    const original = await state();
    await p.click(await p.at(pen));
    await p.drag([745, 236], [845, 260]);
    const inside = await state();
    expect(await stored(p), 'same paragraph after typing').toBe('2');
    expect(inside.marks[1][0], 'right stroke stays at pen x').toBeNear(745, 0.1);
    expect(inside.marks[1][1], 'right stroke stays at pen y').toBeNear(236, 0.1);
    expect(inside.below, 'no change to the text below').toBe(original.below);
    await p.mouse('mouseMoved', 620, 241);
    await p.mouse('mousePressed', 620, 241);
    for (let y = 235; y >= 155; y -= 10) await p.mouse('mouseMoved', 620, y);
    await sleep(100);
    expect(JSON.stringify(await state()), 'no reflow during the stroke').toBe(JSON.stringify(inside));
    await p.mouse('mouseReleased', 620, 155);
    await sleep(200);
    const after = await state(), dy = after.h - original.h;
    expect(after.top, 'upper paragraph stays in place').toBe(original.top);
    expect(dy, 'extra room for the upward stroke').toBeAtLeast(12);
    expect(after.below - original.below, 'lower text moves by the added height').toBeNear(dy, 0.01);
    for (const [i, y] of [220, 236, 241].entries()) {
      expect(after.marks[i][1] - y, 'same offset for stroke ' + i).toBeNear(dy, 0.1);
    }
    expect(await text(p), 'no extra paragraph').toBe('Сверху\n\nСнизу');
  },

  async 'go from typing to drawing and back with the pen in the drawing panel'(p) {
    await sheet(p, '');
    await p.ev("planx.editor.startEditing('sheet', null, 'end')");
    await until(() => p.rect('.rich-edit'), 'text editor');
    await p.cdp('Input.insertText', { text: 'Заголовок' });
    await p.click(await p.at(pen));
    await p.drag([400, 232], [560, 292]);
    expect(await stored(p), 'drawing retained after typing').toBe('1');
    expect(await text(p), 'typed text kept above it').toBe('Заголовок\n');
    const activePen = '.draw-panel button[aria-pressed="true"]';
    expect(await p.ev(`document.querySelector('${activePen}').ariaLabel`), 'active pen explains the action').toBe('Продолжить печатать под рисунком');
    await p.ev("import('/src/i18n/english.ts').then(m => m.setLocale('en'))");
    await until(() => p.ev(`document.querySelector('${activePen}').ariaLabel === 'Continue typing below the drawing'`), 'English label', 2500);
    await p.click(await p.at(activePen));
    await typeBelow(p, 'Абзац');
    expect(await text(p), 'text above and below').toBe('Заголовок\n\nАбзац');
    const result = await p.ev(`(async () => {
      const sheet = planx.board.get('sheet');
      const md = (await import('/src/labs/docExport.ts')).docMarkdown(sheet);
      const pdf = await (await import('/src/labs/docPdf.ts')).docPdfBytes(planx.editor, sheet, 'Sheet');
      return { inline: md.includes('![](data:image/png;base64,'), pdf: new TextDecoder().decode(pdf.slice(0, 4)) };
    })()`);
    expect(result.inline, 'drawing embedded in Markdown').toBe(true);
    expect(result.pdf, 'PDF created').toBe('%PDF');
    const y = () => p.ev("planx.board.list().find(i => i.inDoc === 'sheet').y");
    const initial = await y();
    await p.ev("planx.editor.startEditing('sheet', null, 'above')");
    await until(() => p.rect('.rich-edit'), 'edit above the drawing');
    await p.cdp('Input.insertText', { text: 'Вступление\n' });
    await p.click([1150, 350]);
    expect(await text(p), 'new paragraph inserted').toBe('Вступление\nЗаголовок\n\nАбзац');
    const shifted = await y();
    expect(shifted, 'drawing follows a new paragraph above').toBeAtLeast(initial + 20);
    const sheetY = () => p.ev("planx.board.get('sheet').y");
    const top = await sheetY();
    await p.drag([430, 430], [550, 470]);
    const dy = await sheetY() - top;
    expect(dy, 'sheet moved').toBeAtLeast(20);
    expect(await y(), 'drawing follows the sheet').toBeNear(shifted + dy, 0.01);
  },

  'touch: tap the pen again on a touchscreen without a keyboard': inFreshTab(async p => {
    await sheet(p, '');
    await p.cdp('Emulation.setTouchEmulationEnabled', {enabled: true, maxTouchPoints: 5});
    const touch = (type, x, y) => p.cdp('Input.dispatchTouchEvent', { type, touchPoints: x == null ? [] : [{ x, y }] });
    const tap = async () => {
      await touch('touchStart', ...await p.at(pen));
      await touch('touchEnd');
      await sleep(300);
    };
    try {
      await tap();
      await until(() => p.ev("planx.editor.tool === 'pen'"), 'pen activated by touch');
      await touch('touchStart', 480, 260);
      for (let i = 1; i <= 8; i++) await touch('touchMove', 480 + i * 14, 260 + i * 8);
      await touch('touchEnd');
      await sleep(200);
      expect(await stored(p), 'saved on finger lift').toBe('1');
      await tap();
      await typeBelow(p, 'Текст');
      expect(await text(p), 'text under the first drawing').toBe('\nТекст');
    } finally {
      await p.cdp('Emulation.setTouchEmulationEnabled', { enabled: false });
    }
  }),
};
