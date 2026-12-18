import { expect, sleep, until } from '../lib.mjs';

export const checks = {
  async 'a quick double click on a selected document keeps the visible panel through the transition'(p) {
    await p.waitForPanels();
    await p.ev(`(async () => {
      (await import('/src/labs/labs.ts')).setLab('panelOver', true);
      const e = planx.editor;
      e.cam = { x: 0, y: 0, z: 1 };
      e.camChanged();
      planx.board.add(e.newItem('page', 710, 150, { id: 'doc', w: 410, h: 520, text: 'Текст документа' }));
      e.setSelection(['doc']);
    })()`);
    await until(() => p.ev("!!document.querySelector('.panel-over[data-seen]:not(.gone)')"), 'document panel');
    await sleep(120);
    const from = await p.rect('.panel-over');
    for (const clickCount of [1, 2]) {
      for (const type of ['mousePressed', 'mouseReleased']) {
        await p.cdp('Input.dispatchMouseEvent', { type, x: 790, y: 205, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount });
      }
      await sleep(70);
    }
    await until(() => p.ev("!!document.querySelector('.tfmt[data-morphed]')"), 'document panel turns into the text panel', 1400);
    await sleep(350);
    expect((await p.rect('.tfmt')).t, 'no vertical jump').toBeNear(from.t, 1);
    expect(!!await p.rect('.panel-shell'), 'handoff finished').toBe(false);
  },

  async 'rail hints and first use of Connectors in both languages'(p) {
    const popup = '.message-pop:not(.gone)';
    for (const lang of ['ru', 'en']) {
      const en = lang === 'en';
      await p.ev(`(async () => {
        localStorage.removeItem('planx-links-hint-v1');
        const m = await import('/src/labs/labs.ts');
        m.setLab('linkTool', true);
        m.setLab('instantTips', true);
        (await import('/src/i18n/english.ts')).setLocale('${lang}');
        (await import('/src/labs/theme.ts')).setDarkTheme(${en});
      })()`);
      await p.reload();
      await p.waitForPanels();
      const tools = ['.zoom .zpct', '.zoom .avatar.me', '.zoom .fit'];
      const labels = en ? ['Zoom', 'Hide panels', 'Show all (1)'] : ['Масштаб', 'Скрыть панели', 'Показать всё (1)'];
      for (const [i, tool] of tools.entries()) {
        await p.mouse('mouseMoved', ...await p.at(tool));
        await until(() => p.ev(`document.querySelector('.tip:not(.gone)')?.textContent === '${labels[i]}'`), labels[i], 1800);
      }
      const links = `button[aria-label="${en ? 'Connectors' : 'Связи'}"]`;
      const anchor = await p.rect(links);
      await p.click(await p.at(links));
      await sleep(300);
      const hint = await p.rect(popup);
      expect(!!hint && (hint.r <= anchor.l || hint.l >= anchor.r), 'hint beside the button').toBe(true);
      expect(await p.ev(`document.querySelector('${popup} p').textContent.replaceAll('\\u00a0', ' ').startsWith('${en ? 'Connectors mode is on' : 'Вы включили режим'}')`), 'localized explanation').toBe(true);
      expect(await p.ev(`[...document.querySelectorAll('${popup} button')].map(el => el.textContent).join()`), 'only one action').toBe(en ? 'Got it' : 'Понятно');
      await p.click(await p.at(popup + ' .primary'));
      await sleep(160);
      expect(await p.ev(`document.querySelector('${links}').getAttribute('aria-pressed')`), 'remains enabled').toBe('true');
      await p.click(await p.at(links));
      await p.click(await p.at(links));
      await sleep(150);
      expect(!!await p.rect(popup), 'one time only').toBe(false);
    }
  },
};
