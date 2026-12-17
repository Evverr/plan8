import { expect, until } from '../lib.mjs';

export const checks = {
  async 'test board action fades then opens an empty board in the same folder in a new tab'(p) {
    const button = '.board-action-demo .demo-create';
    const demo = await p.ev("import('/src/labs/labs.ts').then(m => m.ACTION_DEMO_ID)");
    const shelf = () => p.ev("import('/src/shelf/boards.ts').then(m => m.readShelf())");
    expect(!!await p.rect(button), 'no button on an ordinary board').toBe(false);
    await p.ev(`import('/src/route.ts').then(m => m.navigate('/?board=${demo}'))`);
    await until(() => p.rect(button), 'test button');
    await p.waitForPanels();
    const start = await shelf();
    const folder = start.find(b => b.id === demo).folder;
    expect(!!folder, 'demo has a folder').toBe(true);
    const source = () => p.ev("planx.board.list().map(i => i.id).sort().join()");
    expect(await source(), 'two real shapes').toBe('demo-left,demo-right');
    // A recentered button could pass unnoticed if the board were still at its initial zoom and position.
    await p.ev("planx.editor.cam = { x: 456, y: 352, z: 0.88 }; planx.editor.camChanged()");
    await until(async () => Math.abs((await p.at(button))[0] - 456) < 2, 'button pans with the board');
    const spot = await p.at(button);
    // The checkmark pulses inside the wrapper, which keeps the board's zoom.
    const height = (await p.rect('.board-action-demo')).h;
    const tabs = async () => (await p.cdp('Target.getTargets')).targetInfos.filter(t => t.type === 'page');
    const existing = new Set((await tabs()).map(t => t.targetId));
    const newTabs = async () => (await tabs()).filter(t => !existing.has(t.targetId));
    await p.click(spot);
    await p.ev(`document.querySelector('${button}').click()`);
    await until(() => p.rect(button + '[data-state="success"] [data-glass-draw]'), 'glass checkmark');
    const checkPosition = async () => {
      const [x, y] = await p.at(button);
      expect(x, 'same horizontal position').toBeNear(spot[0], 2);
      expect(y, 'same vertical position').toBeNear(spot[1], 2);
      expect((await p.rect('.board-action-demo')).h, 'same zoom').toBe(height);
      const logo = await p.rect('dialog.boot[open] svg[aria-label="Plan"]');
      expect(!!logo, 'logo appears with the check').toBe(true);
      expect(logo.t > y + height / 2, 'logo clears the raised button').toBe(true);
    };
    await checkPosition();
    if (await p.ev("!!document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches && !!document.querySelector('.demo-create[data-glass-ready]')"))
      expect(!!await p.rect('canvas[data-sweep-band]'), 'wave over the board').toBe(true);
    const opacity = selector => p.ev(`Number(getComputedStyle(document.querySelector('${selector}')).opacity)`);
    expect(await opacity('.board-action-demo'), 'button stays visible').toBe(1);
    await until(async () => (await opacity('.app-content')) === 0, 'board faded under the splash');
    await checkPosition();
    await until(async () => (await opacity('.board-action-demo')) === 0, 'check fades away');
    expect(await opacity('dialog.boot'), 'splash outlasts the button').toBe(1);
    expect((await newTabs()).length, 'no tab before splash ends').toBe(0);
    try {
      await until(async () => (await newTabs()).some(t => t.url.includes('?board=')), 'new board tab');
      const opened = await newTabs();
      expect(opened.length, 'one new tab').toBe(1);
      const current = new URL(opened[0].url).searchParams.get('board');
      expect(!!current && current !== demo, 'new board address').toBe(true);
      const end = await shelf();
      expect(end.length, 'one new entry').toBe(start.length + 1);
      const entry = end.find(b => b.id === current);
      expect(entry?.folder, 'same folder').toBe(folder);
      expect(entry?.items, 'blank board').toBe(0);
    } finally {
      for (const tab of await newTabs()) await p.cdp('Target.closeTarget', { targetId: tab.targetId });
    }
    expect(await p.ev('planx.conn.boardId'), 'source stays open').toBe(demo);
    expect(await source(), 'original kept').toBe('demo-left,demo-right');
    await until(() => p.rect(button + '[data-state="idle"]'), 'button ready for another board');
    expect(await opacity('.app-content'), 'original visible again').toBe(1);
    expect(!!await p.rect('dialog.boot[open]'), 'splash gone').toBe(false);
  },

  async 'test board action offers to open the saved board when popups are blocked'(p) {
    const demo = await p.ev("import('/src/labs/labs.ts').then(m => m.ACTION_DEMO_ID)");
    await p.ev(`import('/src/route.ts').then(m => m.navigate('/?board=${demo}'))`);
    await until(() => p.rect('.demo-create'), 'test button');
    await p.waitForPanels();
    await p.ev('window.attempts = []; window.open = url => { attempts.push(url); return null; }; true');
    await p.click(await p.at('.demo-create'));
    const retry = '.toast.with-btn button';
    await until(() => p.rect(retry), 'manual open action');
    await p.click(await p.at(retry));
    expect(await p.ev('attempts.length'), 'one retry').toBe(2);
    expect(await p.ev('attempts[0] === attempts[1]'), 'same destination').toBe(true);
    expect(await p.ev('planx.conn.boardId'), 'source stays open').toBe(demo);
  },
};
