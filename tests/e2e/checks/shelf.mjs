// The shelf page ("Мои доски"): boards from elsewhere ("Доски извне", src/labs).
import { expect, sleep, until } from '../lib.mjs';

export const checks = {
  async 'home language menu marks the selected language separately from the hamburger'(p) {
    await p.click(await p.at('.topbar .logo'));
    await until(async () => !!await p.rect('.home-language-button'));
    const open = async () => {
      await p.click(await p.at('.home-language-button'));
      await until(async () => !!await p.rect('.home-menu:not(.gone) [role=menuitemradio]'));
    };
    const checked = () => p.ev("document.querySelector('.home-menu:not(.gone) [aria-checked=true] span')?.lang");
    await p.click(await p.at('.home-menu-button'));
    expect(await p.ev("document.querySelector('.home-menu:not(.gone)').innerText.includes('Язык')"), 'language removed from main menu').toBe(false);
    await open();
    expect(await checked(), 'Russian selected').toBe('ru');
    await p.click(await p.at('.home-menu:not(.gone) [lang=en]'));
    await until(async () => await p.ev("document.documentElement.lang === 'en'"));
    await open();
    expect(await checked(), 'English selected').toBe('en');
    await p.click(await p.at('.home-menu:not(.gone) [lang=ru]'));
    await until(async () => await p.ev("document.documentElement.lang === 'ru'"));
  },

  async 'touch opens home help even when focus leaves a menu button before click'(p) {
    await p.click(await p.at('.topbar .logo'));
    await sleep(500);
    await p.cdp('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 2 });
    const tap = async (selector) => {
      const [x, y] = await p.at(selector);
      await p.cdp('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      await p.cdp('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await sleep(200);
    };
    try {
      await tap('.home-menu-button');
      expect(await p.ev("document.activeElement.matches('.home-menu [role=menuitem]')"), 'touch leaves menu items unfocused').toBe(false);
      await p.ev(`(() => {
        const item = [...document.querySelectorAll('.home-menu button')].find(b => b.textContent === 'Помощь');
        item.dataset.testTap = 'help';
        item.focus();
        item.addEventListener('pointerdown', () => item.blur(), { once: true });
      })()`);
      await tap('[data-test-tap="help"]');
      expect(!!await p.rect('.help-page .keys-grid kbd'), 'keyboard reference on the help page').toBe(true);
      const last = '.help-page section:last-child .keys-row:last-child kbd';
      await p.ev(`document.querySelector('${last}').scrollIntoView({block:'center'})`);
      await tap(last);
      expect(!!await p.rect('dialog.boot[open] span'), 'last shortcut shows the loading screen').toBe(true);
      await tap('dialog.boot[open] span');
      expect(!!await p.rect('dialog.boot[open]'), 'tap dismisses the preview').toBe(false);
      expect(!!await p.rect(last), 'back in help').toBe(true);
    } finally {
      await p.cdp('Emulation.setTouchEmulationEnabled', { enabled: false });
    }
  },

  async 'only the home shelf stops at five folders'(p) {
    await p.click(await p.at('.topbar .logo'));
    await sleep(600);
    const count = () => p.ev("document.querySelectorAll('.shelf a.book-cover').length");
    const create = async () => {
      await p.ev("document.querySelector('.folder-placeholder button').click()");
      await p.ev("document.querySelector('.folder-dialog button[type=submit]').click()");
    };
    for (let i = await count(); i < 5; i++) await create();
    expect(await count(), 'five home folders').toBe(5);
    expect(!!await p.rect('.folder-placeholder'), 'home is full').toBe(false);
    await p.ev("[...document.querySelectorAll('.shelf a.book-cover')].pop().click()");
    await sleep(200);
    const before = await count();
    for (let i = 0; i < 6; i++) await create();
    expect(await count(), 'six more subfolders').toBe(before + 6);
    expect(!!await p.rect('.folder-placeholder'), 'can still create').toBe(true);
  },

  async 'favorites include recent boards and update when the star is removed'(p) {
    await p.click(await p.at('.topbar .logo'));
    await sleep(600);
    const choose = async (label) => {
      const found = await p.ev(`(() => {
        const b = [...document.querySelectorAll('.shelf-page [role^="menuitem"]')].find(x => x.textContent.trim() === ${JSON.stringify(label)});
        if (!b) return false;
        b.click();
        return true;
      })()`);
      expect(found, label).toBe(true);
      await sleep(100);
    };
    const recent = '.shelf-recent .card .tile-more';
    const clickStar = async (selector) => {
      await p.ev(`document.querySelector('${selector}').scrollIntoView({block:'center'})`);
      await p.mouse('mouseMoved', ...await p.at(selector));
      await sleep(220);
      await p.click(await p.at(selector));
      await sleep(100);
    };
    await p.mouse('mouseMoved', ...await p.at(recent));
    expect(!!await p.rect('.shelf-recent .card button.card-star'), 'no star on hover').toBe(false);
    await p.click(await p.at(recent));
    await choose('В избранное');
    await p.ev(`document.querySelector('.shelf-sort-trigger').click()`);
    await choose('Избранное');
    const star = '.shelf-all-boards button.card-star';
    expect(!!await p.rect(star), 'a recent favorite is also in the list').toBe(true);
    await clickStar(star);
    expect(!!await p.rect(star), 'removed from favorites').toBe(false);
    expect(!!await p.rect(recent), 'still in recent boards').toBe(true);
    await p.ev(`document.querySelector('.shelf-sort-trigger').click()`);
    await choose('По названию');
    expect(!!await p.rect('.shelf-all-boards .card'), 'back to all boards').toBe(true);
  },

  async 'one page for all: the shelf from a board by its logo, a board from the shelf, back by the browser, never loaded again'(p) {
    await p.ev(`planx.board.add(planx.editor.newItem('sticky', 0, 0, { id: 's', text: 'Здесь' }))`);
    const first = await p.ev('planx.conn.boardId ?? new URLSearchParams(location.search).get("board")');
    await sleep(1300);
    await p.ev('window.stillHere = 1');
    await p.click(await p.at('.topbar .logo'));
    await sleep(800);
    expect([await p.ev('location.search'), !!(await p.rect('.shelf-page')), await p.ev('window.stillHere')].join(), 'the shelf, the page the same').toBe(',true,1');
    await p.click(await p.at(`.card-cover[href*="${first}"]`));
    await sleep(800);
    expect([await p.ev('location.search'), await p.ev(`!!planx.board.get('s')`), await p.ev('window.stillHere')].join(), 'the board again').toBe(`?board=${first},true,1`);
    await p.ev('history.back()');
    await sleep(800);
    expect([await p.ev('location.search'), !!(await p.rect('.shelf-page')), await p.ev('window.stillHere')].join(), 'back to the shelf').toBe(',true,1');
  },

  async 'the new board dialog opens a board by its address, and a board file dropped from the Finder opens'(p) {
    // Kept to this browser: no sync server for the boards opened here.
    await p.cdp('Page.enable');
    const { identifier } = await p.cdp('Page.addScriptToEvaluateOnNewDocument', { source: `window.WebSocket = class { constructor() { this.readyState = 0; } send() {} close() {} };` });
    await p.cdp('Page.navigate', { url: 'http://localhost:5199/' });
    const shelfReady = () => p.ev(`(() => {
      const card = document.querySelector('.card-new');
      if (!card) return false;
      const r = card.getBoundingClientRect();
      return card.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    })()`);
    await until(shelfReady, 'the new board button is ready');
    await p.click(await p.at('.card-new'));
    await until(() => p.rect('.from-row .btn'), 'the new board dialog');
    expect(await p.ev(`[...document.querySelectorAll('.from-row .btn')].map((b) => b.textContent).join(', ')`), 'two more ways')
      .toBe('Загрузить доску из файла, Вставить адрес доски');
    await p.click(await p.ev(`(() => { const r = [...document.querySelectorAll('.from-row .btn')][1].getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`));
    await p.cdp('Input.insertText', { text: 'https://example.org/?board=shared123' });
    await p.click(await p.at('.from-address .btn.primary'));
    await until(() => p.ev("location.search === '?board=shared123' && !!document.querySelector('.topbar')"), 'shared board ready');
    expect(await p.ev('location.search'), 'the shared board opened').toBe('?board=shared123');
    // A board file brought from the Finder.
    await p.cdp('Page.navigate', { url: 'http://localhost:5199/' });
    await until(shelfReady, 'the shelf is ready for a file drop');
    await p.ev(`(async () => {
      const { encodeBoardFile } = await import('/src/collab/boardFile.ts');
      const Y = await import('/node_modules/.vite/deps/yjs.js'), { Board } = await import('/src/model/board.ts');
      const doc = new Y.Doc(), b = new Board(doc);
      b.replaceAll([{ id: 'x', type: 'sticky', x: 0, y: 0, w: 100, h: 100, z: 1, text: 'Из файла' }], [], 'Из Finder');
      const file = new File([encodeBoardFile(doc)], 'Из Finder.plnt');
      const dt = new DataTransfer(); dt.items.add(file);
      const page = document.querySelector('.shelf-page');
      page.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }));
      window.overlay = !!document.querySelector('.shelf-drop');
      page.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
    })()`);
    await until(() => p.ev("location.search.startsWith('?board=') && !!window.planx?.board?.list().length"), 'imported board ready');
    expect(await p.ev('location.search.startsWith("?board=")'), 'opened as a new board').toBe(true);
    expect(await p.ev(`planx.board.list().map((i) => i.text).join()`), 'with what was in it').toBe('Из файла');
    await p.cdp('Page.removeScriptToEvaluateOnNewDocument', { identifier });
  },
};
