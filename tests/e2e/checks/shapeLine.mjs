import { expect, sleep, until } from '../lib.mjs';

async function openShapes(p) {
  await p.waitForPanels();
  await p.ev('planx.editor.cam = {x:0, y:0, z:1}; planx.editor.camChanged()');
  await p.click(await p.at('.tools [data-key="oval"] button'));
  return p.at('.shape-panel button[aria-label="Линия"]');
}

async function chooseFeedback(p) {
  await p.waitForPanels();
  await p.ev('planx.editor.cam = {x:0,y:0,z:1}; planx.editor.camChanged()');
  const tool = '.labs-rail button[aria-label="Выноска"]';
  await p.click(await p.at(tool));
  expect(await p.ev(`document.querySelector('${tool}').ariaPressed`), 'callout highlighted').toBe('true');
  expect(await p.ev("!!document.querySelector('.draw-panel')"), 'independent of shape panel').toBe(false);
}

async function calloutOnScreen(p) {
  const state = await p.ev(`(() => {
    const e = planx.editor, host = e.board.get(e.editingId)?.host;
    const shape = e.viewItem(e.cardParts(e.board.get(host)).shape.id);
    const {x,y} = e.toScreen(shape), z = e.cam.z, right = x + shape.w*z, bottom = y + shape.h*z;
    const panels = [...document.querySelectorAll('.tools, .bar:not(.panel), .peers, .labs-pill')];
    const blocked = panels.filter(el => {
      const b = el.getBoundingClientRect();
      return !el.classList.contains('gone') && b.width && b.height &&
        x < b.right && right > b.left && y < b.bottom && bottom > b.top;
    }).map(el => el.className);
    return {blocked, z, x, y, width:shape.w*z, edge:Math.min(x,y,innerWidth-right,innerHeight-bottom),
      focused:document.activeElement.matches('.text-edit')};
  })()`);
  expect(state.focused, 'typing stays active').toBe(true);
  expect(state.blocked.join(), 'card clears the panels').toBe('');
  expect(state.edge >= 11, 'whole card inside the window').toBe(true);
  return state;
}

const selected = p => p.ev('planx.board.get([...planx.editor.selection][0])');
async function points(p) {
  const it = await selected(p);
  const coords = it.pts.map((v,i) => Math.round((i % 2 ? it.y : it.x) + v * it.w / it.iw));
  return coords.join();
}

