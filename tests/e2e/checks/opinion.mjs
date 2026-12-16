import { expect, sleep, until } from '../lib.mjs';

const item = 'planx.board.list().find(i => i.opinion)';
const vote = p => p.ev(`(${item})['opinion:' + localStorage.getItem('planx-labs-id')]`);
const origin = p => p.ev('planx.editor.cam = {x:0,y:0,z:1}; planx.editor.camChanged()');
async function params(p, label) {
  for (const type of ['mousePressed', 'mouseReleased']) {
    await p.cdp('Input.dispatchMouseEvent', { type, x: 390, y: 335, button: 'right', buttons: type === 'mousePressed' ? 2 : 0, clickCount: 1 });
  }
  await sleep(240);
  await p.click(await p.row(label));
  await until(() => p.rect('.params-pop .card-emoji-toggle'), 'opinion parameters');
  await sleep(200);
}

export const checks = {
  async 'the Opinion setting hides and restores the menu item'(p) {
    const selector = '.settings-row[data-setting="opinion"]';
    for (const enabled of [false, true]) {
      await p.menu('Настройки');
      await p.ev(`document.querySelector('${selector}').scrollIntoView({block:'center'})`);
      await sleep(250);
      await p.click(await p.at(selector));
      expect(await p.ev(`document.querySelector('${selector}').getAttribute('aria-checked')`), 'switch').toBe(String(enabled));
      await p.escape();
      await until(async () => !await p.rect('.modal'), 'settings closed');
      await p.click(await p.at('.tools [data-key="objects"]'));
      expect(await p.ev(`[...document.querySelectorAll('.objects-menu .menu-row')].some(r => r.textContent.trim() === 'Мнение')`), 'menu entry').toBe(enabled);
      await p.escape();
    }
  },

  async 'drag Opinion from Objects and release the preview onto the board'(p) {
    await p.waitForPanels();
    await p.ev('planx.editor.cam = {x:0,y:0,z:.75}; planx.editor.camChanged()');
    await p.click(await p.at('.tools [data-key="objects"]'));
    const row = await p.row('Мнение');
    expect(await p.ev(`import('/src/icons/icons.ts').then(({ICON_BY_ID}) => {
      const row = [...document.querySelectorAll('.objects-menu .menu-row')].find(b => b.textContent.trim() === 'Мнение');
      return [...row.querySelectorAll('svg.menu-icon path')].map(p => p.getAttribute('d')).join() ===
        ICON_BY_ID.get('quantity').paths.map(p => p.d).join();
    })`), 'three circles icon').toBeTruthy();
    await p.mouse('mousePressed', ...row);
    await p.mouse('mouseMoved', 660, 390);
    await sleep(120);
    expect(await p.rect('.obj-ghost.preview canvas'), 'preview').toBeTruthy();
    expect(await p.ev(`!!(${item})`), 'preview only').toBe(false);
    await p.mouse('mouseReleased', 660, 390);
    await sleep(250);
    expect(await p.rect('.obj-ghost.preview'), 'preview gone').toBeFalsy();
    expect(await p.ev('planx.board.list().filter(i => i.opinion).length'), 'one scale on the board').toBe(1);
    const it = await p.ev(item);
    expect(await p.ev('planx.editor.shown().some(i => i.opinion)'), 'scale visible after release').toBeTruthy();
    expect(it.x + it.w / 2, 'centred horizontally').toBeNear(880);
    expect(it.y + it.h / 2, 'centred vertically').toBeNear(520);
    await p.drag([660,463],[400,340]);
    expect(await vote(p), 'placed scale is interactive').toBeTruthy();
  },
  async 'Objects opens two thirds below its icon, place a circle, move it, cancel off-scale and return it'(p) {
    await p.waitForPanels();
    await origin(p);
    const button = await p.at('.tools [data-key="objects"]');
    await p.click(button);
    await sleep(250);
    const menu = await p.rect('.objects-menu');
    expect(menu.t, 'menu aligned and contained').toBeNear(Math.max(8, Math.min(button[1] - menu.h / 3, 792 - menu.h)));
    await p.click(await p.row('Мнение'));
    expect(await p.ev('planx.editor.tool'), 'selected').toBe('opinion');
    await p.click([600,400]);
    expect(await p.ev(`[${item}.w,${item}.h].join()`), 'scale size').toBe('969,308');
    await p.drag([601,498],[270,314]);
    const first = await vote(p);
    expect(first?.x, 'horizontal answer').toBeNear(.138, .003);
    expect(first?.y, 'vertical answer near top').toBe(0);
    await p.drag([270,316],[898,349]);
    const moved = await vote(p);
    expect(moved?.x, 'right').toBeNear(.826, .003);
    expect(moved?.y, 'near bottom').toBeNear(.916, .03);
    await p.drag([898,349],[810,490]);
    expect((await vote(p))?.x, 'bad drop keeps last answer').toBe(moved.x);
    await p.drag([898,349],[601,498]);
    expect(await vote(p), 'back in tray').toBeFalsy();
    expect(await p.ev(`${item}.x`), 'object stayed put').toBe(116);
  },
  async 'right-click toggles profile pictures, double-click edits question and scale, settings survive reload'(p) {
    await p.waitForPanels();
    await origin(p);
    await p.ev(`planx.editor.addOpinion({x:600,y:400})`);
    await params(p, 'Параметры');
    expect(await p.ev(`!!${item}.opinionAvatars`), 'colors by default').toBe(false);
    await p.click(await p.row('Юзерпики'));
    expect(await p.ev(`!!${item}.opinionAvatars`), 'avatars enabled').toBe(true);
    await p.escape();
    for (const [y, text] of [[274, 'Как прошла встреча?'], [379, 'Средне']]) {
      await p.click([600,y]);
      await p.click([600,y]);
      await until(() => p.rect('.confirm-input'), 'question or label');
      await p.ev("document.querySelector('.confirm-input').select()");
      await p.cdp('Input.insertText', { text });
      await p.key('Enter','Enter',13);
    }
    await p.ev("localStorage.setItem('planx-locale','en')");
    await p.reload();
    await until(() => p.ev(`!!(${item})`), 'saved scale');
    await origin(p);
    expect(await p.ev(`${item}.opinionQuestion`), 'question').toBe('Как прошла встреча?');
    expect(await p.ev(`${item}.opinionLabel2`), 'middle label').toBe('Средне');
    await params(p, 'Settings');
    await p.click(await p.row('Profile pictures'));
    expect(await p.ev(`!!${item}.opinionAvatars`), 'back to colors').toBe(false);
  },
};
