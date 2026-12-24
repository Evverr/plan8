// Panel buttons rearranged by holding and dragging them: along a panel, in its "more" popover, and
// from one to the other, never left hanging mid-air.
import { expect, sleep, until } from '../lib.mjs';

const moreKeys = (p, pop) => p.ev(`[...document.querySelectorAll('${pop} [data-more-key]')].map((e) => { const r = e.getBoundingClientRect(); return [e.dataset.moreKey, Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)]; })`);
const mainKeys = (p, bar) => p.ev(`[...document.querySelector('${bar}').querySelectorAll(':scope > [data-key]')].map((e) => { const r = e.getBoundingClientRect(); return [e.dataset.key, Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)]; })`);
const settled = (p) => p.ev(`({
  moved: [...document.querySelectorAll('[data-key], [data-more-key]')].filter((e) => e.style.transform).length,
  lifted: document.querySelectorAll('.lifted').length, ghost: document.querySelectorAll('.pick-ghost').length,
  sorting: document.querySelectorAll('.sorting').length })`);

/** Holds a button, then drags it along these points and lets go. */
export async function carry(p, from, path) {
  await p.mouse('mouseMoved', ...from);
  await p.mouse('mousePressed', ...from);
  await sleep(300);
  let cur = from;
  for (const to of path) {
    for (let i = 1; i <= 12; i++) {
      await p.mouse('mouseMoved', cur[0] + ((to[0] - cur[0]) * i) / 12, cur[1] + ((to[1] - cur[1]) * i) / 12);
      await sleep(25);
    }
    cur = to;
    await sleep(120);
  }
  await p.mouse('mouseReleased', ...cur);
  await sleep(500);
}

