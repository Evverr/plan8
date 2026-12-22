import { expect, plain, sleep } from '../lib.mjs';

const trigger = '[data-quick-trigger]';
const enable = async p => {
  await p.ev("import('/src/labs/labs.ts').then(m=>m.setLab('quickCreate',true))");
  await p.waitForPanels();
};
const type = async (p, text) => {
  await p.cdp('Input.insertText', {text});
  await sleep(120);
};
export const checks = {
  async 'quick create aligns result rows with the field and keeps the heading 16 px left of the bolt at every panel size'(p) {
    await enable(p);
    for (const size of ['s', 'm', 'l']) {
      await p.ev(`import('/src/ui/panels/size.ts').then(m => m.setPanelSize('${size}'))`);
      await p.waitForPanels();
      const bolt = await p.at(trigger);
      await p.click(bolt);
      const center = await p.ev(`(() => {
        const range = document.createRange();
        range.selectNodeContents(document.querySelector('.quick-pop h2'));
        range.setEnd(range.startContainer.firstChild, 1);
        const r = range.getBoundingClientRect();
        return r.left + r.width / 2;
      })()`);
      expect(center, size).toBeNear(bolt[0] - 16, 1);
      await type(p, 'ка');
      const input = await p.rect('#quick-search'), row = await p.rect('.quick-pop button.on');
      expect(row.l, size).toBe(input.l);
      expect(row.r, size).toBe(input.r);
      expect((await p.rect('.quick-pop button.on svg')).l > input.l, 'icon inset').toBe(true);
      await p.escape();
    }
  },
  async 'quick create finds shapes, marks typed letters, creates with Enter and closes on Escape'(p) {
    expect(await p.rect(trigger), 'off by default').toBe(null);
    await enable(p);
    const bolt = await p.rect(trigger);
    expect((await p.rect('.topbar [aria-label="Меню"]')).r <= bolt.l && (await p.rect('.topbar [aria-label="AI"]')).l >= bolt.r, 'menu, bolt, AI').toBe(true);
    await p.click(await p.at(trigger));
    expect(await p.ev("document.activeElement.id")).toBe('quick-search');
    expect(await p.ev("!!document.querySelector('.quick-pop .search-hint')")).toBe(true);
    await type(p, 'уГОЛЬ');
    expect(await p.ev("document.querySelector('.quick-pop button.on mark').textContent")).toBe('уголь');
    await p.key('ArrowDown','ArrowDown',40);
    expect(await p.ev("document.querySelector('.quick-pop button.on').textContent")).toBe('Треугольник');
    await p.key('Enter','Enter',13);
    expect(await p.ev("planx.board.list().map(i=>i.shape).join()")).toBe('triangle');
    await p.click(await p.at(trigger));
    await type(p, 'неттакого');
    expect(plain(await p.ev("document.querySelector('.quick-pop .muted').textContent"))).toBe('Ничего не нашлось');
    expect(await p.rect('.quick-pop .search-clear'), 'no clear button').toBe(null);
    expect(await p.ev("document.activeElement.id")).toBe('quick-search');
    await p.escape();
    expect(await p.rect('.quick-pop')).toBe(null);
    expect(await p.ev("planx.board.list().length")).toBe(1);
  },
  async 'quick create in English opens an object by mouse and the icon picker on the requested tab'(p) {
    await enable(p);
    await p.ev("import('/src/i18n/english.ts').then(m=>m.setLocale('en'))");
    await p.click(await p.at(trigger));
    expect(await p.ev("document.querySelector('.quick-pop .search-hint').textContent.startsWith('Start typing')")).toBe(true);
    await type(p, 'kanb');
    await p.click(await p.at('.quick-pop button.on'));
    expect(await p.ev("planx.board.list().some(i=>!!i.kb)")).toBe(true);
    await p.click(await p.at(trigger));
    await type(p,'icon');
    await p.key('Enter','Enter',13);
    await sleep(300);
    expect(await p.ev("document.querySelector('.icon-pick [role=tab][aria-selected=true]')?.textContent")).toBe('Icons');
  },
};
