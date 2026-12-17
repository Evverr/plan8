import { expect, sleep, until } from '../lib.mjs';

export const checks = {
  async 'grid button straightens a nearly aligned grid and keeps a hole through gap changes'(p) {
    await p.waitForPanels();
    await p.ev(`(() => {
      const e = planx.editor, b = planx.board;
      e.cam = { x: 0, y: 0, z: 1 }; e.camChanged();
      const ids = [];
      b.transact(() => {
        for (let i = 0; i < 10; i++) {
          if (i === 2) continue;
          const id = 's' + i;
          ids.unshift(id);
          b.add(e.newItem('sticky', 200 + i % 5 * 136 + (i % 3 - 1) * 4, 310 + Math.floor(i / 5) * 148 + i % 5 * 3,
            {id, w: 100, h: 100, text: String(i + 1)}));
        }
      });
      e.setSelection(ids);
    })()`);
    await sleep(400);
    const align = '.bar.panel button[aria-label="Выравнивание"]';
    const grid = '.align-pop button[aria-label="Авторасположение по сетке"]';
    await p.click(await p.at(align));
    await p.click(await p.at(grid));
    await until(() => p.ev(`document.querySelector('${grid}')?.getAttribute('aria-pressed') === 'true'`), 'grid stays active');
    const positions = () => p.ev(`(() => {
      const get = i => planx.board.get('s' + i), a = get(0);
      return [get(1).x - a.x, get(3).x - a.x, get(5).y - a.y, get(9).x - get(4).x, get(4).y - a.y, get(7).x - a.x].join();
    })()`);
    expect(await positions(), 'five columns and two rows with the third slot empty').toBe('136,408,148,0,0,272');
    await p.ev("import('/src/labs/tidy.ts').then(m=>m.setGaps(planx.editor,20,28))");
    expect(await positions(), 'the empty cell stays put').toBe('120,360,128,0,0,240');
    await p.click(await p.at(grid));
    await p.click(await p.at(grid));
    expect(await positions(), 'spacing survives reactivation').toBe('120,360,128,0,0,240');
  },
};
