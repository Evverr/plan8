import { expect, sleep, until } from '../lib.mjs';

// On the board, hovering moves a native title into data-tip.
const hint = (p, selector) => p.ev(`(() => {
  const el = document.querySelector('${selector}');
  return el.title || el.dataset.tip || '';
})()`);

export const checks = {
  async 'timer and swatches stay quiet while their toolbar controls keep hints'(p) {
    const timer = '.labs-rail button[aria-label="Общий таймер"]';
    const quiet = selector => p.ev(`(() => {
      const buttons = [...document.querySelectorAll('${selector}')];
      return buttons.length > 1 && buttons.every(b => b.ariaLabel && !b.matches('[title],[data-tip]'));
    })()`);
    await p.click(await p.at(timer));
    expect(await hint(p, timer), 'timer on the rail').toBeTruthy();
    await p.click(await p.at('.timer-presets .btn'));
    expect(await quiet('.timer-pill button'), 'running timer').toBe(true);
    await p.click(await p.at('.timer-pill [aria-label="Пауза"]'));
    expect(await quiet('.timer-pill.paused button'), 'paused timer').toBe(true);
    await p.click(await p.at('.timer-close'));

    await p.ev(`(() => {
      const e = planx.editor;
      planx.board.add(e.newItem('rect', 400, 300, { id: 'box', w: 140, h: 80 }));
      e.setSelection(['box']);
    })()`);
    const color = '.bar.panel [aria-label="Цвет"]';
    await until(() => p.rect(color), 'object toolbar');
    await p.click(await p.at(color));
    expect(await hint(p, color), 'palette on toolbar').toBeTruthy();
    expect(await quiet('.palette-pop button.sw'), 'all colour samples').toBe(true);
    expect((await hint(p, '.palette-pop [aria-label="Заливка"]')).includes('Shift'), 'paint shortcut').toBe(true);
  },

  async 'shelf hints show folder counts and only clipped board names'(p) {
    await p.click(await p.at('.topbar .logo'));
    await until(() => p.rect('.shelf-recent .card-new'), 'shelf ready');
    await p.ev(`(async () => {
      const s = await import('/src/shelf/boards.ts');
      s.writeFolders([]);
      s.addFolder('f', { title: 'Проект' });
      s.writeShelf([s.newEntry('short', { title: 'План', opened: 3 }),
        s.newEntry('long', { title: 'Планы на будущий год '.repeat(6).trim(), opened: 2 }),
        s.newEntry('inner', { title: 'Идея', folder: 'f', opened: 1 })]);
    })()`);
    const folder = '[data-shelf-item="folder:f"]';
    await until(() => p.rect(folder), 'folder ready');
    await sleep(450);
    expect(await hint(p, folder), 'contents only').toBe('1 доска');
    for (const id of ['short', 'long']) {
      const cover = '[data-shelf-item="board:' + id + '"]', name = cover + ' .book-name';
      await p.mouse('mouseMoved', ...await p.at(name));
      expect(await hint(p, cover), 'no duplicate on cover').toBe('');
      expect(await hint(p, name), id).toBe(id === 'long' ? 'Планы на будущий год '.repeat(6).trim() : '');
    }
    await p.ev("import('/src/i18n/english.ts').then(m => m.setLocale('en'))");
    await until(async () => (await hint(p, folder)) === '1 board', 'translated folder count');
  },
};
