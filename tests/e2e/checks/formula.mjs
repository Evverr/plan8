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
