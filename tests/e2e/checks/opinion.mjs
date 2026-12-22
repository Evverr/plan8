import { expect, sleep, until } from '../lib.mjs';

const item = 'planx.board.list().find(i => i.opinion)';
const vote = (p, i = 0) => p.ev(`Object.entries(${item}).filter(([key]) => key.startsWith('opinion:'))[${i}]?.[1]`);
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
  async 'Objects aligns to the rail bottom, place several circles freely and return one'(p) {
    await p.waitForPanels();
    await origin(p);
    const button = await p.at('.tools [data-key="objects"]');
    await p.click(button);
    await sleep(250);
    const menu = await p.rect('.objects-menu');
    const rail = await p.rect('.tools:not(.labs-rail)');
    expect(menu.b, 'menu aligned to the rail bottom').toBeNear(rail.b);
    await p.click(await p.row('Мнение'));
    expect(await p.ev('planx.editor.tool'), 'selected').toBe('opinion');
    await p.click([600,400]);
    expect(await p.ev(`[${item}.w,${item}.h].join()`), 'scale size').toBe('969,308');
    await p.cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
    // Red channel at the blue circle's centre rises to white when its slot is empty.
    const slot = () => p.ev(`(() => {
      const c = planx.editor.canvas, d = c.width / c.clientWidth;
      return c.getContext('2d').getImageData(601*d,498*d,1,1).data[0];
    })()`);
    await p.mouse('mouseMoved', 601, 498);
    const full = await slot();
    await p.mouse('mousePressed', 601, 498);
    await p.mouse('mouseMoved', 270, 314);
    await sleep(800);
    const empty = await slot();
    expect(empty > full + 60, 'slot stays empty throughout drag').toBe(true);
    await p.mouse('mouseReleased', 270, 314);
    await until(async () => {
      const red = await slot();
      return red > full + 5 && red < empty - 5;
    }, 'replacement fades in after release', 1500);
    await until(async () => (await slot()) === full, 'replacement reaches full color', 2000);
    expect(await p.ev('!!planx.editor.releasedOpinion'), 'small on release').toBe(true);
    await p.mouse('mouseMoved', 601, 498);
    expect(await p.ev('planx.editor.hotPlus?.endsWith("tray-0")'), 'replacement ready').toBe(true);
    const first = await vote(p);
    expect(first?.x, 'horizontal answer').toBeNear((269.5 - 116) / 969, .001);
    expect(first?.y, 'no inset at the edge of the scale').toBeNear((313.5 - 246) / 308, .001);
    await p.drag([601,498],[898,349]);
    const second = await vote(p, 1);
    expect(second?.color, 'same source color twice').toBe(first.color);
    expect(second?.x, 'second answer').toBeNear((898 - 116) / 969, .001);
    expect((await vote(p)).x, 'first stays put').toBe(first.x);
    await p.drag([270,314],[810,610]);
    expect((await vote(p)).y, 'free drop outside the object').toBeNear((609.5 - 246) / 308, .001);
    await p.drag([810,610],[590,535]);
    expect((await vote(p)).x, 'only the second remains').toBe(second.x);
    expect(await vote(p, 1), 'returned copy removed').toBeFalsy();
    await p.drag([898,349],[601,498]);
    expect(await vote(p), 'return onto a source also removes the copy').toBeFalsy();
    await p.drag([601,498],[527,476]);
    expect(await vote(p), 'a drag within the tray adds nothing').toBeFalsy();
    expect(await p.ev(`import('/src/labs/opinionLayout.ts').then(m => m.opinionCircles(${item}).length)`), 'seven in tray').toBe(7);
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
    await p.drag([601,498],[340,330]);
    await p.drag([527,476],[420,330]);
    for (const i of [0, 1]) expect((await vote(p, i))?.participantId, 'two circles, same profile').toBe(await p.ev("localStorage.getItem('planx-labs-id')"));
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
    expect((await vote(p, 1)).x, 'position survives reload').toBeNear((420 - 116) / 969, .001);
    await params(p, 'Settings');
    await p.click(await p.row('Profile pictures'));
    expect(await p.ev(`!!${item}.opinionAvatars`), 'back to colors').toBe(false);
  },
};
