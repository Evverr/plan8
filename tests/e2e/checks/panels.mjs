// The three main panels: moved and resized by their edges, never over one another, kept or put
// back from the board menu.
import { expect, sleep } from '../lib.mjs';

const cursor = (p, q) => p.ev(`getComputedStyle(document.querySelector('${q}')).cursor`);

const panelsRec = `(() => { window.__f = []; const t0 = performance.now(); const tick = () => { const v = [...document.querySelectorAll('.bar.panel, .tfmt')].filter((el) => !el.classList.contains('gone') && getComputedStyle(el).opacity !== '0' && getComputedStyle(el).visibility !== 'hidden' && !el.closest('[data-dock]')).map((el) => el.classList.contains('tfmt') ? 'T' : 'P').join(''); window.__f.push((v || '-') + (planx.editor.editingId ? 'e' : '') + (planx.editor.moving ? 'm' : '') + '@' + Math.round(performance.now() - t0)); if (performance.now() - t0 < 1500) requestAnimationFrame(tick); }; requestAnimationFrame(tick); })()`;
const panelsSeen = `window.__f.filter((v, i, a) => v.split('@')[0] !== (a[i - 1] ?? '').split('@')[0]).join(' ')`;

export const checks = {
  async 'panel undo: edge moves interleave with board edits and restore the previous edge'(p) {
    await p.waitForPanels();
    const before = await p.rect('.topbar');
    await p.dragEdge('.topbar', 'left', 100, 720);
    const moved = await p.rect('.topbar');
    expect(moved.t > 600).toBe(true);
    await p.ev("planx.board.add(planx.editor.newItem('rect',0,0,{id:'later'}))");
    const rail = await p.rect('.tools');
    await p.dragEdge('.tools','top',0,60);
    expect((await p.rect('.tools')).t).toBeNear(rail.t + 60, 2);
    await p.key('z','KeyZ',90,4);
    await sleep(150); // Edge panels settle over 200ms; p.key only waits 150ms.
    expect((await p.rect('.tools')).t).toBeNear(rail.t, 1);
    expect(await p.ev("!!planx.board.get('later')")).toBe(true);
    await p.key('z','KeyZ',90,2);
    expect(await p.ev("!!planx.board.get('later')")).toBe(false);
    expect((await p.rect('.topbar')).t).toBeNear(moved.t, 1);
    await p.key('z','KeyZ',90,4);
    await sleep(150);
    const restored = await p.rect('.topbar');
    expect(restored.l).toBeNear(before.l, 1);
    expect(restored.t).toBeNear(before.t, 1);
  },

  async 'panel undo: a drag, T, a second drag and formatting unwind one step at a time'(p) {
    await p.waitForPanels();
    await p.ev(`(() => {
      const e=planx.editor, {x,y}=e.toWorld(505,405);
      e.board.add(e.newItem('rect',x,y,{id:'a',w:190,h:120,text:'Текст',fs:16}));
      e.setSelection(['a']);
    })()`);
    await sleep(500);
    const panel = '.panel-over:not(.gone):not(.leaving)', text = '.tfmt:not(.gone):not(.leaving)';
    const undo = () => p.key('z','KeyZ',90,4);
    const drag = async (q, dx, dy) => {
      const a = await p.at(q);
      await p.drag(a,[a[0]+dx,a[1]+dy]);
      await sleep(200);
    };
    const initial = await p.rect(panel);
    await drag(panel,70,-85);
    const moved = await p.rect(panel);
    expect(moved.l).toBeNear(initial.l+70,2);
    await p.click(await p.at(panel+' button[aria-label="Текст и шрифт"]'));
    await sleep(450);
    const tf = await p.rect(text);
    await drag(text,-45,60);
    expect((await p.rect(text)).t).toBeNear(tf.t+60,2);
    await p.ev('planx.editor.setTextStyle({fs:30})');
    await undo();
    expect(await p.ev("planx.board.get('a').fs")).toBe(16);
    expect((await p.rect(text)).t).toBeNear(tf.t+60,2);
    await undo();
    expect((await p.rect(text)).t).toBeNear(tf.t,2);
    await undo();
    await sleep(550);
    expect((await p.rect(panel)).l).toBeNear(moved.l,2);
    await undo();
    expect((await p.rect(panel)).l).toBeNear(initial.l,2);
    expect((await p.rect(panel)).t).toBeNear(initial.t,2);
    await p.click(await p.at(panel+' button[aria-label="Текст и шрифт"]'));
    await sleep(450);
    await p.escape();
    await sleep(500);
    await undo();
    expect(await p.ev("!!planx.board.get('a')"), 'Escape leaves no stale T step').toBe(false);
  },

  async 'zoom lock respects actual press duration if release arrives before the timer'(p) {
    await p.waitForPanels();
    const press = duration => p.ev(`(() => {
      const el = document.querySelector('.zoom .zpct');
      const send = (type, t) => {
        const event = new PointerEvent(type, {bubbles:true,isPrimary:true,pointerId:7,button:0});
        Object.defineProperty(event,'timeStamp',{value:t});
        el.dispatchEvent(event);
      };
      send('pointerdown',1000);
      send('pointerup',1000+${duration});
      el.click();
      return planx.editor.zoomLocked;
    })()`);
    expect(await press(120), 'brief click stays unlocked').toBe(false);
    expect(await press(419), 'under the hold threshold').toBe(false);
    expect(await press(420), 'late timer cannot swallow a hold').toBe(true);
    await sleep(480);
    expect(await p.ev('planx.editor.zoomLocked'), 'no second toggle').toBe(true);
    expect(await press(120), 'one click unlocks').toBe(false);
  },

  async 'zoom lock holds the exact scale while panning and releases without a reset'(p) {
    await p.waitForPanels();
    const pct = '.zoom .zpct', plus = '.zoom [data-key="zoom-in"]';
    const camera = () => p.ev('planx.editor.cam');
    await p.click(await p.at(plus));
    const before = await camera();
    const pos = await p.at(pct);
    await p.mouse('mousePressed', ...pos);
    await sleep(450);
    expect(await p.ev("document.querySelector('.zpct').getAttribute('aria-pressed')"), 'locked before release').toBe('true');
    await p.mouse('mouseReleased', ...pos);
    expect((await p.rect(pct)).h, 'same height as adjacent buttons').toBe((await p.rect(plus)).h);
    await p.click(await p.at(plus));
    await p.key('3', 'Digit3', 51);
    await p.key('2', 'Digit2', 50);
    await p.cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 400, y: 300, deltaX: 0, deltaY: 120, modifiers: 2 });
    await sleep(450);
    expect((await camera()).z, 'clicks, keys and wheel').toBe(before.z);

    await p.cdp('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    const touch = (type, ...points) => p.cdp('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
    for (const stylus of [false, true]) {
      await p.ev(`import('/src/labs/labs.ts').then(m => { m.setLab('stylusOnly', ${stylus}); planx.editor.setTool('${stylus ? 'pen' : 'select'}'); })`);
      const start = await camera();
      await touch('touchStart', [400, 300], [600, 300]);
      await touch('touchMove', [380, 350], [680, 350]);
      await touch('touchEnd');
      await sleep(100);
      const end = await camera();
      expect(end.z, 'pinch keeps zoom').toBe(before.z);
      expect(end.y > start.y, 'two fingers still pan').toBe(true);
    }
    await p.click(await p.at(pct));
    expect(await p.ev('planx.editor.zoomLocked'), 'one click unlocks').toBe(false);
    expect((await camera()).z, 'click preserves scale').toBe(before.z);
    await touch('touchStart', await p.at(pct));
    await sleep(450);
    await touch('touchEnd');
    await sleep(200);
    expect(await p.ev('planx.editor.zoomLocked'), 'touch hold locks').toBe(true);
    expect(await p.ev("getComputedStyle(document.querySelector('.zoom .zpct')).transitionDuration"), 'instant lock colour').toBe('0s');
    await touch('touchStart', await p.at(pct));
    await touch('touchEnd');
    await sleep(200);
    expect(await p.ev('planx.editor.zoomLocked'), 'one tap unlocks').toBe(false);
    expect((await camera()).z, 'unlock does not reset').toBe(before.z);
    await p.click(await p.at(pct));
    expect((await camera()).z, 'short click resets again').toBe(1);
  },

  async 'the cat stays on the zoom bar with an external profile'(p) {
    await p.cdp('Page.enable');
    const { identifier } = await p.cdp('Page.addScriptToEvaluateOnNewDocument', { source: `
      document.addEventListener('readystatechange', () => {
        if (document.readyState === 'interactive')
          document.head.insertAdjacentHTML('beforeend', '<meta name="plan-profile" content="external">');
      });
      const request = window.fetch;
      window.fetch = (url, options) => url === '/whoami'
        ? Promise.resolve(Response.json({ id: '20', name: 'Test User', photo: '/avatar?id=20' }))
        : request(url, options);
    ` });
    try { await p.reload(); }
    finally { await p.cdp('Page.removeScriptToEvaluateOnNewDocument', { identifier }); }
    await p.waitForPanels();
    expect(await p.ev('planx.conn.me.photo'), 'profile loaded').toBe('/avatar?id=20');
    const shows = id => p.ev(`import('/src/emoji/emoji.ts').then(m =>
      document.querySelector('.zoom .avatar.me > img')?.getAttribute('src') === m.emojiUrl('${id}'))`);
    expect(await shows('emoji-67'), 'cat at rest').toBe(true);
    const bar = await p.rect('.bar.zoom');
    await p.mouse('mouseMoved', bar.r - 2, bar.t + bar.h / 2);
    await sleep(100);
    expect(await shows('emoji-70'), 'cat on hover').toBe(true);
    await p.mouse('mouseMoved', 500, 360);
    await sleep(100);
    expect(await shows('emoji-67'), 'cat after hover').toBe(true);
  },

  async 'the cat hides the rails but keeps the frame toolbar usable'(p) {
    await p.waitForPanels();
    await p.ev("import('/src/labs/labs.ts').then(m => m.setLab('panelOver', true))");
    await p.ev(`(() => {
      const e = planx.editor;
      e.cam = { x: 0, y: 0, z: 1 }; e.camChanged();
      e.board.add(e.newItem('frame', 360, 280, { id: 'f', w: 320, h: 180, members: [] }));
    })()`);
    await p.click(await p.at('.zoom .avatar.me'));
    await p.waitForPanels();
    for (const rail of ['.topbar', '.tools', '.zoom']) expect((await p.rect(rail)).w, rail).toBe(0);
    await p.click([500, 360]);
    await sleep(400);
    expect(await p.ev("planx.editor.selection.has('f')"), 'frame picked').toBe(true);
    await p.click(await p.at('.panel-over:not(.gone) button[data-key="duplicate"]'));
    expect(await p.ev('planx.board.list().length'), 'frame toolbar worked').toBe(2);
    await p.click(await p.at('.cat-corner'));
    await p.waitForPanels();
  },

  async 'narrow viewport keeps layers beside the rail and scrolls the list above Add'(p) {
    await p.waitForPanels();
    await p.click(await p.at('.labs-rail button[aria-label="Слои"]'));
    for (const [width, height] of [[329, 640], [460, 230], [1100, 760]]) {
      await p.cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
      await sleep(350);
      expect(await p.ev(`(() => {
        const box = q => document.querySelector(q).getBoundingClientRect();
        const pop = box('.layers-pop'), list = box('.layers-list'), row = box('.layer-row');
        return pop.left >= 0 && pop.right <= box('.labs-rail').left && row.left >= pop.left
          && row.right <= pop.right && list.bottom <= box('.layers-add').top && pop.bottom <= innerHeight;
      })()`), 'layers fit at ' + width).toBe(true);
    }
  },

  async 'submenu switches immediately but collapses all levels only after one second outside'(p) {
    await p.waitForPanels();
    const depth = () => p.ev("document.querySelectorAll('.topbar .drill-menu .sub:not(.gone, .gone *)').length");
    await p.submenu('Интерфейс', 'Пресеты');
    await p.mouse('mouseMoved', ...await p.row('Сохранить пресет'));
    await p.mouse('mouseMoved', 410, 590);
    await sleep(450);
    expect(await depth(), 'both nested levels stay during the grace period').toBe(2);
    await p.mouse('mouseMoved', ...await p.row('Сохранить пресет'));
    await sleep(1100);
    expect(await depth(), 'return to the third level cancels closing').toBe(2);
    await p.mouse('mouseMoved', ...await p.row('Темная тема'));
    await sleep(180);
    expect(await depth(), 'another second-level row closes only its sibling').toBe(1);
    await p.mouse('mouseMoved', ...await p.row('Настройки'));
    await sleep(180);
    expect(await depth(), 'another first-level row closes the branch immediately').toBe(0);

    await p.cdp('Emulation.setDeviceMetricsOverride', { width: 440, height: 640, deviceScaleFactor: 1, mobile: false });
    await sleep(300);
    await p.submenu('Интерфейс', 'Пресеты');
    expect(await depth(), 'nested menus on a narrow screen').toBe(2);
    await p.mouse('mouseMoved', 410, 590);
    await sleep(1250);
    expect(await depth(), 'all nested levels closed').toBe(0);
    expect(!!await p.rect('.topbar .drill-menu'), 'first level stays open').toBe(true);
  },

  async 'menu setup hint covers the rows beneath it and closes without toggling setup'(p) {
    await p.ev(`(async () => (await import('/src/labs/labs.ts')).setLab('customize', true))()`);
    await p.submenu('Интерфейс');
    const setup = () => p.ev("document.querySelector('.menu-row.has-hint .menu-switch').classList.contains('on')");
    const before = await setup();
    await p.click(await p.at('.menu-setting-hint .hint-trigger'));
    await sleep(250);
    expect(await p.ev(`(() => {
      const hint = document.querySelector('.hint-pop');
      const r = hint.querySelector('p').getBoundingClientRect();
      for (let y = r.top + 6; y < r.bottom; y += 12) {
        if (!hint.contains(document.elementFromPoint(r.left + r.width / 2, y))) return false;
      }
      return true;
    })()`), 'hint text is in front of the other menu rows').toBe(true);
    await p.click(await p.at('.hint-pop .btn'));
    expect(!!await p.rect('.hint-pop:not(.gone)'), 'hint closed').toBe(false);
    expect(await setup(), 'setup unchanged').toBe(before);
  },

  async 'something to type in clicked: its panel after a moment (a second click may come); double-clicked: the text panel straight away, never its panel before'(p) {
    await p.ev(`(() => { const e = planx.editor, b = planx.board; e.cam = { x: 0, y: 0, z: 1 }; e.camChanged(); b.add(e.newItem('sticky', 500, 300, { w: 160, h: 160, color: 'yellow', fs: 32, text: 'Привет' })); b.add(e.newItem('rect', 800, 300, { w: 160, h: 100, text: 'Рамка' })); e.setSelection([]); })()`);
    await sleep(300);
    for (const [x, y] of [[580, 380], [880, 350]]) {
      await p.ev(panelsRec);
      await p.click([x, y]); await sleep(1300);
      expect((await p.ev(panelsSeen)).replace(/@\d+/g, ''), 'clicked: its panel').toBe('- P');
      await p.ev(`planx.editor.setSelection([])`); await sleep(500);
      await p.ev(panelsRec);
      await p.mouse('mouseMoved', x, y); await p.mouse('mousePressed', x, y); await p.mouse('mouseReleased', x, y); await sleep(150); await p.mouse('mousePressed', x, y, 0, 2); await p.mouse('mouseReleased', x, y, 0, 2);
      await sleep(1300);
      expect((await p.ev(panelsSeen)).replace(/@\d+/g, ''), 'double-clicked: typed in, the text panel alone').toBe('- -e Te');
      await p.key('Escape', 'Escape', 27); await sleep(200); await p.ev(`planx.editor.setSelection([])`); await sleep(500);
    }
  },

  async 'a sticker typed in, another double-clicked: the text panel all the way, never its panel between; clicked once, its panel after a moment'(p) {
    await p.ev(`(() => { const e = planx.editor, b = planx.board; e.cam = { x: 0, y: 0, z: 1 }; e.camChanged(); b.add(e.newItem('sticky', 400, 300, { id: 's1', w: 160, h: 160, color: 'yellow', text: 'Один' })); b.add(e.newItem('sticky', 700, 300, { id: 's2', w: 160, h: 160, color: 'yellow', text: 'Два' })); e.setSelection([]); })()`);
    await sleep(300);
    const dbl = async (x, y) => { await p.mouse('mouseMoved', x, y); await p.mouse('mousePressed', x, y); await p.mouse('mouseReleased', x, y); await sleep(150); await p.mouse('mousePressed', x, y, 0, 2); await p.mouse('mouseReleased', x, y, 0, 2); };
    await dbl(480, 380); await sleep(1000);
    expect(await p.ev('planx.editor.editingId'), 'the first typed in').toBe('s1');
    await p.ev(panelsRec);
    await dbl(780, 380); await sleep(1300);
    expect(await p.ev('planx.editor.editingId'), 'the second typed in').toBe('s2');
    const seen = (await p.ev(panelsSeen)).replace(/@\d+/g, '');
    expect(seen.split(' ').every((v) => v.startsWith('T')) ? 'T only' : seen, 'the text panel all the way').toBe('T only');
    // (Clicked once, from typing: the text panel a moment, then its panel.)
    await p.ev(panelsRec);
    await p.click([480, 380]); await sleep(1300);
    expect((await p.ev(panelsSeen)).replace(/@\d+/g, '').split(' ').pop(), 'clicked once: its panel in the end').toBe('P');
  },

  async 'panels without offset speed up only panel entrances'(p) {
    await p.waitForPanels();
    await p.ev(`(()=>{const e=planx.editor;
      e.board.add(e.newItem('rect',350,300,{id:'panel-target',w:180,h:100}));
      e.setSelection(['panel-target']);
    })()`);
    for (const still of [true, false]) {
      await p.ev(`import('/src/labs/labs.ts').then(m=>m.setLab('stillPops', ${still}))`);
      await sleep(100);
      const times = await p.ev(`(() => {
        const panel = getComputedStyle(document.querySelector('.panel-over:not(.gone)'));
        const ms = value => parseFloat(value) * 1000;
        const duration = name => {
          const el = document.createElement('div'); el.className = name; document.body.appendChild(el);
          const time = ms(getComputedStyle(el).animationDuration); el.remove(); return time;
        };
        return [ms(panel.animationDuration), ms(panel.animationDelay), duration('tfmt'), duration('discussion'),
          duration('board-menu'), duration('pop gone')];
      })()`);
      const speed = still ? 1.3 : 1;
      [160/speed, 200/speed, 160/speed, 160/speed, 160, 80].forEach((ms, i) =>
        expect(times[i], 'still='+still+', timing '+i).toBeNear(ms, .1));
    }
  },

  async 'menus fade without shifting even when panel movement is enabled'(p) {
    await p.ev(`(async () => (await import('/src/labs/labs.ts')).setLab('stillPops', false))()`);
    await sleep(100);
    await p.click(await p.at('.topbar button[aria-label="Меню"]'));
    const r = await p.ev(`(() => { const m = document.querySelector('.board-menu'), cs = getComputedStyle(m);
      // (The slide as it works out, in px.)
      const px = (v) => { const q = document.createElement('i'); q.style.marginTop = 'var(' + v + ')'; m.appendChild(q); const out = getComputedStyle(q).marginTop; q.remove(); return out; };
      return [cs.animationName.replace(', ', '+'), px('--in-x'), px('--in-y'), cs.animationComposition].join(); })()`);
    expect(r, 'faded in without moving').toBe('fade-in+come-in,0px,0px,replace, add');
    // Closed: a copy where it was fades out in half the time, then goes.
    await p.ev(`window.seenGone = 'none'; new MutationObserver((rs) => rs.forEach((r) => r.addedNodes.forEach((g) => { if (g.classList?.contains('gone')) { const cs = getComputedStyle(g); window.seenGone = [g.classList.contains('board-menu'), cs.animationName, cs.animationDuration, cs.pointerEvents].join(); } }))).observe(document.body, { childList: true, subtree: true })`);
    await p.click(await p.at('.topbar button[aria-label="Меню"]'));
    const out = await p.ev(`window.seenGone`);
    expect(out, 'fading out, not in the way').toBe('true,fade-out,0.08s,none');
    await sleep(300);
    expect(await p.ev(`document.querySelectorAll('.board-menu').length`), 'then gone').toBe(0);
    // The other popups alike: the map, "?" and the note at the bottom rise, a note at the top falls.
    const ways = await p.ev(`['bar minimap', 'pop help', 'pop toast bottom', 'modal', 'pop toast', 'pop confirm'].map((c) => {
      const d = document.createElement('div'); d.className = c; document.body.appendChild(d);
      const q = document.createElement('i'); q.style.marginTop = 'var(--in-y)'; d.appendChild(q);
      const cs = getComputedStyle(d), v = cs.animationName.includes('come-in') ? getComputedStyle(q).marginTop : 'none'; d.remove(); return v; }).join()`);
    expect(ways, 'rising, rising, rising, rising, falling, falling').toBe('5.33px,5.33px,5.33px,5.33px,-5.33px,-5.33px');
  },

  async 'an edge shows its blue grip immediately in menu setup and can be dragged without waiting'(p) {
    const grips = panel => p.ev(`(() => {
      const bg = getComputedStyle(document.querySelector('${panel}'), '::after').backgroundImage;
      const colors = bg.match(/rgba?[(]64, 156, 255[^)]*[)]/g) ?? [];
      const alpha = color => color === 'rgba(64, 156, 255, 0.5)' ? 0.5 : color === 'rgb(64, 156, 255)' ? 1 : 0;
      return [bg.includes('to right') ? 'horizontal' : 'vertical', bg.includes('2px'), alpha(colors[0]), alpha(colors.at(-1))].join();
    })()`);
    await p.ev(`(async () => {
      (await import('/src/labs/labs.ts')).setLab('customize', true);
      (await import('/src/labs/customize.ts')).setCustomize(true);
    })()`);
    await sleep(1300);
    await p.mouse('mouseMoved', 600, 400);
    await sleep(220);
    expect(await grips('.tools'), 'two quiet rail ends').toBe('vertical,true,0.5,0.5');
    expect(await grips('.topbar'), 'two quiet bar ends').toBe('horizontal,true,0.5,0.5');
    for (const [panel, edge, expected] of [['.topbar', 'left', 'move'], ['.bar.zoom', 'right', 'ew-resize'], ['.tools', 'top', 'move'], ['.tools', 'bottom', 'ns-resize']]) {
      await p.mouse('mouseMoved', ...(await p.edge(panel, edge)));
      expect(await cursor(p, panel), edge).toBe(expected);
      expect(await p.ev(`document.querySelector('${panel}').dataset.gripEdge`), 'highlighted edge').toBe(edge);
    }
    await sleep(220);
    expect(await grips('.tools'), 'only the hovered end brightens').toBe('vertical,true,0.5,1');
    const before = await p.rect('.tools'), a = await p.edge('.tools', 'bottom');
    await p.drag(a, [a[0], a[1] - 180]);
    await sleep(300);
    expect((await p.rect('.tools')).h < before.h, 'shorter without waiting').toBe(true);
    await p.mouse('mouseMoved', 600, 400);
    expect(await p.ev(`!!document.querySelector('[data-grip-edge]')`), 'highlight cleared').toBe(false);
    await sleep(220);
    expect(await grips('.tools'), 'quiet after dragging').toBe('vertical,true,0.5,0.5');
    await p.customize(false);
    expect(await p.ev(`getComputedStyle(document.querySelector('.tools'), '::after').content`), 'no handle outside setup').toBe('none');
  },

  async 'an edge stays inactive outside menu setup even after waiting'(p) {
    await p.customize(false);
    const a = await p.edge('.tools', 'top'), before = await p.rect('.tools');
    await p.mouse('mouseMoved', ...a);
    await sleep(650);
    expect(await cursor(p, '.tools'), 'no move cursor').toBe('auto');
    expect(await p.ev(`!!document.querySelector('[data-grip-edge]')`), 'no highlight').toBe(false);
    await p.drag(a, [a[0], a[1] + 80]);
    expect((await p.rect('.tools')).t, 'fixed rail').toBe(before.t);
  },

  async 'an edge moves the bottom link panel only in menu setup'(p) {
    await p.ev(`(() => {
      const e = planx.editor, b = e.board;
      for (const [id,x] of [['a',200],['b',600]]) b.add(e.newItem('rect',x,200,{id,w:100,h:80}));
      b.addLink({id:'l',from:'a',to:'b'}); e.setSelection(['l']);
    })()`);
    await sleep(500);
    const q = '.bar.panel:not(.panel-over)';
    await p.ev(`(async () => (await import('/src/ui/panels/dock.tsx')).setPanelsDocked(true))()`);
    await sleep(350);
    const pinned = await p.rect(q);
    await p.dragEdge(q, 'left', -65, -120);
    const slid = await p.rect(q);
    expect(slid.l, 'slides horizontally').toBeNear(pinned.l - 65, 3);
    expect(slid.b, 'stays flush with bottom').toBeNear(pinned.b, 1);
    await p.ev("planx.editor.setSelection(['a'])");
    await sleep(350);
    await p.ev("planx.editor.setSelection(['l'])");
    await sleep(400);
    expect((await p.rect(q)).l, 'same docked position after selecting again').toBeNear(slid.l, 2);
    expect(await p.ev(`getComputedStyle(document.querySelector('${q}')).borderBottomLeftRadius`), 'square docked corners').toBe('0px');
    await p.ev(`(async () => (await import('/src/ui/panels/dock.tsx')).setPanelsDocked(false))()`);
    await sleep(350);
    const before = await p.rect(q);
    await p.dragEdge(q, 'left', 0, -120);
    const moved = await p.rect(q);
    expect(moved.t, 'lifted from bottom').toBeNear(before.t - 120, 3);
    const a = await p.edge(q, 'left');
    await p.drag(a, [a[0], a[1] - 60]);
    expect((await p.rect(q)).t, 'fixed after leaving setup').toBeNear(moved.t, 1);
    await p.reload();
    await sleep(1200);
    await p.ev("planx.editor.setSelection(['l'])");
    await sleep(400);
    const restored = await p.rect(q);
    expect(restored.l, 'horizontal position after reload').toBeNear(moved.l, 2);
    expect(restored.t, 'vertical position after reload').toBeNear(moved.t, 2);
  },

  async 'the rail moves up and over to the right, keeping its length'(p) {
    // Leave room above the zoom bar for the full-size rail on the right.
    await p.open(1200, 1200);
    await p.menu('Интерфейс', 'Пресеты', 'Базовый');
    await sleep(400);
    const before = await p.rail(), r0 = await p.rect('.tools');
    await p.dragEdge('.tools', 'top', 1120, -60);
    const r = await p.rect('.tools');
    expect(r.r, 'rail right edge').toBe(1200 - 12);
    expect(r.t, 'rail top').toBeNear(r0.t - 60, 2);
    expect((await p.rail()).n, 'buttons on the rail').toBe(before.n);
  },

  async 'portrait selection panel stays above the object when the logo bar is at the bottom'(p) {
    await p.cdp('Emulation.setDeviceMetricsOverride', { width: 832, height: 1280, deviceScaleFactor: 1.5, mobile: true });
    await p.ev(`localStorage.setItem('planx-topbar-low', '1'); localStorage.setItem('planx-topbar-x', '70');
      localStorage.setItem('planx-labs', '["linkTool", "customize"]')`);
    await p.reload();
    await p.waitForPanels();
    const bar = await p.rect('.topbar');
    expect(bar.t > 1100, 'moved logo bar').toBe(true);
    await p.ev(`(() => {
      const e = planx.editor;
      e.cam = { x: 0, y: 0, z: 1 }; e.camChanged();
      planx.board.add(e.newItem('rect', ${(bar.l + bar.r) / 2} - 65, 440, { id: 'rect', w: 130, h: 110 }));
      e.setSelection(['rect']);
    })()`);
    await sleep(500);
    expect((await p.rect('.panel-over:not(.gone)')).b < 440, 'free space above').toBe(true);
    await p.ev("planx.board.update('rect', { y: 30 })");
    await sleep(400);
    expect((await p.rect('.panel-over:not(.gone)')).t > 140, 'no room above').toBe(true);
  },

  async 'the top bar goes to the bottom, level with the zoom bar'(p) {
    await p.menu('Интерфейс', 'Пресеты', 'Базовый');
    await sleep(350);
    await p.dragEdge('.topbar', 'left', 100, 740);
    const top = await p.rect('.topbar'), zoom = await p.rect('.bar.zoom');
    expect(top.b, 'top bar bottom').toBe(800 - 12);
    expect(zoom.b, 'zoom bar bottom').toBe(800 - 12);
  },

  async 'panels are never put over one another'(p) {
    await p.dragEdge('.topbar', 'left', 900, 740);
    const top = await p.rect('.topbar'), zoom = await p.rect('.bar.zoom');
    const apart = top.r + 12 <= zoom.l || top.b + 12 <= zoom.t || top.t >= zoom.b + 12;
    expect(apart, 'top bar clear of the zoom bar').toBeTruthy();
  },

  async 'overflow dots indicate hidden blue tools on both rails and the zoom bar'(p) {
    await p.ev(`localStorage.setItem('planx-tools-cap','3');localStorage.setItem('planx-labs-cap','3');localStorage.setItem('planx-zoom-w','112')`);
    await p.reload();
    await p.waitForPanels();
    const left = '.tools:not(.labs-rail) > button[aria-label="Ещё"]', right = '.labs-rail > button[aria-label="Ещё"]';
    const zoom = '.bar.zoom .more-wrap > button';
    const color = q => p.ev(`getComputedStyle(document.querySelector('${q} .pi')).backgroundColor`);
    const normal = await color(left);
    const background = q => p.ev(`(() => {
      const el = document.querySelector('${q}');
      return getComputedStyle(el, el.matches('.fb') ? '::before' : null).backgroundColor;
    })()`);
    const active = async (q, name, blue = 'rgb(0, 128, 255)') => {
      expect(await background(q), name + ' background').toBe(blue);
      expect(await color(q), name + ' dots').toBe('rgb(255, 255, 255)');
    };
    await p.click(await p.at(right));
    await p.click(await p.at('.labs-more [data-more-key="links"]'));
    await active(right, 'hidden links');
    await p.click(await p.at(right));
    await p.click(await p.at('.labs-more [data-more-key="links"]'));
    expect(await color(right), 'links off').toBe(normal);
    await p.ev("planx.editor.setTool('pen')");
    await sleep(150);
    await active(left, 'hidden pen');
    await p.ev("planx.editor.setTool('comment')");
    await sleep(150);
    expect(await color(left), 'pen no longer active').toBe(normal);
    await active(zoom, 'hidden comments');
    await p.click(await p.at(zoom));
    await active(zoom, 'comments while open and hovered');
    await p.ev("import('/src/labs/theme.ts').then(m => m.setDarkTheme(true))");
    await sleep(300);
    await active(zoom, 'dark comments', 'rgb(40, 90, 154)');
    await p.ev("import('/src/labs/theme.ts').then(m => m.setDarkTheme(false))");
    await p.click(await p.at(zoom));
    await p.mouse('mouseMoved', 550, 450);
    await p.ev("planx.editor.setTool('select')");
    await sleep(150);
    expect(await color(zoom), 'comments off').toBe(normal);
  },

  async 'the zoom bar: the board map setting hides its button and closes the map'(p) {
    await p.waitForPanels();
    const toggle = '.bar.zoom [data-minimap-toggle]';
    const setMap = async on => {
      await p.ev(`import('/src/labs/labs.ts').then(m => m.setLab('boardMap', ${on}))`);
      await sleep(200);
    };
    await p.click(await p.at(toggle));
    expect(!!(await p.rect('.minimap:not(.gone)')), 'opened from the bar').toBe(true);
    await setMap(false);
    expect(!!(await p.rect('.minimap:not(.gone)')), 'closed when disabled').toBe(false);
    expect(!!(await p.rect(toggle)), 'removed from the bar').toBe(false);
    await setMap(true);
    expect(await p.ev(`document.querySelector('${toggle}').getAttribute('aria-pressed')`), 'restored closed').toBe('false');
  },

  async 'the zoom bar: the map stays above the overflow row near the left edge'(p) {
    await p.waitForPanels();
    const bar = '.bar.zoom', more = bar + ' .more-pop:not(.gone)', map = '.minimap:not(.gone)';
    await p.dragEdge(bar, 'right', -255, 0);
    await p.dragEdge(bar, 'left', 90 - (await p.rect(bar)).l, 0);
    await p.click(await p.at(bar + ' .more-wrap > button'));
    const before = await p.rect(more);
    await p.click(await p.at(more + ' [data-minimap-toggle]'));
    const check = async width => {
      const row = await p.rect(more), m = await p.rect(map);
      expect(m.l >= 12 && m.r <= width - 12 && m.t >= 12, 'the whole map fits').toBe(true);
      expect(row.t - m.b, 'above the extra row').toBeNear(8, 1);
    };
    await check(1200);
    expect((await p.rect(more)).l, 'opening the map keeps the row still').toBe(before.l);
    await p.click(await p.at(map + ' svg'));
    await check(1200);
    await p.cdp('Emulation.setDeviceMetricsOverride', { width: 320, height: 680, deviceScaleFactor: 1, mobile: false });
    await sleep(350);
    await check(320);
    await p.ev("import('/src/labs/labs.ts').then(m => m.setLab('boardMap', false))");
    await sleep(200);
    expect(!!(await p.rect(map)), 'hidden from the narrow layout').toBe(false);
    expect(!!(await p.rect(more)), 'overflow stays open').toBe(true);
    expect(!!(await p.rect(more + ' [data-minimap-toggle]')), 'removed from overflow').toBe(false);
  },

  async 'the zoom bar: two shortened bottom bars keep the cat overflow horizontal'(p) {
    await p.waitForPanels();
    const bar = '.bar.zoom', more = bar + ' .more-pop:not(.gone)';
    await p.dragEdge('.topbar', 'left', 100, 720);
    for (const q of ['.topbar', bar]) await p.dragEdge(q, 'right', 115 - (await p.rect(q)).w, 0);
    await p.dragEdge(bar, 'left', 1076 - (await p.rect(bar)).l, 0);
    await p.dragEdge('.topbar', 'left', 944 - (await p.rect('.topbar')).l, 0);
    expect((await p.rect('.topbar')).t, 'both on the bottom edge').toBe((await p.rect(bar)).t);
    const open = async () => {
      await p.click(await p.at(bar + ' .more-wrap > button'));
      const row = await p.rect(more);
      expect(row.h, 'one row even on the first opening').toBeNear((await p.rect(bar)).h, 1);
      expect(row.r <= 1200 && row.l >= 0, 'within screen').toBe(true);
    };
    await open();
    await p.click(await p.at(more + ' .avatar.me'));
    await sleep(400);
    await p.click(await p.at('.cat-corner'));
    await p.waitForPanels();
    await open();
  },

  async 'the zoom bar: the cat returns in the lower corner nearest the bar centre'(p) {
    const bar = '.bar.zoom';
    await p.waitForPanels();
    const toggle = async left => {
      const before = await p.rect(bar);
      const icon = await p.rect(bar + ' .avatar.me img');
      const x = icon.l + icon.w / 2;
      for (const y of [before.t + 1, before.b - 1]) {
        expect(await p.ev(`!!document.elementFromPoint(${x},${y})?.closest('.avatar.me')`), 'cat covers the full height').toBe(true);
      }
      const dock = await p.rect(bar + ' [data-key="dock"]');
      expect(await p.ev(`!!document.elementFromPoint(${dock.r-1},${before.t+before.h/2})?.closest('[data-key="dock"]')`), 'neighbour keeps its button').toBe(true);
      await p.click([before.r - 1, before.t + before.h / 2]);
      expect((await p.rect('.cat-corner img')).w, 'same cat size').toBe(icon.w);
      const cat = await p.rect('.cat-corner');
      expect(left ? cat.l : 1200 - cat.r, 'nearest corner').toBe(0);
      expect(cat.b, 'on the bottom edge').toBe(await p.ev('innerHeight'));
      await p.click(await p.at('.cat-corner'));
      await p.waitForPanels();
      expect((await p.rect(bar)).l, 'restores the bar in place').toBeNear(before.l, 1);
    };
    await toggle(false);
    await p.ev("import('/src/ui/panels/size.ts').then(m => m.setPanelSize('l'))");
    await sleep(350);
    await p.dragEdge(bar, 'left', 90 - (await p.rect(bar)).l, 0);
    await toggle(true);
  },

  async 'the zoom bar: its left end moves it, its right end shortens it'(p) {
    const z0 = await p.rect('.bar.zoom');
    await p.dragEdge('.bar.zoom', 'right', -160, 0);
    const z1 = await p.rect('.bar.zoom');
    expect(z1.l, 'left end held').toBe(z0.l);
    expect(z1.w, 'shorter').toBeAtMost(z0.w - 100);
    expect(await p.ev(`!!document.querySelector('.bar.zoom > .more-wrap')`), '"more" button').toBeTruthy();
    await p.dragEdge('.bar.zoom', 'left', -200, 0);
    expect((await p.rect('.bar.zoom')).l, 'moved left').toBeNear(z1.l - 200, 2);
  },

  async 'the rail shortens a button at a time, and back to full'(p) {
    await p.open(1500, 1200, 1.6);
    const full = await p.rail();
    expect(full.more, 'all on the rail at first').toBeFalsy();
    await p.dragEdge('.tools', 'bottom', 0, -250);
    const short = await p.rail();
    expect(short.more, '"more" once shorter').toBeTruthy();
    expect(short.n, 'fewer buttons').toBeAtMost(full.n - 4);
    await p.dragEdge('.tools', 'bottom', 0, 600);
    const back = await p.rail();
    expect(back.n, 'all back').toBe(full.n);
    expect(back.more, 'no "more" when full').toBeFalsy();
  },

  async 'moving the rail keeps how many buttons it shows'(p) {
    await p.open(1200, 700);
    const n = (await p.rail()).n;
    await p.customize(true);
    const a = await p.edge('.tools', 'top');
    await p.mouse('mouseMoved', a[0], a[1] + 30);
    await p.mouse('mouseMoved', ...a);
    await sleep(650);
    await p.mouse('mousePressed', ...a);
    for (let i = 1; i <= 20; i++) {
      await p.mouse('mouseMoved', a[0], a[1] + (i <= 10 ? 20 * i : 400 - 20 * i));
      await sleep(30);
      expect((await p.rail()).n, `buttons at step ${i}`).toBe(n);
    }
    await p.mouse('mouseReleased', ...a);
  },

  async 'a named preset survives reload and restores a moved rail after reset'(p) {
    await p.menu('Интерфейс', 'Пресеты', 'Базовый');
    await sleep(350);
    await p.dragEdge('.tools', 'top', 0, 80);
    const moved = (await p.rect('.tools')).t;
    await p.menu('Интерфейс', 'Пресеты', 'Сохранить пресет');
    await p.cdp('Input.insertText', { text: 'Проверка' });
    await p.click(await p.at('.confirm .btn.primary'));
    await p.reload();
    expect((await p.rect('.tools')).t, 'kept after reload').toBe(moved);
    await p.menu('Интерфейс', 'Пресеты', 'Компактный');
    await sleep(300);
    const reset = (await p.rect('.tools')).t;
    expect(reset !== moved, 'put back').toBeTruthy();
    await p.menu('Интерфейс', 'Пресеты', 'Проверка');
    await sleep(350);
    expect((await p.rect('.tools')).t, 'saved position restored').toBe(moved);
  },

  async 'drawing presets restore all pen and marker slots, zoom scaling and eraser after reload'(p) {
    const run = body => p.ev(`(async () => {
      const e = planx.editor;
      const { panelPresets: presets } = await import('/src/ui/panels/presets.ts');
      const { eraserStyle, setEraserStyle } = await import('/src/labs/eraseArea.ts');
      ${body}
    })()`);
    const current = () => run(`return JSON.stringify([e.getUI().pens, eraserStyle()])`);
    const a = await run(`
      e.setPenStyle('pen', 0, { color: '#c5f5f3', size: 0.4, op: 0.25 });
      e.setPenStyle('marker', 2, { color: 'pink', size: 36, op: 0.55 });
      e.setDrawingSmoothing('pen', 0);
      e.setDrawingSmoothing('marker', 85);
      e.pickPen('marker', 2);
      e.setDrawingScale(true);
      setEraserStyle({ size: 63 });
      return presets.requestSave('Ink A').id;
    `);
    const first = await current();
    expect(await run(`setEraserStyle({ size: 18, whole: true }); return presets.state().activeId`), 'eraser change marks layout dirty').toBe(null);
    const b = await run(`
      e.setDrawingSmoothing('pen', 77);
      e.pickPen('marker', 1);
      e.pickPen('pen', 2);
      e.setDrawingScale(false);
      return presets.requestSave('Ink B').id;
    `);
    const second = await current();
    expect(await run(`e.setPenStyle('pen', 1, { size: 3 }); return presets.state().activeId`), 'pen change marks layout dirty').toBe(null);
    await run(`presets.apply('${a}')`);
    expect(await current(), 'active board restores all slots and clears whole-line eraser').toBe(first);
    await p.reload();
    expect(await current(), 'restored after reload').toBe(first);
    await run(`presets.apply('${b}')`);
    expect(await current(), 'the other preset remains independent').toBe(second);
    await run("presets.apply('basic')");
    expect(await current(), 'layouts without drawing settings leave pens intact').toBe(second);
  },

  async 'update current preset only appears for an edited personal preset'(p) {
    await p.waitForPanels();
    const menu = ['Интерфейс', 'Пресеты'];
    const check = async visible => {
      await p.submenu(...menu);
      const rows = await p.ev(`[...document.querySelectorAll('.check-menu[aria-label="Пресеты"] .menu-row')].map(b => b.textContent.trim())`);
      expect(rows.includes('Обновить текущий'), 'update visibility').toBe(visible);
      expect(rows.includes('Полный сброс'), 'full reset stays off the board').toBe(false);
      const italic = await p.ev(`[...document.querySelectorAll('.preset-menu-item .task-check > span')]
        .filter(label => getComputedStyle(label).fontStyle === 'italic').map(label => label.textContent).join()`);
      expect(italic, 'only the edited personal preset is italic').toBe(visible ? 'Личный' : '');
      if (visible) {
        expect(rows.at(-1), 'update last').toBe('Обновить текущий');
        expect(await p.ev("document.querySelector('.preset-menu-item [aria-checked=true]')?.textContent"), 'target preset').toBe('Личный');
      }
    };
    const size = async label => {
      await p.menu('Интерфейс', 'Размер панелей', label);
      await sleep(300);
    };
    await p.menu(...menu, 'Компактный');
    await size('Средний');
    await check(false);
    const selected = () => p.ev("document.querySelector('.preset-menu-item [aria-checked=true]')?.textContent ?? ''");
    expect(await selected(), 'changed size clears the built-in check').toBe('');
    await size('Маленький');
    await check(false);
    expect(await selected(), 'restored size checks Compact again').toBe('Компактный');
    await p.menu(...menu, 'Сохранить пресет');
    await p.cdp('Input.insertText', { text:'Личный' });
    await p.click(await p.at('.confirm .btn.primary'));
    await check(false);
    await size('Средний');
    await check(true);
    await size('Маленький');
    await check(false);
    await size('Средний');
    await p.menu(...menu, 'Обновить текущий');
    await check(false);
    await p.escape();
    await p.ev("planx.editor.setDrawingScale(true)");
    await check(true);
    await p.menu(...menu, 'Обновить текущий');
    await check(false);
    await p.menu(...menu, 'Базовый');
    await sleep(350);
    await p.ev("planx.editor.setDrawingScale(false)");
    await check(false);
    expect(await selected(), 'drawing preferences are outside Basic').toBe('Базовый');
    await p.menu(...menu, 'Личный');
    await p.reload();
    await p.waitForPanels();
    expect(await p.ev('planx.editor.pens.scaleWithZoom'), 'updated drawing setting').toBe(true);
    expect(await p.ev('document.documentElement.dataset.size'), 'other settings preserved').toBe('m');
    await check(false);
  },

  async 'board settings fade out without resetting the scroll position'(p) {
    for (const action of ['close', 'escape', 'outside']) {
      await p.menu('Настройки');
      expect(await p.ev(`(() => {
        const dialog = document.querySelector('.modal.settings');
        const style = getComputedStyle(dialog);
        return document.documentElement.hasAttribute('data-glass') &&
          style.backgroundColor.startsWith('rgb(') && style.backdropFilter === 'none' &&
          getComputedStyle(dialog, '::before').content === 'none';
      })()`), 'settings stay solid with glass on').toBe(true);
      const result = await p.ev(`(() => {
        const dialog = document.querySelector('.modal.settings');
        const layer = dialog.parentElement, body = dialog.querySelector('.modal-body');
        body.scrollTop = 240;
        const before = body.scrollTop;
        if ('${action}' === 'close') dialog.querySelector('.modal-head button').click();
        else if ('${action}' === 'escape') window.dispatchEvent(new KeyboardEvent('keydown', {key:'Escape'}));
        else layer.dispatchEvent(new PointerEvent('pointerdown', {bubbles:true}));
        const fade = layer.getAnimations()[0];
        if (!fade) return false;
        fade.currentTime = fade.effect.getTiming().duration / 2;
        const opacity = Number(getComputedStyle(layer).opacity);
        return layer.inert && before > 0 && body.scrollTop === before && opacity > 0 && opacity < 1;
      })()`);
      expect(result, action + ' fades the scrolled dialog').toBe(true);
      await sleep(250);
      expect(await p.rect('.modal-dim'), 'dialog and backdrop removed').toBe(null);
    }
  },

  async 'a saved preset restores settings switches and keeps its check clear of delete'(p) {
    const open = async () => { await p.menu('Настройки'); await sleep(250); };
    const switches = () => p.ev(`[...document.querySelectorAll('.settings-row')].map(b => b.getAttribute('aria-checked')).join()`);
    const flip = () => p.ev(`(() => {
      const rows = [...document.querySelectorAll('.settings-row')];
      for (const b of [...rows.slice(0, 4), ...rows.filter(b => /Лазерная указка|Линии со свободным концом|Предпросмотр копии/.test(b.textContent))]) b.click();
    })()`);
    await open();
    const before = await switches();
    await flip();
    const saved = await switches();
    expect(saved !== before, 'switches changed').toBe(true);
    await p.escape();
    const name = 'Мой длинный пресет для работы';
    await p.menu('Интерфейс', 'Пресеты', 'Сохранить пресет');
    await p.cdp('Input.insertText', { text: name });
    await p.click(await p.at('.confirm .btn.primary'));
    await sleep(200);
    await open();
    await flip();
    expect(await switches(), 'changed again').toBe(before);
    await p.escape();
    await p.menu('Интерфейс', 'Пресеты', name);
    await p.reload();
    await open();
    expect(await switches(), 'saved settings after reload').toBe(saved);
    await p.escape();
    await p.submenu('Интерфейс', 'Пресеты');
    const check = await p.rect('.preset-menu-item.deletable [aria-checked="true"] > .pi');
    const other = await p.rect('.preset-menu-item:not(.deletable) .task-check > .pi');
    const remove = await p.rect('.preset-delete');
    expect(check.r, 'aligned with built-in check').toBe(other.r);
    expect(remove.r < check.l, 'separate delete target').toBe(true);
    await p.click(await p.at('.preset-delete'));
    expect(!!await p.rect('.confirm'), 'delete asks for confirmation').toBe(true);
  },

  async 'Basic keeps the top bar on the left when the tool rail needs more space'(p) {
    await p.menu('Интерфейс', 'Пресеты', 'Базовый');
    const resize = async (height) => {
      await p.cdp('Emulation.setDeviceMetricsOverride', { width: 1200, height, deviceScaleFactor: 1, mobile: false });
      await sleep(450);
      const top = await p.rect('.topbar'), rail = await p.rect('.tools');
      expect(top.l, 'top bar keeps its left margin').toBe(12);
      expect(rail.t >= top.b + 12, 'rail stays below the bar').toBe(true);
      return p.rail();
    };
    const tall = await resize(1200);
    expect((await resize(520)).more, 'extra tools under more').toBe(true);
    expect((await resize(1200)).n, 'tools return').toBe(tall.n);
  },

  async 'reset restores the advanced docked panels after applying Basic'(p) {
    await p.menu('Интерфейс', 'Пресеты', 'Базовый');
    await sleep(400);
    expect((await p.rect('.topbar')).t, 'floating').toBe(12);
    expect(!!await p.rect('.labs-rail'), 'additional rail hidden').toBe(false);
    await p.menu('Интерфейс', 'Пресеты', 'Компактный');
    await sleep(400);
    expect((await p.rect('.topbar')).t, 'docked again').toBe(0);
    expect(!!await p.rect('.labs-rail'), 'additional rail restored').toBe(true);
  },

  async 'the zoom bar slides to the edge when stuck, not stretching on the way'(p) {
    await p.menu('Интерфейс', 'Пресеты', 'Базовый');
    await sleep(350);
    const heights = [];
    await p.ev(`document.querySelector('.dock-chevron').closest('button').click()`);
    for (let i = 0; i < 8; i++) { heights.push((await p.rect('.bar.zoom')).h); await sleep(30); }
    expect(heights.every((h) => h === 52), `its height on the way: ${heights}`).toBeTruthy();
    expect((await p.rect('.bar.zoom')).b, 'down at the edge').toBe(800);
  },

  async 'a bar beside the rail moves with it when the panels come off the edges'(p) {
    // Stuck to the edges: the rail low on the left, the top bar at the bottom 12px right of it.
    await p.ev(`localStorage.setItem('planx-dock-panels', '1'); localStorage.setItem('planx-tools-top', '400');
      localStorage.setItem('planx-topbar-low', '1'); localStorage.setItem('planx-topbar-x', '56')`);
    await p.reload();
    await p.waitForPanels();
    const rail0 = await p.rect('.tools'), top0 = await p.rect('.topbar');
    expect(top0.l - rail0.r, 'stuck: 12px between them').toBe(12);
    await p.ev(`document.querySelector('.dock-chevron').closest('button').click()`);
    await sleep(500);
    const rail = await p.rect('.tools'), top = await p.rect('.topbar');
    expect(rail.l, 'the rail off the edge').toBe(12);
    expect(top.l - rail.r, 'still 12px between them').toBe(12);
  },

  async 'unsaved moves are gone after a reload'(p) {
    const t0 = (await p.rect('.tools')).t;
    await p.dragEdge('.tools', 'top', 0, 80);
    await p.reload();
    expect((await p.rect('.tools')).t, 'rail back where it was').toBe(t0);
  },

  async 'shrinking and widening a live board keeps the canvas and panels mounted'(p) {
    const zoomCount = () => p.ev("document.querySelectorAll('.bar.zoom > [data-key]').length");
    const fullCount = await zoomCount();
    for (const [width, height] of [[451, 758], [400, 600], [280, 480], [1200, 800], [400, 600], [1200, 800]]) {
      await p.cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
      await p.ev('new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done(true))))');
      const visible = await p.ev(`['canvas.board-canvas', '.topbar', '.tools:not(.labs-rail)', '.labs-rail', '.bar.zoom'].every(s => {
        const r = document.querySelector(s)?.getBoundingClientRect();
        return r && r.width > 0 && r.height > 0 && r.right > 0 && r.left < innerWidth && r.bottom > 0 && r.top < innerHeight;
      })`);
      expect(visible, `board and four panels at ${width} × ${height}`).toBe(true);
      if (width === 280) expect(!!(await p.rect('.zoom .more-wrap')), 'zoom controls overflow').toBe(true);
      if (width === 1200) expect(await zoomCount(), 'all zoom controls return').toBe(fullCount);
    }
  },

  async 'as the window is resized, the zoom bar keeps to its corner at once, without gliding'(p) {
    await p.waitForPanels();
    await p.cdp('Emulation.setDeviceMetricsOverride', { width: 1000, height: 700, deviceScaleFactor: 1, mobile: false });
    await sleep(30);
    const z = await p.rect('.bar.zoom');
    expect(await p.ev(`getComputedStyle(document.querySelector('.bar.zoom')).transitionDuration.split(',').every((d) => parseFloat(d) === 0)`), 'no gliding while resizing').toBe(true);
    expect(z.r, 'right away at the right edge').toBeNear(1000 - 12, 2);
    expect(z.b, 'and at the bottom').toBeNear(700, 2);
    await sleep(400);
    expect(await p.ev(`document.documentElement.dataset.resizing === undefined`), 'glides again after').toBe(true);
    await p.cdp('Emulation.setDeviceMetricsOverride', { width: 1200, height: 800, deviceScaleFactor: 1, mobile: false });
  },

  async 'the emoji popup goes as another rail button is pressed: the last pressed is what\'s open'(p) {
    await p.key('i', 'KeyI', 73);
    await sleep(250);
    expect(!!(await p.rect('.icon-pick')), 'open').toBe(true);
    await p.click(await p.at('.tools button[aria-label="Фигуры"]'));
    await sleep(250);
    expect(!!(await p.rect('.icon-pick:not(.gone)')), 'gone with the shapes pressed').toBe(false);
  },
};