export const checks = {
  async 'variant rail: only the pressed shape or sticker follows the pointer and lands once'(p) {
    await p.waitForPanels();
    const open = async (key) => {
      await p.click(await p.at('.tools [data-key="' + key + '"] button'));
      await until(() => p.rect('.shape-panel'), 'variant rail open');
    };
    const drag = async (selector, tool, x, y) => {
      const from = await p.at(selector);
      const pt = await p.ev(`planx.editor.toWorld(${x}, ${y})`);
      const count = await p.ev('planx.board.list().length');
      await p.mouse('mouseMoved', ...from);
      await p.mouse('mousePressed', ...from);
      await sleep(300);
      await p.mouse('mouseMoved', x, y);
      await until(() => p.rect('.pick-ghost.preview canvas.tp-' + tool), tool + ' preview', 2000);
      expect(await p.ev('!!planx.editor.placementPreview()'), 'previous tool hidden').toBe(false);
      expect((await settled(p)).ghost, 'one preview').toBe(1);
      await p.mouse('mouseReleased', x, y);
      await until(() => p.ev('planx.board.list().length > ' + count), tool + ' dropped', 2000);
      await sleep(200);
      expect(await p.ev('planx.board.list().length'), 'one new item').toBe(count + 1);
      expect((await settled(p)).ghost, 'preview dismissed').toBe(0);
      expect(await p.ev(`(() => {
        const item = planx.board.list().find(i => Math.abs(i.x + i.w / 2 - ${pt.x}) < 1 && Math.abs(i.y + i.h / 2 - ${pt.y}) < 1);
        return item?.pad ? 'pad' : item?.type;
      })()`), 'pressed variant at release').toBe(tool);
    };
    await open('oval');
    await p.click(await p.at('.shape-panel [data-key="star"]'));
    expect(await p.ev('planx.editor.tool'), 'star selected').toBe('star');
    await drag('.shape-panel [data-key="ellipse"]', 'ellipse', 400, 320);
    await open('sticky');
    const pad = '.shape-panel button[aria-label="Стопка стикеров"]';
    const single = '.shape-panel button[aria-label="Стикер"]';
    await p.drag(await p.at(pad), await p.at(single));
    expect(await p.ev('planx.board.list().length'), 'release over rail creates nothing').toBe(1);
    expect(await p.ev('planx.editor.tool'), 'cancel preserves selection').toBe('sticky');
    await drag(pad, 'pad', 735, 350);
    await open('sticky');
    await p.click(await p.at(pad));
    expect(await p.ev('planx.editor.tool'), 'click still selects the pad').toBe('pad');
    await drag('.tools [data-key="sticky"] button', 'pad', 990, 350);
    await open('sticky');
    await p.click(await p.at(pad));
    await drag(single, 'sticky', 520, 590);
  },

  async 'quick rail drops: first movement outside, one movement, and a held button'(p) {
    await p.ev("localStorage.removeItem('planx-labs')");
    await p.reload();
    await p.waitForPanels();
    const drop = async (key, at, hold, steps) => {
      const from = await p.at('.tools [data-key="' + key + '"]');
      const count = await p.ev('planx.board.list().length');
      await p.mouse('mouseMoved', ...from);
      await p.mouse('mousePressed', ...from);
      if (hold) await sleep(hold);
      for (let i = 1; i <= steps; i++) {
        await p.mouse('mouseMoved', from[0] + (at[0] - from[0]) * i / steps, from[1] + (at[1] - from[1]) * i / steps);
      }
      await p.mouse('mouseReleased', ...at);
      await sleep(250);
      expect(await p.ev('planx.board.list().length'), key + ' creates one item').toBe(count + 1);
      expect((await settled(p)).ghost, 'no preview left').toBe(0);
      expect((await settled(p)).sorting, 'drag ended').toBe(0);
      await p.escape();
    };
    await drop('oval', [640, 330], 0, 1);
    await drop('sticky', [450, 490], 0, 4);
    await drop('task', [810, 430], 250, 8);
  },

  async 'rail buttons rearrange along the rail'(p) {
    await p.customize(true);
    await p.waitForPanels();
    const k0 = await mainKeys(p, '.tools');
    const from = k0.find((k) => k[0] === 'sticky'), to = k0.find((k) => k[0] === 'task');
    // Drop inside the upper half, clear of the midpoint where the insertion side changes.
    await carry(p, from.slice(1), [[to[1], to[2] - 6]]);
    const k1 = (await mainKeys(p, '.tools')).map((k) => k[0]);
    const expected = k0.map(k => k[0]).filter(key => key !== 'sticky');
    expected.splice(expected.indexOf('task'), 0, 'sticky');
    expect(k1.join(), 'sticky moved before task').toBe(expected.join());
    expect((await settled(p)).moved, 'nothing left shifted').toBe(0);
    await p.reload();
    expect((await mainKeys(p, '.tools')).map((k) => k[0]).join(), 'kept after reload').toBe(k1.join());
  },

  async 'top bar buttons rearrange along the bar'(p) {
    await p.customize(true);
    await p.waitForPanels();
    const k0 = await mainKeys(p, '.topbar');
    const from = k0.find((k) => k[0] === 'undo'), to = k0.find((k) => k[0] === 'ai');
    await carry(p, from.slice(1), [to.slice(1)]);
    const k1 = (await mainKeys(p, '.topbar')).map((k) => k[0]);
    expect(k1.indexOf('undo') < k0.findIndex((k) => k[0] === 'undo'), 'undo moved left').toBeTruthy();
  },

  async '"Режим настройки меню" off: a button making nothing not taken; one that makes something out at once, not held on the rail'(p) {
    await p.ev(`(async () => (await import('/src/labs/labs.ts')).setLab('customize', true))()`);
    await sleep(100);
    const pen = await p.at('.tools [data-key="hand"]');
    await p.mouse('mouseMoved', pen[0], pen[1]);
    await p.mouse('mousePressed', pen[0], pen[1]);
    for (const dx of [10, 20, 30]) { await p.mouse('mouseMoved', pen[0] + dx, pen[1]); await sleep(30); }
    expect(await p.ev(`!!document.querySelector('.pick-ghost')`), 'the hand: not taken').toBe(false);
    await p.mouse('mouseReleased', pen[0] + 30, pen[1]);
    await sleep(300);
    const st = await p.at('.tools [data-key="sticky"]');
    await p.mouse('mouseMoved', st[0], st[1]);
    await p.mouse('mousePressed', st[0], st[1]);
    for (const dx of [6, 12, 18]) { await p.mouse('mouseMoved', st[0] + dx, st[1]); await sleep(30); }
    expect(await p.ev(`!!document.querySelector('.pick-ghost')`), 'a sticker: out at once').toBe(true);
    await p.mouse('mouseReleased', st[0] + 18, st[1]);
    await sleep(200);
    expect(await p.ev(`planx.board.list().length`), 'let go over the rail: nothing made').toBe(0);
  },

  async 'a rail button dragged onto the board makes its item there'(p) {
    const from = await p.at('.tools [data-key="sticky"]');
    await carry(p, from, [[500, 300], [600, 400]]);
    expect(await p.ev(`planx.board.list().filter((i) => i.type === 'sticky').length`), 'a sticky made').toBe(1);
    expect((await mainKeys(p, '.tools')).some((k) => k[0] === 'sticky'), 'the button back on the rail').toBeTruthy();
    expect((await settled(p)).ghost, 'no preview left').toBe(0);
  },

  async 'a task dragged off the rail onto the board comes opened to its description, its title typed in'(p) {
    await carry(p, await p.at('.tools [data-key="task"]'), [[500, 300], [600, 300]]);
    await sleep(100);
    const t = await p.ev(`(() => { const t = planx.board.list().find((i) => i.type === 'task'); return t && [t.tv, t.w, planx.editor.editingId === t.id].join(); })()`);
    expect(t, 'a task, opened, typed in').toBe('desc,494,true');
  },

  async 'the audio note\'s button dragged off the rail onto the board: its recorder opens where it\'s let go'(p) {
    // (Tall enough for its button on the rail.)
    await p.cdp('Emulation.setDeviceMetricsOverride', { width: 1200, height: 1100, deviceScaleFactor: 1, mobile: false });
    await sleep(300);
    await carry(p, await p.at('.tools [data-key="audio"]'), [[600, 380], [700, 400]]);
    await sleep(300);
    const r = await p.ev(`(() => { const r = document.querySelector('.recorder')?.getBoundingClientRect(); return r && [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)].join(); })()`);
    await p.cdp('Emulation.setDeviceMetricsOverride', { width: 1200, height: 800, deviceScaleFactor: 1, mobile: false });
    expect(r, 'round where it was let go').toBe('700,400');
  },

  async 'holding the shapes button opens its variants, a click picks the tool'(p) {
    const button = '.tools [data-key="oval"] button';
    const shapes = '.shape-panel[aria-label="Фигуры"]';
    // Wait for the actual hit target after startup and rail layout, then hold until the menu opens.
    await until(() => p.ev(`(() => {
      const b = document.querySelector('${button}');
      if (!b) return false;
      const r = b.getBoundingClientRect();
      return b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    })()`), 'shapes button ready', 3000);
    const oval = await p.at(button);
    await p.mouse('mouseMoved', ...oval);
    await p.mouse('mousePressed', ...oval);
    try {
      await until(() => p.rect(shapes), 'shapes open while held', 2000);
    } finally {
      await p.mouse('mouseReleased', ...oval);
    }
    await sleep(200);
    expect(!!(await p.rect(shapes)), 'shapes stay open after release').toBeTruthy();
    await p.click(await p.at('.tools [data-key="text"]'));
    expect(await p.ev(`planx.editor.getUI().tool`), 'a click picks the text tool').toBe('text');
  },

  async 'buttons in the rail\'s "more" column rearrange'(p) {
    await p.open(700, 420);
    await p.customize(true);
    await p.click(await p.at('.tools > button[aria-label="Ещё"]'));
    const k0 = await moreKeys(p, '.tools-more');
    await carry(p, k0[0].slice(1), [k0[2].slice(1)]);
    const k1 = (await moreKeys(p, '.tools-more')).map((k) => k[0]);
    expect(k1.indexOf(k0[0][0]), 'first one moved to third').toBe(2);
    expect((await settled(p)).moved, 'nothing left shifted').toBe(0);
  },

  async 'a button goes from "more" to the rail and back without getting stuck'(p) {
    await p.open(700, 420);
    await p.customize(true);
    await p.click(await p.at('.tools > button[aria-label="Ещё"]'));
    const [first, second] = await moreKeys(p, '.tools-more');
    const from = first.slice(1), other = second.slice(1), rail = await p.at('.tools [data-key="hand"]');
    await carry(p, from, [rail, other, [400, 250], other, rail, [400, 250], rail]);
    const s = await settled(p);
    expect(s.moved + s.lifted + s.ghost + s.sorting, 'nothing hanging').toBe(0);
    expect((await mainKeys(p, '.tools')).some((k) => k[0] === first[0]), 'overflow tool on the rail').toBeTruthy();
  },

  async 'buttons in a bar\'s "more" popover rearrange'(p) {
    await p.customize(true);
    await p.dragEdge('.bar.zoom', 'right', -180, 0);
    await p.click(await p.at('.bar.zoom .more-wrap > button'));
    const k0 = await moreKeys(p, '.more-pop');
    await carry(p, k0[1].slice(1), [k0[3].slice(1)]);
    const k1 = (await moreKeys(p, '.more-pop')).map((k) => k[0]);
    expect(k1.indexOf(k0[1][0]), 'second one moved to fourth').toBe(3);
  },

  async 'a button dragged from a bar\'s "more" lands on the bar'(p) {
    await p.customize(true);
    await p.dragEdge('.bar.zoom', 'right', -180, 0);
    await p.click(await p.at('.bar.zoom .more-wrap > button'));
    const k0 = await moreKeys(p, '.more-pop'), m0 = await mainKeys(p, '.bar.zoom');
    await carry(p, k0[2].slice(1), [m0[1].slice(1)]);
    expect((await mainKeys(p, '.bar.zoom')).some((k) => k[0] === k0[2][0]), 'it is on the bar').toBeTruthy();
  },

  async '"Режим настройки меню": the panels\' buttons stay put among the others till it\'s on in the board menu (dragged onto the board all the same); then they move, held or not'(p) {
    await p.ev(`(async () => (await import('/src/labs/labs.ts')).setLab('customize', true))()`);
    await sleep(100);
    const keys = async () => (await mainKeys(p, '.bar.zoom')).map((k) => k[0]).join();
    const at = async (key) => (await mainKeys(p, '.bar.zoom')).find((k) => k[0] === key).slice(1);
    const before = await keys();
    const map = await at('map'), zin = await at('zoom-in');
    await carry(p, map, [[zin[0] - 30, zin[1]]]);
    expect(await keys(), 'off: as it was').toBe(before);
    // A rail button onto the board all the same, the rail as it was.
    const rail = (await mainKeys(p, '.tools')).map((k) => k[0]).join();
    const n = await p.ev(`planx.board.list().length`), sticky = await p.rect('.tools button[aria-label="Заметки"]');
    const from = [(sticky.l + sticky.r) / 2, (sticky.t + sticky.b) / 2];
    await p.mouse('mouseMoved', ...from);
    await p.mouse('mousePressed', ...from);
    for (let i = 1; i <= 60; i++) { await p.mouse('mouseMoved', from[0] + ((600 - from[0]) * i) / 60, from[1] + ((400 - from[1]) * i) / 60); await sleep(10); }
    await p.mouse('mouseReleased', 600, 400);
    await sleep(200);
    expect(await p.ev(`planx.board.list().length`), 'off: dragged onto the board, a sticky made').toBe(n + 1);
    expect((await mainKeys(p, '.tools')).map((k) => k[0]).join(), 'the rail as it was').toBe(rail);
    await p.menu('Интерфейс', 'Режим настройки меню');
    await sleep(100);
    await p.escape();
    await sleep(200);
    await carry(p, map, [[zin[0] - 30, zin[1]]]);
    expect(await keys() !== before, 'on: held, it moves').toBe(true);
    const now = await keys(), m2 = await at('map'), fit = await at('fit');
    await p.drag(m2, [fit[0] + 20, fit[1]], { steps: 16 });
    await sleep(400);
    expect(await keys() !== now, 'on: taken and moved at once, too').toBe(true);
    await p.ev(`(async () => { (await import('/src/labs/customize.ts')).setCustomize(false); (await import('/src/labs/labs.ts')).setLab('customize', false); })()`);
  },
};
