import { expect, sleep } from '../lib.mjs';

export const checks = {
  async 'T reveals controls during expansion, inside the panel edges'(p) {
    await p.ev(`(async () => {
      (await import('/src/labs/labs.ts')).setLab('panelOver', true);
      const e = planx.editor;
      e.cam = { x: 0, y: 0, z: 1 }; e.camChanged();
      planx.board.add(e.newItem('sticky', 500, 300, { id: 's', text: 'Привет' }));
      e.setSelection(['s']);
    })()`);
    await sleep(450);
    await p.ev(`(() => {
      performance.clearResourceTimings();
      window.expansion = [];
      const watch = () => {
        const shell = document.querySelector('.panel-shell'), panel = document.querySelector('.tfmt');
        if (shell && panel) {
          const r = shell.getBoundingClientRect(), s = getComputedStyle(panel);
          window.expansion.push({ width: r.width, opacity: +s.opacity, clipped: s.clipPath !== 'none', soft: s.maskImage !== 'none' });
        }
        if (shell || !panel) requestAnimationFrame(watch);
      };
      requestAnimationFrame(watch);
    })()`);
    await p.click(await p.at('.panel-over button[aria-label="Текст и шрифт"]'));
    await sleep(400);
    const frames = await p.ev('window.expansion');
    const final = await p.rect('.tfmt');
    expect(await p.ev("performance.getEntriesByType('resource').some(r => r.name.endsWith('/panel-icons/bold.svg'))"), 'bold mask already loaded').toBe(false);
    expect(frames.every((f,i) => !i || f.opacity >= frames[i-1].opacity), 'controls never dim again during the transition').toBe(true);
    const growing = frames.filter(f => f.width < final.w - 2);
    expect(growing.some(f => f.opacity > 0.05 && f.width < final.w * .9), 'buttons visible before expansion ends').toBe(true);
    expect(growing.every(f => !f.opacity || f.clipped), 'no buttons outside the shell').toBe(true);
    expect(growing.every(f => !f.opacity || f.soft), 'soft reveal at the moving edges').toBe(true);
    expect(await p.ev("getComputedStyle(document.querySelector('.tfmt')).maskImage"), 'mask removed after expansion').toBe('none');
    expect(await p.ev("getComputedStyle(document.querySelector('.tfmt')).clipPath"), 'no clipping on open menus').toBe('none');
  },

  async 'calendar is never a line target, including when moving a line end'(p) {
    await p.ev(`(async () => {
      const e = planx.editor, b = planx.board;
      (await import('/src/labs/labs.ts')).setLab('lineEnd', true);
      e.cam = { x: 0, y: 0, z: 1 }; e.camChanged();
      b.add(e.newItem('table', 180, 190, { ...(await import('/src/model/calendar.ts')).newCalendar(), id: 'cal' }));
      for (const [i, x] of [300, 640].entries()) b.add(e.newItem('sticky', x, 300, { id: 's' + i, w: 120, h: 120, z: 10+i }));
      e.setTool('link');
    })()`);
    await p.drag([360, 360], [630, 360]);
    expect(await p.ev('planx.board.linkList()[0]?.to'), 'near the second sticker').toBe('s1');
    const tip = await p.ev(`(async () => {
      const b = planx.board, l = b.linkList()[0];
      const {linkShape} = await import('/src/canvas/geometry.ts');
      const end = linkShape(l, id => b.get(id)).pts.at(-1);
      return [end.x, end.y];
    })()`);
    await p.drag(tip, [530, 540]);
    expect(await p.ev('!!planx.board.get(planx.board.linkList()[0]?.to)?.pt'), 'free end inside the calendar').toBe(true);
    await p.ev("planx.editor.setTool('link')");
    await p.ev("planx.board.add(planx.editor.newItem('sticky', 80, 440, { id:'outside', w:80, h:120 }))");
    await p.drag([120, 500], [220, 500]);
    expect(await p.ev("!!planx.board.get(planx.board.linkList().find(l => l.from==='outside')?.to)?.pt"), 'even an outside line ends freely').toBe(true);
    await p.ev("planx.editor.setTool('link')");
    await p.drag([260, 510], [360, 360]);
    expect(await p.ev("planx.board.linkList().some(l => l.from==='cal'||l.to==='cal')"), 'no calendar anchors').toBe(false);
  },

  async 'kanban uses the viewer language without renaming shared stages'(p) {
    await p.ev(`(async () => {
      const e = planx.editor;
      e.cam = { x: 0, y: 0, z: .7 }; e.camChanged();
      e.addKanban(e.toWorld(590, 350)); e.setSelection([]);
      const f = planx.board.list().find(i=>i.kb);
      window.kid = f.id;
      const k = await import('/src/labs/kanban.ts');
      k.addStage(planx.board, f);
      k.setStage(planx.board, planx.board.get(f.id), 2, { n: 'Настройки' });
      window.paint = [];
      const fill = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText = function(t, ...args) { window.paint.push(t); return fill.call(this, t, ...args); };
      (await import('/src/i18n/english.ts')).setLocale('en'); e.requestRender();
    })()`);
    await sleep(240);
    const words = await p.ev('[...new Set(window.paint)]');
    for (const word of ['Kanban', 'To do', 'In progress', 'Настройки', 'Done', 'New stage', 'Create a task'])
      expect(words.includes(word), word+' in '+words.join(',')).toBe(true);
    await p.ev("window.dispatchEvent(new CustomEvent('planx:stage', {detail:{id:window.kid,i:1}}))");
    await sleep(120);
    expect(await p.ev("document.querySelector('.stage-name').value"), 'stage editor').toBe('In progress');
    await p.click(await p.at('.stage-pop .primary'));
    expect(await p.ev("planx.board.get(window.kid).kb[1].n"), 'keeps stored name').toBe('В работе');
    await p.ev("import('/src/i18n/english.ts').then(m=>{window.paint=[];m.setLocale('ru');planx.editor.requestRender()})");
    await sleep(180);
    expect(await p.ev("['Канбан','В работе','Настройки','Создать задачу'].every(t=>window.paint.includes(t))"), 'Russian labels restored').toBe(true);
  },
};
