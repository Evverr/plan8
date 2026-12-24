import { expect, until, sleep } from '../lib.mjs';

async function openFormula(p) {
  await p.waitForPanels();
  await p.click(await p.at('.tools [data-key="draw"]'));
  expect(await p.ev(`document.querySelector('.draw-panel [data-key="smart"]').nextElementSibling.dataset.key`), 'below Smart drawing').toBe('formula');
  await p.click(await p.at('.draw-panel [data-key="formula"]'));
  await until(() => p.ev("!!document.querySelector('.formula-field math-field')"), 'formula field');
  await sleep(250);
}

export const checks = {
  async 'place formulas side by side, reorder one like a table and pull it down'(p) {
    await p.waitForPanels();
    await p.ev(`(async () => {
      const ed = planx.editor, b = ed.board;
      const { renderFormula } = await import('/src/labs/formula/preview.ts');
      ed.cam = { x: 0, y: 0, z: 1 }; ed.camChanged();
      b.add(ed.newItem('page', 220, 70, { id: 'sheet', text: 'Before\\n\\nAfter', rs: [{ s: 7, e: 8, o: 'a' }] }));
      for (const [id, latex] of [['a','E=mc^2'], ['b','\\\\frac{a}{b}']]) {
        const f = await renderFormula(latex);
        b.add(ed.newItem('formula', 110, 400, { id, formula: f, w: f.width, h: f.height,
          ...(id === 'a' ? { inDoc: 'sheet' } : { color: 'blue' }) }));
      }
      ed.setSelection([]);
    })()`);
    const rect = id => p.ev(`(() => {
      const {x,y,w,h} = planx.board.get('${id}');
      return {x,y,w,h,mid:[x+w/2,y+h/2]};
    })()`);
    const order = () => p.ev("planx.board.get('sheet').rs.filter(r => r.o).map(r => r.o).join(',')");
    await p.drag((await rect('b')).mid, (await rect('a')).mid);
    const a = await rect('a'), b = await rect('b');
    expect(b.x, 'right-hand formula').toBeNear(a.x + a.w + 16);
    expect(b.mid[1], 'centered in the taller row').toBeNear(a.mid[1]);
    await p.click(b.mid);
    await p.drag([b.x + 4, b.mid[1]], [b.x + 74, b.mid[1]]);
    const spaced = await rect('b');
    expect(spaced.x, 'manual spacing follows an off-center drag').toBeNear(b.x + 70);
    expect(spaced.mid[1], 'stays in the same row').toBeNear(a.mid[1]);
    expect((await rect('a')).x, 'first formula stays put').toBeNear(a.x);
    await p.ev("planx.editor.startEditing('sheet', null, 'end')");
    await until(() => p.ev("document.querySelectorAll('.rich-edit .rich-obj').length === 2"), 'two editable formulas');
    const boxes = await p.ev(`[...document.querySelectorAll('.rich-edit .rich-obj')].map(el => {
      const r=el.getBoundingClientRect(); return [r.x,r.y+r.height/2];
    })`);
    expect(boxes[1][0], 'same x while typing').toBeNear(spaced.x);
    expect(boxes[1][1], 'same row while typing').toBeNear(boxes[0][1]);
    await p.escape();
    await p.ev("planx.editor.setSelection([])");
    await p.click(spaced.mid);
    await p.drag(spaced.mid, [a.x + 6, a.mid[1]]);
    expect(await order(), 'swap formulas').toBe('b,a');
    expect((await rect('b')).x, 'selected one moves independently').toBeNear(a.x);
    expect((await rect('sheet')).x, 'sheet stays put').toBe(220);
    const moved = await rect('b');
    const other = await rect('a');
    const below = () => p.ev(`import('/src/labs/docPage.ts').then(m => m.docLines(planx.board.get('sheet')).at(-1).y)`);
    const textY = await below();
    await p.drag(moved.mid, [moved.mid[0] + 24, moved.mid[1] + 85]);
    const lower = await rect('b');
    expect(await order(), 'one shared formula area').toBe('b,a');
    expect(lower.x, 'horizontal freedom').toBeNear(moved.x + 24);
    expect(lower.y, 'vertical freedom').toBeNear(moved.y + 85);
    expect((await rect('a')).y, 'neighbor stays up').toBeNear(other.y);
    expect(await below(), 'text moves below the formula area').toBeNear(textY + 85);
    await p.key('z', 'KeyZ', 90, 2);
    expect((await rect('b')).mid[1], 'undo restores the shared row').toBeNear(other.mid[1]);
    expect(await below(), 'undo restores the text position').toBeNear(textY);
  },

  async 'keep a formula at the end of a document when the empty typing line is dismissed'(p) {
    await p.waitForPanels();
    await p.ev(`(async () => {
      const ed = planx.editor, b = ed.board;
      const formula = await (await import('/src/labs/formula/preview.ts')).renderFormula('S=ab');
      b.add(ed.newItem('page', 220, 70, { id: 'sheet', text: 'Area\\n', rs: [{ s: 5, e: 6, o: 'eq' }] }));
      b.add(ed.newItem('formula', 333, 180, { id: 'eq', formula, w: formula.width, h: formula.height, inDoc: 'sheet' }));
      ed.startEditing('sheet', null, 'end');
    })()`);
    await until(() => p.ev("!!document.querySelector('.rich-edit .rich-obj')"), 'formula at end');
    await p.escape();
    expect(await p.ev("planx.board.get('sheet').rs?.find(r=>r.o)?.o"), 'final object anchor retained').toBe('eq');
    await p.ev("planx.editor.startEditing('sheet', null, 'end')");
    await until(() => p.ev("!!document.querySelector('.rich-edit .rich-obj')"), 'formula still visible');
    await p.cdp('Input.insertText', { text: 'Below' });
    await p.escape();
    expect(await p.ev("planx.board.get('sheet').text"), 'can type below it').toBe('Area\n\nBelow');
    expect(await p.ev("planx.board.get('eq')?.inDoc"), 'still attached').toBe('sheet');
  },

  async 'drag a formula into a document, type above it and edit it in place'(p) {
    await openFormula(p);
    await p.click(await p.at('.formula-tabs button:last-child'));
    await p.ev("document.querySelector('.formula-pop textarea').select()");
    await p.cdp('Input.insertText', { text: 'E=mc^2' });
    await p.click(await p.at('.formula-pop .primary'));
    await until(() => p.ev("!document.querySelector('.formula-layer')"), 'formula added');
    const id = await p.ev(`(() => {
      const ed = planx.editor, b = ed.board, f = b.list().find(i => i.type === 'formula');
      ed.cam = { x: 0, y: 0, z: 1 }; ed.camChanged();
      b.update(f.id, { x: 96, y: 300, w: 120, h: 40, color: 'red' });
      b.add(ed.newItem('page', 240, 90, { id: 'sheet', text: 'Before\\nAfter' }));
      ed.setSelection([]); b.undoManager.clear();
      return f.id;
    })()`);
    const formula = () => p.ev(`planx.board.get('${id}')`);
    const text = () => p.ev("planx.board.get('sheet').text");
    await p.drag([145, 315], [410, 197]);
    expect((await formula()).inDoc, 'anchored to the sheet').toBe('sheet');
    expect(await text(), 'between paragraphs').toBe('Before\n\nAfter');
    await p.key('z', 'KeyZ', 90, 2);
    expect(await text(), 'one undo restores both objects').toBe('Before\nAfter');
    expect((await formula()).x, 'back on canvas').toBe(96);
    await p.drag([145, 315], [410, 197]);
    const placed = await formula();
    await p.ev("planx.editor.startEditing('sheet', null, 'end')");
    await until(() => p.ev("!!document.querySelector('.rich-edit .rich-obj')"), 'formula in text editor');
    const block = '.rich-edit .rich-obj';
    expect(await p.ev(`getComputedStyle(document.querySelector('${block}')).maskImage.includes('data:image/png')`), 'visible mask').toBe(true);
    await p.ev(`(() => {
      const line = document.querySelector('.rich-edit').firstElementChild;
      getSelection().collapse(line, line.childNodes.length);
    })()`);
    await p.cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' });
    await p.cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
    await p.cdp('Input.insertText', { text: 'More' });
    await sleep(150);
    const y = await p.ev(`document.querySelector('${block}').getBoundingClientRect().top + 20`);
    for (const clickCount of [1, 2]) for (const type of ['mousePressed', 'mouseReleased'])
      await p.cdp('Input.dispatchMouseEvent', { type, x: placed.x + 36, y, button: 'left', clickCount });
    await until(() => p.ev("!!document.querySelector('.formula-pop textarea')"), 'double click while typing');
    expect(await text(), 'typing preserved').toBe('Before\nMore\n\nAfter');
    expect((await formula()).y > placed.y + 20, 'moves with the text').toBe(true);
    expect(await p.ev("document.querySelector('.formula-pop textarea').value"), 'LaTeX preserved').toBe('E=mc^2');
    await p.ev("document.querySelector('.formula-pop textarea').select()");
    await p.cdp('Input.insertText', { text: 'x+y' });
    await p.click(await p.at('.formula-pop .primary'));
    await until(async () => (await formula()).formula.latex === 'x+y', 'edited');
    expect((await formula()).inDoc, 'remains on sheet').toBe('sheet');
    expect((await formula()).color, 'keeps its color').toBe('red');
    expect(await p.ev('planx.board.list().length'), 'no duplicate').toBe(2);
    await sleep(350);
    const f = await formula();
    await p.drag([f.x + f.w / 2, f.y + f.h / 2], [145, 315]);
    expect(await text(), 'no empty paragraph left').toBe('Before\nMore\nAfter');
    expect(!!(await formula()).inDoc, 'free again').toBe(false);
  },

  async 'board warms the formula editor without showing a loading popup on first use'(p) {
    await until(() => p.ev("!!customElements.get('math-field')"), 'formula editor ready before first click', 6000);
    expect(!!await p.rect('.formula-layer'), 'preloading stays invisible').toBe(false);
    await p.ev(`window.formulaLoadingShown = false;
      window.formulaObserver = new MutationObserver(records => {
        for (const {addedNodes} of records) for (const node of addedNodes) {
          if (node.matches?.('.formula-loading') || node.querySelector?.('.formula-loading')) window.formulaLoadingShown = true;
        }
      });
      formulaObserver.observe(document.body, { childList:true, subtree:true })`);
    try {
      await openFormula(p);
      expect(await p.ev('formulaLoadingShown'), 'no intermediate popup').toBe(false);
    } finally {
      await p.ev('formulaObserver.disconnect()');
    }
  },

  async 'formula tabs keep the dialog and footer in place even on short screens'(p) {
    await openFormula(p);
    for (const [width, height] of [[1200,800], [375,460]]) {
      await p.cdp('Emulation.setDeviceMetricsOverride', {width, height, deviceScaleFactor:1, mobile:false});
      await sleep(150);
      const layout = async () => {
        const popup = await p.rect('.formula-pop'), foot = await p.rect('.formula-pop .modal-foot');
        return [popup.t, popup.h, foot.t].join();
      };
      const initial = await layout();
      for (const tab of [2,3,1]) {
        const button = '.formula-tabs button:nth-child(' + tab + ')';
        await p.click(await p.at(button));
        expect(await p.ev(`document.querySelector('${button}').getAttribute('aria-pressed')`), 'active tab').toBe('true');
        expect(await layout(), 'unchanged bounds on tab ' + tab).toBe(initial);
        if (tab === 3) expect(await p.ev(`document.querySelector('.formula-body').scrollHeight <= document.querySelector('.formula-body').clientHeight`), 'source fits').toBe(true);
      }
    }
    await p.cdp('Emulation.setDeviceMetricsOverride', {width:1200,height:800,deviceScaleFactor:1,mobile:false});
  },

  async 'formula opens centered and Escape fades the live editor'(p) {
    await p.waitForPanels();
    await p.ev(`(() => {
      window.formulaFrames = [];
      requestAnimationFrame(function sample() {
        const dialog = document.querySelector('.formula-pop');
        if (dialog) {
          const r = dialog.getBoundingClientRect();
          window.formulaFrames.push(Math.round(r.top + r.height / 2 - innerHeight / 2));
        }
        if (!window.stopSampling) requestAnimationFrame(sample);
      });
    })()`);
    await openFormula(p);
    const offsets = await p.ev('window.stopSampling = true; window.formulaFrames');
    expect(offsets.length > 0 && offsets.every(y => Math.abs(y) <= 1), 'stable center').toBe(true);
    await p.click(await p.at('.formula-input button:nth-child(2)'));
    await p.ev("void (window.liveField = document.querySelector('math-field'))");
    await p.cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    expect(await p.ev(`window.liveField.isConnected && window.liveField.value === '2'
      && !!window.liveField.closest('.formula-layer[inert]')`), 'field remains during fade').toBe(true);
    await p.cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await until(() => p.ev("!document.querySelector('.formula-layer')"), 'fade complete');
    expect(await p.ev('planx.board.list().length'), 'Escape does not add a formula').toBe(0);
    expect(!!await p.rect('.draw-panel [data-key="marker"]'), 'Escape keeps drawing tools available').toBe(true);
  },

  async 'visual fraction, symbols, editable LaTeX, canvas and undo'(p) {
    await openFormula(p);
    const click = async q => p.click(await p.at('.formula-pop ' + q));
    const value = () => p.ev(`document.querySelector('.formula-field math-field').value`);
    const read = () => p.ev(`planx.board.list().find(i => i.type === 'formula')?.formula?.latex`);
    await click('.formula-templates button');
    await click('.formula-input button:nth-child(3)');
    const draft = await value();
    await click('.formula-help-button');
    expect(await p.ev("document.querySelector('.formula-help-body').innerText.includes('Здравствуйте!')"), 'help opens').toBe(true);
    await p.escape();
    expect(await value(), 'help preserves unfinished fraction').toBe(draft);
    await click('.formula-nav button:nth-child(3)');
    await click('.formula-input button:nth-child(4)');
    expect((await value()).replace(/[{}]/g, ''), 'both slots filled').toBe('\\frac34');
    await click('.formula-nav button:nth-child(3)');
    await click('.formula-tabs button:nth-child(2)');
    await click('.formula-group button');
    expect((await value()).includes('\\pm'), 'a sign inserted').toBe(true);
    await click('.formula-tabs button:last-child');
    expect(await p.ev("document.querySelector('.formula-pop textarea').value"), 'same source').toBe(await value());
    await p.ev("document.querySelector('.formula-pop textarea').select()");
    const latex = 'F=G\\frac{m_1 m_2}{r^2}';
    await p.cdp('Input.insertText', { text: '$$' + latex + '$$' });
    await click('.primary');
    await until(read, 'formula added');
    expect(!!await p.rect('.draw-panel'), 'inserting the formula closes the drawing tools').toBe(false);
    expect(await read(), 'clean LaTeX saved').toBe(latex);
    expect(await p.ev(`(() => {
      const i = planx.board.list()[0];
      return i.formula.mask.startsWith('data:image/png;base64,') && i.w > i.h && planx.editor.selection.has(i.id);
    })()`), 'preview and selection').toBe(true);
    await p.ev('planx.editor.setSelection([])');
    await sleep(300);
    await p.click([600, 400]);
    await p.click([600, 400]);
    expect(await p.ev("document.querySelector('.formula-pop textarea')?.value"), 'double-click reopens source').toBe(latex);
    await p.ev("document.querySelector('.formula-pop textarea').select()");
    await p.cdp('Input.insertText', { text: 'E=mc^2' });
    await click('.primary');
    await until(async () => (await read()) === 'E=mc^2', 'edited');
    expect(await p.ev('planx.board.list().length'), 'edited in place').toBe(1);
    await p.key('z', 'KeyZ', 90, 2);
    expect(await read(), 'undo edit').toBe(latex);
    expect(await p.ev("localStorage.getItem('planx-last-draw')"), 'formula remembered').toBe('formula');
    await p.reload();
    await p.waitForPanels();
    expect(await p.ev("document.querySelector('.tools [data-key=\"draw\"] .pi').style.maskImage.includes('function')"), 'saved icon').toBe(true);
    await p.click(await p.at('.tools [data-key="draw"]'));
    expect(!!await p.rect('.formula-layer'), 'the remembered shortcut only opens drawing tools').toBe(false);
    await p.click(await p.at('.draw-panel [data-key="formula"]'));
    await until(() => p.ev("!!document.querySelector('.formula-pop textarea')"), 'the formula button opens the editor');
    await p.click(await p.at('.formula-pop .panel-heading-close'));
    await until(() => p.ev("!document.querySelector('.formula-layer')"), 'close animation finished');
    await p.click(await p.at('.draw-panel [data-key="marker"]'));
    expect(await p.ev("localStorage.getItem('planx-last-draw')"), 'marker can take over').toBe('marker');
  },

  async 'invalid source and cancel do not insert, including English UI'(p) {
    await p.ev("import('/src/i18n/english.ts').then(m => m.setLocale('en'))");
    await openFormula(p);
    expect(await p.ev("document.querySelector('.formula-pop h2').textContent"), 'title').toBe('Formulas');
    await p.click(await p.at('.formula-tabs button:last-child'));
    await p.cdp('Input.insertText', { text: '\\frac{' });
    await p.click(await p.at('.formula-help-button'));
    expect(await p.ev("document.querySelector('.formula-help h2').textContent"), 'English help').toBe('How to enter formulas');
    await p.click(await p.at('.formula-help .primary'));
    expect(await p.ev("document.querySelector('.formula-pop textarea').value"), 'unfinished LaTeX preserved').toBe('\\frac{');
    expect(await p.ev("document.querySelector('.formula-pop .primary').disabled"), 'unfinished source').toBe(true);
    await p.escape();
    expect(await p.ev('planx.board.list().length'), 'no insertion').toBe(0);
    await until(() => p.ev("!document.querySelector('.formula-layer')"), 'closed after Escape');
  },
};
