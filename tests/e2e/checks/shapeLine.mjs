import { expect, sleep, until } from '../lib.mjs';

async function openShapes(p) {
  await p.waitForPanels();
  await p.ev('planx.editor.cam = {x:0, y:0, z:1}; planx.editor.camChanged()');
  await p.click(await p.at('.tools [data-key="oval"] button'));
  return p.at('.shape-panel button[aria-label="Линия"]');
}

const selected = p => p.ev('planx.board.get([...planx.editor.selection][0])');
async function points(p) {
  const it = await selected(p);
  const coords = it.pts.map((v,i) => Math.round((i % 2 ? it.y : it.x) + v * it.w / it.iw));
  return coords.join();
}

export const checks = {
  async 'extra shapes dim only the previous shape background while open'(p) {
    await openShapes(p);
    const triangle = '.shape-choices [data-key="triangle"]';
    const more = '.shape-panel [data-more-shapes]';
    const background = selector => p.ev(`getComputedStyle(document.querySelector('${selector}'),'::before').opacity`);
    const icon = () => p.ev(`getComputedStyle(document.querySelector('${triangle} .pi')).backgroundColor`);
    await p.click(await p.at(triangle));
    const ink = await icon();
    expect(await background(triangle),'selected').toBe('1');
    await p.click(await p.at(more));
    expect(await background(triangle),'previous shape').toBe('0.5');
    expect(await icon(),'same blue icon').toBe(ink);
    expect(await background(more),'open picker').toBe('1');
    await p.escape();
    expect(await background(triangle),'restored on close').toBe('1');
    expect(await p.ev('planx.editor.tool'),'selection preserved').toBe('triangle');
  },

  async 'extra shapes open from the arrow below the cross, support Escape, click and drag'(p) {
    await openShapes(p);
    const open = '.shape-panel [data-more-shapes]', popup = '.extra-shapes';
    const hex = popup + ' button[aria-label="Вытянутый шестиугольник"]';
    const arrow = popup + ' button[aria-label="Стрелка-фигура"]';
    const order = await p.ev("[...document.querySelectorAll('.shape-choices [data-key]')].map(n => n.dataset.key).join()");
    expect(order.endsWith('cross,arrow,nib'), 'default order').toBe(true);
    await p.click(await p.at(open));
    expect(await p.ev("document.querySelectorAll('" + hex + "').length"), 'one hexagon').toBe(1);
    const layout = await p.ev(`(() => {
      const pop = document.querySelector('.extra-shapes'), rail = document.querySelector('.shape-panel');
      const groups = [...pop.querySelectorAll('.extra-shape-group')];
      const icons = groups.flatMap(g => [...g.querySelectorAll('.pi')]);
      const boxes = icons.map(i => i.getBoundingClientRect());
      const scroll = pop.querySelector('.extra-shape-scroll');
      return {
        groups: groups.map(g => g.children.length).join(),
        columns: new Set(boxes.map(b => b.left)).size,
        rows: new Set(boxes.map(b => b.top)).size,
        groupsLeftToRight: boxes[0].left < boxes[10].left && boxes[10].left < boxes[20].left && boxes[20].left < boxes[30].left,
        actorAtBottom: boxes[30].top === boxes[0].top && groups[3].firstChild.dataset.shape === 'flowActor',
        pairAtBottom: boxes[0].top === boxes[1].top && boxes[0].left < boxes[1].left &&
          boxes.slice(2,10).every(b => b.top < boxes[0].top),
        choices: new Set([...pop.querySelectorAll('button')].map(b => b.getAttribute('aria-label'))).size,
        icons: new Set(icons.map(i => getComputedStyle(i).maskImage)).size,
        fits: pop.getBoundingClientRect().bottom <= rail.getBoundingClientRect().bottom &&
          scroll.scrollHeight === scroll.clientHeight && scroll.scrollWidth === scroll.clientWidth
      };
    })()`);
    expect(layout.groups, 'groups of ten').toBe('10,10,10,1');
    expect(layout.groupsLeftToRight, 'four groups from left to right').toBe(true);
    expect(layout.actorAtBottom, 'spectator starts a new group at the bottom').toBe(true);
    expect(layout.columns, 'occupied columns').toBe(7);
    expect(layout.rows, 'rows').toBe(5);
    expect(layout.pairAtBottom, 'arrow beside the first hexagon at the bottom').toBe(true);
    expect(layout.choices, 'distinct tools').toBe(31);
    expect(layout.icons, 'distinct icons').toBe(31);
    expect(layout.fits, 'within the rail without scrolling in a tall window').toBe(true);
    await p.escape();
    await until(() => p.ev("!document.querySelector('.extra-shapes')"), 'dismissed');
    await p.click(await p.at(open));
    await p.click(await p.at(arrow));
    expect(await p.ev('planx.editor.tool'), 'arrow remains selectable').toBe('arrow');
    await p.click(await p.at(open));
    await p.click(await p.at(hex));
    expect(await p.ev('planx.editor.tool'), 'hexagon selected').toBe('longHexagon');
    await p.click([600,400]);
    await until(() => p.ev('planx.board.list().length === 1'), 'placed');
    expect(await p.ev("planx.board.list().map(i=>[i.shape,i.w,i.h].join()).join()"), 'default proportions').toBe('longHexagon,210,60');
    await p.click(await p.at('.tools [data-key="oval"] button'));
    await p.click(await p.at(open));
    await p.drag(await p.at('.extra-shapes [data-shape="flowBang"]'), [820,440]);
    expect(await p.ev("planx.board.list().some(i=>i.shape==='flowBang')"), 'drop from third group').toBe(true);
    await p.click(await p.at('.tools [data-key="oval"] button'));
    await p.click(await p.at(open));
    await p.drag(await p.at('.extra-shapes button[aria-label="Зритель"]'), [970,410]);
    expect(await p.ev("planx.board.list().some(i=>i.shape==='flowActor' && i.sc!=='none' && i.w===72 && i.h===130)"), 'drop actor').toBe(true);
    await p.click(await p.at('.tools [data-key="oval"] button'));
    await p.click(await p.at(open));
    await p.click(await p.at('.extra-shapes [data-shape="flowDocuments"]'));
    await p.drag([510,490],[810,610]);
    expect(await p.ev("planx.board.list().filter(i=>i.shape==='flowDocuments').map(i=>[i.w,i.h].join()).join()"), 'stack drawn as one shape').toBe('300,120');
  },

  async 'extra shapes scroll up from the original pair in a short window'(p) {
    await openShapes(p);
    await p.cdp('Emulation.setDeviceMetricsOverride', { width: 900, height: 180, deviceScaleFactor: 1, mobile: false });
    await sleep(250);
    const open = '.shape-panel [data-more-shapes]', last = '.extra-shapes [data-shape="flowBang"]';
    await p.ev(`document.querySelector('${open}').scrollIntoView({ block: 'nearest' })`);
    await sleep(200);
    await p.click(await p.at(open));
    const pop = await p.rect('.extra-shapes'), rail = await p.rect('.shape-panel');
    const scroll = await p.rect('.extra-shape-scroll');
    expect(pop.t >= 8 && pop.b <= rail.b, 'inside the window and above the bottom of the rail').toBe(true);
    expect(scroll.t > pop.t && scroll.b < pop.b, 'inset scrollbar').toBe(true);
    for (const label of ['Стрелка-фигура', 'Вытянутый шестиугольник']) {
      const btn = await p.rect('.extra-shapes button[aria-label="' + label + '"]');
      expect(btn.t >= scroll.t && btn.b <= scroll.b, label + ' initially visible').toBe(true);
    }
    expect((await p.rect(last)).b < scroll.t, 'upper tools initially offscreen').toBe(true);
    await p.cdp('Input.dispatchMouseEvent', { type:'mouseWheel', x:scroll.l+20, y:scroll.t+60, deltaX:0, deltaY:-800 });
    await until(async () => (await p.rect(last)).t >= scroll.t, 'can reach the upper row');
    const overflow = await p.ev(`(() => {
      const el = document.querySelector('.extra-shape-scroll');
      return el.scrollWidth - el.clientWidth;
    })()`);
    expect(overflow, 'no horizontal scrollbar').toBe(0);
  },

  async 'line toolbar follows its button in Shapes, including after scrolling near the bottom'(p) {
    const resize = height => p.cdp('Emulation.setDeviceMetricsOverride', { width: 1200, height, deviceScaleFactor: 1, mobile: false });
    const back = '.draw-panel button[aria-label="Вернуться к фигурам"]';
    await resize(1460);
    await p.waitForPanels();
    await p.ev(`(async () => {
      const { applyPanelOrders, panelOrders } = await import('/src/ui/sortable.ts');
      const orders = panelOrders(), key = 'planx-order-shapes', shapes = orders[key].filter(k => k !== 'nib');
      shapes.splice(3, 0, 'nib');
      applyPanelOrders({ ...orders, [key]: shapes });
    })()`);
    const original = await openShapes(p);
    await p.click(original);
    const first = await p.at(back);
    expect(first[0], 'same column').toBeNear(original[0], 1);
    expect(first[1], 'first line button stays at the same height').toBeNear(original[1], 1);
    await p.click(first);
    await p.ev(`(async () => {
      const { applyPanelOrders, panelOrders } = await import('/src/ui/sortable.ts');
      const orders = panelOrders(), key = 'planx-order-shapes';
      applyPanelOrders({ ...orders, [key]: [...orders[key].filter(k => k !== 'nib'), 'nib'] });
    })()`);
    await resize(610);
    await sleep(280);
    const line = '.shape-panel button[aria-label="Линия"]';
    await p.ev(`document.querySelector('${line}').scrollIntoView({block:"nearest"})`);
    await sleep(200);
    const lower = await p.at(line);
    await p.click(lower);
    const rail = await p.rect('.draw-panel:not(.shape-panel)');
    const main = await p.rect('.tools:not(.labs-rail)');
    expect(rail.b, 'level with the bottom of the main rail').toBeNear(main.b, 1);
    expect((await p.at(back))[1] <= lower[1], 'shift up when needed').toBe(true);
  },

  async 'feedback arrow focuses each card at the tail and exits on Escape or tool change'(p) {
    const choose = async () => {
      await p.click(await openShapes(p));
      const tool = '.draw-panel button[aria-label="Стрелка с отзывом"]';
      await p.click(await p.at(tool));
      expect(await p.ev(`document.querySelector('${tool}').ariaPressed`), 'feedback highlighted').toBe('true');
    };
    const draw = async (from, to, text) => {
      await p.drag(from, to);
      expect(await p.ev("!!planx.editor.editingId && document.activeElement.matches('.text-edit')"), 'typing immediately').toBe(true);
      await p.cdp('Input.insertText', {text});
    };
    await choose();
    await draw([610,230], [830,230], 'Первый');
    await draw([530,510], [290,510], 'Второй');
    await p.escape();
    expect(await p.ev('planx.editor.tool'), 'Escape stops feedback').toBe('select');
    const cards = await p.ev(`planx.board.list().filter(i=>i.objectLayout?.frame.cardTemplate).map(card=>{
      const {text,shape,emoji}=planx.editor.cardParts(card);
      return {text:text.text, x:shape.x, right:shape.x+shape.w, color:shape.color, opacity:shape.fo,
        hidden:!!card.hideCardEmoji && !planx.editor.shown().some(i=>i.id===emoji?.id)};
    })`);
    expect(cards.length, 'two cards').toBe(2);
    expect(cards.find(c=>c.text==='Первый')?.right, 'left of first tail').toBeNear(604,1);
    expect(cards.find(c=>c.text==='Второй')?.x, 'right of second tail').toBeNear(536,1);
    for (const card of cards) {
      expect(card.color, 'white').toBe('#FFFFFF');
      expect(card.opacity, 'fill only').toBe(.7);
      expect(card.hidden, 'no icon').toBe(true);
    }
    expect(await p.ev("planx.board.list().filter(i=>i.shapeLine==='arrow' && i.fo===.9).length"), 'two tapered arrows').toBe(2);
    await choose();
    await draw([620,360], [870,360], 'Ещё');
    await p.click(await p.at('.tools [data-key="sticky"] button'));
    expect(await p.ev("planx.editor.tool==='sticky' && !planx.editor.feedbackArrow && !planx.editor.editingId"), 'switch tools').toBe(true);
  },

  async 'tapered arrow uses two ends and scales with the distance between them'(p) {
    await p.click(await openShapes(p));
    const pen = await p.ev("JSON.stringify(planx.editor.penStyle('pen'))");
    const arrow = '.draw-panel button[aria-label="Клиновидная стрелка"]';
    await p.click(await p.at(arrow));
    expect(await p.ev(`document.querySelector('${arrow}').ariaPressed`), 'arrow highlighted').toBe('true');
    await p.click([300, 410]);
    await p.click([500, 413]);
    const first = await selected(p);
    expect(first.shapeLine, 'arrow variant').toBe('arrow');
    expect(first.color, 'strong palette red').toBe('red');
    expect(first.fo, 'arrow opacity').toBe(.9);
    expect(await p.ev("JSON.stringify(planx.editor.penStyle('pen'))"), 'ordinary pen untouched').toBe(pen);
    expect(await points(p), 'horizontal snap').toBe('300,410,500,410');
    await p.drag([500, 410], [700, 410]);
    const longer = await selected(p);
    expect(longer.h, 'doubling the length doubles the width').toBeNear(first.h * 2, .2);
    await p.drag([300, 410], [698, 610]);
    expect(await points(p), 'start moves around a fixed tip').toBe('700,610,700,410');
    expect((await selected(p)).w, 'same proportions after rotation').toBeNear(first.h, .2);
    await p.drag([700, 510], [650, 510]);
    expect(await points(p), 'middle moves the whole shape without bending').toBe('650,610,650,410');
    await p.click([970, 650]);
    await p.click([665, 455]);
    expect((await selected(p))?.shapeLine, 'select by the filled head').toBe('arrow');
  },

  async 'tapered arrow grip preserves head with Command and locks direction with Shift'(p) {
    await p.click(await openShapes(p));
    await p.click(await p.at('.draw-panel button[aria-label="Клиновидная стрелка"]'));
    await p.click([300, 400]);
    await p.click([500, 400]);
    const before = await selected(p);
    await p.drag([500, 400], [700, 400], { modifiers: 4 });
    expect((await selected(p)).h, 'head kept its size').toBeNear(before.h, .01);
    expect(await points(p), 'only the tip moves').toBe('300,400,700,400');
    await p.drag([700, 400], [775, 464], { modifiers: 12 });
    expect((await selected(p)).h, 'still the same head').toBeNear(before.h, .01);
    expect((await points(p)).split(',')[3], 'horizontal').toBe('400');
    const x = Number((await points(p)).split(',')[2]);
    await p.drag([x, 400], [611, 182], { modifiers: 8 });
    const ends = (await points(p)).split(',').map(Number);
    expect(ends[2] - 300, 'diagonal').toBe(400 - ends[3]);
  },

  async 'line grips fade independently from 55% to 80% without a hand cursor'(p) {
    await p.waitForPanels();
    await p.ev(`(() => {
      const e = planx.editor;
      e.cam = { x:0, y:0, z:1 }; e.camChanged();
      e.board.add(e.newItem('rect', 347, 297, { id:'box', w:300, h:100 }));
      e.setSelection(['box']);
    })()`);
    // Compare the blue edge below each handle, away from the line and the rectangle.
    const edge = x => p.ev(`(() => {
      const c = planx.editor.canvas, k = c.width / c.clientWidth;
      const pixel = c.getContext('2d').getImageData(${x} * k, 406 * k, 1, 1).data;
      return pixel[2] - pixel[0];
    })()`);
    const hover = async (x, y = 400) => {
      await p.mouse('mouseMoved', x, y);
      await sleep(220);
    };
    await hover(800, 530);
    const corner = await edge(650);
    await hover(650);
    const lit = await edge(650);
    expect(lit > corner + 30, 'rectangle hover is visibly stronger').toBe(true);
    // Resting line grips are halfway between the rectangle's 30% and 80%.
    const dim = (corner + lit) / 2;
    for (const shapeLine of [true, 'arrow']) {
      await p.ev(`(() => {
        const e = planx.editor;
        e.board.remove([...e.selection]);
        const nodes = [350,650].map(x => { const p = {x, y:400}; return {p, i:p, o:p}; });
        e.addLine(nodes, { shapeLine: ${JSON.stringify(shapeLine)} });
      })()`);
      for (const x of [350, 650, 500]) {
        await hover(x);
        expect(await edge(350), 'start handle').toBeNear(x === 350 ? lit : dim, 6);
        expect(await edge(650), 'end handle').toBeNear(x === 650 ? lit : dim, 6);
        if (x !== 500 || shapeLine === true)
          expect(await p.ev('getComputedStyle(planx.editor.canvas).cursor'), 'ordinary cursor on the grip').toBe('default');
      }
    }
  },

  async 'diagonal lines and filled arrows leave the empty corners free even when selected'(p) {
    for (const arrow of [false, true]) {
      await p.click(await openShapes(p));
      if (arrow) await p.click(await p.at('.draw-panel button[aria-label="Клиновидная стрелка"]'));
      await p.click([320, 550]);
      await p.click([620, 250]);
      const id = (await selected(p)).id;
      const corner = [370, 335];
      await p.mouse('mouseMoved', 400, 470);
      await until(() => p.ev('!!planx.editor.hotShapeLine'), 'hover on the diagonal');
      await p.mouse('mouseMoved', ...corner);
      await until(() => p.ev('!planx.editor.hotShapeLine'), 'no hover in the empty corner');
      await p.click(corner);
      expect(await p.ev('planx.editor.selection.size'), 'empty click clears selection').toBe(0);
      await p.click([400, 470]);
      expect((await selected(p)).id, 'pick the shaft').toBe(id);
      await p.drag(corner, [415, 370]);
      expect(await p.ev('planx.editor.selection.size'), 'empty marquee misses the diagonal').toBe(0);
      await p.drag([380, 450], [420, 490]);
      expect((await selected(p)).id, 'marquee touching the shaft').toBe(id);
      await p.ev(`(() => {
        const e = planx.editor;
        e.board.add(e.newItem('rect', 355, 320, { id:'behind', z:-1, w:32, h:32 }));
      })()`);
      await p.click(corner);
      expect((await selected(p)).id, 'the underlying object is reachable').toBe('behind');
      await p.ev(`planx.editor.setSelection(['${id}'])`);
      await p.drag([400, 470], [420, 490]);
      expect(await points(p), 'dragging the line moves both ends').toBe('340,570,640,270');
      await p.ev(`planx.editor.setSelection([]); planx.board.remove(['${id}', 'behind'])`);
    }
  },

  async 'snaps slightly on creation and when moving either end, releasing away from the axes'(p) {
    await p.click(await openShapes(p));
    await p.click([350, 330]);
    await p.click([650, 334]);
    expect(await points(p), 'horizontal on second click').toBe('350,330,650,330');
    await p.click([900, 600]);
    await p.click([410, 339]);
    expect((await selected(p))?.shapeLine, 'grab nine pixels off the horizontal stroke').toBe(true);
    await p.drag([650, 330], [354, 560]);
    expect(await points(p), 'vertical relative to the first end').toBe('350,330,350,560');
    await p.click([900, 600]);
    await p.click([359, 511]);
    expect((await selected(p))?.shapeLine, 'grab nine pixels off the vertical stroke').toBe(true);
    await p.drag([350, 330], [553, 363]);
    expect(await points(p), 'diagonal relative to the second end').toBe('550,360,350,560');
    await p.drag([350, 560], [542, 530]);
    expect(await points(p), 'free when eight pixels off').toBe('550,360,542,530');
  },

  async 'changes route and independent tips from the line settings while keeping two endpoints'(p) {
    await p.drag(await openShapes(p), [450, 380]);
    for (const type of ['mousePressed', 'mouseReleased']) {
      await p.cdp('Input.dispatchMouseEvent', { type, x: 420, y: 410, button: 'right', buttons: type === 'mousePressed' ? 2 : 0, clickCount: 1 });
    }
    await sleep(210);
    await p.click(await p.row('Параметры'));
    const row = '.params-pop .line-style-row';
    await until(() => p.rect(row), 'shape line style controls');
    await sleep(240);
    const pick = label => p.at(row + ' button[aria-label="' + label + '"]').then(at => p.click(at));
    expect(await p.ev(`document.querySelector('${row} .on').ariaLabel`), 'starts straight').toBe('Прямая');
    await pick('Шарик');
    expect((await selected(p)).inkHeads, 'only the end has a marker').toBe('end');
    await p.click(await p.at(row + ' .tip-sides button:first-of-type'));
    await pick('Поперечная черта');
    for (const [label, style] of [['Плавная', 'curve'], ['С прямыми углами', 'elbow'], ['Дуга', 'arc'], ['Прямая', undefined]]) {
      await pick(label);
      const it = await selected(p);
      expect(it.inkStyle, label).toBe(style);
      expect(await points(p), 'same two ends').toBe('390,440,510,320');
      expect([it.inkHeads, it.startTip, it.endTip].join(), 'preserves both tips').toBe('both,bar,dot');
    }
    await pick('Убрать оба наконечника');
    expect((await selected(p)).inkHeads, 'clear tips').toBe(undefined);
  },

  async 'two clicks complete a line, both ends move, the middle bends and the old box still drags'(p) {
    await p.click(await openShapes(p));
    await p.click([350, 330]);
    expect(await p.ev('planx.board.list().length'), 'no item after the first click').toBe(0);
    await p.click([650, 330]);
    expect(await p.ev('planx.editor.tool'), 'select after two clicks').toBe('select');
    expect(await points(p), 'both ends').toBe('350,330,650,330');
    await p.mouse('mouseMoved', 500, 330);
    await until(() => p.ev('!!planx.editor.hotShapeLine'), 'bend grip on hover');
    await p.mouse('mouseMoved', 500, 480);
    await until(() => p.ev('!planx.editor.hotShapeLine'), 'bend grip hidden away from the line');
    await p.drag([500, 330], [500, 405]);
    expect((await selected(p)).bends?.[0], 'arc through the handle').toBeNear(.5, .01);
    await p.drag([350, 330], [300, 310]);
    expect(await points(p), 'move the first end only').toBe('300,310,650,330');
    await p.drag([650, 330], [700, 310]);
    expect(await points(p), 'move the other end only').toBe('300,310,700,310');
    expect((await selected(p)).bends[0], 'keep the bend').toBeNear(.5, .01);
    await p.drag([500, 410], [500, 310]);
    expect((await selected(p)).bends, 'back to straight').toBe(undefined);
    await p.ev('planx.editor.undo()');
    expect((await selected(p)).bends?.[0], 'undo just the straightening').toBeNear(.5, .01);
    await p.drag([400, 330], [430, 360]);
    expect(await points(p), 'empty space inside the selection moves the whole arc').toBe('330,340,730,340');
    await p.click([920, 560]);
    await p.click([530, 440]);
    expect((await selected(p)).shapeLine, 'reselect by the arc').toBe(true);
  },

  async 'a vertical line can be drawn in one drag and bent at double zoom'(p) {
    await p.click(await openShapes(p));
    await p.ev('planx.editor.cam = {x:0, y:0, z:2}; planx.editor.camChanged()');
    await p.drag([440, 200], [444, 600]);
    expect(await points(p), 'a single two-point line').toBe('220,100,220,300');
    await p.drag([440, 400], [540, 400]);
    expect(Math.abs((await selected(p)).bends[0]), 'the midpoint bends at this zoom').toBeNear(.5, .01);
    expect(await points(p), 'both endpoints stay in place').toBe('220,100,220,300');
  },

  async 'a line dragged off the shapes panel has the same grips and drawing with the pen remains independent'(p) {
    await p.drag(await openShapes(p), [520, 370]);
    expect(await points(p), 'diagonal from the panel').toBe('460,430,580,310');
    await p.drag([580, 310], [620, 430]);
    expect(await points(p), 'second endpoint straightens it').toBe('460,430,620,430');
    await p.ev("planx.editor.setTool('nib')");
    for (const point of [[300,200],[430,240],[580,180]]) await p.click(point);
    await p.escape();
    await sleep(160);
    expect(await points(p), 'an ordinary pen path can still have three vertices').toBe('300,200,430,240,580,180');
    expect(!!(await selected(p)).shapeLine, 'ordinary pen behaviour').toBe(false);
  },
};