export const checks = {
  async 'callout viewport clears the left rail even when the card fits the window'(p) {
    await chooseFeedback(p);
    await p.drag([370,380],[610,380]);
    const card = await calloutOnScreen(p);
    expect(card.z, 'keep zoom').toBe(1);
    expect(card.x, 'move only past the rail').toBeNear((await p.rect('.tools:not(.labs-rail)')).r+12,1);
    expect(card.y, 'keep vertical position').toBeNear(380-195/2,1);
    await p.cdp('Input.insertText', {text:'На полях'});
    await p.escape();
    expect(await p.ev("planx.board.list().some(i=>i.text==='На полях')"), 'saved text').toBe(true);
  },

  async 'callout viewport clears the top bar and window in fixed-size mode'(p) {
    await chooseFeedback(p);
    await p.ev("import('/src/labs/labs.ts').then(m => m.setLab('fixedFeedback', true))");
    await p.ev('planx.editor.cam={x:-100,y:-80,z:2};planx.editor.camChanged()');
    await p.drag([150,150],[150,390]);
    const card = await calloutOnScreen(p);
    expect(card.width, 'constant screen width').toBeNear(364,1);
    expect(card.z, 'keep zoom').toBe(2);
  },

  async 'callout viewport zooms out only for an oversized card'(p) {
    await chooseFeedback(p);
    await p.ev('planx.editor.cam={x:100,y:20,z:4};planx.editor.camChanged()');
    await p.drag([690,380],[1010,380]);
    await sleep(100);
    const card = await calloutOnScreen(p);
    expect(card.z < 4 && card.z > 2, 'fit without resetting zoom').toBe(true);
  },

  async 'callout viewport avoids the right rail and bottom controls with zoom locked'(p) {
    await chooseFeedback(p);
    await p.ev('planx.editor.setZoomLocked(true)');
    await p.drag([1010,665],[810,460]);
    const card = await calloutOnScreen(p);
    expect(card.z, 'keep locked zoom').toBe(1);
    expect(card.width, 'pan without scaling').toBe(364);
  },

  async 'callout viewport stays put when the card is clear'(p) {
    await chooseFeedback(p);
    await p.drag([600,360],[900,360]);
    await calloutOnScreen(p);
    expect(await p.ev('JSON.stringify(planx.editor.cam)'), 'unchanged view')
      .toBe(JSON.stringify({x:0,y:0,z:1}));
  },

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

  async 'callout drawing the next arrow discards the previous blank pair immediately'(p) {
    await chooseFeedback(p);
    const ids = () => p.ev("planx.board.list().map(i=>i.id).sort().join()");
    await p.drag([610,200], [840,200]);
    await p.cdp('Input.insertText', {text:'Сохранить'});
    const first = await ids();
    await p.drag([610,410], [840,410]);
    expect(await p.ev('planx.editor.feedbackView().cards.size'), 'second card is open').toBe(2);
    await p.mouse('mouseMoved',610,625);
    await p.mouse('mousePressed',610,625);
    await p.mouse('mouseMoved',710,625);
    expect(await ids(), 'only the first pair remains while drawing the third').toBe(first);
    await p.mouse('mouseReleased',710,625);
    await until(() => p.ev("document.activeElement.matches('.text-edit')"), 'next card focused');
    await p.cdp('Input.insertText', {text:'   '});
    await p.click([960,400]);
    expect(await ids(), 'a first click also discards a whitespace-only pair').toBe(first);
    await p.click([1060,400]);
    await until(() => p.ev("document.activeElement.matches('.text-edit')"), 'click-created card focused');
    await p.cdp('Input.insertText', {text:'Новая'});
    await p.escape();
    expect(await p.ev("planx.board.list().filter(i=>i.type==='text').map(i=>i.text).sort().join()"), 'both filled cards survive').toBe('Новая,Сохранить');
  },

  async 'callout Escape discards only the new empty pair'(p) {
    await chooseFeedback(p);
    const solid = () => p.ev(`document.querySelector('.labs-rail button[aria-label="Выноска"]').classList.contains('solid-on')`);
    expect(await solid(), 'solid active callout button').toBe(true);
    const ids = () => p.ev("planx.board.list().map(i=>i.id).sort().join()");
    const empty = await ids();
    await p.drag([610,230], [830,230]);
    expect(await p.ev("!!planx.editor.editingId"), 'new text field active').toBe(true);
    await p.escape();
    expect(await ids(), 'no arrow, card or child left behind').toBe(empty);
    expect(await solid(), 'idle callout button').toBe(false);
    expect(await p.ev("planx.editor.tool==='select' && !planx.editor.editingId && !planx.editor.selection.size"), 'tool and selection cleared').toBe(true);
    await chooseFeedback(p);
    await p.drag([610,230], [830,230]);
    await p.cdp('Input.insertText', {text:'Оставить'});
    const first = await ids();
    await p.drag([610,530], [830,530]);
    await p.cdp('Input.insertText', {text:'   '});
    await p.escape();
    expect(await ids(), 'only the last blank callout is cancelled').toBe(first);
    expect(await p.ev("planx.board.list().some(i=>i.text==='Оставить')"), 'previous text kept').toBe(true);
    await chooseFeedback(p);
    for (let i=0; i<2; i++) {
      await p.mouse('mousePressed',570,230);
      await p.mouse('mouseReleased',570,230);
    }
    await until(() => p.ev("document.activeElement.matches('.text-edit')"), 'existing callout reopened');
    await p.key('Backspace','Backspace',8);
    await p.escape();
    expect(await ids(), 'clearing an existing callout does not cancel it').toBe(first);
  },

  async 'callout focuses each card at the tail and exits on Escape or tool change'(p) {
    const draw = async (from, to, text) => {
      await p.drag(from, to);
      expect(await p.ev("!!planx.editor.editingId && document.activeElement.matches('.text-edit')"), 'typing immediately').toBe(true);
      await p.cdp('Input.insertText', {text});
    };
    await chooseFeedback(p);
    expect(await p.ev("planx.editor.penStyle('pen').op"), 'callout preview opacity').toBe(.85);
    await draw([610,230], [830,230], 'Первый');
    await draw([530,510], [290,510], 'Второй');
    await p.escape();
    expect(await p.ev('planx.editor.tool'), 'Escape stops feedback').toBe('select');
    const cards = await p.ev(`planx.board.list().filter(i=>i.objectLayout?.frame.cardTemplate).map(card=>{
      const {text,shape,emoji}=planx.editor.cardParts(card);
      return {text:text.text, x:shape.x, right:shape.x+shape.w, color:shape.color, opacity:shape.fo, height:shape.h, stroke:shape.sc, strokeOpacity:shape.so,
        padding:[text.x-shape.x,shape.x+shape.w-text.x-text.w,text.y-shape.y].map(Math.round).join(),
        above:card.z>planx.board.list().find(l=>l.feedbackCard===card.id)?.z,
        noEmoji:!emoji && !card.objectLayout.parts.some(i=>i.type==='emoji')};
    })`);
    expect(cards.length, 'two cards').toBe(2);
    expect(cards.find(c=>c.text==='Первый')?.right, 'first tail under card').toBeNear(622,1);
    expect(cards.find(c=>c.text==='Второй')?.x, 'second tail under card').toBeNear(518,1);
    for (const card of cards) {
      expect(card.color, 'white').toBe('#FFFFFF');
      expect(card.opacity, 'fill only').toBe(.7);
      expect(card.padding, 'compact left, right and top insets').toBe('16,16,13');
      expect(card.height, 'fit on next review or Escape').toBeNear(51,1);
      expect(card.stroke, 'red outline').toBe('#E9393F');
      expect(card.strokeOpacity, 'outline opacity').toBe(.4);
      expect(card.above, 'card above arrow').toBe(true);
      expect(card.noEmoji, 'no icon or slot').toBe(true);
    }
    expect(await p.ev("planx.board.list().filter(i=>i.feedbackCard && i.fo===.85).length"), 'two callouts at 85%').toBe(2);
    await chooseFeedback(p);
    await draw([620,360], [870,360], 'Ещё');
    await p.click(await p.at('.tools [data-key="sticky"] button'));
    expect(await p.ev("planx.editor.tool==='sticky' && !planx.editor.feedbackArrow && !planx.editor.editingId"), 'switch tools').toBe(true);
  },

  async 'callout reopens on double click and fits the local draft at 200%'(p) {
    await chooseFeedback(p);
    await p.ev("import('/src/labs/labs.ts').then(m => m.setLab('fixedFeedback', true))");
    await p.drag([610,320], [840,320]);
    await p.cdp('Input.insertText', {text:'Тут'});
    await p.drag([640,530], [840,530]);
    await p.cdp('Input.insertText', {text:'Другая'});
    await p.ev("planx.editor.cam={x:-840,y:-320,z:2};planx.editor.camChanged()");
    const state = () => p.ev(`(() => {
      const e = planx.editor, lines = e.shown().filter(i => i.feedbackCard);
      const line = lines.find(i => e.toScreen(i).y < 400);
      const parts = e.cardParts(e.board.get(line.feedbackCard)), face = e.viewItem(parts.shape.id);
      const input = document.querySelector('.text-edit')?.getBoundingClientRect();
      return {count:lines.length, text:parts.text.text, active:e.editingId===parts.text.id,
        right:e.toScreen(face).x+face.w*2, w:face.w*2, h:face.h*2, input:input?.width,
        cursor:getComputedStyle(e.canvas).cursor, version:e.board.getVersion()};
    })()`);
    await p.mouse('mouseMoved',560,320);
    expect((await state()).cursor, 'arrow cursor on card').toBe('default');
    for (let i=0; i<2; i++) {
      await p.mouse('mousePressed',560,320);
      await p.mouse('mouseReleased',560,320);
    }
    await sleep(120);
    const initial = await state();
    expect(initial.active, 'first card reopened').toBe(true);
    expect(initial.count, 'no new arrow').toBe(2);
    await p.cdp('Input.insertText', {text:'Нужно увеличить отступ'});
    await sleep(100);
    const wider = await state();
    expect(wider.w > initial.w+90, 'card grows horizontally').toBe(true);
    expect(wider.input-initial.input, 'input grows with card').toBeNear(wider.w-initial.w,1);
    expect(wider.right, 'right edge stays attached').toBeNear(initial.right,1);
    await p.cdp('Input.insertText', {text:'\\nИ проверить вторую строку'});
    await sleep(100);
    const taller = await state();
    expect(taller.h > wider.h+15, 'new line expands height').toBe(true);
    expect(taller.version, 'no board changes while typing').toBe(initial.version);
    await p.mouse('mouseMoved',850,135);
    expect((await state()).cursor, 'drawing resumes outside').toBe('crosshair');
    await p.drag([850,135], [1030,135]);
    const saved = await state();
    expect(saved.count, 'new arrow off the card').toBe(3);
    expect(saved.text, 'saved text').toBe('Нужно увеличить отступ\\nИ проверить вторую строку');
    expect(saved.h, 'height matches draft').toBeNear(taller.h,1);
    expect(saved.w, 'width matches draft').toBeNear(taller.w,1);
  },

  async 'callout empty card edits text at small zoom even in the old emoji slot'(p) {
    await chooseFeedback(p);
    await p.drag([610,320], [840,320]);
    await p.drag([725,320], [765,350]);
    await p.click(await p.at('.labs-rail button[aria-label="Выноска"]'));
    const state = () => p.ev(`(() => {
      const e = planx.editor, line = e.board.list().find(i=>i.feedbackCard);
      const card = e.board.get(line.feedbackCard), {shape,text,emoji} = e.cardParts(card);
      const target = emoji || shape;
      return { ...e.toScreen({x:target.x+target.w/2,y:target.y+target.h/2}),w:shape.w,h:shape.h,
        card:card.id, hasEmoji:!!emoji, editing:e.editingId===text.id, text:text.text,
        visibleEmoji:e.shown().some(i=>i.host===card.id && i.type==='emoji') };
    })()`);
    await p.ev('planx.editor.cam={x:350,y:200,z:.35};planx.editor.camChanged()');
    const empty = await state();
    expect(empty.w < 80 && empty.h < 60, 'moved empty card stays compact').toBe(true);
    const edit = async ({x,y}) => {
      await p.mouse('mouseMoved', x, y);
      for (let i=0; i<2; i++) {
        await p.mouse('mousePressed', x, y);
        await p.mouse('mouseReleased', x, y);
      }
      await sleep(200);
      expect(await p.rect('.swap-pop'), 'no emoji picker').toBe(null);
      expect((await state()).editing, 'text editing starts').toBe(true);
    };
    await edit(empty);
    expect(empty.hasEmoji, 'new callout has no emoji child').toBe(false);
    await p.escape();
    // A saved callout from before the slot was removed.
    await p.ev(`(async () => {
      const e = planx.editor, card = e.board.get('${empty.card}');
      const layout = structuredClone(card.objectLayout);
      const {cardLayout} = await import('/src/model/card.ts');
      const emoji = cardLayout().parts.find(i=>i.type==='emoji');
      layout.parts.push({...emoji,x:346,y:30});
      layout.frame.members.push(emoji.id);
      e.board.update(card.id,{objectLayout:layout,hideCardEmoji:true});
      e.syncNow();
      e.setSelection([]);
    })()`);
    const old = await state();
    expect(old.hasEmoji, 'legacy child retained in data').toBe(true);
    await p.ev(`planx.board.update('${empty.card}',{hideCardEmoji:false})`);
    expect((await state()).visibleEmoji, 'legacy emoji stays off the canvas').toBe(false);
    await p.click([old.x,old.y]);
    await until(() => p.rect('.bar.panel:not(.gone)'), 'legacy callout selected');
    expect(await p.rect('.bar.panel button[aria-label="Заменить"]'), 'no emoji replacement button').toBe(null);
    expect(await p.ev("import('/src/labs/ContextMenu.tsx').then(m=>m.paramItems(planx.editor).some(i=>i.type==='emoji'))"), 'no emoji settings').toBe(false);
    await p.ev("planx.editor.setSelection([])");
    await sleep(400);
    await edit(old);
    await p.cdp('Input.insertText',{text:'Правка'});
    await p.escape();
    expect((await state()).text, 'typed text saved').toBe('Правка');
  },

  async 'callout card selection has no active connector tabs or resize grips'(p) {
    await chooseFeedback(p);
    await p.drag([610,320], [840,320]);
    await p.cdp('Input.insertText', {text:'Выноска'});
    await p.escape();
    await p.click([570,320]);
    const card = await selected(p);
    const {x,y,w,h} = await p.ev(`planx.editor.cardParts(planx.board.get('${card.id}')).shape`);
    for (const [cx,cy] of [[x+w/2,y-3], [x-3,y+h/2], [x+w/2,y+h+3], [x+w+3,y+h/2], [x+w+3,y+h+3]]) {
      await p.mouse('mouseMoved', cx, cy);
      expect(await p.ev(`(() => {
        const e = planx.editor;
        return !!(e.hotTab || e.hotDot || e.hotHandle || e.canvas.style.cursor.endsWith('resize'));
      })()`), 'no hover control at ' + [cx,cy]).toBe(false);
    }
    for (const [cx,cy] of [[x+w/2,y-3], [x+w+3,y+h+3]]) {
      await p.ev(`planx.editor.setSelection(['${card.id}'])`);
      await p.mouse('mousePressed', cx, cy);
      const gesture = await p.ev('planx.editor.gesture?.type');
      await p.mouse('mouseReleased', cx, cy);
      expect(['tab','link','resize'].includes(gesture), 'no action at ' + [cx,cy]).toBe(false);
    }
  },

  async 'callout selection follows a click or drag to a neighbouring card'(p) {
    for (const [y, text] of [[420, 'Нижняя'], [344, 'Верхняя']]) {
      await chooseFeedback(p);
      await p.drag([610,y], [840,y]);
      await p.cdp('Input.insertText', {text});
      await p.escape();
    }
    expect(await p.ev('planx.editor.feedbackView().cards.size'), 'two neighbours').toBe(2);
    await p.ev(`import('/src/labs/labs.ts').then(m => m.setLab('panelOver', true))`);
    const panel = '.bar.panel:not(.gone)';
    const position = () => p.ev(`(() => {
      const e = planx.editor, c = e.cardParts(e.board.get([...e.selection][0]));
      return c && {text:c.text.text, x:c.shape.x, y:c.shape.y};
    })()`);
    await p.click([570,420]);
    await until(() => p.rect(panel), 'first card panel');
    expect((await position())?.text, 'lower card selected').toBe('Нижняя');
    expect((await p.rect(panel)).t > 650, 'panel at bottom').toBe(true);
    await p.click([570,344]);
    expect((await position())?.text, 'one click selects the upper card').toBe('Верхняя');
    await p.click([570,420]);
    expect((await position())?.text, 'one click returns to the lower card').toBe('Нижняя');
    await p.mouse('mousePressed',570,344);
    await p.mouse('mouseMoved',510,304);
    await sleep(150);
    expect((await position())?.text, 'upper card takes the drag').toBe('Верхняя');
    expect(await p.rect(panel), 'no panel during drag').toBe(null);
    await p.mouse('mouseReleased',510,304);
    await sleep(450);
    expect((await position())?.y, 'only the upper card moves').toBeNear(279,1);
    expect((await position())?.text, 'upper card stays selected after drop').toBe('Верхняя');
    expect(await p.ev('planx.editor.nudged'), 'full selection frame after switch').toBe(false);
    await until(() => p.rect(panel), 'panel follows the selection after drop');
    expect((await p.rect(panel)).t > 650, 'still below').toBe(true);
    await sleep(400);
    for (let i = 0; i < 2; i++) {
      await p.mouse('mousePressed',510,304);
      await p.mouse('mouseReleased',510,304);
    }
    await until(() => p.ev("document.activeElement.matches('.text-edit')"), 'double click edits the moved card', 2000);
    await p.drag([570,420], [615,460]);
    expect((await position())?.text, 'drag from another active editor').toBe('Нижняя');
    expect(await p.rect(panel), 'editor closed without opening a panel').toBe(null);
    await p.click([350,220]);
    await p.drag([510,304], [540,315]);
    await sleep(350);
    expect(await p.rect(panel), 'drag without prior selection keeps panel closed').toBe(null);
  },

  async 'callout shaft drag keeps the panel closed until the next click'(p) {
    await chooseFeedback(p);
    await p.drag([610,320], [840,320]);
    await p.cdp('Input.insertText', {text:'Отзыв'});
    await p.escape();
    await p.ev(`import('/src/labs/labs.ts').then(m => m.setLab('panelOver', true))`);
    const panel = '.bar.panel:not(.gone)';
    for (const y of [320, 370]) {
      await p.mouse('mousePressed', 720, y);
      await p.mouse('mouseMoved', 720, y + 50);
      await sleep(200);
      expect(await p.rect(panel), 'no panel while moving the pair').toBe(null);
      await p.mouse('mouseReleased', 720, y + 50);
      await sleep(400);
      expect(await p.rect(panel), 'no panel after moving the pair').toBe(null);
      const arrow = await p.ev('planx.board.list().find(i => i.feedbackCard)');
      expect((await selected(p))?.id, 'only a previously selected shaft stays selected').toBe(y === 320 ? undefined : arrow.id);
      expect(arrow.y + arrow.pts[3] * arrow.w / arrow.iw, 'tip follows').toBeNear(y + 50, 1);
      expect(await p.ev('planx.editor.cardParts(planx.board.get("' + arrow.feedbackCard + '")).shape.y'), 'card follows').toBeNear(y + 25, 1);
      await p.click([720,y + 50]);
      await until(() => p.rect(panel), 'click restores shaft panel');
    }
  },

  async 'callout shaft drag commits the draft and moves the fitted card'(p) {
    await chooseFeedback(p);
    await p.drag([610,320], [840,320]);
    await p.cdp('Input.insertText', {text:'Здесь'});
    await p.click([725,320]);
    expect(await p.ev('!!planx.editor.editingId'), 'click without dragging keeps draft').toBe(true);
    await p.drag([725,320], [765,350]);
    const state = await p.ev(`(() => {
      const e = planx.editor, line = e.board.list().find(i => i.feedbackCard);
      const {shape, text} = e.cardParts(e.board.get(line.feedbackCard));
      return {typing:!!e.editingId, text:text.text, right:shape.x+shape.w, cy:shape.y+shape.h/2,
        w:shape.w, h:shape.h, tip:line.x+line.pts[2]*line.w/line.iw};
    })()`);
    expect(state.typing, 'shaft finishes editing').toBe(false);
    expect(state.text, 'draft saved').toBe('Здесь');
    expect(state.w < 150, 'fits width').toBe(true);
    expect(state.h, 'fits height').toBeNear(51,1);
    expect(state.tip, 'tip follows shaft').toBeNear(880);
    expect(state.right, 'tail stays under right edge').toBeNear(662,1);
    expect(state.cy, 'card follows vertically').toBeNear(350,1);
  },

  async 'callout card keeps editing but tip drag fits the text before moving'(p) {
    await chooseFeedback(p);
    await p.drag([610,370], [840,280]);
    await p.cdp('Input.insertText', {text:'Отзыв'});
    const state = () => p.ev(`(() => {
      const e = planx.editor, line = e.shown().find(i => i.feedbackCard);
      const card = e.viewItem(line.feedbackCard), parts = e.cardParts(card), face = e.viewItem(parts.shape.id);
      const tip = e.toScreen({x:line.x + line.pts[2]*line.w/line.iw, y:line.y + line.pts[3]*line.w/line.iw});
      const tail = e.toScreen({x:line.x + line.pts[0]*line.w/line.iw, y:line.y + line.pts[1]*line.w/line.iw});
      return {...e.toScreen(face), tip, tail, w:face.w*e.cam.z, h:face.h*e.cam.z, text:parts.text.text,
        typing:document.activeElement.matches('.text-edit'), version:planx.board.getVersion()};
    })()`);
    const before = await state();
    await p.drag([340,335], [400,370]);
    const moved = await state();
    expect(moved.x - before.x, 'drag by text').toBeNear(60);
    expect(moved.y - before.y, 'drag by text').toBeNear(35);
    expect(moved.typing, 'still editing').toBe(true);
    expect(moved.tip.x, 'fixed x').toBeNear(840);
    expect(moved.tip.y, 'fixed y').toBeNear(280);
    await p.mouse('mouseMoved',840,280);
    expect(await p.ev('!!planx.editor.hotFeedback'), 'tip handle on hover').toBe(true);
    await p.drag([840,280], [495,160]);
    const aimed = await state();
    expect(aimed.typing, 'tip finishes editing').toBe(false);
    expect(aimed.text, 'committed before Escape').toBe('Отзыв');
    expect(aimed.w < 150, 'tip drag fits width').toBe(true);
    expect(aimed.h, 'tip drag fits height').toBeNear(51,1);
    expect(aimed.x + aimed.w, 'card keeps right edge').toBeNear(moved.x + moved.w);
    expect(aimed.y + aimed.h/2, 'card stays centred on the original side port').toBeNear(moved.y + moved.h/2);
    expect(aimed.tip.x, 'new x').toBeNear(495);
    expect(aimed.tip.y, 'new y').toBeNear(160);
    await p.escape();
    const saved = await state();
    expect(saved.text, 'kept draft').toBe('Отзыв');
    expect(saved.h, 'one line without extra row').toBeNear(51,1);
    await p.ev('planx.editor.cam={x:-495,y:-160,z:2};planx.editor.camChanged()');
    expect((await state()).w, 'card scales with the canvas by default').toBeNear(saved.w * 2);
    await p.ev("import('/src/labs/labs.ts').then(m => m.setLab('fixedFeedback', true))");
    for (const z of [.5,2]) {
      await p.ev(`planx.editor.cam={x:495*(1-${z}),y:160*(1-${z}),z:${z}};planx.editor.camChanged()`);
      const zoomed = await state();
      expect(zoomed.x, 'constant distance from tip').toBeNear(saved.x);
      expect(zoomed.y, 'constant distance from tip').toBeNear(saved.y);
      expect(zoomed.w, 'constant width').toBeNear(saved.w);
      expect(zoomed.version, 'no writes on zoom').toBe(saved.version);
    }
    expect(saved.w < 150, 'short callout shrinks to the text').toBe(true);
    const cx = saved.x + saved.w/2, cy = saved.y + saved.h/2;
    await p.drag([cx,cy], [cx+60,cy+40]);
    const shifted = await state();
    expect(shifted.x, 'drag at 200%').toBeNear(saved.x + 60);
    expect(shifted.tip.x, 'tip still pinned').toBeNear(495);
    await p.drag([495,160], [760,180]);
    const redirected = await state();
    expect(redirected.x, 'moving the tip at 200%').toBeNear(shifted.x);
    expect(redirected.y, 'moving the tip at 200%').toBeNear(shifted.y);
    expect(redirected.tip.x, 'new tip at 200%').toBeNear(760);
    await p.click(await p.at('.labs-rail button[aria-label="Выноска"]'));
    const mx = (redirected.tail.x + redirected.tip.x)/2, my = (redirected.tail.y + redirected.tip.y)/2;
    await p.drag([mx,my], [mx+50,my+40]);
    const pair = await state();
    expect(pair.tip.x, 'shaft moves the tip at 200%').toBeNear(810);
    expect(pair.x, 'shaft moves the card at 200%').toBeNear(redirected.x + 50);
    expect(pair.y, 'shaft moves the card vertically').toBeNear(redirected.y + 40);
    await p.escape();
    await p.ev("import('/src/labs/labs.ts').then(m => m.setLab('fixedFeedback', false))");
    expect((await state()).w, 'normal zoom when disabled').toBeNear(saved.w * 2);
  },

  async 'callout colour follows the palette and undoes with the card outline'(p) {
    await chooseFeedback(p);
    expect(await p.ev("planx.editor.penStyle('pen').color"), 'red preview').toBe('#E9393F');
    await p.drag([610,320], [840,320]);
    await p.cdp('Input.insertText', {text:'Отзыв'});
    await p.escape();
    const colours = () => p.ev(`(() => {
      const line = planx.board.list().find(i => i.feedbackCard);
      const {shape} = planx.editor.cardParts(planx.board.get(line.feedbackCard));
      return [line.color, shape.sc, line.fo, shape.so, shape.color, shape.fo].join();
    })()`);
    const initial = '#E9393F,#E9393F,0.85,0.4,#FFFFFF,0.7';
    expect(await colours(), 'new feedback').toBe(initial);
    await p.click([720,320]);
    await p.click(await p.at('.bar.panel [aria-label="Цвет"]'));
    const row = '.palette-pop .ink-palette-row:last-child';
    expect(await p.ev(`document.querySelector('${row} .sw.on')?.ariaLabel`), 'selected red').toBe('Цвет рисунка #E9393F');
    expect(await p.rect(row+' [aria-label="Цвет рисунка gray"]'), 'replaces grey').toBe(null);
    await p.click(await p.at(row+' [aria-label="Цвет рисунка blue"]'));
    expect(await colours(), 'blue on both').toBe('blue,#55ACFB,0.85,0.4,#FFFFFF,0.7');
    await p.ev('planx.editor.undo()');
    expect(await colours(), 'one undo').toBe(initial);
    await p.ev("planx.editor.setInkColor('light-green')");
    expect(await colours(), 'light swatch').toBe('light-green,#D6F5D7,0.85,0.4,#FFFFFF,0.7');
    await p.ev("planx.editor.setInkColor('#123456')");
    expect(await colours(), 'custom').toBe('#123456,#123456,0.85,0.4,#FFFFFF,0.7');
    await p.click([570,320]);
    await p.click(await p.at('.bar.panel [aria-label="Цвет"]'));
    const palette = '.palette-pop ';
    expect(!!await p.rect(palette+'[aria-label="Стрелка и обводка"][aria-pressed="true"]'), 'card opens with linked stroke').toBe(true);
    await p.click(await p.at(palette+'[aria-label="Цвет обводки light-green"]'));
    expect(await colours(), 'light from card').toBe('light-green,#D6F5D7,0.85,0.4,#FFFFFF,0.7');
    await p.click(await p.at(row+' [aria-label="Цвет обводки #E9393F"]'));
    expect(await colours(), 'red from card').toBe(initial);
    await p.ev('planx.editor.undo()');
    expect(await colours(), 'card changes undo together').toBe('light-green,#D6F5D7,0.85,0.4,#FFFFFF,0.7');
    await p.click(await p.at(palette+'[aria-label="Заливка"]'));
    await p.click(await p.at(palette+'[aria-label="Без заливки"]'));
    expect(await colours(), 'fill is independent').toBe('light-green,#D6F5D7,0.85,0.4,none,0.7');
  },

  async 'callout stays above newer content and can be picked through its selection'(p) {
    await chooseFeedback(p);
    await p.drag([610,320], [840,320]);
    await p.cdp('Input.insertText', {text:'Отзыв к макету'});
    await p.escape();
    await p.ev(`(() => {
      const e = planx.editor;
      e.board.add(e.newItem('rect', 300, 200, {id:'cover', w:600, h:240, color:'blue', z:9999}));
      e.setSelection(['cover']);
    })()`);
    await sleep(200);
    const order = await p.ev(`(() => {
      const a=planx.editor.shown(), line=a.find(i=>i.feedbackCard);
      return a.findIndex(i=>i.id==='cover') < a.indexOf(line) &&
        a.findIndex(i=>i.host===line.feedbackCard && i.type==='rect') > a.indexOf(line);
    })()`);
    expect(order, 'layout, arrow, card').toBe(true);
    await p.drag([520,320], [480,340]);
    expect(await p.ev("planx.board.get('cover').x"), 'underlying layout stays in place').toBe(300);
    const card = await selected(p);
    expect(!!card?.objectLayout?.frame.cardTemplate, 'picked annotation').toBe(true);
    expect(await p.ev("planx.editor.cardParts(planx.board.get([...planx.editor.selection][0])).shape.y"), 'note moves').toBeNear(315,1);
  },

  async 'tapered arrow uses two ends and scales with the distance between them'(p) {
    await p.click(await openShapes(p));
    const pen = await p.ev("JSON.stringify(planx.editor.penStyle('pen'))");
    expect(await p.ev(`!!document.querySelector('.draw-panel [aria-label="Выноска"]')`), 'callout moved out of shapes').toBe(false);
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

  async 'tapered arrow outline stays outside and shares settings with the palette'(p) {
    const pixels = await p.ev(`import('/src/labs/taperedArrow.ts').then(({fillArrow}) => {
      const ctx = document.createElement('canvas').getContext('2d');
      ctx.scale(2, 2);
      ctx.globalAlpha = .5;
      fillArrow(ctx, [{x:5,y:5},{x:40,y:5},{x:40,y:30},{x:5,y:30}], '#ff0000');
      return [6,7,9,10,11,20].map(y => ctx.getImageData(30,y,1,1).data[3]);
    })`);
    expect(pixels[0], 'beyond 1.5px').toBe(0);
    for (const alpha of pixels.slice(1,3)) expect(alpha, 'white edge').toBeNear(230,1);
    for (const alpha of pixels.slice(3)) expect(alpha, 'fill unaffected').toBeNear(128,1);
    await p.click(await openShapes(p));
    await p.click(await p.at('.draw-panel button[aria-label="Клиновидная стрелка"]'));
    await p.click([300,410]);
    await p.click([600,410]);
    for (const type of ['mousePressed','mouseReleased'])
      await p.cdp('Input.dispatchMouseEvent',{type,x:510,y:410,button:'right',buttons:type==='mousePressed'?2:0,clickCount:1});
    await sleep(220);
    await p.click(await p.row('Параметры'));
    const opacity = '.params-pop [aria-label="Обводка: непрозрачность, %"]';
    await until(() => p.rect(opacity), 'arrow stroke');
    expect(await p.ev(`document.querySelector('${opacity}').value`), 'default opacity').toBe('90');
    await p.click(await p.at('.params-pop [aria-label="Обводка: blue"]'));
    expect((await selected(p)).sc, 'blue outline').toBe('blue');
    await p.escape();
    await p.click(await p.at('.bar.panel [aria-label="Цвет"]'));
    await p.click(await p.at('.palette-pop [aria-label="Обводка"]'));
    expect(!!await p.rect('.palette-pop .sw.on[aria-label="Цвет обводки blue"]'), 'same blue in palette').toBe(true);
    await p.click(await p.at('.palette-pop [aria-label="Без обводки"]'));
    expect((await selected(p)).sc, 'outline off').toBe('none');
    expect((await selected(p)).color, 'red fill unchanged').toBe('red');
    await p.ev('planx.editor.undo()');
    expect((await selected(p)).sc, 'undo restores outline').toBe('blue');
  },

  async 'tapered arrow freezes the current head when Command is pressed mid-drag'(p) {
    await p.click(await openShapes(p));
    await p.click(await p.at('.draw-panel button[aria-label="Клиновидная стрелка"]'));
    await p.click([300, 400]);
    await p.click([500, 400]);
    const initial = await selected(p);
    await p.mouse('mouseMoved', 500, 400);
    await p.mouse('mousePressed', 500, 400);
    await p.mouse('mouseMoved', 600, 400);
    const resized = await selected(p);
    expect(resized.h, 'ordinary scaling').toBeNear(initial.h * 1.5, .01);
    await p.cdp('Input.dispatchKeyEvent', {type:'keyDown', key:'Meta', code:'MetaLeft', modifiers:4});
    expect((await selected(p)).h, 'no jump at keydown').toBeNear(resized.h, .01);
    await p.mouse('mouseMoved', 800, 400, 4);
    await p.mouse('mouseReleased', 800, 400, 4);
    await p.cdp('Input.dispatchKeyEvent', {type:'keyUp', key:'Meta', code:'MetaLeft', modifiers:0});
    expect((await selected(p)).h, 'head retains its size at keydown').toBeNear(resized.h, .01);
    expect(await points(p), 'shaft extended').toBe('300,400,800,400');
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
