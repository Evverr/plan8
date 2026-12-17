// "Wishlist" (src/labs/WishlistPage.tsx): by "Мои доски", a wish written in, liked once from a browser.
import { expect, sleep, until } from '../lib.mjs';

const at = (p, sel) => p.ev(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);

export const checks = {
  async 'feedback category width follows the longest translation within one third and one half of the form'(p) {
    await p.ev("import('/src/route.ts').then(m => m.navigate('/?wishlist'))");
    await p.ev("document.fonts.ready.then(() => true)");
    for (const lang of ['ru', 'en']) {
      await p.ev(`import('/src/i18n/english.ts').then(m => m.setLocale('${lang}'))`);
      for (const width of [1200, 550, 375]) {
        await p.cdp('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: false });
        await sleep(150);
        const [actual, expected] = await p.ev(`(() => {
          const select = document.querySelector('.wish-category select');
          const base = document.querySelector('.wish-form textarea').getBoundingClientRect().width;
          const ctx = document.createElement('canvas').getContext('2d');
          ctx.font = getComputedStyle(select).font;
          const longest = Math.max(...Array.from(select.options, o => ctx.measureText(o.text).width));
          // Two 14px gaps, 18px chevron, 6px end inset and two borders.
          return [select.getBoundingClientRect().width, Math.min(base / 2, Math.max(base / 3, longest + 54))];
        })()`);
        expect(actual, lang + ' at ' + width).toBeNear(expected, 1);
      }
    }
    await p.ev("import('/src/i18n/english.ts').then(m => m.setLocale('ru'))");
  },

  async 'wishes are written in, reacted to once each (as items on the board), sorted by reactions or date, hidden, deleted, and "Мои доски" leads back'(p) {
    // Kept to this browser: the sync server (the dev one, if it's running) never sees the test's wishes.
    // (No WebSocket at all: blocking its address isn't enough for Chrome.)
    await p.cdp('Page.enable');
    const { identifier } = await p.cdp('Page.addScriptToEvaluateOnNewDocument', { source: `window.WebSocket = class { constructor(url) { window.lastSocket = url; this.readyState = 0; } send() {} close() {} };` });
    await p.cdp('Page.navigate', { url: 'http://localhost:5199/' });
    await until(() => p.rect('.home-menu-button'), 'shelf ready');
    // (None kept in this browser from before: only the test's own.)
    await p.ev(`new Promise((ok) => { const r = indexedDB.deleteDatabase('feedback-v1-planx'); r.onsuccess = r.onerror = r.onblocked = () => ok(); })`);
    await p.ev('window.__oldShelf = true');
    await p.cdp('Page.reload');
    await until(() => p.ev("!window.__oldShelf && !!document.querySelector('.home-menu-button')"), 'shelf after reload');
    await p.click(await at(p, '.home-menu-button'));
    await p.click(await p.row('Фидбек'));
    expect(await p.ev('location.search'), 'its own address').toBe('?wishlist');
    await until(() => p.ev("indexedDB.databases().then(dbs => dbs.some(db => db.name === 'feedback-v1-planx'))"), 'clean feedback cache');
    expect(await p.ev("new URL(window.lastSocket).pathname"), 'separate from the test feed').toBe('/ws/feedback-v1');
    expect(await p.ev("document.querySelectorAll('.wish').length"), 'zero initial messages').toBe(0);
    expect(await p.ev("!!document.querySelector('.wish-empty')"), 'empty feed').toBe(true);
    expect(await p.ev(`!!document.querySelector('.wish-form textarea')`), 'the form').toBe(true);
    expect(await p.ev("document.querySelector('.wish-form textarea').offsetHeight"), 'double feedback field height').toBe(168);
    const say = async (text) => {
      await p.click(await at(p, '.wish-form textarea'));
      await p.cdp('Input.insertText', { text });
      await p.click(await at(p, '.wish-form button[type="submit"]'));
      await sleep(150);
    };
    await say('Тёмная тема для меню');
    await sleep(20);
    await say('Экспорт в Figma');
    const texts = () => p.ev(`[...document.querySelectorAll('.wish p')].map((e) => e.textContent)`);
    expect((await texts()).join(' | '), 'the newer first while none is liked').toBe('Экспорт в Figma | Тёмная тема для меню');
    // A like on the older one: on top by reactions; pressed again, taken back.
    const like = (i) => p.ev(`document.querySelectorAll('.wish')[${i}].querySelector('.wish-like').click()`);
    await like(1); await sleep(100);
    expect((await texts())[0], 'liked goes on top').toBe('Тёмная тема для меню');
    expect(await p.ev(`document.querySelector('.wish .wish-count')?.textContent`), 'one like').toBe('1');
    await like(0); await sleep(100);
    expect(await p.ev(`document.querySelectorAll('.wish-count').length`), 'a second press takes it back').toBe(0);
    await like(1); await sleep(100);
    // Its menu: hidden (faint), shown again; deleted.
    const menu = async (i, label) => {
      await p.ev(`document.querySelectorAll('.wish')[${i}].querySelector('.wish-more').click()`);
      await sleep(100);
      await p.ev(`[...document.querySelectorAll('.wish-menu .menu-row')].find((b) => b.textContent === '${label}').click()`);
      await sleep(100);
    };
    await menu(0, 'Скрыть');
    expect(await p.ev(`document.querySelectorAll('.wish.hidden').length`), 'hidden, faint').toBe(1);
    await menu(0, 'Показать');
    expect(await p.ev(`document.querySelectorAll('.wish.hidden').length`), 'shown again').toBe(0);
    const heading = () => p.ev("document.querySelector('.wish-head .shelf-sort-trigger').textContent");
    expect(await heading(), 'current sort and count').toBe('По лайкам · 2');
    await p.click(await at(p, '.wish-head .shelf-sort-trigger'));
    await p.click(await p.row('По дате'));
    await sleep(100);
    expect(await heading(), 'updated sort and count').toBe('По дате · 2');
    await say('Удалить меня');
    await sleep(100);
    await menu(0, 'Удалить');
    expect((await texts()).includes('Удалить меня'), 'deleted').toBe(false);
    expect((await texts())[0], 'by date, the newest first').toBe('Экспорт в Figma');
    await p.click(await at(p, '.home-brand'));
    expect(await p.ev(`!!document.querySelector('.wishlist')`), 'back on the shelf').toBe(false);
    expect(await p.ev('location.search'), 'its address').toBe('');
    // More than 40: in pages.
    await p.click(await at(p, '.home-menu-button'));
    await p.click(await p.row('Фидбек'));
    for (let i = 0; i < 40; i++) {
      await p.ev(`(() => { const t = document.querySelector('.wish-form textarea'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(t, 'Пожелание ${'${i}'}'); t.dispatchEvent(new Event('input', { bubbles: true })); })()`);
      await sleep(10);
      await p.ev(`document.querySelector('.wish-form button[type="submit"]').click()`);
      await sleep(5);
    }
    await sleep(200);
    expect(await p.ev(`document.querySelectorAll('.wish').length`), '40 on a page').toBe(40);
    expect(await p.ev(`document.querySelectorAll('.wish-pages button').length`), 'two pages, back and on').toBe(4);
    await p.ev(`document.querySelector('.wish-pages [aria-label="Дальше"]').click()`);
    await sleep(100);
    expect(await p.ev(`document.querySelectorAll('.wish').length`), 'the rest on the second').toBe(2);
    const selectCategory = (id) => p.ev(`(() => {
      const select = document.querySelector('.wish-category select');
      select.value = '${id}';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await selectCategory('tasks');
    await p.ev("document.querySelector('.wish-form').scrollIntoView({block:'center'})");
    await say('Сроки задач');
    expect((await texts()).join(''), 'filtered by category').toBe('Сроки задач');
    await p.click(await at(p, '.wish-read-all'));
    expect(await p.ev("document.querySelector('.wish-category select').value"), 'empty category').toBe('');
    expect(await p.ev("document.querySelector('.wish-read-all').ariaPressed"), 'read all active').toBe('true');
    expect((await texts()).length, 'first page across all categories').toBe(40);
    const meta = () => p.ev("[...document.querySelectorAll('.wish-meta')].map(e => e.textContent)");
    expect((await meta())[0].endsWith('Задачи'), 'task category shown').toBe(true);
    expect((await meta())[1].endsWith('Общие вопросы'), 'general category shown').toBe(true);
    await selectCategory('tasks');
    expect((await meta())[0].includes('Задачи'), 'no category in filtered view').toBe(false);
    await p.cdp('Page.removeScriptToEvaluateOnNewDocument', { identifier });
  },
};
