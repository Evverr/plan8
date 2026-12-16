// "Замена двойным кликом" (src/labs/swap.ts): an emoji, an icon or a shape double-clicked shows its
// neighbours, one picked takes its place; in an instance, as a change of the copy.
import { expect, sleep } from '../lib.mjs';

/** A double click as the browser has it: the second press counted as such (for its dblclick). */
const dbl = async (p, [x, y]) => {
  await p.mouse('mouseMoved', x, y);
  for (let i = 1; i <= 2; i++) {
    await p.cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: i });
    await p.cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: i });
    await sleep(60);
  }
  await sleep(250);
};
const tiles = (p) => p.ev(`document.querySelectorAll('.swap-pop .icon-grid button').length`);
/** Clicks the popup's tile `n` (counted from 0), gives back its label. */
const pickTile = async (p, n) => {
  const at = await p.ev(`(() => { const b = document.querySelectorAll('.swap-pop .icon-grid button')[${n}], r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
  await p.click(at);
};

export const checks = {
  async 'single flag keeps the whole replacement picker visible at the bottom right and on resize'(p) {
    await p.waitForPanels();
    await p.ev(`(() => {
      const e = planx.editor, {x,y} = e.toWorld(innerWidth - 165, innerHeight - 180);
      e.board.add(e.newItem('icon', x, y, {id:'edge', icon:'heart', w:60, h:60}));
      e.setSelection(['edge']);
    })()`);
    await sleep(350);
    await p.click(await p.at('.bar.panel button[aria-label="Заменить"]'));
    await sleep(300);
    const pop = await p.rect('.swap-pop');
    expect(await p.ev(`${pop.b} <= innerHeight - 180 && ${pop.r} <= innerWidth - 8`), 'opens above the icon').toBe(true);
    await p.cdp('Emulation.setDeviceMetricsOverride', {width:320, height:260, deviceScaleFactor:1, mobile:false});
    await sleep(350);
    const small = await p.rect('.swap-pop');
    expect(small.l >= 8 && small.t >= 8 && small.r <= 312 && small.b <= 252, 'within a small window').toBe(true);
    const search = await p.rect('.swap-pop input');
    await p.ev("document.querySelector('.swap-pop .icon-scroll').scrollTop = 1e6");
    const last = await p.rect('.swap-pop .icon-grid:last-child button:last-child');
    expect(last.t >= search.b && last.b <= small.b, 'last replacement is reachable').toBe(true);
    expect((await p.rect('.swap-pop input')).t, 'search stays in place').toBe(search.t);
  },

  async 'recent emoji are shared between the rail and cards, newest first without duplicates'(p) {
    const recent = () => p.ev(`[...document.querySelectorAll('.emoji-recent [data-emoji]')].map(el => el.dataset.emoji).join()`);
    await p.key('i', 'KeyI', 73);
    await sleep(300);
    expect(await recent(), 'initial row').toBe('emoji-0,emoji-27,emoji-23,emoji-24,emoji-43,emoji-4,emoji-66');
    await p.click(await p.at('.icon-pick .emoji-recent [data-emoji="emoji-24"]'));
    await sleep(350);
    await p.ev('planx.editor.addCard({x: 400, y: 320})');
    await sleep(350);
    await p.click(await p.at('.bar.panel button[aria-label="Заменить"]'));
    await sleep(300);
    expect(await recent(), 'heart moved to front').toBe('emoji-24,emoji-0,emoji-27,emoji-23,emoji-43,emoji-4,emoji-66');
    await p.click(await p.at('.swap-pop .emoji-grid > [data-emoji="emoji-1"]'));
    await p.click(await p.at('.swap-pop .emoji-recent [data-emoji="emoji-1"]'));
    expect(await recent(), 'card choice counted once').toBe('emoji-1,emoji-24,emoji-0,emoji-27,emoji-23,emoji-43,emoji-4');
    await p.click(await p.at('.swap-pop [aria-label="Скрыть эмодзи"]'));
    await sleep(350);
    await p.key('i', 'KeyI', 73);
    await sleep(300);
    expect(await recent(), 'hiding does not count as picking').toBe('emoji-1,emoji-24,emoji-0,emoji-27,emoji-23,emoji-43,emoji-4');
  },

  async 'batch flag changes icons in selected instances only'(p) {
    await p.ev(`(() => {
      const e = planx.editor, b = e.board, { x, y } = e.toWorld(300, 300);
      b.transact(() => {
        b.add(e.newItem('frame', x - 900, y, { id: 'source', comp: true, w: 120, h: 120, members: ['i'] }));
        b.add(e.newItem('icon', x - 870, y + 30, { id: 'i', icon: 'kanban', w: 60, h: 60 }));
        ['a', 'b', 'c'].forEach((id, k) => b.add(e.newItem('frame', x + k * 160, y, { id, inst: 'source', w: 120, h: 120, members: [] })));
      });
      e.setSelection(['a', 'b']);
    })()`);
    await sleep(350);
    await p.click(await p.at('.bar.panel button[aria-label="Заменить"]'));
    await sleep(250);
    await pickTile(p, 0);
    await sleep(150);
    const [a, b, c, source] = await p.ev(`['a~i', 'b~i', 'c~i', 'i'].map(id => planx.board.get(id).icon)`);
    expect(a === b && a !== 'kanban', 'both selected copies changed').toBe(true);
    expect([c, source].join(), 'other copy and source unchanged').toBe('kanban,kanban');
  },

  async 'batch flag replaces card emoji together, reveals hidden ones and undoes in one step'(p) {
    await p.ev(`(() => {
      const e = planx.editor;
      e.addCard({x: 300, y: 340});
      const a = e.selectedItems()[0];
      e.addCard({x: 710, y: 340});
      const b = e.selectedItems()[0];
      e.board.update(b.id, {hideCardEmoji: true});
      e.setSelection([a.id, b.id]);
    })()`);
    await sleep(350);
    const state = () => p.ev(`planx.editor.selectedItems().map(i => [planx.editor.cardParts(i).emoji.emoji, !!i.hideCardEmoji, !!i.manualCardEmoji].join()).join('|')`);
    const before = await state();
    await p.click(await p.at('.bar.panel button[aria-label="Заменить"]'));
    await sleep(250);
    await pickTile(p, 1);
    await sleep(150);
    const [a, b] = (await state()).split('|');
    expect(a === b && a.endsWith(',false,true'), 'same visible manual emoji').toBe(true);
    await p.ev('planx.board.undo()');
    await sleep(150);
    expect(await state(), 'both restored').toBe(before);
  },

  async 'a double-clicked emoji shows the others and one picked takes its place, the popup staying'(p) {
    await p.ev(`(() => { const e = planx.editor, { x, y } = e.toWorld(300, 250); planx.board.add(e.newItem('emoji', x, y, { id: 'em', emoji: 'emoji-3', w: 60, h: 60 })); e.setSelection([]); })()`);
    await dbl(p, [330, 280]);
    expect(await tiles(p) > 40, 'all the emoji').toBe(true);
    expect(await p.ev(`document.querySelector('.swap-pop button.on') !== null`), 'the one it is now picked out').toBe(true);
    await pickTile(p, 0);
    const now = await p.ev(`planx.board.get('em').emoji`);
    expect(now !== 'emoji-3', 'another emoji now').toBe(true);
    expect(await p.ev(`planx.board.get('em').x === planx.editor.toWorld(300, 250).x`), 'in the same place').toBe(true);
    expect(await tiles(p) > 0, 'popup still open').toBe(true);
    await p.click([900, 600]);
    expect(await tiles(p), 'a press beside it closes it').toBe(0);
  },

  async 'an icon gets the icon set with its search; a shape only opens for typing'(p) {
    await p.ev(`(() => { const e = planx.editor, { x, y } = e.toWorld(300, 250); planx.board.add(e.newItem('icon', x, y, { id: 'ic', icon: 'heart', w: 60, h: 60 }));
      planx.board.add(e.newItem('ellipse', x + 300, y, { id: 'sh', w: 120, h: 80, text: 'Фигура' })); e.setSelection([]); })()`);
    await dbl(p, [330, 280]);
    expect(await tiles(p) > 100, 'the icon set').toBe(true);
    await p.ev(`(() => { const i = document.querySelector('.swap-pop input'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, 'звезд'); i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await sleep(100);
    expect(await tiles(p) < 10, 'searched').toBe(true);
    await p.key('Escape', 'Escape', 27);
    expect(await tiles(p), 'Esc closes it').toBe(0);
    // A shape: no neighbours, its text opens for typing.
    await dbl(p, [650, 280]);
    expect(await tiles(p), 'no shapes to pick').toBe(0);
    expect(await p.ev('planx.editor.editingId'), 'typing into the shape').toBe('sh');
  },

  async 'in an instance, double-click selects its emoji before a further double-click swaps it there only'(p) {
    const at = await p.ev(`(() => {
      const e = planx.editor, b = planx.board, { x: X, y: Y } = e.toWorld(300, 250);
      b.transact(() => {
        b.add(e.newItem('frame', X - 1500, Y, { id: 'source', comp: true, text: 'Карточка', w: 300, h: 200, members: ['s', 'm'], z: 0 }));
        b.add(e.newItem('sticky', X - 1460, Y + 40, { id: 's', w: 160, h: 160, z: 1 }));
        b.add(e.newItem('emoji', X - 1340, Y + 40, { id: 'm', emoji: 'emoji-3', w: 40, h: 40, z: 2 }));
        b.add(e.newItem('frame', X, Y, { id: 'instance', inst: 'source', w: 300, h: 200, members: [], z: 0 }));
      });
      e.stopEditing(); e.setTool('select'); e.setSelection([]);
      return true;
    })()`);
    expect(at, 'made').toBe(true);
    await sleep(200);
    await dbl(p, [480, 310]);
    expect(await p.ev(`[...planx.editor.selection].join(',')`), 'the emoji in it picked').toBe('instance~m');
    expect(await tiles(p), 'first double click only selects').toBe(0);
    await dbl(p, [480, 310]);
    expect(await tiles(p) > 40, 'its neighbours').toBe(true);
    await pickTile(p, 0);
    const state = await p.ev(`(() => { const b = planx.board; return { copy: b.get('instance~m').emoji, src: b.get('m').emoji, host: b.get('instance~m').host, ovr: b.get('instance~m').ovr }; })()`);
    expect(state.copy !== 'emoji-3', 'swapped in the instance').toBe(true);
    expect(state.src, 'the component keeps its own').toBe('emoji-3');
    expect(state.host, 'still in the instance').toBe('instance');
    expect(state.ovr.includes('emoji'), 'kept as its change').toBe(true);
    // The component changed elsewhere: the copy keeps its own emoji, and follows the rest.
    await p.ev(`planx.board.update('m', { emoji: 'emoji-5', w: 50 })`);
    await sleep(300);
    const after = await p.ev(`(() => { const c = planx.board.get('instance~m'); return { emoji: c.emoji, w: c.w }; })()`);
    expect(after.emoji, 'its own emoji').toBe(state.copy);
    expect(after.w, 'its size follows').toBe(50);
  },

};
