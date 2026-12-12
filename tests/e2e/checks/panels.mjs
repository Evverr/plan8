// The three main panels: moved and resized by their edges, never over one another, kept or put
// back from the board menu.
import { expect, sleep } from '../lib.mjs';

const cursor = (p, q) => p.ev(`getComputedStyle(document.querySelector('${q}')).cursor`);

const panelsRec = `(() => { window.__f = []; const t0 = performance.now(); const tick = () => { const v = [...document.querySelectorAll('.bar.panel, .tfmt')].filter((el) => !el.classList.contains('gone') && getComputedStyle(el).opacity !== '0' && getComputedStyle(el).visibility !== 'hidden' && !el.closest('[data-dock]')).map((el) => el.classList.contains('tfmt') ? 'T' : 'P').join(''); window.__f.push((v || '-') + (planx.editor.editingId ? 'e' : '') + (planx.editor.moving ? 'm' : '') + '@' + Math.round(performance.now() - t0)); if (performance.now() - t0 < 1500) requestAnimationFrame(tick); }; requestAnimationFrame(tick); })()`;
const panelsSeen = `window.__f.filter((v, i, a) => v.split('@')[0] !== (a[i - 1] ?? '').split('@')[0]).join(' ')`;

export const checks = {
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
    await p.ev(`(async () => {
      (await import('/src/labs/labs.ts')).setLab('customize', true);
      (await import('/src/labs/customize.ts')).setCustomize(true);
    })()`);
    await sleep(1300);
    for (const [panel, edge, expected] of [['.topbar', 'left', 'move'], ['.bar.zoom', 'right', 'ew-resize'], ['.tools', 'top', 'move'], ['.tools', 'bottom', 'ns-resize']]) {
      await p.mouse('mouseMoved', ...(await p.edge(panel, edge)));
      expect(await cursor(p, panel), edge).toBe(expected);
      expect(await p.ev(`document.querySelector('${panel}').dataset.gripEdge`), 'highlighted edge').toBe(edge);
    }
    const before = await p.rect('.tools'), a = await p.edge('.tools', 'bottom');
    await p.drag(a, [a[0], a[1] - 180]);
    await sleep(300);
    expect((await p.rect('.tools')).h < before.h, 'shorter without waiting').toBe(true);
    await p.mouse('mouseMoved', 600, 400);
    expect(await p.ev(`!!document.querySelector('[data-grip-edge]')`), 'highlight cleared').toBe(false);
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
    await sleep(400);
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
