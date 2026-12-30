// Things on the board: folding frames, table lines, the selection and text panels, clearing.
import { expect, inFreshTab, sleep, until } from '../lib.mjs';

/** Puts items on the board through the app's own handle (window.planx), and gives back their ids;
 *  (X, Y) in the code is a point on the board towards the screen's upper left, clear of the panels. */
const put = (p, code) => p.ev(`(() => { const e = planx.editor, b = planx.board, { x: X, y: Y } = planx.editor.toWorld(300, 200); ${code} })()`);
const screen = (p, x, y) => p.ev(`(() => { const s = planx.editor.toScreen({ x: ${x}, y: ${y} }); return [s.x, s.y]; })()`);
const origin = (p) => p.ev(`planx.editor.toWorld(300, 200)`);

// Measure a fixed board point directly from mouse coordinates, independent
// of the editor's calculation of the fullscreen viewport origin.
const desktopPoint = async p => {
  await p.ev(`window.addEventListener('mousemove', e => {
    const editor = planx.editor, pt = editor.toScreen({x: 420, y: 160});
    window.desktopPoint = {x: e.screenX - e.clientX + pt.x, y: e.screenY - e.clientY + pt.y, z: editor.cam.z};
  }, {capture:true, once:true})`);
  await p.mouse('mouseMoved', 301, 203);
  return p.ev('window.desktopPoint');
};

const checkDesktopPoint = async (p, before, action) => {
  const after = await desktopPoint(p);
  expect(after.x, action + ' x').toBeNear(before.x, 0.001);
  expect(after.y, action + ' y').toBeNear(before.y, 0.001);
  expect(after.z, action + ' zoom').toBe(before.z);
};

/** A double click as the browser has it: the second press counted as such. */
// A trial feature switched as the page has it (its module by the address the page took it from, a
// changed one's coming with a time to it).
const setLab = (p, id, on) => p.ev(`(async () => { const u = performance.getEntriesByType('resource').map((r) => r.name).find((n) => n.includes('/src/labs/labs.ts')) ?? '/src/labs/labs.ts';
  (await import(u)).setLab('${id}', ${on}); })()`);
const dblClick = async (p, [x, y]) => {
  await p.mouse('mouseMoved', x, y);
  for (let i = 1; i <= 2; i++) {
    await p.cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: i });
    await p.cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: i });
  }
};

export const checks = {
  async 'box selection includes an ordinary frame and its contents for shared parameters'(p) {
    await p.waitForPanels();
    await put(p, `
      e.cam = {x:0,y:0,z:1}; e.camChanged();
      b.add(e.newItem('frame',240,220,{id:'f',w:480,h:310,text:'Project',members:['a','b','fixed']}));
      b.add(e.newItem('rect',300,290,{id:'a',w:100,h:100,color:'red'}));
      b.add(e.newItem('rect',490,290,{id:'b',w:110,h:100,color:'blue'}));
      b.add(e.newItem('rect',620,415,{id:'fixed',w:70,h:75,color:'orange',lock:true}));
      e.setSelection([]);
    `);
    const selected = () => p.ev('[...planx.editor.selection].sort().join()');
    await p.mouse('mousePressed',190,170);
    await p.mouse('mouseMoved',265,405);
    expect(await selected(), 'only the frame at its empty edge').toBe('f');
    await p.mouse('mouseMoved',440,410);
    expect(await selected(), 'partial selection').toBe('a');
    await p.mouse('mouseMoved',770,560);
    expect(await selected(), 'whole frame preview').toBe('a,b,f');
    await p.mouse('mouseMoved',265,405);
    expect(await selected(), 'shrinking back to the edge drops the contents').toBe('f');
    await p.mouse('mouseMoved',770,560);
    await p.mouse('mouseReleased',770,560);
    expect(await selected(), 'whole frame on release').toBe('a,b,f');
    await sleep(250);
    for (const type of ['mousePressed','mouseReleased'])
      await p.cdp('Input.dispatchMouseEvent',{type,x:320,y:320,button:'right',buttons:type==='mousePressed'?2:0,clickCount:1});
    await sleep(230);
    await p.click(await p.row('Параметры'));
    await p.click(await p.at('.params-shared'));
    await p.click(await p.at('.params-pop [aria-label="Заливка: green"]'));
    expect(await p.ev("['a','b','f','fixed'].map(id=>planx.board.get(id).color).join()"), 'only selected objects change').toBe('green,green,green,orange');
    await p.escape();
    await p.ev('planx.editor.setSelection([])');
    await p.click([240,400]);
    expect(await selected(), 'a click still picks only the frame').toBe('f');
  },

  async 'box selection starts on a locked background and skips locked objects'(p) {
    await p.waitForPanels();
    await put(p, `
      e.cam = {x:0,y:0,z:1}; e.camChanged();
      b.add(e.newItem('rect',180,160,{id:'bg',w:760,h:460,z:1,color:'blue',lock:true}));
      b.add(e.newItem('sticky',300,300,{id:'a',w:120,h:100,z:2}));
      b.add(e.newItem('sticky',490,300,{id:'pinned',w:120,h:100,z:3,lock:true}));
      b.add(e.newItem('sticky',680,300,{id:'b',w:120,h:100,z:4}));
      e.setSelection([]);
    `);
    const selected = () => p.ev('[...planx.editor.selection].sort().join()');
    await p.mouse('mousePressed',230,210);
    await p.mouse('mouseMoved',850,490);
    expect(await p.ev('planx.editor.gesture?.type'), 'box on the background').toBe('marquee');
    expect(await selected(), 'live selection').toBe('a,b');
    await p.mouse('mouseReleased',850,490);
    expect(await p.ev('!!planx.editor.revealedLock'), 'drag never shows the badge').toBe(false);
    await p.drag([845,520],[640,280],{modifiers:8});
    expect(await selected(), 'Shift toggles only the second sticker').toBe('a');
    await setLab(p,'lockIcon',false);
    await p.drag([225,480],[845,250]);
    expect(await selected(), 'badges hidden').toBe('a,b');
    await p.drag([125,120],[440,440]);
    expect(await selected(), 'start outside and end inside the locked background').toBe('a');
    await p.drag([125,120],[980,660]);
    expect(await selected(), 'even when the box fully covers the background').toBe('a,b');
    await p.drag([250,520],[510,575]);
    expect(await selected(), 'empty area clears selection').toBe('');
    expect(await p.ev("(()=>{const i=planx.board.get('bg');return [i.x,i.y,i.lock].join()})()"), 'unchanged').toBe('180,160,true');
    await setLab(p,'lockIcon',true);
    await p.click([260,250]);
    expect(await p.ev('planx.editor.revealedLock'), 'click still reveals the lock').toBe('bg');
    await p.ev("planx.editor.setTool('lasso')");
    await p.mouse('mousePressed',125,120);
    for (const [x,y] of [[980,120],[980,660],[125,660],[125,120]]) await p.mouse('mouseMoved',x,y);
    await p.mouse('mouseReleased',125,120);
    expect(await selected(), 'lasso skips both locked objects too').toBe('a,b');
  },

  async 'text contrast: a component and its copy follow the fill behind the words'(p) {
    await p.waitForPanels();
    await p.ev("import('/src/labs/theme.ts').then(m => m.setDarkTheme(true))");
    await put(p, `
      b.transact(() => {
        b.add(e.newItem('frame', X, Y, { id:'source', comp:true, w:280, h:120, members:['bg','words'], z:0 }));
        b.add(e.newItem('rect', X, Y, { id:'bg', w:280, h:120, color:'#FFFFFF', z:1 }));
        b.add(e.newItem('text', X+25, Y+40, { id:'words', w:220, h:50, text:'Example', fs:32, z:2 }));
        b.add(e.newItem('frame', X+350, Y, { id:'copy', inst:'source', w:280, h:120, members:[], z:3 }));
      });
      e.setSelection([]);`);
    await until(() => p.ev("!!planx.board.get('copy~words')"), 'text in instance');
    const ink = (id, light) => put(p, `
      e.render();
      const t = b.get('${id}'), pos = e.toScreen(t), k = e.canvas.width / e.canvas.clientWidth;
      const pixels = e.canvas.getContext('2d').getImageData(pos.x*k,pos.y*k,180*k,40*k).data;
      return pixels.some((v,i) => i%4 === 0 && (${light} ? v > 240 : v < 60));`);
    expect(await ink('words', false), 'dark text in component').toBe(true);
    expect(await ink('copy~words', false), 'dark text in instance').toBe(true);
    await put(p, "b.update('copy~bg', { color:'#111111' })");
    expect(await ink('copy~words', true), 'light text after instance override').toBe(true);
    expect(await ink('words', false), 'source unaffected').toBe(true);
    expect(await p.ev("planx.board.get('copy~words').tc"), 'no saved color override').toBe(undefined);
    await p.ev("import('/src/labs/theme.ts').then(m => m.setDarkTheme(false))");
    await sleep(200);
    expect(await ink('copy~words', true), 'no auto contrast on a light canvas').toBe(false);
    await p.ev("import('/src/labs/darkPanels.ts').then(m => m.setDarkPanels(true))");
    await sleep(200);
    expect(await ink('copy~words', true), 'dark panels alone do not enable auto contrast').toBe(false);
    await put(p, "b.update('copy~words', { tc:'#FFFFFF' })");
    expect(await ink('copy~words', true), 'manual white still works on a light canvas').toBe(true);
  },

  async 'Show all: right click switches themes without fitting the board'(p) {
    await p.waitForPanels();
    await put(p, 'e.zoomCenter(2)');
    const theme = () => p.ev('document.documentElement.dataset.theme');
    const original = await theme(), before = await p.ev('JSON.stringify(planx.editor.cam)');
    const [x, y] = await p.at('.zoom .fit');
    for (const expected of [original === 'dark' ? 'light' : 'dark', original]) {
      for (const type of ['mousePressed', 'mouseReleased']) {
        await p.cdp('Input.dispatchMouseEvent', { type, x, y, button: 'right', clickCount: 1 });
      }
      await sleep(150);
      expect(await theme(), 'toggle on right click').toBe(expected);
      expect(await p.ev('JSON.stringify(planx.editor.cam)'), 'camera unchanged').toBe(before);
    }
    await p.click([x, y]);
    expect(await theme(), 'left click keeps the theme').toBe(original);
  },

  async 'fit oversized objects on creation from the rail without fitting the rest of the board'(p) {
    await p.waitForPanels();
    await put(p, `
      b.add(e.newItem('rect', -20000, -20000, {id:'other'}));
      e.cam = {x: 0, y: 0, z: 1}; e.camChanged();
    `);
    await p.click(await p.at('.tools [data-key="page"]'));
    await p.click([320, 220]);
    const page = await put(p, `
      const it = b.list().find(i => i.type === 'page');
      const pos = e.toScreen(it);
      return { ...pos, w: it.w, h: it.h, zoom: e.cam.z };
    `);
    expect(page.w, 'A4 width').toBe(794);
    expect(page.h, 'A4 height').toBe(1123);
    expect(page.zoom > 0.3 && page.zoom < 1, 'fits only the new page').toBe(true);
    const top = await p.rect('.bar.topbar'), bottom = await p.rect('.bar.zoom');
    expect(page.y > top.b && page.y + page.h * page.zoom < bottom.t, 'whole page between bars').toBe(true);
    await p.escape();
    const camera = () => p.ev('JSON.stringify(planx.editor.cam)');
    const fitted = await camera();
    await put(p, "e.dropItem('rect', {x: 220, y: 250})");
    expect(await camera(), 'small shape keeps the view').toBe(fitted);
    await put(p, 'e.zoomCenter(1 / e.cam.z)');
    const normal = await camera();
    await put(p, "e.setZoomLocked(true); e.dropItem('timeline', {x: 330, y: 300})");
    expect(await camera(), 'zoom lock wins').toBe(normal);
    await setLab(p, 'fitNewItem', false);
    await put(p, "e.setZoomLocked(false); e.dropItem('timeline', {x: 480, y: 210})");
    expect(await camera(), 'setting off').toBe(normal);
    await setLab(p, 'fitNewItem', true);
    await put(p, "e.dropItem('timeline', {x: 520, y: 240})");
    const timeline = await put(p, `
      const it = e.selectedItems()[0];
      return {x: e.toScreen(it).x, w: it.w * e.cam.z, zoom: e.cam.z, width: e.canvas.clientWidth,
        centerY: e.toScreen({x: it.x, y: it.y + it.h/2}).y};
    `);
    expect(timeline.zoom < 1 && timeline.x > 0 && timeline.x + timeline.w < timeline.width, 'wide timeline fits on drop').toBe(true);
    expect(timeline.centerY, 'previous selection toolbar does not push the timeline aside').toBeNear((top.b + bottom.t) / 2, 30);
  },

  async 'opening a board: fit all items again after zooming and panning'(p) {
    await p.waitForPanels();
    await put(p, `
      b.add(e.newItem('rect', -1400, -250, { id: 'left', w: 220, h: 160 }));
      b.add(e.newItem('rect', 1800, 800, { id: 'right', w: 160, h: 220 }));
      e.cam = { x: 360, y: -250, z: 3 }; e.camChanged();
      localStorage.setItem('planx-cam-' + planx.conn.boardId, JSON.stringify(e.cam));
    `);
    await sleep(250);
    await p.reload();
    await until(() => p.ev("!!planx.board.get('right')"), 'saved objects on the board');
    await p.waitForPanels();
    const opened = await p.ev('planx.editor.cam');
    await p.click(await p.at('.zoom .fit'));
    const fitted = await p.ev('planx.editor.cam');
    for (const key of ['x','y','z']) expect(opened[key], 'same as Show all: '+key).toBeNear(fitted[key], 0.001);
    await put(p, "e.zoomCenter(2); b.update('right', { x: 2100 })");
    expect(await p.ev('planx.editor.cam.z'), 'does not refit during editing').toBeNear(fitted.z * 2, 0.001);
  },

  async 'mixed text formatting: T edits only the chosen setting across text, shapes, cards and tables'(p) {
    await p.ev(`(async () => {
      const e = planx.editor, b = planx.board, {freshTable} = await import('/src/model/table.ts');
      (await import('/src/labs/labs.ts')).setLab('multi', false);
      e.cam = { x: 0, y: 0, z: 1 }; e.camChanged();
      e.addCard({x: 710, y: 470});
      await new Promise(r => setTimeout(r, 180));
      const card = [...e.selection][0], child = e.cardParts(b.get(card)).text.id;
      b.update(child, {ta:'center', tc:'blue', fs:18});
      const add = (type, id, x, opts) => b.add(e.newItem(type, x, 200, {id,...opts}));
      add('emoji','face',170,{emoji:'emoji-3'});
      add('rect','off',240,{nt:true,text:'Disabled', ta:'right'});
      add('sticky','empty',400,{text:''});
      add('text','label',590,{text:'First',fs:32,fw:700,tc:'red',ta:'right'});
      add('sticky','note',760,{text:'Second',fs:16,fi:true,ta:'center',va:'bottom'});
      add('rect','box',950,{text:'Third',fs:22,ta:'center',tc:'blue'});
      add('table','grid',210,{...freshTable(),y:420,cells:['A','B'],cellFmt:[{fw:700,ta:'right'},{fi:true}]});
      window.sampleIds = ['face','off','empty','label','note','box','grid',card];
      window.sampleChild = child;
      e.setSelection(window.sampleIds.slice(0,3));
    })()`);
    const T = '.bar.panel button[aria-label="Текст и шрифт"]';
    await p.waitForPanels();
    expect(!!await p.rect(T), 'no editable content, no T').toBe(false);
    await p.ev('planx.editor.setSelection([...sampleIds.slice(0,3), "note"])');
    await sleep(650);
    expect(await p.ev(`document.querySelector('${T}')?.disabled`), 'one editable note is enough').toBe(false);
    await p.ev('planx.editor.setSelection(sampleIds)');
    await sleep(650);
    const snapshot = () => p.ev(`[...sampleIds, sampleChild].map(id => {
      const {ta,cellFmt,ovr,...it} = planx.board.get(id);
      return JSON.stringify({...it,cellFmt:cellFmt?.map(f => {const {ta,...rest}=f || {}; return rest})});
    }).join('|')`);
    const before = await snapshot();
    await p.click(await p.at(T));
    await sleep(380);
    await p.click(await p.at('.tfmt button[aria-label="Выравнивание"]'));
    await p.click(await p.at('.tfmt button[aria-label="По левому краю"]'));
    expect(await p.ev(`['label','note','box','grid',sampleChild].map(id=>planx.board.get(id).ta).join()`), 'all text left aligned').toBe('left,left,left,left,left');
    expect(await p.ev(`planx.board.get('grid').cellFmt[0].ta`), 'table override cleared').toBe(undefined);
    expect(await p.ev(`['face','off','empty'].map(id=>planx.board.get(id).ta).join()`), 'others unchanged').toBe(',right,');
    expect(await snapshot(), 'all other properties preserved').toBe(before);
    expect(await p.ev('planx.editor.selection.size'), 'whole selection retained').toBe(8);
    await p.ev('planx.board.undo()');
    await sleep(200);
    expect(await p.ev(`['label','note','box',sampleChild].map(id=>planx.board.get(id).ta).join()`), 'one undo restores all alignments').toBe('right,center,center,center');
    expect(await p.ev("planx.board.get('grid').cellFmt[0].ta"), 'cell override restored').toBe('right');
    await p.ev("import('/src/labs/theme.ts').then(m => m.setDarkTheme(true))");
    await p.ev("import('/src/i18n/english.ts').then(m => m.setLocale('en'))");
    await sleep(400);
    // Horizontal alignment leaves the menu open for a second choice.
    await p.click(await p.at('.tfmt button[aria-label="Align left"]'));
    expect(await p.ev(`['label','note','box','grid',sampleChild].map(id=>planx.board.get(id).ta).join()`), 'English: all text left aligned').toBe('left,left,left,left,left');
    expect(await snapshot(), 'English, dark theme: unrelated properties preserved').toBe(before);
  },

  async 'sticky shadows fade on zooming out and skip both blurs at overview scale'(p) {
    await put(p, `b.add(e.newItem('sticky', 0, 0, { w:280, h:280, text:'Note' }))`);
    for (const dark of [false, true]) {
      await p.ev(`import('/src/labs/theme.ts').then(m => m.setDarkTheme(${dark}))`);
      await sleep(150);
      const samples = await p.ev(`(() => {
        const e = planx.editor, ctx = e.canvas.getContext('2d'), cam = e.cam;
        const blur = Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype, 'shadowBlur');
        const alphas = [];
        Object.defineProperty(ctx, 'shadowBlur', { ...blur, set(value) {
          if (value > 0) alphas.push(Math.round(parseFloat(this.shadowColor.split(',').pop()) * 100));
          blur.set.call(this, value);
        } });
        try {
          return [.04, .08, .09, .1, 1].map(z => {
            alphas.length = 0;
            e.cam = { x:300, y:200, z };
            e.render();
            return alphas.slice();
          });
        } finally { delete ctx.shadowBlur; e.cam = cam; e.requestRender(); }
      })()`);
      expect(samples[0].length + samples[1].length, 'no blur through 8%').toBe(0);
      expect(samples[2].length === 2 && samples[2].every(a => a >= 6 && a <= 7), 'both half strength at 9%').toBe(true);
      expect(samples[3].join(), 'full strength at 10%').toBe('13,14');
      expect(samples[4].join(), 'full strength at 100%').toBe('13,14');
    }
  },

  async 'sticky author: hide and restore the original byline from the note settings'(p) {
    await p.waitForPanels();
    const resetCamera = () => put(p, 'e.cam = {x:0,y:0,z:1}; e.camChanged(); e.setSelection([]);');
    await resetCamera();
    await put(p, `b.add(e.newItem('sticky',220,260,{id:'note',w:180,h:160,text:'Plan',stickyAuthor:'Writer'}));
      b.add(e.newItem('sticky',220,450,{id:'other',w:180,h:160,text:'Second',stickyAuthor:'Other'}))`);
    const drawn = () => p.ev(`(() => {
      const e = planx.editor, ctx = e.canvas.getContext('2d'), original = ctx.fillText, authors = [];
      ctx.fillText = function(s, ...args) {
        if (s === 'Writer' || s === 'Other') authors.push(s);
        original.call(this, s, ...args);
      };
      try { e.render(); } finally { ctx.fillText = original; }
      return authors.sort().join();
    })()`);
    const params = async (label, author, checked) => {
      for (const type of ['mousePressed','mouseReleased']) {
        await p.cdp('Input.dispatchMouseEvent', {type, x:350, y:330, button:'right', buttons:type==='mousePressed'?2:0, clickCount:1});
      }
      await sleep(240);
      await p.click(await p.row(label));
      const toggle = '.params-pop .menu-row[role="menuitemcheckbox"]';
      await until(() => p.rect(toggle), 'author switch');
      await sleep(220);
      expect(await p.ev(`document.querySelector('${toggle}').getAttribute('aria-checked')`), 'switch state').toBe(String(checked));
      await p.click(await p.row(author));
    };
    expect(await drawn(), 'both visible').toBe('Other,Writer');
    await params('Параметры', 'Автор', true);
    expect(await drawn(), 'only one hidden').toBe('Other');
    expect(await p.ev("planx.board.get('note').stickyAuthor"), 'attribution kept').toBe('Writer');
    await p.reload();
    await until(() => p.ev("!!planx.board.get('note')?.hideStickyAuthor"), 'saved author visibility');
    await resetCamera();
    await p.ev("import('/src/i18n/english.ts').then(m => m.setLocale('en'))");
    await sleep(250);
    expect(await drawn(), 'hidden after reload').toBe('Other');
    await params('Settings', 'Author', false);
    expect(await drawn(), 'original restored').toBe('Other,Writer');
  },

  async 'fixed screen controls: sticky text centres on the whole note with an author, including while typing'(p) {
    await put(p, `b.add(e.newItem('sticky', X, Y, { id:'note', w:180, h:160, text:'Centre', stickyAuthor:'Writer' }))`);
    for (const dark of [false, true]) {
      await p.ev(`import('/src/labs/theme.ts').then(m => m.setDarkTheme(${dark}))`);
      await sleep(150);
      const lines = await p.ev(`(() => {
        const e = planx.editor, ctx = e.canvas.getContext('2d'), draw = ctx.fillText, centres = {};
        ctx.fillText = function (s, x, y, ...args) {
          if (s === 'Writer' || s === 'Centre') {
            const f = ctx.measureText('Hg');
            centres[s] = y - planx.board.get('note').y - (s === 'Writer' ? 0 : (f.fontBoundingBoxAscent - f.fontBoundingBoxDescent) / 2);
          }
          draw.call(this, s, x, y, ...args);
        };
        try { e.render(); } finally { ctx.fillText = draw; }
        return centres;
      })()`);
      expect(lines.Writer, 'the author stays at the top').toBe(13);
      expect(lines.Centre, 'canvas text centred').toBe(80);
      await p.ev("planx.editor.startEditing('note', null)");
      await sleep(180);
      const [, middle] = await p.at('.text-edit.sticky');
      expect(Math.abs(middle - 280) <= 1, 'editor stays centred at 280, got ' + middle).toBe(true);
      await p.ev('planx.editor.stopEditing()');
    }
  },

  async 'fullscreen cat keeps objects in place on screen on entry and after panning before exit'(p) {
    await p.cdp('Emulation.clearDeviceMetricsOverride');
    await p.cdp('Page.bringToFront');
    await p.waitForPanels();
    const mod = await p.ev("import('/src/device.ts').then(m => m.device.apple ? 4 : 2)");
    const toggle = async (selector, full) => {
      const [x, y] = await p.at(selector);
      for (const kind of ['mouseMoved', 'mousePressed', 'mouseReleased']) await p.mouse(kind, x, y, mod);
      await until(() => p.ev('!!document.fullscreenElement === ' + full), 'fullscreen changed');
      await sleep(350);
    };
    const {windowId, bounds} = await p.cdp('Browser.getWindowForTarget');
    try {
      await p.cdp('Browser.setWindowBounds', {windowId, bounds:{left:133, top:84, width:843, height:538}});
      await until(() => p.ev('outerWidth === 843 && screenX === 133'), 'off-centre window');
      await p.waitForPanels();
      await p.ev('planx.editor.cam = {x: -132.5, y: 87, z: 0.65}; planx.editor.camChanged()');
      const before = await desktopPoint(p);
      await toggle('.zoom .avatar.me', true);
      await checkDesktopPoint(p, before, 'enter');
      await p.ev('planx.editor.zoomAt(360, 210, 1.2); planx.editor.centerOn({x: 476, y: 208})');
      const moved = await desktopPoint(p);
      await toggle('.cat-corner', false);
      await checkDesktopPoint(p, moved, 'leave');
    } finally {
      if (await p.ev('!!document.fullscreenElement')) await p.ev('document.exitFullscreen()');
      await p.cdp('Browser.setWindowBounds', {windowId, bounds});
    }
  },
  async 'fullscreen cat compensates before macOS updates the outer window bounds'(p) {
    await p.waitForPanels();
    const results = await p.ev(`(async () => {
      const editor = planx.editor;
      const set = (target, values) => Object.entries(values).forEach(([key, value]) =>
        Object.defineProperty(target, key, { configurable: true, value }));
      const positions = [];
      for (const [left, top, width, height, inset, cutout] of [[0,0,1496,967,29,29],[-498,-1440,2560,1440,30,0]]) {
        const normal = { screenX:left+265, screenY:top+135, outerWidth:980, outerHeight:680 };
        set(window, { ...normal, innerWidth:980, innerHeight:680 });
        set(window.screen, { width, height, availLeft:left, availTop:top+inset, availHeight:height-inset });
        set(document.documentElement, { requestFullscreen: async () => {
          set(document, { fullscreenElement:document.documentElement });
          document.dispatchEvent(new Event('fullscreenchange', { bubbles:true }));
        }});
        editor.cam = { x:12, y:25, z:0.8 };
        await editor.enterFullscreen(new MouseEvent('click', { detail:1, clientX:940, clientY:650 }));
        const sample = () => {
          window.dispatchEvent(new Event('resize'));
          positions.push([editor.cam.x,editor.cam.y,editor.cam.z]);
        };
        set(window, { innerWidth:width, innerHeight:height-cutout });
        sample();
        set(window, { screenX:left, screenY:top+cutout, outerWidth:width, outerHeight:height-cutout });
        sample();
        set(document, { fullscreenElement:null });
        set(window, { innerWidth:980, innerHeight:680 });
        sample();
      }
      return positions;
    })()`);
    expect(JSON.stringify(results), 'first frame, settled and restored on both displays').toBe(
      JSON.stringify([[277,131,.8],[277,131,.8],[12,25,.8],[277,160,.8],[277,160,.8],[12,25,.8]]));
  },
  async 'Escape policy: fullscreen keeps a popup and selection ahead of exit'(p) {
    // Chrome rejects fullscreen with emulated device metrics. Keep the permission result deterministic.
    await p.cdp('Emulation.clearDeviceMetricsOverride');
    await p.cdp('Page.bringToFront');
    await p.waitForPanels();
    await p.ev(`(() => {
      window.lockLog = [];
      Object.defineProperty(navigator, 'keyboard', { configurable: true, value: {
        async lock(keys) { lockLog.push(keys.join(',')); },
        unlock() { lockLog.push('unlock'); }
      }});
    })()`);
    const [x,y] = await p.at('.zoom .avatar.me');
    const mod = await p.ev("import('/src/device.ts').then(m => m.device.apple ? 4 : 2)");
    for (const kind of ['mouseMoved','mousePressed','mouseReleased']) await p.mouse(kind, x, y, mod);
    await sleep(350);
    const full = () => p.ev('document.fullscreenElement === document.documentElement');
    expect(await full(), 'cat entered fullscreen').toBe(true);
    expect(await p.ev('lockLog.join()'), 'only Escape requested').toBe('Escape');
    await p.waitForPanels();
    await p.click(await p.at('.cat-corner'));
    await p.waitForPanels();
    await put(p, "b.add(e.newItem('rect', X, Y, {id:'a'})); e.setSelection(['a']);");
    await p.click(await p.at('.tools [data-key="layers"]'));
    expect(!!await p.rect('.layers-pop'), 'layers opened').toBe(true);
    await p.escape();
    expect(!!await p.rect('.layers-pop:not(.gone)'), 'layers closed').toBe(false);
    expect(await p.ev("planx.editor.selection.has('a')"), 'selection kept').toBe(true);
    expect(await full(), 'still fullscreen after closing popup').toBe(true);
    await p.escape();
    expect(await p.ev('planx.editor.selection.size'), 'selection cleared').toBe(0);
    expect(await full(), 'still fullscreen after clearing selection').toBe(true);
    await p.ev('planx.editor.centerOn({x: 402, y: -250})');
    const moved = await desktopPoint(p);
    await p.escape();
    expect(await full(), 'idle Escape exits').toBe(false);
    expect(await p.ev('lockLog.join()'), 'keyboard released').toBe('Escape,unlock');
    await sleep(350);
    await checkDesktopPoint(p, moved, 'Escape');
  },
  async 'Escape policy: the call closes before selection and continues in the background'(p) {
    await p.waitForPanels();
    await p.ev(`(() => {
      const e = planx.editor;
      for (const id of ['a','b']) e.board.add(e.newItem('rect', id === 'a' ? 200 : 700, 200, {id}));
      e.setSelection(['a','b']);
    })()`);
    const picked = () => p.ev("Array.from(planx.editor.selection).sort().join()");
    await p.click(await p.at('.call-btn'));
    await sleep(550);
    expect(!!await p.rect('.call-pop .call-mute'), 'call open').toBe(true);
    await p.escape();
    await sleep(300);
    expect(await picked(), 'both stay selected').toBe('a,b');
    expect(!!await p.rect('.call-pop:not(.gone)'), 'call hidden').toBe(false);
    expect(!!await p.rect('.call-btn.solid-on'), 'still connected').toBe(true);
    await p.escape();
    expect(await picked(), 'second Escape clears selection').toBe('');
    await p.click(await p.at('.call-btn'));
  },
  async 'Escape policy: nested menus and confirmation close one level at a time'(p) {
    await p.waitForPanels();
    await p.ev("planx.board.add(planx.editor.newItem('rect', 300, 330, {id:'a'})); planx.editor.setSelection(['a'])");
    await p.submenu('Интерфейс','Пресеты');
    const menus = () => p.ev("document.querySelectorAll('.topbar .board-menu:not(.gone)').length");
    expect(await menus(), 'menu and two flyouts').toBe(3);
    for (const n of [2,1,0]) {
      await p.escape();
      await sleep(220);
      expect(await menus(), 'menu levels left').toBe(n);
    }
    await p.click(await p.at('.tools [data-key="layers"]'));
    await p.ev("window.dispatchEvent(new CustomEvent('planx:confirm', {detail:{text:'?', action:'OK', ok:()=>window.confirmed=true}}))");
    await sleep(150);
    await p.escape();
    await sleep(220);
    expect(await p.ev("!window.confirmed && !document.querySelector('.confirm:not(.gone)')"), 'cancelled').toBe(true);
    expect(!!await p.rect('.layers-pop'), 'underlying popup kept').toBe(true);
    await p.escape();
    await sleep(220);
    expect(!!await p.rect('.layers-pop:not(.gone)'), 'layers dismissed').toBe(false);
    expect(await p.ev("planx.editor.selection.has('a')"), 'selection kept').toBe(true);
  },
  async 'Escape policy: Select All includes lines and dismisses only their top palette'(p) {
    await p.waitForPanels();
    await p.ev(`(() => {
      const e = planx.editor; e.cam = {x:0,y:0,z:1}; e.camChanged();
      for (const id of ['a','b']) e.board.add(e.newItem('rect', id === 'a' ? 200 : 700, 350, {id,w:80,h:40}));
      e.board.addLink({id:'ab',from:'a',to:'b'});
    })()`);
    for (const mod of [4,2]) {
      await p.key('a','KeyA',65,mod);
      await sleep(320);
      await p.click(await p.at('.bar.panel button[aria-label="Вид линий"]'));
      await p.click(await p.at('.palette-pop button[aria-label="Параметры линий"]'));
      await p.escape();
      await sleep(250);
      expect(!!await p.rect('.palette-pop button[aria-label="Параметры линий"]'), 'parent palette kept').toBe(true);
      await p.escape();
      await sleep(250);
      expect(!!await p.rect('.palette-pop:not(.gone)'), 'parent palette closed').toBe(false);
      expect(await p.ev("Array.from(planx.editor.selection).sort().join()"), 'items and line still picked').toBe('a,ab,b');
      await p.escape();
      expect(await p.ev('planx.editor.selection.size'), 'now clear').toBe(0);
    }
  },
  async 'touch on a doodle ball makes one copy even when the new toolbar moves under the finger'(p) {
    await p.waitForPanels();
    await p.ev("import('/src/labs/labs.ts').then(m => m.setLab('panelOver', true))");
    await put(p, `
      e.needsFit = false;
      e.cam = { x: 0, y: 0, z: 1 }; e.camChanged();
      b.add(e.newItem('image', 420, 200, { id: 'd', w: 120, h: 120, doodle: '01-love' }));
      e.setSelection(['d']);`);
    await p.cdp('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 2 });
    try {
      for (const [side, count] of [['bottom', 2], ['left', 3]]) {
        await p.ev("planx.editor.setSelection(['d'])");
        await sleep(360);
        for (const expanded of [false, true]) {
          const point = await p.ev(`(async () => {
            const t = await import('/src/labs/sideTabs.ts');
            const r = planx.editor.canvas.getBoundingClientRect();
            const v = t.tabPoint(planx.board.get('d'), '${side}', 1, ${expanded});
            return { x: r.left + v.x, y: r.top + v.y };
          })()`);
          await p.cdp('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
          await p.cdp('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
          await sleep(200);
          expect(await p.ev('planx.board.list().length'), side + ' copy count').toBe(expanded ? count : count - 1);
        }
      }
    } finally {
      await p.cdp('Emulation.setTouchEmulationEnabled', { enabled: false });
    }
  },

  async 'opacity digit shortcuts'(p) {
    await put(p, `
      const a=e.newItem('rect',X,Y), t=e.newItem('text',X+200,Y,{text:'A'}),
        s=e.newItem('ellipse',X,Y+200,{smartShape:true,color:'none',sc:'blue'}),
        m=e.newItem('ink',X+300,Y+200,{hl:true,pts:[0,0,10,10],iw:10,w:10,h:10});
      for (const i of [a,t,s,m]) b.add(i);
      b.addLink({id:'test-line',from:a.id,to:t.id});
      e.setSelection([a.id,t.id,s.id,m.id,'test-line']);
    `);
    const digit = n => p.key(String(n), 'Digit'+n, 48+n);
    const values = () => p.ev(`(()=>{const b=planx.board, get=t=>b.list().find(i=>i.type===t);
      return [get('rect').fo??1,get('text').to??1,get('ellipse').so??1,get('ink').fo,b.getLink('test-line').lo??1].join()})()`);
    for (const [n,v] of [[4,.2],[5,.35],[6,.5],[7,.65],[8,.8],[9,.9],[0,1]]) {
      await digit(n);
      expect(await values(), 'opacity for '+n).toBe(Array(5).fill(v).join());
    }
    await p.ev('planx.editor.undo();true');
    expect(await values(), 'one undo restores the whole selection').toBe('0.9,0.9,0.9,0.9,0.9');
  },

  async 'tablet input: double tapping a sticky or a rectangle keeps the keyboard focus until the next tap'(p) {
    await p.cdp('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    const tap = async (x, y) => {
      await p.cdp('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      await p.cdp('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await sleep(80);
    };
    await put(p, `e.cam = {x:0,y:0,z:1}; e.camChanged();
      b.add(e.newItem('sticky',220,220,{id:'s',w:240,h:180,text:''}));
      b.add(e.newItem('rect',600,220,{id:'r',w:240,h:180,text:''}));`);
    for (const [id, x] of [['s', 320], ['r', 700]]) {
      await tap(x,330);
      await tap(x,330);
      expect(await p.ev("document.activeElement.matches('textarea.text-edit')"), id + ' still has focus').toBe(true);
      await p.cdp('Input.insertText', { text: 'Проверка' });
      await tap(960,250);
      expect(await p.ev(`planx.board.get('${id}').text`), 'outside tap saves the text').toBe('Проверка');
    }
    expect(await p.ev("getComputedStyle(document.querySelector('.board-canvas')).webkitTapHighlightColor"), 'no full canvas flash').toBe('rgba(0, 0, 0, 0)');
  },

  async 'stylus mode only filters freehand tools, leaving long-press selection and the nib available'(p) {
    await p.waitForPanels();
    await setLab(p, 'stylusOnly', true);
    await p.cdp('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    const touch = (type, x, y) => p.cdp('Input.dispatchTouchEvent', {
      type, touchPoints: x === undefined ? [] : [{ x, y }],
    });
    await put(p, `e.cam = {x:0,y:0,z:1}; e.camChanged();
      b.add(e.newItem('rect', 360, 300, {id:'target',w:100,h:70}));
      e.setTool('select');`);
    await touch('touchStart', 280, 230);
    await sleep(620);
    expect(await p.ev('planx.editor.gesture?.type'), 'a held finger starts a selection box').toBe('marquee');
    await touch('touchMove', 520, 420);
    await touch('touchEnd');
    expect(await p.ev("planx.editor.selection.has('target')"), 'selects the enclosed object').toBe(true);
    await p.ev("planx.editor.setTool('nib')");
    await touch('touchStart', 610, 430);
    await touch('touchEnd');
    expect(await p.ev("import('/src/labs/nib.ts').then(m => m.nibPoints()?.length)"), 'one tap places a pen-tool point').toBe(1);
    await p.key('Escape', 'Escape', 27);
    for (const tool of ['pen', 'marker', 'smart', 'eraser']) {
      await p.ev(`planx.editor.setTool('${tool}')`);
      await touch('touchStart', 640, 480);
      await touch('touchMove', 820, 480);
      expect(await p.ev('planx.editor.gesture?.type ?? null'), tool + ' ignores finger strokes').toBe(null);
      await touch('touchEnd');
    }
    expect(await p.ev('planx.board.list().length'), 'no accidental strokes').toBe(1);
  },

  async 'smart drawing: repeated clicks cycle the full overlap without changing the drawing order'(p) {
    await p.waitForPanels();
    await put(p, `e.cam = { x:0, y:0, z:1 }; e.camChanged(); e.setTool('smart');
      const shape = {w:200,h:200,smartShape:true,color:'none',sc:'blue',so:1,sw:2};
      b.add(e.newItem('ellipse', 400, 250, { ...shape, id:'bottom' }));
      b.add(e.newItem('ellipse', 400, 250, { ...shape, id:'locked', lock:true }));
      b.add(e.newItem('ink', 400, 250, { id:'line', sharp:true, smartInk:true, pts:[0,0,200,200], iw:200, w:200,h:200,sw:2 }));
      b.add(e.newItem('polygon', 400, 250, { ...shape, id:'top', shape:undefined, vx:[0,0,1,0,1,1,0,1] }));`);
    const selection = () => p.ev('[...planx.editor.selection].join()');
    const content = () => p.ev('JSON.stringify(planx.board.list())');
    const before = await content();
    const centre = [500,350];
    await p.cdp('Emulation.setTouchEmulationEnabled', { enabled:true, maxTouchPoints:5 });
    for (const input of ['mouse','pen','touch']) {
      await setLab(p, 'stylusOnly', input !== 'mouse');
      await p.ev('planx.editor.setSelection([])');
      for (const id of ['top','line','bottom','top','line','bottom']) {
        if (input === 'touch') {
          await p.cdp('Input.dispatchTouchEvent', { type:'touchStart', touchPoints:[{x:500,y:350}] });
          await p.cdp('Input.dispatchTouchEvent', { type:'touchEnd', touchPoints:[] });
        } else {
          for (const type of ['mousePressed','mouseReleased']) await p.cdp('Input.dispatchMouseEvent', {
            type, pointerType:input, x:500, y:350, button:'left', buttons:type === 'mousePressed' ? 1 : 0, clickCount:1,
          });
        }
        expect(await selection(), input + ' picks ' + id).toBe(id);
      }
      expect(await content(), 'clicks do not edit or reorder items').toBe(before);
    }
    await p.drag(centre, [540,380]);
    expect(await selection(), 'drag stays on bottom drawing').toBe('bottom');
    expect(await p.ev("planx.board.get('bottom').x"), 'only bottom moves').toBe(440);
    expect(await p.ev("planx.board.get('top').x"), 'top stays still').toBe(400);
  },

  async 'eraser: two fingers move the canvas without erasing the first contact'(p) {
    await p.waitForPanels();
    await p.cdp('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    const touch = (type, ...points) => p.cdp('Input.dispatchTouchEvent', {
      type, touchPoints: points.map(([x, y], id) => ({ x, y, id })),
    });
    await setLab(p, 'softEraser', false);
    await put(p, `b.add(e.newItem('ink', 300, 300, { id:'line', w:100, h:100, iw:100, sw:4, pts:[0,0,100,100] }));
      e.setTool('eraser');`);
    for (const only of [true, false]) {
      await setLab(p, 'stylusOnly', only);
      await put(p, 'e.cam = { x:0, y:0, z:1 }; e.needsFit = false; e.camChanged();');
      await touch('touchStart', [350,350], [550,350]);
      await touch('touchMove', [390,410], [590,410]);
      await touch('touchEnd');
      await sleep(100);
      expect(await p.ev('planx.editor.cam.y'), 'panned with the eraser selected').toBeNear(60, 1);
      expect(await p.ev("!!planx.board.get('line')"), 'ink retained').toBe(true);
    }
    await touch('touchStart', [390,410]);
    await touch('touchEnd');
    expect(await p.ev("!!planx.board.get('line')"), 'a deliberate tap still erases').toBe(false);
  },

  'two-finger tap: all tools open the same menu and leave the canvas unchanged': inFreshTab(async p => {
    await p.waitForPanels();
    await p.cdp('Emulation.setTouchEmulationEnabled', {enabled:true,maxTouchPoints:5});
    const touch = (type, ...points) => p.cdp('Input.dispatchTouchEvent', {
      type, touchPoints:points.map(([x,y], id) => ({x,y,id})),
    });
    const menu = () => p.ev("document.querySelector('.context-menu:not(.gone)')?.getAttribute('aria-label') ?? null");
    const camera = () => p.ev('JSON.stringify(planx.editor.cam)');
    await put(p, `e.cam = {x:0,y:0,z:1}; e.camChanged();
      b.add(e.newItem('rect', 300, 260, {id:'box',w:140,h:100}));
      window.menuTaps = [];
      e.canvas.addEventListener('contextmenu', ev => menuTaps.push([ev.clientX,ev.clientY]));`);
    const before = await camera();
    await setLab(p, 'stylusOnly', false);
    for (const tool of ['select','hand','pen','marker','smart','eraser','comment','nib','rect','sticky','lasso']) {
      await put(p, "e.setSelection([]); e.setTool('" + tool + "'); menuTaps.length = 0;");
      await touch('touchStart', [610,400], [710,400]);
      await touch('touchMove', [612,399], [710,403]);
      await touch('touchEnd');
      await sleep(100);
      expect(await menu(), tool + ' opens board menu').toBe('Доска');
      expect(await p.ev('JSON.stringify(menuTaps)'), tool + ' opens once at the midpoint').toBe('[[660,400]]');
      expect(await camera(), tool + ' tolerates slight finger movement').toBe(before);
      expect(await p.ev("!!document.querySelector('.comment-new')"), 'no comment draft').toBe(false);
      expect(await p.ev("import('/src/labs/nib.ts').then(m => m.nibPoints()?.length ?? 0)"), 'no pen point').toBe(0);
      await p.escape();
    }
    expect(await p.ev('planx.board.list().length'), 'no extra elements').toBe(1);
    await put(p, "e.setTool('select');");
    // Neither finger touches the rectangle, but their midpoint does.
    await touch('touchStart', [270,310], [470,310]);
    await touch('touchEnd');
    await sleep(120);
    expect(await menu(), 'object at midpoint').toBe('Действия с выделенным');
    expect(await p.ev('[...planx.editor.selection].join()'), 'object is selected').toBe('box');
    await p.escape();
    await touch('touchStart', [610,400], [710,400]);
    await touch('touchMove', [670,445], [770,445]);
    await touch('touchEnd');
    expect(await p.ev('planx.editor.cam.x'), 'moves the canvas').toBeNear(60,1);
    expect(await menu(), 'no menu after pan').toBe(null);
    await touch('touchStart', [610,400], [710,400]);
    await touch('touchMove', [560,400], [760,400]);
    await touch('touchEnd');
    expect(await p.ev('planx.editor.cam.z'), 'pinch zoom').toBeNear(2,0.01);
    expect(await menu(), 'no menu after zoom').toBe(null);
    await touch('touchStart', [610,400], [710,400]);
    await sleep(460);
    await touch('touchEnd');
    expect(await menu(), 'no menu after long hold').toBe(null);
  }),

  'wide finger taps in stylus mode': inFreshTab(async p => {
    await p.waitForPanels();
    await setLab(p, 'stylusOnly', true);
    await put(p, "const it = e.newItem('rect', X, Y); b.add(it); e.setTool('smart'); e.setSelection([it.id]);");
    await p.cdp('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    const tap = async (...points) => {
      // Some tablets report a finger contact wider than 45 CSS pixels.
      const touchPoints = points.map(([x, y], id) => ({ x, y, id, radiusX: 26, radiusY: 27 }));
      await p.cdp('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints });
      await p.cdp('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await sleep(100);
    };
    const burger = '.menu-wrap button[aria-label="Меню"]';
    const expanded = () => p.ev(`document.querySelector('${burger}').getAttribute('aria-expanded')`);
    await tap(await p.at(burger));
    expect(await expanded(), 'menu opens').toBe('true');
    await tap([760, 420]);
    expect(await expanded(), 'one tap closes menu').toBe('false');
    expect(await p.ev('planx.editor.selection.size'), 'selection cleared').toBe(0);
    await tap([680, 410], [760, 410]);
    expect(await p.ev("document.querySelector('.context-menu')?.getAttribute('aria-label')"), 'board menu').toBe('Доска');
    await tap([510, 320]);
    expect(await p.ev("!!document.querySelector('.context-menu')"), 'context menu dismissed').toBe(false);
    expect(await p.ev('planx.board.list().length'), 'no accidental ink').toBe(1);
  }),

  async 'a task: put opened to its description, title then description typed in, pinned on first description; its ring makes it done or to do; opened by its arrow and renamed by double-clicking its header (to its description first, «Задача сразу целиком» off); subtasks; closed by Esc or a click elsewhere, unless «Не сворачивать»; with subtasks, done by them; «Завершить»'(p) {
    await p.ev(`(() => { const e = planx.editor; e.cam = { x: 0, y: 0, z: 1 }; e.camChanged(); e.setTool('task'); })()`);
    // (Low enough to be all on screen closed: it's put opened, by its middle.)
    await p.click([400, 400]);
    await sleep(200);
    const id = await p.ev(`planx.board.list().find((i) => i.type === 'task').id`);
    const t = () => p.ev(`planx.board.get('${id}')`);
    let it = await t();
    expect([it.tv, it.w, await p.ev(`planx.editor.editingId`) === id].join(), 'opened to its description, its title typed in').toBe('desc,494,true');
    await p.cdp('Input.insertText', { text: 'Купить молоко' });
    await p.key('Enter', 'Enter', 13);
    await sleep(100);
    expect(await p.ev('planx.editor.editingCell'), 'Enter: on to its description').toBe(0);
    await p.cdp('Input.insertText', { text: 'Два литра' });
    for (const type of ['keyDown', 'keyUp']) await p.cdp('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, ...(type === 'keyDown' && { text: '\r' }) });
    await p.cdp('Input.insertText', { text: 'и хлеб' });
    await p.key('Enter', 'Enter', 13, 2);
    await sleep(100);
    it = await t();
    expect([it.text, it.desc, it.keep, it.tv, await p.ev('planx.editor.editingId') ?? ''].join('|'), 'first description pins details on Ctrl+Enter').toBe('Купить молоко|Два литра\nи хлеб|true|desc|');
    // Where a part of it is on the screen, from its layout.
    const at = (expr) => p.ev(`(async () => { const t = planx.board.get('${id}'), l = (await import('/src/canvas/task.ts')).taskLayout(t), s = planx.editor.toScreen((${expr})(t, l)); return [s.x, s.y]; })()`);
    const menu = async (label) => {
      await p.click(await at('(t, l) => ({ x: t.x + l.menu.x + 16, y: t.y + l.menu.y + 16 })'));
      await sleep(200);
      await p.click(await p.ev(`(() => { const r = [...document.querySelectorAll('.task-pop .menu-row')].find((b) => b.textContent === '${label}').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`));
      await sleep(200);
    };
    await p.click([1100,100]);
    expect((await t()).tv, 'still open after deselection').toBe('desc');
    await menu('Закрепить подробности');
    await p.click([1100,100]);
    await sleep(450);
    expect([(await t()).tv ?? 'closed', (await t()).w].join(), 'manually unpinned').toBe('closed,293');
    const ring = await at('(t) => ({ x: t.x + 26, y: t.y + 26 })');
    await p.click(ring);
    expect((await t()).st, 'done').toBe('done');
    await sleep(450);
    await p.click(ring);
    expect((await t()).st, 'to do again').toBe('todo');
    await sleep(450);
    // Dragged by its ring or its arrow, it moves, its status and view as they were.
    for (const [part, dx] of [['(t) => ({ x: t.x + 26, y: t.y + 26 })', 60], ['(t) => ({ x: t.x + t.w - 23, y: t.y + 26 })', -60]]) {
      const x0 = (await t()).x;
      await p.drag(await at(part), (await at(part)).map((v, i) => v + (i ? 0 : dx)));
      it = await t();
      expect([it.x - x0, it.st ?? 'todo', it.tv ?? 'closed'].join(), 'dragged, not clicked').toBe(`${dx},todo,closed`);
      await sleep(450);
    }
    await p.ev(`planx.board.add(planx.editor.newItem('sticky', 1200, 1200, { id: 'over', z: 50 }))`);
    await p.click(await at('(t) => ({ x: t.x + t.w - 23, y: t.y + 26 })'));
    it = await t();
    expect([it.tv, it.w, it.z > 50].join(), 'its arrow: all of it, wider, on top').toBe('full,494,true');
    // Its blocks added by its menu (the burger at its foot): none at first; who set it and does it, by when.
    const rows = () => p.ev(`(async () => (await import('/src/canvas/task.ts')).taskLayout(planx.board.get('${id}')).rows?.map((r) => r.key).join() ?? '')()`);
    expect(await rows(), 'none at first').toBe('');
    await menu('Блок с ответственными');
    await menu('Дата завершения');
    expect(await rows(), 'who set it, does it, by when').toBe('boss,doer,due');
    expect((await t()).h, 'as tall as them').toBe(await p.ev(`(async () => (await import('/src/canvas/task.ts')).taskLayout(planx.board.get('${id}')).h)()`));
    await menu('Дата завершения');
    expect(await rows(), 'by when taken away').toBe('boss,doer');
    // «Задача сразу целиком» off: its description first, then all of it.
    await sleep(450);
    await p.click(await at('(t) => ({ x: t.x + t.w - 23, y: t.y + 26 })'));
    expect((await t()).tv ?? 'closed', 'closed by its arrow').toBe('closed');
    await setLab(p, 'taskFull', false);
    await sleep(450);
    await p.click(await at('(t) => ({ x: t.x + t.w - 23, y: t.y + 26 })'));
    expect([(await t()).tv, await rows()].join(), 'its description, what\'s ticked in its menu with it').toBe('desc,boss,doer');
    // Double-clicking empty header space edits the title without changing the view.
    await sleep(450);
    await dblClick(p, await at('(t) => ({ x: t.x + 300, y: t.y + 12 })'));
    await sleep(100);
    expect((await t()).tv, 'still open').toBe('desc');
    expect([await p.ev('planx.editor.editingId') === id, await p.ev('planx.editor.editingCell')].join(), 'editing the title').toBe('true,');
    await p.key('Enter', 'Enter', 13, 2);
    await setLab(p, 'taskFull', true);
    await sleep(450);
    await p.click(await at('(t) => ({ x: t.x + t.w - 23, y: t.y + 26 })'));
    await sleep(100);
    expect((await t()).tv, 'opened again').toBe('full');
    // Subtasks: the first added by its menu, Enter going on to the next; an empty one goes.
    await sleep(450);
    await menu('Подзадачи');
    await sleep(100);
    await p.cdp('Input.insertText', { text: 'Первая' });
    await p.key('Enter', 'Enter', 13);
    await sleep(100);
    await p.cdp('Input.insertText', { text: 'Вторая' });
    await p.key('Enter', 'Enter', 13);
    await sleep(100);
    await p.key('Escape', 'Escape', 27);
    await sleep(100);
    it = await t();
    expect([it.subs.map((s) => s.t).join(), it.tv ?? 'closed'].join('|'), 'two, the empty third gone; Esc: closed').toBe('Первая,Вторая|closed');
    // «Не сворачивать» ticked: not closed by Esc, nor by a click elsewhere. (Its top near the screen's,
    // for all of it to be on it.)
    await p.ev(`(() => { const e = planx.editor; e.cam = { x: 0, y: 60 - planx.board.get('${id}').y, z: 1 }; e.camChanged(); })()`);
    await sleep(450);
    await p.click(await at('(t) => ({ x: t.x + t.w - 23, y: t.y + 26 })'));
    await sleep(450);
    await menu('Закрепить подробности');
    expect((await t()).keep, 'pinned via the menu').toBe(true);
    await p.ev(`planx.board.add(planx.editor.newItem('sticky', planx.board.get('${id}').x, planx.board.get('${id}').y, { id: 'atop' }))`);
    expect(await p.ev(`planx.board.list().at(-1).id`), 'over what is put later').toBe(id);
    await p.ev(`planx.board.remove(['atop'])`);
    await p.key('Escape', 'Escape', 27);
    await p.click([1100, 100]);
    await sleep(100);
    expect((await t()).tv, 'still open after Esc and a click elsewhere').toBe('full');
    await menu('Закрепить подробности');
    await sleep(100);
    await p.click([1100, 100]);
    await sleep(100);
    expect((await t()).tv ?? 'closed', 'unpinned: closed by a click elsewhere').toBe('closed');
    await sleep(450);
    await p.click(await at('(t) => ({ x: t.x + t.w - 23, y: t.y + 26 })'));
    await sleep(100);
    await p.click(await at('(t, l) => ({ x: t.x + 56, y: t.y + l.subs[0] + 11 })'));
    expect((await t()).subs.map((s) => !!s.done).join(), 'the first ticked off').toBe('true,false');
    it = await t();
    expect(it.h, 'as tall as all of it').toBe(await p.ev(`(async () => (await import('/src/canvas/task.ts')).taskLayout(planx.board.get('${id}')).h)()`));
    // The main checkbox completes the remaining subtasks in one undo step.
    await p.click(await at('(t) => ({ x: t.x + 26, y: t.y + 26 })'));
    expect((await t()).subs.map((s) => !!s.done).join(), 'all completed').toBe('true,true');
    await p.ev('planx.board.undo()');
    expect((await t()).subs.map((s) => !!s.done).join(), 'previous progress restored').toBe('true,false');
    // The separate «Завершить» button still requires completed subtasks.
    await sleep(450);
    await menu('Кнопки');
    await sleep(450);
    await p.click(await at('(t, l) => ({ x: t.x + l.finish.x + 20, y: t.y + l.finish.y + 16 })'));
    await sleep(100);
    it = await t();
    expect([it.st ?? 'todo', it.tv, await p.ev(`document.querySelector('.tip.task-tip')?.textContent`)].join('|'), 'not done, said why')
      .toBe('todo|full|Задачу можно выполнить, только выполнив все подзадачи');
    await sleep(450);
    await p.click(await at('(t, l) => ({ x: t.x + 56, y: t.y + l.subs[1] + 11 })'));
    expect(await p.ev(`(async () => (await import('/src/canvas/task.ts')).statusOf(planx.board.get('${id}')))()`), 'done with them all').toBe('done');
    await sleep(450);
    await p.click(await at('(t, l) => ({ x: t.x + l.finish.x + 20, y: t.y + l.finish.y + 16 })'));
    it = await t();
    expect([it.st, it.tv ?? 'closed', it.w, it.h].join(), '«Завершить»: done and closed').toBe('done,closed,293,52');
    // Done, its ring makes it to do again: the last subtask to do again.
    await sleep(450);
    await p.click(await at('(t) => ({ x: t.x + 26, y: t.y + 26 })'));
    expect(await p.ev(`(async () => { const t = planx.board.get('${id}'); return (await import('/src/canvas/task.ts')).statusOf(t) + ',' + t.subs.map((s) => !!s.done).join(); })()`), 'to do again').toBe('doing,true,false');
    // The same gesture on a closed task renames it in place.
    await sleep(450);
    await dblClick(p, await at('(t) => ({ x: t.x + 210, y: t.y + 12 })'));
    await sleep(100);
    expect((await t()).tv ?? 'closed', 'still closed').toBe('closed');
    await p.cdp('Input.insertText', { text: 'Купить хлеб' });
    await p.key('Enter', 'Enter', 13, 2);
    await sleep(100);
    expect((await t()).text, 'renamed from the header').toBe('Купить хлеб');
    await sleep(450);
    await dblClick(p, await at('(t) => ({ x: t.x + 70, y: t.y + 26 })'));
    await sleep(100);
    expect([await p.ev('planx.editor.editingId') === id, await p.ev('planx.editor.editingCell')].join(), 'its title typed in').toBe('true,');
  },

  async 'tasks of before become tasks of now: a ticked card done, a built-in one by its title and note'(p) {
    await p.ev(`(() => { const e = planx.editor, b = planx.board;
      b.add(e.newItem('task', 100, 100, { id: 'old', w: 180, h: 110, text: 'Старая', done: true }));
      b.add(e.newItem('frame', 400, 100, { id: 'bi', w: 335, h: 410, inst: '@task-later', members: [], text: 'Задача' }));
      b.add(e.newItem('text', 460, 160, { id: 'bi~@task-title', host: 'bi', from: '@task-title', text: 'Позвонить' }));
      b.add(e.newItem('text', 460, 200, { id: 'bi~@task-note', host: 'bi', from: '@task-note', text: 'Вечером' })); })()`);
    await sleep(800);
    const old = await p.ev(`(async () => { const t = planx.board.get('old'); return [(await import('/src/canvas/task.ts')).statusOf(t), t.h].join(); })()`);
    expect(old, 'done, as tall as a closed one').toBe('done,52');
    const bi = await p.ev(`(() => { const t = planx.board.get('bi'); return [t.type, t.text, t.desc, t.st, t.inst ?? '', planx.board.list().filter((i) => i.host === 'bi').length].join(); })()`);
    expect(bi, 'made a task in its place').toBe('task,Позвонить,Вечером,todo,,0');
  },

  async 'a frame folds and unfolds from the panel, ignores double clicks on its body and keeps title editing'(p) {
    const ids = await put(p, `
      const f = e.newItem('frame', X, Y, { w: 400, h: 300, members: [] }), s = e.newItem('sticky', X + 60, Y + 60), o = e.newItem('sticky', X + 600, Y + 60);
      b.add(f); b.add(s); b.add(o); b.update(f.id, { members: [s.id] });
      b.addLink({ id: 'link-1', from: s.id, to: o.id });
      return { f: f.id, s: s.id, o: o.id };`);
    await sleep(200);
    const twice = async (at) => { await p.mouse('mouseMoved', ...at); for (const _ of [0, 1]) { await p.mouse('mousePressed', ...at); await p.mouse('mouseReleased', ...at); } await sleep(300); };
    const toggle = async () => {
      const control = '.bar.panel:not(.gone) [data-key="fold"]';
      await until(() => p.rect(control), 'frame fold button');
      await p.click(await p.at(control));
      await sleep(300);
    };
    const o = await origin(p);
    await twice(await screen(p, o.x + 300, o.y + 220));
    expect(await p.ev(`!!planx.board.get('${ids.f}').fold`), 'body double click keeps it open').toBe(false);
    expect(await p.ev('planx.editor.editingId'), 'body does not edit the title').toBe(null);
    await toggle();
    expect(await p.ev(`!!planx.board.get('${ids.f}').fold`), 'folded').toBeTruthy();
    expect(await p.ev(`planx.editor.shown().some((i) => i.id === '${ids.s}')`), 'its sticky out of sight').toBeFalsy();
    expect(await p.ev(`planx.editor.shownLinks()[0].from`), 'the link starts at the bar').toBe(ids.f);
    // On the bar: the eye, at its right end.
    const bar = await p.ev(`planx.board.get('${ids.f}')`);
    await p.click(await screen(p, bar.x + bar.w - 20 - 12, bar.y + bar.h / 2));
    expect(!!(await p.rect('.peek')), 'the look into it opens').toBeTruthy();
    await p.escape();
    expect(!!(await p.rect('.peek')), 'and closes on Esc').toBeFalsy();
    await p.click(await screen(p, bar.x + bar.w - 32, bar.y + bar.h / 2));
    await p.click(await p.at('.peek-head .btn'));
    expect(!!await p.rect('.peek'), 'unfold closes preview').toBe(false);
    expect(await p.ev(`planx.board.get('${ids.f}').w`), 'unfold restores original width').toBe(400);
    await p.ev(`planx.editor.setFolded('${ids.f}', true)`);
    await sleep(400);
    await twice(await screen(p, bar.x + 40, bar.y + bar.h / 2));
    expect(await p.ev(`!!planx.board.get('${ids.f}').fold`), 'bar double click keeps it folded').toBe(true);
    expect(await p.ev('planx.editor.editingId'), 'bar does not edit the title').toBe(null);
    await toggle();
    const f = await p.ev(`planx.board.get('${ids.f}')`);
    expect(!!f.fold, 'unfolded').toBeFalsy();
    expect(f.w, 'its size back').toBe(400);
    // A double click on its title over it opens that for typing instead.
    await sleep(400);
    await twice(await screen(p, o.x + 20, o.y - 12));
    expect(await p.ev('planx.editor.editingId'), 'the title open for typing').toBe(ids.f);
    expect(await p.ev(`!!planx.board.get('${ids.f}').fold`), 'not folded').toBeFalsy();
  },

  async 'a locked frame leaves dragged, created and pasted items free on top'(p) {
    await p.waitForPanels();
    await put(p, `
      e.cam = {x:0,y:0,z:1}; e.camChanged();
      b.add(e.newItem('frame',200,150,{id:'back',w:540,h:420,members:undefined}));
      b.add(e.newItem('sticky',240,200,{id:'inside',w:80,h:80}));
      b.add(e.newItem('sticky',850,320,{id:'free',w:80,h:80}));
      e.setSelection(['back']);
    `);
    const lock = '.panel:not(.gone) button[aria-label^="Закрепить"]';
    await until(() => p.rect(lock), 'frame lock');
    await p.click(await p.at(lock));
    const contents = () => p.ev("planx.board.get('back').members?.join()");
    expect(await contents(), 'lock remembers the old frame contents').toBe('inside');
    await p.drag([890,360], [530,360]);
    expect(await p.ev("planx.board.get('free').x"), 'dropped over frame').toBeNear(490, 2);
    await p.drag([530,360], [610,440]);
    expect(await p.ev("planx.board.get('free').x"), 'still movable').toBeNear(570, 2);
    await put(p, `
      e.addItem(e.newItem('rect',350,220,{id:'new',w:60,h:60}));
      e.pointerAt = {x:400,y:450};
      e.pasteHere(JSON.stringify({items:[b.get('new')],links:[]}));
    `);
    expect(await p.ev("planx.board.list().filter(i=>i.type==='rect' && i.x===370).length"), 'pasted over frame').toBe(1);
    expect(await contents(), 'only original content belongs to the frame').toBe('inside');
  },

  async 'a frame stays below its contents and rejects nested frames'(p) {
    // Drawing inside an existing frame must leave its contents intact.
    const o = await origin(p), a = await screen(p, o.x, o.y), b = await screen(p, o.x + 500, o.y + 360);
    await p.key('f', 'KeyF', 70);
    await p.drag(a, b);
    await p.escape();
    await p.escape();
    await p.make('sticky', await screen(p, o.x + 400, o.y + 80));
    // (Nothing picked: with the sticky picked, F would put a frame round it, «Фрейм вокруг выделенного».)
    await p.ev('planx.editor.setSelection([])');
    await p.key('f', 'KeyF', 70);
    await p.drag(await screen(p, o.x + 40, o.y + 140), await screen(p, o.x + 300, o.y + 330));
    await p.escape();
    await p.escape();
    const ids = await p.ev(`(() => {
      const items = planx.editor.shown();
      const frames = items.filter(i => i.type === 'frame');
      return { count: frames.length, outer: frames[0].id, s: items.find(i => i.type === 'sticky').id,
        below: items.indexOf(frames[0]) < items.findIndex(i => i.type === 'sticky') };
    })()`);
    expect(ids.count, 'nested frame rejected').toBe(1);
    expect(ids.below, 'frame below sticky').toBe(true);
    // Older boards can still contain nested frames. Load one directly to check
    // stacking and picking without going through the now restricted drawing tool.
    await p.ev(`(() => {
      const outer = planx.board.get('${ids.outer}');
      const inner = planx.editor.newItem('frame', outer.x + 40, outer.y + 140,
        { id: 'legacy-inner', w: 260, h: 190, z: outer.z - 1, members: [] });
      planx.board.add(inner);
      planx.board.update(outer.id, { members: [...(outer.members ?? []), inner.id] });
    })()`);
    const order = await p.ev('planx.editor.shown().map(i => i.id)');
    expect(order.indexOf(ids.outer) < order.indexOf('legacy-inner'), 'outer below legacy inner').toBe(true);
    await p.click(await screen(p, o.x + 200, o.y + 250));
    expect(await p.ev('[...planx.editor.selection].join()'), 'legacy inner frame picked').toBe('legacy-inner');
    // Brought to the top of the stack, the outer frame still lies under the sticky.
    await p.ev(`planx.board.update('${ids.outer}', { z: planx.board.maxZ() + 1 })`);
    const now = await p.ev(`planx.editor.shown().map((i) => i.id)`);
    expect(now.indexOf(ids.outer) < now.indexOf(ids.s), 'still under the sticky').toBe(true);
  },

  async 'the frame button with something picked puts a frame round it, one item as well'(p) {
    const o = await origin(p);
    await p.make('sticky', await screen(p, o.x + 200, o.y + 200));
    const s = await p.ev(`planx.board.list().find((i) => i.type === 'sticky')`);
    await p.ev(`planx.editor.setSelection(['${s.id}'])`);
    await p.click(await p.at('.tools [data-key="frames"]'));
    await p.escape();
    const f = await p.ev(`planx.board.list().find((i) => i.type === 'frame')`);
    expect(!!f, 'a frame made').toBe(true);
    expect(f.members.join(), 'the sticky in it').toBe(s.id);
    expect(f.x < s.x && f.y < s.y && f.x + f.w > s.x + s.w && f.y + f.h > s.y + s.h, 'round it').toBe(true);
    // With nothing picked, the button picks the frame tool instead.
    await p.ev(`planx.editor.setSelection([])`);
    await p.click(await p.at('.tools [data-key="frames"]'));
    expect(await p.ev('planx.editor.tool'), 'the frame tool').toBe('frame');
  },

  async 'a mind map node framed by the frame button goes in with all its branches'(p) {
    await p.make('mind', await screen(p, (await origin(p)).x + 150, (await origin(p)).y + 150));
    await p.escape();
    const root = await p.ev(`planx.board.list().find((i) => i.type === 'mind').id`);
    await p.ev(`(() => { const e = planx.editor; e.addMindNode('${root}', 'child'); e.addMindNode('${root}', 'child'); })()`);
    const kid = await p.ev(`planx.board.list().find((i) => i.parent === '${root}').id`);
    await p.ev(`planx.editor.addMindNode('${kid}', 'child')`);
    await p.escape();
    await p.ev(`planx.editor.setSelection(['${root}'])`);
    await p.click(await p.at('.tools [data-key="frames"]'));
    await p.escape();
    const f = await p.ev(`planx.board.list().find((i) => i.type === 'frame')`);
    // The topic in it (its branches go wherever it goes), and all of them inside its box.
    expect(f.members.join(), 'the topic in it').toBe(root);
    const outside = await p.ev(`planx.board.list().filter((i) => i.type === 'mind' && !(i.x > ${f.x} && i.y > ${f.y} && i.x + i.w < ${f.x + f.w} && i.y + i.h < ${f.y + f.h})).length`);
    expect(outside, 'all of them inside it').toBe(0);
    // Sample the straight branch against the opaque frame just above it.
    await p.ev(`(async () => {
      const e = planx.editor, m = await import('/src/model/mind.ts'), parent = e.board.get('${kid}');
      const child = e.board.list().find(i => i.parent === parent.id);
      const pt = m.branchBase(parent, m.mindWay(child, parent));
      e.setSelection([]); e.hotPlus = null;
      e.cam = { x: 500 - pt.x, y: 350 - pt.y, z: 1 }; e.camChanged();
    })()`);
    await sleep(300);
    expect(await p.ev(`(() => {
      const canvas = planx.editor.canvas, k = canvas.width / canvas.clientWidth;
      const pixel = y => canvas.getContext('2d').getImageData(Math.round(500*k), Math.round(y*k), 1, 1).data;
      const line = pixel(350), paper = pixel(344);
      return [0,1,2].some(i => Math.abs(line[i] - paper[i]) > 15);
    })()`), 'branch visible over the frame').toBe(true);
  },

  async 'text panel reads headings and selected document fragments'(p) {
    await put(p, `
      b.add(e.newItem('page', X, Y, { id:'doc', fs:16, text:'Title\\nWord sample',
        rs:[{s:5,e:6,h:1},{s:6,e:10,fs:24,c:'red',i:true,b:true}] }));
      e.startEditing('doc', null, 'end');`);
    await sleep(500);
    const pick = async (row, whole) => {
      await p.ev(`(() => {
        const el = document.querySelector('.rich-edit').children[${row}], r = document.createRange();
        r.selectNodeContents(${whole} ? el : el.firstChild);
        const s = getSelection(); s.removeAllRanges(); s.addRange(r);
      })()`);
      await sleep(150);
      return p.ev("Array.from(document.querySelectorAll('.tfmt .fpick, .tfmt .fb.on'), el => el.textContent || el.getAttribute('aria-label')).join()");
    };
    expect(await pick(0, true), 'heading size and weight').toBe('Inter,Заголовок 1,28,Жирный');
    expect(await pick(1, false), 'formatted word').toBe('Inter,Обычный,24,Жирный,Курсив');
    expect(await pick(1, true), 'mixed paragraph').toBe('Inter,Обычный,—');
  },

  async 'text panel reads cell formatting, mixed values and local opacity'(p) {
    await p.waitForPanels();
    await put(p, `
      const look = { ff:'onest', fs:24, fi:true, fu:true, fx:true, tc:'red', to:.6, mk:'blue', mo:.7, ls:'number' };
      b.add(e.newItem('table', X, Y, { id:'fmt', cols:[170,170], rows:[80], w:340, h:80,
        cells:['One','Two'], cellFmt:[look,{fi:true,tc:'blue'}] }));
      e.setSelection(['fmt']); e.pickCell(0,'one');`);
    await sleep(350);
    await p.click(await p.at('.bar.panel button[aria-label="Текст и шрифт"]'));
    await sleep(500);
    const text = () => p.ev("Array.from(document.querySelectorAll('.tfmt .fpick'), x => x.textContent).join()");
    const lit = () => p.ev("Array.from(document.querySelectorAll('.tfmt .fb.on'), x => x.getAttribute('aria-label')).join()");
    expect(await text(), 'cell font and size').toBe('Onest,Обычный,24');
    expect(await lit(), 'cell toggles').toBe('Курсив,Подчёркнутый,Зачёркнутый,Список');
    for (const [label, color, opacity] of [['Цвет текста','red',60], ['Выделение цветом','blue',70]]) {
      const button = '.tfmt button[aria-label="' + label + '"]';
      await p.click(await p.at(button));
      expect(await p.ev("document.querySelector('.tfmt .sw.on')?.getAttribute('aria-label')"), 'cell swatch').toBe(label + ': ' + color);
      expect(await p.ev("document.querySelector('.tfmt input[type=range]').value"), 'cell opacity').toBe(String(opacity));
      await p.ev(`(() => { const input = document.querySelector('.tfmt input[type=range]');
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, '30');
        input.dispatchEvent(new Event('input', { bubbles:true })); })()`);
      await p.click(await p.at(button));
    }
    expect(await p.ev("(()=>{const t=planx.board.get('fmt'),[a,b]=t.cellFmt;return [a.to,a.mo,b.to,b.mo,t.to,t.mo].join()})()"), 'only selected cell').toBe('0.3,0.3,,,,');
    await p.ev("planx.editor.pickCell(1,'range')");
    await sleep(200);
    expect(await text(), 'no misleading defaults').toBe('—,—,—');
    expect(await lit(), 'only shared formatting lit').toBe('Курсив');
  },

  async 'shared resize handle switches proportions live with Shift'(p) {
    await put(p, `
      b.add(e.newItem('rect', X, Y, {id:'a', w:100, h:100}));
      b.add(e.newItem('sticky', X+150, Y+50, {id:'b', w:100, h:100}));
      e.setSelection(['a','b']);`);
    const handle = () => p.ev("import('/src/labs/multi.ts').then(m => m.groupHandle(planx.editor))");
    expect(await handle(), 'no handle by default').toBe(null);
    await setLab(p, 'multi', true);
    await p.waitForPanels();
    const size = () => p.ev(`(() => {
      const a = planx.board.get('a'), b = planx.board.get('b');
      return [a.w, a.h, b.x-a.x, b.y-a.y, b.w, b.h].join();
    })()`);
    const shift = down => p.cdp('Input.dispatchKeyEvent', { type: down ? 'keyDown' : 'keyUp',
      key: 'Shift', code: 'ShiftLeft', windowsVirtualKeyCode: 16, modifiers: down ? 8 : 0 });
    const h = await handle(), x = h.x + h.w/2, y = h.y + h.h/2;
    await p.mouse('mousePressed', x, y);
    await p.mouse('mouseMoved', x+250, y);
    expect(await size(), 'width only by default').toBe('200,100,300,50,200,100');
    await shift(true);
    expect(await size(), 'Shift keeps proportions').toBe('200,200,300,100,200,200');
    await shift(false);
    expect(await size(), 'independent axes restored').toBe('200,100,300,50,200,100');
    await p.mouse('mouseMoved', x+250, y-75);
    await p.mouse('mouseReleased', x+250, y-75);
    expect(await size(), 'free resize').toBe('200,50,300,25,200,50');
    await p.key('z', 'KeyZ', 90, 4);
    await sleep(200);
    expect(await size(), 'undo the whole drag').toBe('100,100,150,50,100,100');
  },

  async 'shared resize edges ignore sideways motion and Shift keeps proportions'(p) {
    await setLab(p, 'multi', true);
    await put(p, `
      b.add(e.newItem('rect', X, Y, {id:'a', w:100, h:100}));
      b.add(e.newItem('rect', X+150, Y+50, {id:'b', w:100, h:100}));
      e.setSelection(['a','b']);`);
    await p.waitForPanels();
    const bounds = () => p.ev(`(() => {
      const e = planx.editor, a = planx.board.get('a'), b = planx.board.get('b');
      const p = e.toScreen(a), q = e.toScreen({ x:b.x+b.w, y:b.y+b.h });
      return [p.x,p.y,q.x,q.y].map(Math.round).join();
    })()`);
    await p.drag([297,275],[247,305]);
    expect(await bounds(), 'left edge, right fixed').toBe('250,200,550,350');
    await p.drag([400,353],[465,413]);
    expect(await bounds(), 'bottom edge, top fixed').toBe('250,200,550,410');
    await p.drag([553,305],[453,340],{modifiers:8});
    expect(await bounds(), 'right edge with Shift, opposite midpoint fixed').toBe('250,235,450,375');
  },

  async 'text panel reads the actual font and toggles across shapes and sticky notes'(p) {
    await setLab(p, 'multi', true);
    await put(p, `
      const style = {text:'Test', fs:18, fi:true, fu:true, tc:'blue'};
      b.add(e.newItem('sticky', X, Y, {id:'s', ...style, ff:'inter'}));
      b.add(e.newItem('rect', X+240, Y, {id:'r', ...style, fw:700}));
      e.setSelection(['s','r']);`);
    await sleep(400);
    await p.click(await p.at('.bar.panel button[aria-label="Текст и шрифт"]'));
    await sleep(450);
    expect(await p.ev("document.querySelector('.tfmt .fpick').textContent"), 'shared implicit Inter').toBe('Inter');
    expect(await p.ev("Array.from(document.querySelectorAll('.tfmt .fb.on'), x=>x.getAttribute('aria-label')).join()"), 'shared toggles').toBe('Курсив,Подчёркнутый');
    await p.click(await p.at('.tfmt button[aria-label="Курсив"]'));
    expect(await p.ev("planx.board.list().some(it=>it.fi)"), 'removed on both').toBe(false);
  },

  async 'table header bold follows the edited cell and selected cells'(p) {
    await p.waitForPanels();
    await setLab(p, 'textButton', true);
    await p.ev(`(async () => {
      const { freshTable } = await import('/src/model/table.ts');
      const e = planx.editor;
      e.needsFit = false;
      e.cam = { x: 0, y: 0, z: 1 }; e.camChanged();
      planx.board.add(e.newItem('table', 300, 260, { ...freshTable(), id: 'tbl' }));
    })()`);
    const button = '.tfmt button[aria-label="Жирный"]';
    const pressed = () => p.ev(`document.querySelector('${button}')?.getAttribute('aria-pressed')`);
    const weight = () => p.ev("getComputedStyle(document.querySelector('textarea.text-edit')).fontWeight");
    await dblClick(p, [350, 280]);
    await sleep(350);
    await p.cdp('Input.insertText', { text: 'Название' });
    expect(await weight(), 'header starts bold').toBe('700');
    expect(await pressed(), 'bold lit when typing').toBe('true');
    await p.click(await p.at(button));
    expect(await weight(), 'one click removes bold while typing').toBe('500');
    expect(await pressed(), 'bold off while typing').toBe('false');
    await p.click(await p.at(button));
    await p.escape();
    await sleep(550);
    await p.click([350, 280]);
    await sleep(350);
    await p.click(await p.at('.bar.panel button[aria-label="Текст и шрифт"]'));
    await sleep(400);
    expect(await pressed(), 'bold lit for selected header cell').toBe('true');
    await p.click(await p.at(button));
    expect(await pressed(), 'bold off for selected header cell').toBe('false');
    expect(await p.ev("planx.board.get('tbl').cellFmt.slice(0, 2).map(f=>f.fw).join()"), 'only this cell changed').toBe('500,700');
    await p.ev("planx.editor.pickCell(1, 'range')");
    await sleep(100);
    expect(await pressed(), 'mixed weights are not all bold').toBe('false');
    await p.click(await p.at(button));
    expect(await pressed(), 'both bold').toBe('true');
    await p.click(await p.at(button));
    expect(await p.ev("planx.board.get('tbl').cellFmt.slice(0, 3).map(f=>f.fw).join()"), 'remove bold only in selected cells').toBe('500,500,700');
  },

  async 'Tab while typing in a table cell goes on to the next cell, Shift+Tab back'(p) {
    const id = await put(p, `const t = e.newItem('table', X, Y, { cols: [120, 120], rows: [40, 40], cells: Array(4).fill(''), w: 240, h: 80 }); b.add(t); return t.id;`);
    await p.ev(`planx.editor.startEditing('${id}', 0)`);
    await sleep(200);
    await p.cdp('Input.insertText', { text: 'a' });
    await p.key('Tab', 'Tab', 9);
    expect(await p.ev('planx.editor.editingCell'), 'the next cell').toBe(1);
    await p.cdp('Input.insertText', { text: 'b' });
    await p.key('Tab', 'Tab', 9);
    expect(await p.ev('planx.editor.editingCell'), 'on to the next row').toBe(2);
    await p.key('Tab', 'Tab', 9, 8);
    expect(await p.ev('planx.editor.editingCell'), 'back').toBe(1);
    await p.escape();
    expect((await p.ev(`planx.board.get('${id}').cells`)).join(','), 'what was typed kept').toBe('a,b,,');
  },

  async 'component exit: the tick restores the first instance and a duplicate follows the component except for overrides'(p) {
    const ids = await put(p, `const a = e.newItem('sticky', X, Y, { text: 'Привет' }), c = e.newItem('rect', X + 200, Y, { text: 'Кнопка' });
      b.add(a); b.add(c); e.setSelection([a.id, c.id]); return { a: a.id, c: c.id };`);
    await p.itemMenu('Сделать компонентом');
    await p.ev('planx.editor.stopEditing()');
    const comp = await p.ev(`planx.board.list().find((i) => i.comp)`);
    expect(comp?.members?.length, 'a component round both').toBe(2);
    await p.ev(`planx.editor.setSelection(['${comp.id}'])`);
    await sleep(200);
    // (Its tick by what it holds, 20 in from its frame all round.)
    await p.click(await screen(p, comp.x + comp.w, comp.y + 30));
    await sleep(200);
    const inst = await p.ev(`planx.board.list().find((i) => i.inst === '${comp.id}')`);
    const copy = (k) => p.ev(`planx.board.get('${inst.id}~${k}')`);
    // The first tick creates an instance. Editing that same component reuses it.
    expect(await p.ev(`(() => { const c = planx.board.get('${comp.id}'); return !!c.stowed && !planx.editor.shown().some((i) => i.id === c.id); })()`), 'the component put away').toBe(true);
    expect(await p.ev(`[...planx.editor.selection].join()`), 'the instance picked').toBe(inst.id);
    await p.ev(`planx.editor.goToComponent('${inst.id}')`);
    await sleep(800);
    const back = await p.ev(`planx.board.get('${comp.id}')`);
    expect(!back.stowed, 'brought back').toBe(true);
    await p.click(await screen(p, back.x + back.w, back.y + 30));
    await sleep(200);
    expect(await p.ev(`planx.board.get('${comp.id}').stowed && !planx.board.get('${inst.id}').stowed`), 'tick restores original instance').toBe(true);
    expect(await p.ev(`planx.board.list().filter(i => i.inst === '${comp.id}').length`), 'no extra instance on exit').toBe(1);
    expect(await p.ev(`[...planx.editor.selection].join()`), 'original instance selected').toBe(inst.id);
    await p.key('d', 'KeyD', 68, 4);
    await until(() => p.ev(`planx.board.list().filter(i => i.inst === '${comp.id}').length === 2`), 'duplicate instance');
    expect(await p.ev(`planx.board.list().filter((i) => i.inst === '${comp.id}').length`), 'a second instance').toBe(2);
    expect(await p.ev(`planx.board.list().filter((i) => i.inst === '${comp.id}').every((i) => i.w === ${comp.w})`), 'as big as the component unfolded').toBe(true);
    expect((await copy(ids.a))?.text, 'a copy of the sticky in the instance').toBe('Привет');
    // Changed in the component, changed in the instance; a change undone, undone there too.
    await p.ev(`planx.editor.setSelection([]); planx.board.update('${ids.a}', { text: 'Новое', color: 'pink' })`);
    await sleep(100);
    expect((await copy(ids.a)).color, 'its colour followed').toBe('pink');
    await p.key('z', 'KeyZ', 90, 4);
    await sleep(100);
    expect((await copy(ids.a)).text, 'and was undone with it').toBe('Привет');
    // Its own text, typed into the copy, stays; its colour still follows.
    await p.ev(`planx.board.update('${inst.id}~${ids.a}', { text: 'Своё' })`);
    await p.ev(`planx.board.update('${ids.a}', { text: 'Ещё', color: 'blue' })`);
    await sleep(100);
    const c = await copy(ids.a);
    expect(c.text + ' ' + c.color, 'its own text kept, the colour followed').toBe('Своё blue');
    // A click on a copy picks the whole instance.
    const at = await screen(p, c.x + 50, c.y + 50);
    await p.ev(`planx.editor.setSelection([])`);
    await p.click(at);
    expect(await p.ev(`[...planx.editor.selection].join()`), 'the instance picked').toBe(inst.id);
    // Deleted and the deleting undone, it's back with its own text.
    await p.key('Delete', 'Delete', 46);
    expect(await copy(ids.a), 'gone with it').toBe(undefined);
    await p.key('z', 'KeyZ', 90, 4);
    await sleep(100);
    expect((await copy(ids.a))?.text, 'back, its own text too').toBe('Своё');
  },

  async 'a picked link\'s panel has its three ways of running: smooth, right angles, straight'(p) {
    await put(p, `const a = e.newItem('sticky', X, Y), c = e.newItem('sticky', X + 420, Y + 260); b.add(a); b.add(c);
      b.addLink({ id: 'L1', from: a.id, to: c.id, fromSide: 'right', toSide: 'left' });`);
    await p.ev(`planx.editor.setSelection(['L1'])`);
    await sleep(300);
    expect(await p.ev(`document.querySelector('.bar.panel button[aria-label="Плавная линия"]')?.getAttribute('aria-pressed')`), 'smooth at first').toBe('true');
    await p.click(await p.at('.bar.panel button[aria-label="Линия с прямыми углами"]'));
    expect(await p.ev(`planx.board.getLink('L1').style`), 'right angles').toBe('elbow');
    // Picked by a click on its corner, where only a right-angled line runs.
    const corner = await p.ev(`(async () => { const g = await import('/src/canvas/geometry.ts'); const sh = g.linkShape(planx.board.getLink('L1'), (k) => planx.board.get(k)); const s = planx.editor.toScreen(sh.pts[1]), c = planx.editor.canvas.getBoundingClientRect(); return [s.x + c.left, s.y + c.top]; })()`);
    await p.ev(`planx.editor.setSelection([])`);
    await p.click(corner);
    expect(await p.ev(`[...planx.editor.selection].join()`), 'picked on its corner').toBe('L1');
    await p.click(await p.at('.bar.panel button[aria-label="Прямая линия"]'));
    expect(await p.ev(`planx.board.getLink('L1').style`), 'straight').toBe('straight');
    // A link drawn next, from a sticky's blue dot, runs the same way.
    const a = await p.ev(`planx.board.getLink('L1').from`), d = await p.ev(`(() => { const e = planx.editor, { x: X, y: Y } = e.toWorld(300, 560); const d = e.newItem('sticky', X, Y); planx.board.add(d); return d; })()`);
    await p.ev(`planx.editor.setSelection(['${a}'])`);
    await sleep(300);
    const dot = await p.ev(`(async () => { const g = await import('/src/canvas/geometry.ts'), e = planx.editor; const q = g.sidePoint(planx.board.get('${a}'), 'bottom', 16 / e.cam.z); const s = e.toScreen(q), c = e.canvas.getBoundingClientRect(); return [s.x + c.left, s.y + c.top]; })()`);
    await p.drag(dot, await screen(p, d.x + 80, d.y + 80));
    expect(await p.ev(`planx.board.linkList().find((l) => l.to === '${d.id}')?.style`), 'the new one straight too').toBe('straight');
    await p.ev(`planx.editor.setSelection(['L1'])`);
    await sleep(300);
    await p.click(await p.at('.bar.panel button[aria-label="Плавная линия"]'));
    expect(await p.ev(`planx.board.getLink('L1').style ?? null`), 'smooth again').toBe(null);
  },

  async 'a connector between stickers above a table stays visible and clickable over the cells'(p) {
    await p.waitForPanels();
    await put(p, `
      e.cam = { x:0, y:0, z:1 }; e.camChanged();
      const pair = (id, y, drop) => {
        b.add(e.newItem('sticky', 320, y, { id:id+'L', w:120, h:120, color:'blue' }));
        b.add(e.newItem('sticky', 640, y+drop, { id:id+'R', w:120, h:120, color:'green' }));
        b.addLink({ id, from:id+'R', to:id+'L', fromSide:'left', toSide:'right', lw:4, color:'#e53524' });
      };
      pair('below', 422, 0);
      b.add(e.newItem('table', 220, 245, { id:'table', w:660, h:334, cols:[220,220,220],
        rows:[48,130,156], cells:['Пн','Вт','Ср','1','2','3','4','5','6'] }));
      pair('above', 210, 120);
      e.setSelection(['table']);
    `);
    await sleep(300);
    const visible = y => p.ev(`(() => {
      const c = planx.editor.canvas, k = c.width / c.clientWidth;
      const [r,g] = c.getContext('2d').getImageData(Math.floor(540*k), Math.floor(${y}*k), 1, 1).data;
      return r - g > 80;
    })()`);
    expect(await visible(330), 'full colour above the table').toBe(true);
    expect(await visible(482), 'lower connector stays behind the table').toBe(false);
    await p.mouse('mouseMoved', 540, 330);
    expect(await p.ev('planx.editor.hotLink'), 'connector over a selected table').toBe('above');
    await p.click([540,330]);
    expect(await p.ev('[...planx.editor.selection].join()'), 'click selects connector').toBe('above');
    // Detach one end at the same coordinates. The invisible point must not lower the line.
    await put(p, `
      e.setSelection([]);
      const to = e.addLineEnd({ x:440, y:270 });
      b.relink('above', { from:'aboveR', to, fromSide:'left', toSide:'right' });
    `);
    await p.mouse('mouseMoved', 180, 150);
    await sleep(250);
    expect(await visible(330), 'loose connector stays above the same table').toBe(true);
    await p.click([540,330]);
    expect(await p.ev('[...planx.editor.selection].join()'), 'click selects loose connector').toBe('above');
    await p.ev(`(() => {
      const e = planx.editor;
      e.setSelection([]);
      e.board.relink('above', { from:'aboveR', to:'aboveL', fromSide:'left', toSide:'right' });
      e.board.update('aboveL', { z:e.board.get('table').z - 1 });
    })()`);
    await sleep(250);
    expect(await visible(330), 'one end behind the table lowers the connector').toBe(false);
    await p.click([540,330]);
    expect(await p.ev('[...planx.editor.selection].join()'), 'cell is now on top').toBe('table');
  },

  async 'a link is faintly lit under the pointer, and its arrowhead dragged onto another item leads it there'(p) {
    const ids = await put(p, `const a = e.newItem('sticky', X, Y), c = e.newItem('sticky', X + 420, Y), d = e.newItem('sticky', X + 420, Y + 280); b.add(a); b.add(c); b.add(d);
      b.addLink({ id: 'L1', from: a.id, to: c.id, fromSide: 'right', toSide: 'left' }); return { d: d.id };`);
    const pts = await p.ev(`(async () => { const g = await import('/src/canvas/geometry.ts'); return g.linkShape(planx.board.getLink('L1'), (k) => planx.board.get(k)).pts.map((q) => { const s = planx.editor.toScreen(q), c = planx.editor.canvas.getBoundingClientRect(); return [s.x + c.left, s.y + c.top]; }); })()`);
    await p.mouse('mouseMoved', ...pts[12]);
    expect(await p.ev('planx.editor.hotLink'), 'lit').toBe('L1');
    const d = await p.ev(`planx.board.get('${ids.d}')`);
    await p.drag(pts[pts.length - 1], await screen(p, d.x + 60, d.y + 60));
    expect(await p.ev(`planx.board.getLink('L1').to`), 'led to the third').toBe(ids.d);
    const tip = await p.ev(`(async () => { const g = await import('/src/canvas/geometry.ts'); const sh = g.linkShape(planx.board.getLink('L1'), (k) => planx.board.get(k)).pts; const s = planx.editor.toScreen(sh[sh.length - 1]), c = planx.editor.canvas.getBoundingClientRect(); return [s.x + c.left, s.y + c.top]; })()`);
    // Taken hold of, the item it goes to isn't lit.
    await p.mouse('mouseMoved', ...tip);
    await p.mouse('mousePressed', ...tip);
    await p.mouse('mouseMoved', tip[0] + 2, tip[1] + 6);
    expect(await p.ev('planx.editor.gesture?.target ?? null'), 'nothing lit at first').toBe(null);
    await p.mouse('mouseReleased', tip[0] + 2, tip[1] + 6);
    expect(await p.ev(`planx.board.getLink('L1')?.to`), 'let go there, it stays').toBe(ids.d);
    // Taken off and let go on nothing, it's gone (with «Линия в пустоту», src/labs, off: on, its end stays there).
    await p.ev(`(async () => (await import('/src/labs/labs.ts')).setLab('lineEnd', false))()`);
    await p.drag(tip, [tip[0] + 200, tip[1] + 150]);
    expect(await p.ev(`!!planx.board.getLink('L1')`), 'gone').toBe(false);
    await p.ev(`(async () => (await import('/src/labs/labs.ts')).setLab('lineEnd', true))()`);
    await p.key('z', 'KeyZ', 90, 4);
    expect(await p.ev(`planx.board.getLink('L1')?.to`), 'and back on undo').toBe(ids.d);
  },

  async 'a link\'s start dragged onto another item turns it round, its arrow going there, where along the side it was let go'(p) {
    const ids = await put(p, `const a = e.newItem('sticky', X, Y), c = e.newItem('sticky', X + 420, Y), d = e.newItem('rect', X, Y + 300, { w: 300, h: 100 }); b.add(a); b.add(c); b.add(d);
      b.addLink({ id: 'L2', from: a.id, to: c.id, style: 'straight' }); return { a: a.id, c: c.id, d: d.id };`);
    const start = await p.ev(`(async () => { const g = await import('/src/canvas/geometry.ts'); const s = planx.editor.toScreen(g.linkShape(planx.board.getLink('L2'), (k) => planx.board.get(k)).pts[0]); return [s.x, s.y]; })()`);
    const d = await p.ev(`planx.board.get('${ids.d}')`);
    // Let go a third of the way along its top.
    await p.drag(start, await screen(p, d.x + 100, d.y + 5));
    let l = await p.ev(`planx.board.getLink('L2')`);
    expect(`${l.from === ids.c} ${l.to === ids.d} ${l.toSide} ${Math.round(l.toAt * 100)}`, 'from the other end to the new one, a third along its top').toBe('true true top 33');
    // Near its middle: the middle.
    const end = await p.ev(`(async () => { const g = await import('/src/canvas/geometry.ts'); const pts = g.linkShape(planx.board.getLink('L2'), (k) => planx.board.get(k)).pts, s = planx.editor.toScreen(pts.at(-1)); return [s.x, s.y]; })()`);
    await p.drag(end, await screen(p, d.x + 155, d.y + 5));
    l = await p.ev(`planx.board.getLink('L2')`);
    expect(`${l.to === ids.d} ${l.toAt ?? 'middle'}`, 'snapped to the middle').toBe('true middle');
    // Its arrow at its start: led on by its other end, the arrow goes there all the same.
    await p.ev(`planx.board.updateLink('L2', { heads: 'start' })`);
    const tip = await p.ev(`(async () => { const g = await import('/src/canvas/geometry.ts'); const s = planx.editor.toScreen(g.linkShape(planx.board.getLink('L2'), (k) => planx.board.get(k)).pts.at(-1)); return [s.x, s.y]; })()`);
    const a = await p.ev(`planx.board.get('${ids.a}')`);
    await p.drag(tip, await screen(p, a.x + 50, a.y + 50));
    l = await p.ev(`planx.board.getLink('L2')`);
    expect(`${l.from === ids.c} ${l.to === ids.a} ${l.heads ?? 'end'}`, 'the arrow into what it was led to').toBe('true true end');
    // Returning the end to its source removes the link. Undo restores its direction.
    const tip2 = await p.ev(`(async () => { const g = await import('/src/canvas/geometry.ts'); const s = planx.editor.toScreen(g.linkShape(planx.board.getLink('L2'), (k) => planx.board.get(k)).pts.at(-1)); return [s.x, s.y]; })()`);
    const c = await p.ev(`planx.board.get('${ids.c}')`);
    await p.drag(tip2, await screen(p, c.x + 50, c.y + 50));
    expect(await p.ev(`!!planx.board.getLink('L2')`), 'returned to source').toBe(false);
    await p.key('z', 'KeyZ', 90, 2);
    l = await p.ev(`planx.board.getLink('L2')`);
    expect([l.from, l.to].join(), 'undo restores the link').toBe([ids.c, ids.a].join());
    // Moving the start on its own object keeps the end arrow.
    const first = await p.ev(`(async () => { const g = await import('/src/canvas/geometry.ts'); const s = planx.editor.toScreen(g.linkShape(planx.board.getLink('L2'), (k) => planx.board.get(k)).pts[0]); return [s.x, s.y]; })()`);
    const a2 = await p.ev(`planx.board.get('${ids.c}')`);
    await p.drag(first, await screen(p, a2.x + 60, a2.y + 60));
    l = await p.ev(`planx.board.getLink('L2')`);
    expect(`${l.from === ids.c} ${l.to === ids.a}`, 'sliding along the same item keeps the direction').toBe('true true');
  },

  async 'component exit: Escape finishes a new component and Cmd+Enter restores its instance after editing'(p) {
    await put(p, `const a = e.newItem('sticky', X, Y, { text: 'Привет' }); b.add(a); e.setSelection([a.id]); return {};`);
    await p.itemMenu('Сделать компонентом');
    await sleep(100);
    await p.escape();
    await sleep(200);
    let c = await p.ev(`planx.board.list().filter((i) => i.comp).pop()`);
    const instances = () => p.ev(`planx.board.list().filter(i => i.inst === '${c.id}').map(i => i.id)`);
    const first = await instances();
    expect(c.stowed, 'Escape finished the component').toBe(true);
    expect(first.length, 'one instance on exit').toBe(1);
    await p.escape();
    expect((await instances()).join(), 'another Escape leaves the instance alone').toBe(first[0]);
    await p.ev(`planx.editor.goToComponent('${first[0]}')`);
    await until(() => p.ev(`!planx.board.get('${c.id}').stowed`), 'editing again');
    await p.key('Enter', 'Enter', 13, 4);
    await sleep(200);
    c = await p.ev(`planx.board.get('${c.id}')`);
    expect(c.stowed, 'Cmd+Enter finished the component').toBe(true);
    expect((await instances()).join(), 'Cmd+Enter restores the same instance').toBe(first[0]);
  },

  async 'an instance detached from its component leaves its items, as they were, with no frame, and they stay so'(p) {
    const ids = await put(p, `const a = e.newItem('sticky', X, Y, { text: 'Привет' }); b.add(a); e.setSelection([a.id]); return { a: a.id };`);
    await p.itemMenu('Сделать компонентом');
    await p.ev('planx.editor.stopEditing()');
    const comp = await p.ev(`planx.board.list().find((i) => i.comp)`);
    await p.ev(`planx.editor.addInstance('${comp.id}')`);
    await sleep(200);
    const inst = await p.ev(`planx.board.list().find((i) => i.inst)`), A = `${inst.id}~${ids.a}`;
    await p.ev(`planx.board.update('${A}', { color: 'pink' }); planx.editor.setSelection(['${inst.id}'])`);
    await sleep(300);
    await p.click(await p.at('.bar.panel button[aria-label^="Отвязать от компонента"]'));
    await p.ev(`planx.board.update('${ids.a}', { text: 'Новое' })`);
    await sleep(200);
    const c = await p.ev(`planx.board.get('${A}')`);
    expect(await p.ev(`planx.board.get('${inst.id}') ?? null`), 'no frame left').toBe(null);
    expect(await p.ev(`[...planx.editor.selection].join()`), 'its items picked').toBe(A);
    expect(c.text + ' ' + c.color + ' ' + (c.host ?? 'free'), 'as it was, not following the component').toBe('Привет pink free');
    await p.key('z', 'KeyZ', 90, 4);
    await p.key('z', 'KeyZ', 90, 4);
    await sleep(200);
    expect(await p.ev(`planx.board.get('${inst.id}').inst`), 'undone, an instance again').toBe(comp.id);
  },

  async 'text on a dark fill is white by itself; a text colour given stays'(p) {
    await put(p, `const a = e.newItem('sticky', X, Y, { text: 'Тёмный', color: '#1C1F26' }); b.add(a); e.setSelection([a.id]);`);
    const id = await p.ev(`planx.board.list().find((i) => i.type === 'sticky').id`);
    const ink = await p.ev(`(async () => { const m = await import('/src/model/color.ts'); return m.autoInk(planx.board.get('${id}')); })()`);
    expect(ink, 'white on it').toBe('#FFFFFF');
    await sleep(300);
    await p.click(await p.at('.bar.panel [data-key="colors"] button, .bar.panel button[aria-label="Цвет"]'));
    await p.click(await p.at('.palette-pop button[aria-label="Цвет текста"]'));
    await p.click(await p.at('.palette-pop button[aria-label="Цвет текста orange"]'));
    expect(await p.ev(`planx.board.get('${id}').tc`), 'its own').toBe('orange');
    expect(await p.ev(`(async () => { const m = await import('/src/model/color.ts'); return m.autoInk(planx.board.get('${id}')); })()`), 'not by itself any more').toBe(null);
  },

  async '"Сохранить как…" in the menu saves it in a file, which "Загрузить доску" opens as a new board just like it'(p) {
    await put(p, `const a = e.newItem('sticky', X, Y, { text: 'Купить молоко' }), c = e.newItem('sticky', X + 260, Y, { text: 'Позвонить Ёжику' }); b.add(a); b.add(c);`);
    await p.ev(`planx.board.setTitle('Доска для файла'); window.saved = null; window.showSaveFilePicker = undefined; URL.createObjectURL = (b) => { window.saved = b; return 'blob:x'; }`);
    await p.menu('Файл', 'Сохранить как…');
    await sleep(200);
    expect(await p.ev(`(async () => new TextDecoder().decode(new Uint8Array(await window.saved.arrayBuffer()).subarray(0, 8)))()`), 'a board file').toBe('PLANPLNT');
    const was = await p.ev('location.search');
    await p.ev(`(async () => { const m = await import('/src/collab/boardFile.ts'); const f = new File([await window.saved.arrayBuffer()], 'x.plnt'); setTimeout(() => m.openBoardFile(f), 0); })()`);
    await sleep(1500);
    const now = await p.ev('location.search');
    expect(now !== was && now.startsWith('?board='), 'a new board opened').toBe(true);
    await sleep(800);
    expect(await p.ev(`planx.board.list().filter((i) => i.type === 'sticky').map((i) => i.text).sort().join()`), 'just like it').toBe('Купить молоко,Позвонить Ёжику');
    expect(await p.ev('planx.board.title'), 'the file name overrides the stored title').toBe('x');
    expect(await p.ev("document.querySelector('#board-title').value"), 'top bar').toBe('x');
  },

  async 'Save As suggests the board title and writes a board to the chosen file'(p) {
    await put(p, `b.add(e.newItem('sticky', X, Y, { text: 'Тут' }));`);
    await p.ev(`planx.board.setTitle('План');
      window.showSaveFilePicker = async ({ suggestedName }) => {
        window.named = suggestedName;
        return { createWritable: async () => ({
          write: async blob => { window.bytes = blob.size; },
          close: async () => { window.closedFile = true; },
        }) };
      }; void 0`);
    await p.menu('Файл', 'Сохранить как…');
    expect(await p.ev('window.named'), 'suggested file').toBe('План.plnt');
    expect(await p.ev('window.bytes > 0 && window.closedFile'), 'written and closed').toBe(true);
    expect(await p.ev('planx.board.title'), 'original title').toBe('План');
  },

  async 'the shapes\' gear sets how new shapes come out, and the selected ones too: their corners\' rounding'(p) {
    await put(p, `b.add(e.newItem('polygon', X, Y, { shape: 'hexagon' })); b.add(e.newItem('rect', X + 220, Y));`);
    const ids = await p.ev(`planx.board.list().map((i) => i.id)`);
    expect(await p.ev(`planx.board.list().map((i) => [i.rad, i.sc]).join(';')`), 'round 4, no outline').toBe('4,none;4,none');
    await p.ev(`planx.editor.setSelection(${JSON.stringify(ids)})`);
    const a = await p.at('.tools [data-key="oval"]');
    await p.mouse('mouseMoved', ...a); await p.mouse('mousePressed', ...a); await sleep(400); await p.mouse('mouseReleased', ...a); await sleep(200);
    const tools = await p.ev(`[...document.querySelectorAll('.shape-panel .shape-choices [data-key]')].map(el => el.dataset.key)`);
    expect(tools.join(','), 'thirteen shapes followed by the line tool').toBe('rect,ellipse,cloud,cylinder,triangle,rhombus,pentagon,star,hexagon,parallelogram,trapezoid,cross,arrow,nib');
    const fits = await p.ev(`(() => {
      const list = document.querySelector('.shape-choices'), r = list.getBoundingClientRect();
      const buttons = [...list.querySelectorAll('button.fb')];
      return list.scrollHeight === list.clientHeight && list.scrollWidth === list.clientWidth && buttons.every(b => {
        const rect = b.getBoundingClientRect(), bg = getComputedStyle(b, '::before');
        return rect.top + parseFloat(bg.top) >= r.top && rect.bottom - parseFloat(bg.bottom) <= r.bottom;
      });
    })()`);
    expect(fits, 'the first and last highlights fit without scrolling').toBe(true);
    await p.click(await p.at('.shape-panel button[aria-label="Настройки фигур"]'));
    await p.ev(`(() => { const i = document.querySelector('.shape-menu input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, '12'); i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    expect(await p.ev(`planx.board.list().map((i) => i.rad).join()`), 'the selected rounder').toBe('12,12');
    expect(await p.ev(`JSON.parse(localStorage.getItem('planx-shape-style')).rad`), 'and new ones too').toBe(12);
  },

  async 'cylinder draws an empty body and a top rim with one shared stroke'(p) {
    await p.waitForPanels();
    await p.ev('planx.editor.cam = {x:0,y:0,z:1}; planx.editor.camChanged()');
    const shapes = '.tools [data-key="oval"] button';
    await p.click(await p.at(shapes));
    await p.click(await p.at('.shape-panel button[aria-label="Цилиндр"]'));
    await p.drag([400, 250], [640, 450]);
    const item = await p.ev("planx.board.list().find(it=>it.shape==='cylinder')");
    expect([item.w, item.h, item.text, item.color, item.sc].join(), 'drawn without a caption').toBe('240,200,,yellow,yellow');
    await p.ev('planx.editor.setSelection([])');
    const sample = patch => p.ev(`(() => {
      const { editor:e, board:b } = planx;
      b.update('${item.id}', ${JSON.stringify(patch)});
      e.render();
      const c=e.canvas, k=c.width/c.clientWidth, ctx=c.getContext('2d');
      const pixel=(x,y)=>Array.from(ctx.getImageData(Math.round(x*k), Math.round(y*k), 1, 1).data).join();
      return [pixel(520,250), pixel(520,290), pixel(520,350), pixel(520,270)];
    })()`);
    const [edge, rim, body, lid] = await sample({sc:'#3366DD',sw:6});
    expect(edge === rim && rim !== body && body === lid, 'stroke covers both arcs without changing the fill').toBe(true);
    const [, off, fill] = await sample({sc:'none'});
    expect(off, 'no extra line with the stroke disabled').toBe(fill);
    const [outer, inner] = await sample({color:'none', sc:'#224488', sw:4});
    expect(inner, 'rim remains on a hollow cylinder').toBe(outer);
  },

  async 'old shape presets gain the cylinder once without disturbing the custom order'(p) {
    await p.waitForPanels();
    const orders = await p.ev(`(async () => {
      const { applyPanelOrders, panelOrders } = await import('/src/ui/sortable.ts');
      const key = 'planx-order-shapes', original = panelOrders(), shapes = original[key];
      const legacy = [...shapes.filter(k => !['cloud','cylinder','nib'].includes(k)), 'cloud', 'nib'];
      applyPanelOrders({ ...original, [key]:legacy });
      const migrated = panelOrders()[key];
      const custom = ['cylinder', ...legacy];
      applyPanelOrders({ ...original, [key]:custom });
      const saved = panelOrders()[key];
      applyPanelOrders(original);
      return [migrated.join(), [...legacy.slice(0,-1),'cylinder','nib'].join(), saved.join(), custom.join()];
    })()`);
    expect(orders[0], 'added beside cloud').toBe(orders[1]);
    expect(orders[2], 'custom position kept').toBe(orders[3]);
  },

  async 'shapes start with a rectangle and keep the last choice after reload'(p) {
    const shapes = '.tools [data-key="oval"] button';
    await p.click(await p.at(shapes));
    expect(await p.ev('planx.editor.getUI().tool'), 'first use').toBe('rect');
    await p.click(await p.at('.shape-panel button[aria-label="Шестиугольник"]'));
    await p.reload();
    await p.click(await p.at(shapes));
    expect(await p.ev('planx.editor.getUI().tool'), 'saved choice').toBe('hexagon');
  },

  async 'a new shape is drawn by dragging out its box, or dragged off the shapes\' panel onto the board'(p) {
    const hold = async () => { const a = await p.at('.tools [data-key="oval"]'); await p.mouse('mouseMoved', ...a); await p.mouse('mousePressed', ...a); await sleep(400); await p.mouse('mouseReleased', ...a); await sleep(200); };
    await hold();
    await p.click(await p.at('.shape-panel button[aria-label="Шестиугольник"]'));
    await p.drag([500, 300], [640, 420]);
    expect(await p.ev(`planx.board.list().filter((i) => i.shape === 'hexagon').length`), 'a hexagon drawn').toBe(1);
    await hold();
    const from = await p.at('.shape-panel button[aria-label="Крест"]');
    await p.drag(from, [800, 500], { rest: 0, hold: 450, steps: 16 });
    expect(await p.ev(`planx.board.list().filter((i) => i.shape === 'cross').length`), 'a cross dropped').toBe(1);
  },

  async 'a box picks the links it runs into; their different ways are all lit, and one pressed sends them all that way'(p) {
    await put(p, `const a = e.newItem('sticky', X, Y), c = e.newItem('sticky', X + 460, Y), d = e.newItem('sticky', X + 460, Y + 260); b.add(a); b.add(c); b.add(d);
      b.addLink({ id: 'L1', from: a.id, to: c.id, fromSide: 'right', toSide: 'left', style: 'straight' });
      b.addLink({ id: 'L2', from: a.id, to: d.id, fromSide: 'bottom', toSide: 'left', style: 'elbow' });`);
    // A box between the stickers, touching only the links.
    const o = await origin(p);
    await p.drag(await screen(p, o.x + 200, o.y - 40), await screen(p, o.x + 300, o.y + 400));
    const picked = await p.ev(`[...planx.editor.selection].sort().join()`);
    expect(picked, 'both links').toBe('L1,L2');
    await sleep(300);
    const lit = await p.ev(`[...document.querySelectorAll('.bar.panel button[aria-pressed="true"]')].map((b) => b.getAttribute('aria-label')).join()`);
    expect(lit, 'both their ways lit').toBe('Линия с прямыми углами,Прямая линия');
    await p.click(await p.at('.bar.panel button[aria-label="Плавная линия"]'));
    expect(await p.ev(`planx.board.linkList().filter((l) => l.style).length`), 'all smooth now').toBe(0);
  },

  async 'a table line takes hold only after the mouse rests on it, the table picked; not picked, never'(p) {
    const id = await put(p, `const t = e.newItem('table', X, Y, { cols: [120, 120, 120], rows: [40, 40, 40], cells: Array(9).fill(''), w: 360, h: 120 }); b.add(t); return t.id;`);
    await sleep(200);
    // Not picked: its line not taken, however long the mouse rests on it, nor its cursor shown.
    const t1 = await p.ev(`planx.board.get('${id}')`), l1 = await screen(p, t1.x + 120, t1.y + 20);
    await p.mouse('mouseMoved', l1[0], l1[1]);
    await sleep(700);
    expect(await p.ev('planx.editor.canvas.style.cursor') === 'col-resize', 'not picked: no cursor').toBe(false);
    await p.ev(`planx.editor.setSelection(['${id}'])`);
    await p.mouse('mouseMoved', 50, 50);
    await sleep(200);
    const t0 = await p.ev(`planx.board.get('${id}')`), line = await screen(p, t0.x + 120, t0.y + 20);
    await p.drag(line, [line[0] + 60, line[1] + 60], { rest: 200 });
    let t = await p.ev(`planx.board.get('${id}')`);
    expect(t.cols[0], 'no resize after 0.2 s').toBe(120);
    expect(t.x === t0.x && t.y === t0.y, 'the table moved instead').toBeFalsy();
    const line2 = await screen(p, t.x + 120, t.y + 20);
    await p.mouse('mouseMoved', line2[0] - 40, line2[1]);
    await p.drag(line2, [line2[0] + 60, line2[1]], { rest: 700 });
    t = await p.ev(`planx.board.get('${id}')`);
    expect(t.cols[0], 'the column widened after 0.7 s').toBeNear(180, 2);
  },

  async 'a table line stays draggable at 10% with one cell of 40 by 20 screen pixels'(p) {
    await p.ev(`(() => { const e = planx.editor, b = planx.board; e.cam = { x: 0, y: 0, z: 0.1 }; e.camChanged();
      b.add(e.newItem('table', 3000, 2500, { id: 't', w: 1000, h: 540, cols: [300, 400, 300], rows: [170, 170, 200], cells: Array(9).fill('') })); e.setSelection(['t']); })()`);
    await sleep(200);
    const line = await screen(p, 3300, 2750);
    await p.mouse('mouseMoved', ...line);
    await sleep(120);
    expect(await p.ev('planx.editor.canvas.style.cursor'), 'resize cursor').toBe('col-resize');
    await p.drag(line, [line[0] + 20, line[1]], { rest: 700 });
    const t = await p.ev(`planx.board.get('t')`);
    expect(t.cols[0], 'resized first column').toBeNear(500, 2);
    expect(t.x, 'table stayed put').toBe(3000);
  },

  async 'a table line with no wide enough cell at 100% moves the table instead'(p) {
    await p.ev(`(() => { const e = planx.editor, b = planx.board; e.cam = { x: 0, y: 0, z: 1 }; e.camChanged();
      b.add(e.newItem('table', 300, 250, { id: 't', w: 108, h: 120, cols: [36, 36, 36], rows: [40, 40, 40], cells: Array(9).fill('') })); e.setSelection(['t']); })()`);
    await sleep(200);
    const line = await screen(p, 336, 270);
    await p.mouse('mouseMoved', ...line);
    await sleep(120);
    expect(await p.ev("planx.editor.canvas.style.cursor === 'col-resize'"), 'no resize cursor').toBe(false);
    await p.drag(line, [line[0] + 40, line[1] + 40], { rest: 700 });
    const t = await p.ev(`planx.board.get('t')`);
    expect(t.cols[0], 'no resize').toBe(36);
    expect(t.x, 'the table moved').toBeNear(340, 2);
  },

  async 'the selection panel goes up above a bar beneath it, and back down'(p) {
    await p.menu('Интерфейс', 'Пресеты', 'Базовый');
    await setLab(p, 'panelOver', false);
    await p.make('sticky', [600, 350]);
    await p.escape();
    await p.ev(`planx.editor.setSelection([planx.board.list().find((i) => i.type === 'sticky').id])`);
    await sleep(400);
    const panel = await p.rect('.bar.panel'), zoom = await p.rect('.bar.zoom');
    expect(panel.b, 'above the zoom bar').toBe(zoom.t - 12);
    await p.dragEdge('.bar.zoom', 'left', 0, -700);
    await sleep(500);
    expect((await p.rect('.bar.panel')).b, 'down at the bottom once it has gone').toBe(800 - 12);
  },

  async 'the text panel keeps its bottom over the item whatever the panels\' size'(p) {
    // It's there by the T on the selection panel ("Кнопка T", src/labs), not on just picking it.
    await p.ev(`(() => { const e = planx.editor, { x, y } = e.toWorld(500, 370); planx.board.add(e.newItem('text', x, y, { id: 'tx', w: 200, h: 26, text: 'Текст' })); e.setSelection(['tx']); })()`);
    expect(await p.rect('.tfmt'), 'not on just picking it').toBeFalsy();
    await sleep(300);
    await p.click(await p.at('.bar.panel button[aria-label="Текст и шрифт"]'));
    await sleep(700);
    const b0 = (await p.rect('.tfmt')).b;
    for (const size of ['Средние', 'Маленькие']) {
      await p.menu('Интерфейс', 'Размер панелей', { Маленькие: 'Маленький', Средние: 'Средний', Большие: 'Большой' }[size]);
      await sleep(300);
      expect((await p.rect('.tfmt')).b, `bottom with ${size}`).toBe(b0);
    }
  },

  async 'clearing the board plays the picture, and it goes'(p) {
    // The development server loads more modules than the default timing buffer can hold.
    await p.cdp('Page.enable');
    const { identifier } = await p.cdp('Page.addScriptToEvaluateOnNewDocument', {
      source: 'performance.setResourceTimingBufferSize(5000)',
    });
    try { await p.reload(); }
    finally { await p.cdp('Page.removeScriptToEvaluateOnNewDocument', { identifier }); }
    await p.make('sticky', [600, 380]);
    const preloaded = await p.ev("performance.getEntriesByType('resource').filter(r => r.name.includes('plan.webp')).map(r => r.initiatorType)");
    expect(preloaded.includes('img'), 'picture before menu: ' + preloaded.join()).toBe(true);
    await p.menu('Очистить доску');
    await p.click(await p.at('.confirm .btn.primary'));
    expect(await p.ev("document.querySelector('.clear-fx-pic')?.naturalWidth > 0"), 'the picture shows').toBe(true);
    expect(await p.ev('planx.board.list().length'), 'the board is empty').toBe(0);
    await sleep(2300);
    expect(!!(await p.rect('.clear-fx')), 'and goes').toBeFalsy();
  },

  async 'clearing the board waits for the picture only to start the animation'(p) {
    await p.make('sticky', [600, 380]);
    await p.menu('Очистить доску');
    await p.ev(`(() => {
      const decode = HTMLImageElement.prototype.decode;
      const gate = new Promise(resolve => { window.releasePicture = resolve; });
      HTMLImageElement.prototype.decode = function () {
        const ready = decode.call(this);
        return this.src.includes('/clear/plan.webp') ? ready.then(() => gate) : ready;
      };
      window.restoreDecode = () => { HTMLImageElement.prototype.decode = decode; };
    })()`);
    try {
      await p.click(await p.at('.confirm .btn.primary'));
      expect(await p.ev('planx.board.list().length'), 'cleared immediately').toBe(0);
      await sleep(2000);
      expect(!!await p.rect('.clear-fx-pic'), 'no playback before decoding').toBe(false);
      await p.ev('window.releasePicture()');
      await until(() => p.rect('.clear-fx-pic'), 'playback after slow decoding', 1200);
      await sleep(650);
      expect(await p.ev("getComputedStyle(document.querySelector('.clear-fx-pic')).opacity"), 'fully visible after the entrance').toBe('1');
      await until(async () => !await p.rect('.clear-fx'), 'animation finished', 3000);
    } finally {
      await p.ev('window.restoreDecode?.(); window.releasePicture?.()');
    }
  },

  async 'text typed onto three lines keeps them all in sight when made bold while typing'(p) {
    await put(p, `const a = e.newItem('text', X, Y, { id: 'tx', w: 300, text: 'Один' }); b.add(a); e.setSelection([a.id]);`);
    await p.ev(`planx.editor.startEditing('tx', null, 'end')`);
    await sleep(200);
    for (const line of ['Два', 'Три']) {
      await p.cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' });
      await p.cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
      await p.cdp('Input.insertText', { text: line });
    }
    await sleep(200);
    const h = await p.ev(`planx.board.get('tx').h`);
    await p.ev(`planx.editor.setTextStyle({ fw: 700 })`);
    await sleep(200);
    expect(await p.ev(`planx.board.get('tx').h`), 'still three lines tall').toBeNear(h, 2);
    expect(await p.ev('planx.editor.editingId'), 'still typing').toBe('tx');
  },

  async 'a shape stretches across by its right side only, down by its bottom only'(p) {
    await put(p, `const a = e.newItem('rect', X, Y, { id: 'r', w: 200, h: 120 }); b.add(a); e.setSelection([a.id]);`);
    const r = await p.ev(`(() => { const i = planx.board.get('r'), a = planx.editor.toScreen({ x: i.x + i.w, y: i.y + i.h * 0.25 }), b = planx.editor.toScreen({ x: i.x + i.w * 0.25, y: i.y + i.h }); return [a.x, a.y, b.x, b.y]; })()`);
    await p.drag([r[0], r[1]], [r[0] + 60, r[1] + 40]);
    expect(await p.ev(`[planx.board.get('r').w, planx.board.get('r').h].join()`), 'wider only').toBe('260,120');
    await p.drag([r[2], r[3]], [r[2] + 40, r[3] + 30]);
    expect(await p.ev(`[planx.board.get('r').w, planx.board.get('r').h].join()`), 'taller only').toBe('260,150');
  },

  async 'a picture copied anywhere is pasted on the board as one added from the panel'(p) {
    const n0 = await p.ev(`planx.board.list().filter((i) => i.type === 'image').length`);
    await p.ev(`(async () => {
      const c = document.createElement('canvas'); c.width = 40; c.height = 30; c.getContext('2d').fillRect(0, 0, 40, 30);
      const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
      const dt = new DataTransfer(); dt.items.add(new File([blob], 'shot.png', { type: 'image/png' }));
      window.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    })()`);
    await sleep(600);
    expect(await p.ev(`planx.board.list().filter((i) => i.type === 'image').length`) - n0, 'a picture').toBe(1);
  },

  async 'text copied elsewhere is pasted as a text, not what was copied on a board before'(p) {
    await p.ev(`localStorage.setItem('planx-clipboard', JSON.stringify({ items: [{ id: 'old', type: 'sticky', x: 0, y: 0, w: 100, h: 100, z: 1, text: 'старое' }], links: [] }))`);
    const n0 = await p.ev(`planx.board.list().length`);
    await p.ev(`(() => { const dt = new DataTransfer(); dt.setData('text/plain', 'Мой текст'); window.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); })()`);
    await sleep(200);
    expect(await p.ev(`planx.board.list().length`) - n0, 'one thing').toBe(1);
    expect(await p.ev(`(() => { const t = planx.board.list().at(-1); return t.type + ':' + t.text; })()`), 'the text').toBe('text:Мой текст');
  },

  async 'what is copied goes on the system clipboard as text, and is pasted from it (another board, another window) under the pointer'(p) {
    await p.ev(`(() => { const e = planx.editor, b = planx.board; e.cam = { x: 0, y: 0, z: 1 }; e.camChanged();
      b.add(e.newItem('sticky', 100, 100, { id: 's1', w: 100, h: 100 })); b.add(e.newItem('sticky', 300, 100, { id: 's2', w: 100, h: 100 }));
      b.addLink({ id: 'l1', from: 's1', to: 's2' }); e.setSelection(['s1', 's2']); e.copy(); })()`);
    const text = 'planx-copy:' + await p.ev(`localStorage.getItem('planx-clipboard')`);
    // As on another board: this one emptied, what's copied there only on the clipboard.
    await p.ev('planx.editor.clearBoard()');
    await p.mouse('mouseMoved', 600, 400);
    await p.ev(`(() => { const dt = new DataTransfer(); dt.setData('text/plain', ${JSON.stringify(text)});
      window.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); })()`);
    await sleep(200);
    expect(await p.ev(`planx.board.list().length + ' ' + planx.board.linkList().length`), 'both, and the link').toBe('2 1');
    const mid = await p.ev(`(() => { const l = planx.board.list(), x = (Math.min(...l.map((i) => i.x)) + Math.max(...l.map((i) => i.x + i.w))) / 2, y = (Math.min(...l.map((i) => i.y)) + Math.max(...l.map((i) => i.y + i.h))) / 2, s = planx.editor.toScreen({ x, y }); return Math.round(s.x) + ',' + Math.round(s.y); })()`);
    expect(mid, 'under the pointer').toBe('600,400');
  },

  async 'a timeline is picked by a box drawn round it, or over its edge'(p) {
    // (Without the header over it, «Титул в объектах», which a box round it takes in too.)
    await p.ev(`(async () => (await import('/src/labs/labs.ts')).setLab('headerObject', false))()`);
    await p.ev(`(() => { const e = planx.editor; e.cam = { x: 0, y: 0, z: 0.5 }; e.camChanged(); e.addTimeline({ x: 1000, y: 800 }); e.setSelection([]); })()`);
    await sleep(200);
    const r = await p.ev(`(() => { const t = planx.board.list().find((i) => i.tl), a = planx.editor.toScreen({ x: t.x, y: t.y }), b = planx.editor.toScreen({ x: t.x + t.w, y: t.y + t.h }); return [a.x, a.y, b.x, b.y, t.w, t.h]; })()`);
    await p.drag([r[0] - 20, r[1] - 20], [r[2] + 20, r[3] + 20]);
    await sleep(100);
    expect(await p.ev(`[...planx.editor.selection].map((id) => !!planx.board.get(id)?.tl).join()`), 'round it').toBe('true');
    await p.ev('planx.editor.setSelection([])');
    await p.drag([r[0] + 40, r[1] - 40], [r[0] + 120, r[1] + 30]);
    await sleep(100);
    expect(await p.ev(`[...planx.editor.selection].map((id) => !!planx.board.get(id)?.tl).join()`), 'over its edge').toBe('true');
  },

  async 'a timeline\'s «Параметры» set its step: days wider, the card as wide, what is on it keeping its day'(p) {
    await p.ev(`(() => { const e = planx.editor, b = planx.board; e.cam = { x: 0, y: 0, z: 0.5 }; e.camChanged(); e.addTimeline({ x: 1000, y: 800 });
      const t = b.list().find((i) => i.tl); b.add(e.newItem('sticky', t.x + 19 + 23 * 10, t.y + 60, { id: 'on', w: 60, h: 60 })); b.update(t.id, { members: ['on'] }); e.setSelection([t.id]); })()`);
    await sleep(200);
    const t0 = await p.ev(`planx.board.list().find((i) => i.tl)`);
    const at = await p.ev(`(() => { const s = planx.editor.toScreen({ x: ${t0.x} + 40, y: ${t0.y} + 150 }); return [s.x, s.y]; })()`);
    await p.cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x: at[0], y: at[1], button: 'right', buttons: 2, clickCount: 1 });
    await p.cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x: at[0], y: at[1], button: 'right', buttons: 0, clickCount: 1 });
    await sleep(200);
    await p.click(await p.ev(`(() => { const r = [...document.querySelectorAll('.context-menu .menu-row')].find((b) => b.textContent === 'Параметры').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`));
    await sleep(200);
    expect(await p.ev(`[...document.querySelectorAll('.params-pop .labs-seg[aria-label="Шаг"] button')].map((b) => b.textContent).join()`), 'the steps').toBe('1x,2x,4x,6x');
    await p.click(await p.ev(`(() => { const r = [...document.querySelectorAll('.params-pop .labs-seg button')][1].getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`));
    await sleep(100);
    const t1 = await p.ev(`planx.board.get('${t0.id}')`), on = await p.ev(`planx.board.get('on')`);
    expect(`${t1.ts} ${t1.w === t0.w} ${on.x - t1.x - 19}`, 'twice as wide a day, as wide a card, the sticker on day 10 still').toBe('2 true 460');
    // «Шрифт»: its months and numbers bigger, the timeline taller if need be.
    await p.click(await p.ev(`(() => { const r = [...document.querySelectorAll('.params-pop .labs-seg[aria-label="Шрифт"] button')][3].getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`));
    await sleep(100);
    expect(await p.ev(`(async () => { const t = planx.board.list().find((i) => i.tl), m = await import('/src/canvas/timeline.ts'); return [t.tfs, t.h >= m.tlLeast(4)].join(); })()`), 'its writing 4x').toBe('4,true');
  },

  async 'frame palette: separate fill and stroke, Shift together and opacity digits'(p) {
    await p.waitForPanels();
    await put(p, `b.add(e.newItem('frame', X,Y,{id:'f',w:440,h:260,members:[]})); e.setSelection(['f']);`);
    await sleep(300);
    await p.click(await p.at('.bar.panel [aria-label="Цвет"]'));
    const swatch = label => p.at('.palette-pop [aria-label="'+label+'"]');
    const state = () => p.ev("(()=>{const i=planx.board.get('f');return [i.color,i.fo??1,i.sc,i.so].join()})()");
    await p.click(await swatch('Обводка'));
    await p.click(await swatch('Цвет обводки red'));
    await p.key('5','Digit5',53);
    expect(await state(), 'stroke only').toBe('gray,1,red,0.35');
    await p.click(await swatch('Заливка'));
    await p.click(await swatch('Контрастный фрейм blue'));
    await p.key('7','Digit7',55);
    expect(await state(), 'fill only').toBe('blue,0.65,red,0.35');
    const point = await swatch('Обводка');
    for (const type of ['mousePressed','mouseReleased']) await p.mouse(type,...point,8);
    await p.click(await swatch('Светлый фрейм green'));
    await p.key('6','Digit6',54);
    expect(await state(), 'both targets').toBe('green,0.5,green,0.5');
    await p.click(await swatch('Обводка'));
    await p.click(await swatch('Без обводки'));
    await p.click(await swatch('Заливка'));
    await p.click(await swatch('Светлый фрейм red'));
    expect(await state(), 'fill leaves the outline off').toBe('red,0.5,none,0.5');
  },

  async 'a frame takes a fill and an outline colour as a rectangle does'(p) {
    await p.ev(`(() => { const e = planx.editor, b = planx.board; e.cam = { x: 0, y: 0, z: 1 }; e.camChanged();
      b.add(e.newItem('frame', 200, 200, { id: 'f', w: 300, h: 200, text: 'Фрейм', members: [] })); e.setSelection(['f']);
      e.setColor('blue'); e.setStroke('red'); })()`);
    await sleep(150);
    expect(await p.ev(`(async () => { const m = await import('/src/model/mind.ts'); return m.fillOpacity({ ...planx.board.get('f'), color: undefined, fo: undefined }); })()`), 'default fill is opaque').toBe(1);
    expect(await p.ev(`planx.board.get('f').color + ' ' + planx.board.get('f').sc`), 'its fill and outline').toBe('blue red');
    const at = await p.ev(`(() => { const s = planx.editor.toScreen({ x: 350, y: 300 }); return [s.x, s.y]; })()`);
    await p.cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x: at[0], y: at[1], button: 'right', buttons: 2, clickCount: 1 });
    await p.cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x: at[0], y: at[1], button: 'right', buttons: 0, clickCount: 1 });
    await sleep(200);
    await p.click(await p.ev(`(() => { const r = [...document.querySelectorAll('.context-menu .menu-row')].find((b) => b.textContent === 'Параметры').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`));
    await sleep(150);
    expect(await p.ev(`[...document.querySelectorAll('.params-pop .params-title, .params-pop .params-label')].map((e) => e.textContent).slice(0, 3).join(' | ')`), 'its parameters').toBe('Фрейм «Фрейм» | Заливка | Обводка');
    await p.click(await p.at('.params-rounding .number-steps button:first-child'));
    expect(await p.ev("planx.board.get('f').rad"), 'rounding from the original 8px').toBe(9);
    await p.click(await p.at('.params-pop [aria-label="Заливка: green"]'));
    expect(await p.ev("planx.board.get('f').sc"), 'new fill preserves red outline').toBe('red');
    // Any colour floats over the parameters, not pushing them down; a press elsewhere puts it away.
    const tall = await p.ev(`document.querySelector('.params-pop').scrollHeight`);
    await p.click(await p.at('.params-pop .sw.custom'));
    await sleep(200);
    expect(await p.ev(`getComputedStyle(document.querySelector('.params-pop .color-picker')).position + ' ' + (document.querySelector('.params-pop').scrollHeight - ${tall})`), 'floating').toBe('fixed 0');
    await p.click(await p.ev(`(() => { const r = document.querySelector('.params-pop .params-title').getBoundingClientRect(); return [r.x + 10, r.y + r.height / 2]; })()`));
    expect(await p.ev(`!!document.querySelector('.params-pop .color-picker:not(.gone)')`), 'put away').toBe(false);
  },

  async 'what can\'t be seen can\'t be taken: by a box, a click or Cmd+A, nor is it in "show all"; a pen at no opacity leaves nothing'(p) {
    await p.ev(`(() => { const e = planx.editor, b = planx.board; e.cam = { x: 0, y: 0, z: 1 }; e.camChanged(); e.setSelection([]);
      b.add(e.newItem('ink', 300, 300, { id: 'line', w: 100, h: 100, iw: 100, sw: 4, pts: [0, 0, 100, 100], fo: 0 }));
      b.add(e.newItem('rect', 450, 300, { id: 'bare', w: 100, h: 100, color: 'none', sc: 'none' }));
      b.add(e.newItem('rect', 600, 300, { id: 'worded', w: 100, h: 100, color: 'none', sc: 'none', text: 'Слово' }));
      b.add(e.newItem('sticky', 750, 300, { id: 'seen', w: 100, h: 100 }));
      b.add(e.newItem('ink', 9000, 9000, { id: 'far', w: 100, h: 100, iw: 100, sw: 4, pts: [0, 0, 100, 100], fo: 0 })); })()`);
    await sleep(100);
    const picked = () => p.ev(`[...planx.editor.selection].sort().join()`);
    await p.drag([250, 250], [900, 450]);
    expect(await picked(), 'by a box').toBe('seen,worded');
    await p.click([1000, 700]);
    await p.click([350, 350]);
    expect(await picked(), 'a click on the line').toBe('');
    await p.click([500, 350]);
    expect(await picked(), 'a click on the bare shape').toBe('');
    await p.key('a', 'KeyA', 65, 4);
    expect(await picked(), 'Cmd+A').toBe('seen,worded');
    await p.ev(`planx.editor.setSelection([]); planx.editor.fit()`);
    await sleep(100);
    expect(await p.ev(`planx.editor.cam.z > 0.5`), 'show all: not reaching out to it').toBe(true);
    // Made so while picked, it's still in hand till let go.
    await p.ev(`(() => { const e = planx.editor; e.setSelection(['seen']); e.setOpacity('fill', 0); })()`);
    expect(await p.ev(`planx.editor.selectedItems().length + ' ' + planx.editor.shown().some((i) => i.id === 'seen')`), 'picked, out of sight').toBe('1 false');
    await p.ev(`(() => { const e = planx.editor; e.setOpacity('fill', 1); e.setSelection([]); e.cam = { x: 0, y: 0, z: 1 }; e.camChanged(); })()`);
    // A pen at no opacity leaves no line.
    const n = await p.ev(`planx.board.list().length`);
    await p.ev(`(() => { const e = planx.editor; e.setPenStyle('pen', e.pens.pen.active, { op: 0 }); e.setTool('pen'); })()`);
    await p.drag([300, 600], [500, 650]);
    expect(await p.ev(`planx.board.list().length`), 'nothing added').toBe(n);
    await p.ev(`(() => { const e = planx.editor; e.setPenStyle('pen', e.pens.pen.active, { op: undefined }); })()`);
    await p.drag([300, 600], [500, 650]);
    expect(await p.ev(`planx.board.list().length`), 'as usual, a line').toBe(n + 1);
  },

  async 'no outline: its opacity reads 0; a colour given, it jumps to 100; drawn up from 0, the usual outline'(p) {
    await p.ev(`(() => { const e = planx.editor, b = planx.board; e.cam = { x: 0, y: 0, z: 1 }; e.camChanged();
      b.add(e.newItem('rect', 200, 200, { id: 'a', w: 200, h: 120, sc: 'none', so: 0.5 })); e.setSelection(['a']); })()`);
    await sleep(150);
    await p.cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x: 300, y: 260, button: 'right', buttons: 2, clickCount: 1 });
    await p.cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 300, y: 260, button: 'right', buttons: 0, clickCount: 1 });
    await sleep(200);
    await p.click(await p.ev(`(() => { const r = [...document.querySelectorAll('.context-menu .menu-row')].find((b) => b.textContent === 'Параметры').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`));
    await sleep(150);
    const reads = () => p.ev(`document.querySelector('input[aria-label="Обводка: непрозрачность, %"]').value`);
    expect(await reads(), 'none: 0').toBe('0');
    await p.click(await p.at('button[aria-label="Обводка: red"]'));
    expect(await reads(), 'a colour: 100').toBe('100');
    expect(await p.ev(`planx.board.get('a').sc + ' ' + planx.board.get('a').so`), 'the colour, fully there').toBe('red undefined');
    await p.click(await p.at('button[aria-label="Обводка: нет"]'));
    expect(await reads(), 'none again: 0').toBe('0');
    // Through the bottom panel's way too; the slider off 0 brings the usual outline.
    await p.ev(`planx.editor.setOpacity('stroke', 0.4)`);
    expect(await p.ev(`planx.board.get('a').sc + ' ' + planx.board.get('a').so`), 'drawn up from 0').toBe('undefined 0.4');
    await p.ev(`(() => { planx.editor.setStroke('none'); planx.editor.setStroke('blue'); })()`);
    expect(await p.ev(`planx.board.get('a').sc + ' ' + planx.board.get('a').so`), 'a colour after none: fully there').toBe('blue undefined');
  },

  async 'items of a kind are told apart in the parameters by a number: Прямоугольник, Прямоугольник 1'(p) {
    await p.ev(`(() => { const e = planx.editor, b = planx.board; e.cam = { x: 0, y: 0, z: 1 }; e.camChanged();
      b.add(e.newItem('rect', 200, 200, { id: 'a', w: 200, h: 120 })); b.add(e.newItem('rect', 450, 200, { id: 'c', w: 200, h: 120 })); e.setSelection(['a', 'c']); })()`);
    await sleep(150);
    await p.cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x: 300, y: 260, button: 'right', buttons: 2, clickCount: 1 });
    await p.cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 300, y: 260, button: 'right', buttons: 0, clickCount: 1 });
    await sleep(200);
    await p.click(await p.ev(`(() => { const r = [...document.querySelectorAll('.context-menu .menu-row')].find((b) => b.textContent === 'Параметры').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`));
    await sleep(150);
    expect(await p.ev(`[...document.querySelectorAll('.params-pop .params-title')].map((e) => e.textContent).join(' | ')`), 'their names').toBe('Прямоугольник | Прямоугольник 1');
  },

  async 'an item is stretched by its left and top sides too, the other side staying put'(p) {
    for (const type of ['rect', 'frame']) {
      await p.ev(`(() => { const e = planx.editor, b = planx.board; e.cam = { x: 0, y: 0, z: 1 }; e.camChanged(); b.replaceAll([], []);
        b.add(e.newItem('${type}', 300, 300, { id: 'r', w: 200, h: 120, members: [] })); e.setSelection(['r']); })()`);
      await sleep(150);
      const at = (x, y) => p.ev(`(() => { const s = planx.editor.toScreen({ x: ${'${x}'}, y: ${'${y}'} }); return [s.x, s.y]; })()`.replace('${x}', x).replace('${y}', y));
      await p.drag(await at(300, 330), await at(260, 330));
      await p.drag(await at(320, 300), await at(320, 270));
      const r = await p.ev(`(() => { const r = planx.board.get('r'); return [r.x, r.y, r.x + r.w, r.y + r.h].join(); })()`);
      expect(r, `${type}: left and top out, right and bottom where they were`).toBe('260,270,500,420');
    }
    // The top right corner: up and right, the bottom left where it was; with Alt, from the middle.
    await p.ev(`(() => { const e = planx.editor, b = planx.board; b.replaceAll([], []); b.add(e.newItem('rect', 300, 300, { id: 'r', w: 200, h: 120 })); e.setSelection(['r']); })()`);
    await sleep(150);
    const sc = (x, y) => p.ev(`(() => { const s = planx.editor.toScreen({ x: ${'X'}, y: ${'Y'} }); return [s.x, s.y]; })()`.replace('X', x).replace('Y', y));
    await p.drag(await sc(502, 298), await sc(522, 268));
    expect(await p.ev(`(() => { const r = planx.board.get('r'); return [r.x, r.y, r.x + r.w, r.y + r.h].join(); })()`), 'by the top right corner').toBe('300,270,520,420');
    await p.cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Alt', code: 'AltLeft', modifiers: 1 });
    const [hx, hy] = await sc(523, 423);
    await p.cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: hx, y: hy, modifiers: 1 });
    await p.cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x: hx, y: hy, button: 'left', buttons: 1, clickCount: 1, modifiers: 1 });
    for (let i = 1; i <= 5; i++) await p.cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: hx + 2 * i, y: hy + 2 * i, button: 'left', buttons: 1, modifiers: 1 });
    await p.cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x: hx + 10, y: hy + 10, button: 'left', buttons: 0, clickCount: 1, modifiers: 1 });
    await p.cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Alt', code: 'AltLeft' });
    expect(await p.ev(`(() => { const r = planx.board.get('r'); return [r.x, r.y, r.x + r.w, r.y + r.h].join(); })()`), 'with Alt, from the middle').toBe('290,260,530,430');
  },

  async 'Ctrl+↑ and Ctrl+↓ take what is picked a layer up or down'(p) {
    await p.ev(`(() => { const e = planx.editor, b = planx.board;
      ['a', 'b', 'c'].forEach((id, i) => b.add(e.newItem('sticky', 100 + i * 20, 100, { id, z: i + 1 }))); e.setSelection(['a']); })()`);
    const order = () => p.ev(`planx.board.list().filter((i) => 'abc'.includes(i.id)).sort((m, n) => m.z - n.z).map((i) => i.id).join('')`);
    await p.key('ArrowUp', 'ArrowUp', 38, 4);
    expect(await order(), 'one up').toBe('bac');
    await p.key('ArrowUp', 'ArrowUp', 38, 4);
    await p.key('ArrowUp', 'ArrowUp', 38, 4);
    expect(await order(), 'at the top it stays').toBe('bca');
    await p.key('ArrowDown', 'ArrowDown', 40, 4);
    expect(await order(), 'one down').toBe('bac');
  },

  async 'what\'s picked is taken first, but not from under something solid over it'(p) {
    await p.ev(`(() => { const e = planx.editor, b = planx.board; e.cam = { x: 0, y: 0, z: 1 }; e.camChanged();
      b.add(e.newItem('task', 100, 100, { id: 'lo', w: 494, h: 400, tv: 'full', keep: true, z: 600 }));
      b.add(e.newItem('task', 300, 200, { id: 'hi', w: 494, h: 400, tv: 'full', keep: true, z: 601 }));
      b.add(e.newItem('ink', 120, 160, { id: 'ink', w: 40, h: 40, pts: [0, 0, 40, 40], z: 602 })); e.setSelection(['lo']); })()`);
    await sleep(200);
    // Over both, where the upper one's header is.
    await p.drag([520, 226], [560, 226]);
    expect(await p.ev(`[planx.board.get('lo').x, planx.board.get('hi').x].join()`), 'the one over it taken').toBe('100,340');
    // A drawing over what's picked doesn't hide it.
    await p.ev(`planx.editor.setSelection(['lo'])`);
    await sleep(100);
    await p.drag([140, 180], [180, 180]);
    expect(await p.ev(`[planx.board.get('lo').x, planx.board.get('ink').x].join()`), 'the picked one taken from under the drawing').toBe('140,120');
  },

  async 'a task opened and closed by its right corner: its «ВАЖНОЕ» pill, by its arrow, the corner round it'(p) {
    await p.ev(`(() => { const e = planx.editor, b = planx.board; e.cam = { x: 0, y: 0, z: 1 }; e.camChanged();
      b.add(e.newItem('task', 200, 200, { id: 't', text: 'Задача', w: 293, h: 52 })); e.setSelection([]); })()`);
    await sleep(300);
    const tv = () => p.ev(`planx.board.get('t').tv ?? 'closed'`);
    const at = (dx, dy) => p.ev(`(() => { const t = planx.board.get('t'), s = planx.editor.toScreen({ x: t.x + t.w - ${dx}, y: t.y + ${dy} }); return [s.x, s.y]; })()`);
    await p.mouse('mouseMoved', ...(await at(46, 4)));
    await sleep(100);
    expect(await p.ev('planx.editor.hotPlus'), 'the pill lit').toBe('task:t:arrow');
    await p.click(await at(46, 4));
    expect(await tv(), 'its pill: opened').toBe('full');
    await sleep(450);
    await p.click(await at(8, 45));
    expect(await tv(), 'the corner by its arrow: closed').toBe('closed');
  },

  async 'mind root links start beside the branch plus on mouse and touch'(p) {
    const [x,y] = await p.ev(`(() => {
      const { editor:e, board:b } = planx;
      e.cam = { x:0, y:0, z:1 }; e.camChanged();
      b.add(e.newItem('mind', 320, 320, {id:'root', text:'Central topic', w:200, h:56}));
      b.add(e.newItem('rect', 750, 320, {id:'target'}));
      e.setSelection(['root']);
      const r=e.canvas.getBoundingClientRect(); return [r.left,r.top];
    })()`);
    await sleep(350);
    const [right, mid, tab] = await p.ev("(() => { const r=planx.board.get('root'); return [r.x+r.w, r.y+r.h/2, r.y+r.h*0.84]; })()");
    const at = (u,v) => [x+u,y+v];
    await p.mouse('mouseMoved', ...at(right+11,mid));
    expect(await p.ev('planx.editor.hotTab'), 'plus does not expand the tab').toBe(null);
    await p.drag(at(right+1,tab), at(800,360));
    expect(await p.ev("planx.board.linkList().some(l => l.from === 'root' && l.to === 'target' && l.fromAt > 0.5)"), 'offset connector').toBe(true);
    await p.ev("planx.editor.setSelection(['root'])");
    await sleep(300);
    await p.cdp('Emulation.setTouchEmulationEnabled', {enabled:true,maxTouchPoints:2});
    const tap = async (u,v) => {
      await p.cdp('Input.dispatchTouchEvent', {type:'touchStart',touchPoints:[{x:x+u,y:y+v}]});
      await p.cdp('Input.dispatchTouchEvent', {type:'touchEnd',touchPoints:[]});
      await sleep(200);
    };
    try {
      await tap(right+1,tab);
      expect(await p.ev('planx.editor.touch.expanded'), 'lower tab expands').toBe('right');
      await tap(right+11,mid);
      expect(await p.ev("planx.board.list().some(i => i.parent === 'root')"), 'plus adds a branch').toBe(true);
      await p.cdp('Input.insertText', {text:'Branch'});
      await p.escape();
      await p.ev("planx.editor.setSelection(['root'])");
      await sleep(300);
      await tap(right+3,mid);
      expect(await p.ev('planx.editor.touch.expanded'), 'line handle now expands in the middle').toBe('right');
      expect(await p.ev("planx.board.list().filter(i => i.parent === 'root').length"), 'no extra branch').toBe(1);
      expect(await p.ev("planx.board.linkList().some(l => l.from === 'root' && l.to === 'target' && l.fromAt > 0.5)"), 'original connector stays offset').toBe(true);
    } finally {
      await p.cdp('Emulation.setTouchEmulationEnabled', {enabled:false});
    }
  },

  async 'touch link tabs expand, copy on a second tap and connect on drag'(p) {
    await p.ev(`(() => {
      const e = planx.editor;
      e.cam = { x: 0, y: 0, z: 1 }; e.camChanged();
      for (const [id, x, y] of [['a', 300, 260], ['b', 650, 260], ['c', 300, 510]]) {
        planx.board.add(e.newItem('rect', x, y, { id, w: 160, h: 120 }));
      }
      e.setSelection([]);
    })()`);
    const [left, top] = await p.ev('(() => { const r = planx.editor.canvas.getBoundingClientRect(); return [r.left, r.top]; })()');
    const touch = (type, x, y) => p.cdp('Input.dispatchTouchEvent', {
      type, touchPoints: x === undefined ? [] : [{ x: left + x, y: top + y }],
    });
    const tap = async (x, y) => { await touch('touchStart', x, y); await touch('touchEnd'); await sleep(160); };
    const drag = async (x, y, u, v) => {
      await touch('touchStart', x, y);
      await touch('touchMove', (x + u) / 2, (y + v) / 2);
      await touch('touchMove', u, v);
      await touch('touchEnd');
      await sleep(160);
    };
    await p.cdp('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 2 });
    try {
      await tap(380, 320);
      expect(await p.ev("planx.editor.selection.has('a')"), 'tap selects').toBe(true);
      await tap(448, 320);
      expect(await p.ev('planx.editor.touch.expanded'), 'ball stays out after lifting finger').toBe('right');
      expect(await p.ev('planx.board.list().length'), 'no copy').toBe(3);
      await drag(478, 320, 710, 320);
      expect(await p.ev("planx.board.hasLink('a','b')"), 'from expanded ball').toBe(true);
      await tap(380, 320);
      await drag(390, 379, 380, 550);
      expect(await p.ev("planx.board.hasLink('a','c')"), 'directly from enlarged tab target').toBe(true);
      await tap(380, 320);
      await tap(297, 320);
      await tap(600, 520);
      expect(await p.ev('planx.editor.selection.size'), 'blank tap deselects').toBe(0);
      expect(await p.ev('planx.editor.touch.expanded'), 'clears the ball').toBe(null);

      await tap(380, 320);
      await tap(297, 320);
      await tap(282, 320);
      expect(await p.ev('planx.board.list().length'), 'second tap creates one copy').toBe(4);
      expect(await p.ev("planx.board.get([...planx.editor.selection][0])?.x < 300"), 'copy on the left is selected').toBe(true);

      await p.ev("planx.editor.setTool('nib')");
      await tap(540, 460);
      await tap(740, 460);
      await sleep(450);
      await tap(748, 466);
      expect(await p.ev('planx.editor.tool'), 'tap the last point to finish').toBe('select');
      await p.ev("planx.editor.setTool('smart')");
      await drag(640, 474, 640, 540);
      expect(await p.ev("!!planx.board.list().find(i => i.type === 'ink')?.bends?.[0]"), 'finger can grab the bend near its dot').toBe(true);
    } finally {
      await p.cdp('Emulation.setTouchEmulationEnabled', { enabled: false });
    }
  },

  async '"Полукруги на рамке": edge controls keep the hover range, copy on the plus and link on drag'(p) {
    await p.waitForPanels();
    await p.menu('Настройки');
    const row = '.settings-row[data-setting="edgeControls"]';
    const checked = () => p.ev(`document.querySelector('${row}').getAttribute('aria-checked')`);
    expect(await checked(), 'edge controls on by default').toBe('true');
    await p.ev(`document.querySelector('${row}').scrollIntoView({block:'center'})`);
    await sleep(300);
    await p.click(await p.at(row));
    expect(await checked(), 'switch off').toBe('false');
    await p.ev("import('/src/i18n/english.ts').then(m=>m.setLocale('en'))");
    expect(await p.ev(`document.querySelector('${row} b').textContent`), 'English label').toBe('Controls on edges');
    expect(await p.ev(`document.querySelector('${row} i').textContent.includes('Hover')`), 'English hint').toBe(true);
    await p.reload();
    await p.waitForPanels();
    expect(await p.ev("import('/src/labs/labs.ts').then(l=>l.labOn('edgeControls'))"), 'manual off remembered').toBe(false);
    await setLab(p,'edgeControls',true);
    await p.ev(`(() => {
      const e = planx.editor;
      e.cam = { x: 0, y: 0, z: 1 }; e.camChanged();
      for (const [id,x] of [['s',400],['t',900]]) e.board.add(e.newItem('rect',x,300,{id,w:160,h:160}));
      e.setSelection(['s']);
    })()`);
    await sleep(350);
    const hover = async (x,y) => { await p.mouse('mouseMoved', ...await screen(p,x,y)); await sleep(170); };
    const plus = () => p.ev(`(() => {
      const e = planx.editor, canvas = e.canvas, ctx = canvas.getContext('2d'), k = canvas.width / canvas.clientWidth;
      const pixel = (x,y) => {
        const pt = e.toScreen({x,y});
        return ctx.getImageData(Math.floor(pt.x*k),Math.floor(pt.y*k),1,1).data;
      };
      const blue = (x,y) => { const [r,,b] = pixel(x,y); return b-r > 70; };
      const red = pixel(563,380)[0];
      return red > 225 && red < 245 && blue(551,384) && blue(574,383) && !blue(576,383);
    })()`);
    await hover(551,380);
    expect(await p.ev('planx.editor.hotTab'), 'inside still moves the object').toBe(null);
    await hover(582,380);
    expect(await p.ev('planx.editor.hotTab'), 'old outer hover still works').toBe('right');
    expect(await plus(), 'plus centred on the outline').toBe(true);
    await hover(551,380);
    expect(await p.ev('planx.editor.hotTab'), 'expanded control stays active to the new rim').toBe('right');
    await hover(563,380);
    expect(await p.ev('planx.editor.hotTab'), 'centre of the visible control').toBe('right');
    await p.click(await screen(p,563,380));
    expect(await p.ev("planx.board.list().filter(i=>i.x===632).length"), 'single copy').toBe(1);
    await p.ev("planx.editor.setSelection(['s'])");
    await hover(480,470);
    await p.drag(await screen(p,480,463), await screen(p,980,380));
    expect(await p.ev("planx.board.hasLink('s','t')"), 'drag creates a connector').toBe(true);
    await p.ev("planx.editor.setSelection(['s'])");
    await setLab(p,'edgeControls',false);
    await hover(582,380);
    expect(await p.ev('planx.editor.hotTab'), 'same hover when off').toBe('right');
    expect(await plus(), 'classic control restored').toBe(false);
  },

  async '"Полукруги на рамке": a half circle on each side of the picked one\'s frame; under the pointer a ball; a click a copy that way, dragged a link'(p) {
    await p.ev(`(() => { const e = planx.editor, b = planx.board; e.cam = { x: 0, y: 0, z: 1 }; e.camChanged(); b.add(e.newItem('sticky', 400, 300, { id: 's', w: 160, h: 160 })); b.add(e.newItem('rect', 900, 300, { id: 'r', w: 160, h: 160 })); e.setSelection(['s']); })()`);
    await sleep(300);
    const at = (x, y) => p.ev(`(() => { const r = planx.editor.canvas.getBoundingClientRect(), s = planx.editor.toScreen({ x: ${'X'}, y: ${'Y'} }); return [r.left + s.x, r.top + s.y]; })()`.replace('X', x).replace('Y', y));
    const right = await at(568, 380);
    await p.mouse('mouseMoved', ...right);
    await sleep(150);
    expect(await p.ev('planx.editor.hotTab'), 'its ball').toBe('right');
    await p.click(right);
    await sleep(300);
    expect(await p.ev(`(() => { const c = planx.board.list().filter((i) => i.type === 'sticky' && i.id !== 's')[0]; return c ? [c.x, c.y, [...planx.editor.selection].join() === c.id].join() : 'none'; })()`), 'a copy right of it, 72 off, picked').toBe('632,300,true');
    // Again from it: that place taken, a copy there all the same.
    await p.ev(`planx.editor.setSelection(['s'])`);
    await sleep(200);
    await p.mouse('mouseMoved', ...right);
    await sleep(150);
    await p.click(right);
    await sleep(300);
    expect(await p.ev(`planx.board.list().filter((i) => i.type === 'sticky' && i.id !== 's').map((c) => c.x).sort((a, b) => a - b).join()`), 'again: the place taken, a copy there too').toBe('632,632');
    await p.ev(`planx.editor.setSelection(['s'])`);
    await sleep(200);
    await p.drag(await at(480, 468), await at(980, 380));
    await sleep(300);
    expect(await p.ev(`JSON.stringify(planx.board.linkList().map((l) => [l.from, l.to]))`), 'dragged: a link').toBe('[["s","r"]]');
  },

  async 'Remove frame in the context menu and toolbar keeps the contents of a nonempty frame'(p) {
    await p.ev(`(() => {
      const e = planx.editor;
      e.cam = { x: 0, y: 0, z: 1 }; e.camChanged();
      e.board.add(e.newItem('frame', 300, 200, { id: 'f', w: 400, h: 300, members: [] }));
    })()`);
    const open = async () => {
      for (const type of ['mousePressed', 'mouseReleased']) {
        await p.cdp('Input.dispatchMouseEvent', { type, x: 500, y: 350, button: 'right', buttons: type === 'mousePressed' ? 2 : 0, clickCount: 1 });
      }
      await sleep(250);
    };
    await open();
    await p.row('Переименовать');
    expect(await p.ev(`document.querySelector('.context-menu').textContent.includes('Убрать фрейм')`), 'empty frame').toBe(false);
    await p.escape();
    await p.ev(`(() => {
      const e = planx.editor;
      e.board.add(e.newItem('sticky', 320, 225, { id: 's', w: 100, h: 100 }));
      e.board.update('f', { members: ['s'] });
    })()`);
    await open();
    await p.click(await p.row('Убрать фрейм'));
    const kept = () => p.ev(`!planx.board.get('f') && !!planx.board.get('s') && planx.editor.selection.has('s')`);
    expect(await kept(), 'right-click keeps the sticker').toBe(true);
    await p.ev("planx.editor.undo(); planx.editor.setSelection(['f'])");
    await p.ev("import('/src/i18n/english.ts').then(m => m.setLocale('en'))");
    await p.ev("import('/src/labs/theme.ts').then(m => m.setDarkTheme(true))");
    await sleep(350);
    await p.itemMenu('Remove frame');
    expect(await kept(), 'toolbar keeps the sticker').toBe(true);
  },

  async 'Cmd+Shift+F: the picked frame taken away, what it held left on the board, picked'(p) {
    await p.ev(`(() => { const e = planx.editor, b = planx.board; b.add(e.newItem('frame', 200, 200, { id: 'f', w: 500, h: 400, text: 'Фрейм', members: ['s1', 's2'] }));
      b.add(e.newItem('sticky', 250, 260, { id: 's1', w: 120, h: 120 })); b.add(e.newItem('sticky', 450, 260, { id: 's2', w: 120, h: 120 })); e.setSelection(['f']); })()`);
    await sleep(200);
    await p.key('f', 'KeyF', 70, 4 | 8);
    await sleep(200);
    expect(await p.ev(`[!!planx.board.get('f'), !!planx.board.get('s1') && !!planx.board.get('s2'), [...planx.editor.selection].sort().join()].join(' ')`), 'gone, what it held kept and picked').toBe('false true s1,s2');
    await p.ev(`planx.editor.undo()`);
    expect(await p.ev(`!!planx.board.get('f')`), 'undone: back').toBe(true);
    for (const mod of [4, 2]) {
      await p.ev("planx.editor.setSelection(['f'])");
      await p.key('G', 'KeyG', 71, mod | 8);
      expect(await p.ev("!!planx.board.get('f')"), 'Shift+G removes the frame').toBe(false);
      expect(await p.ev("[...planx.editor.selection].sort().join()"), 'contents selected').toBe('s1,s2');
      expect(await p.ev("['s1','s2'].map(id => { const {x,y} = planx.board.get(id); return [x,y]; }).join()"), 'positions kept').toBe('250,260,450,260');
      await p.ev('planx.editor.undo()');
      expect(await p.ev("!!planx.board.get('f')"), 'one undo restores frame').toBe(true);
    }
    await p.ev(`(() => {
      const e = planx.editor;
      e.board.add(e.newItem('sticky', 800, 200, { id: 'outside' }));
      e.setSelection(['outside', 'f']);
      e.group();
    })()`);
    await p.key('G', 'KeyG', 71, 4 | 8);
    expect(await p.ev("!!planx.board.get('f') && !planx.board.get('f').gp?.length"), 'ungroup only, preserve the frame').toBe(true);
  },

  async 'a line led onto a timeline from off it goes to it; from what\'s on it, not to its edge (let go there, its end stays)'(p) {
    await setLab(p, 'lineEnd', true);
    await p.ev(`(() => { const e = planx.editor, b = planx.board; e.cam = { x: 0, y: 0, z: 1 }; e.camChanged(); b.add(e.newItem('sticky', 100, 300, { id: 's', w: 160, h: 160 }));
      b.add(e.newItem('frame', 500, 200, { id: 'tl', w: 600, h: 380, tl: '2026-11-01', members: ['t'], text: 'Таймлайн' })); b.add(e.newItem('task', 540, 260, { id: 't', w: 200, h: 52 })); e.setSelection(['s']); })()`);
    await sleep(300);
    await p.mouse('mouseMoved', 268, 380);
    await sleep(200);
    await p.drag([268, 380], [800, 500]);
    await sleep(300);
    expect(await p.ev(`planx.board.linkList().map((l) => l.from + '>' + l.to).join()`), 'from off it: to it').toBe('s>tl');
    // Over it near what's on it (not on it): to that, not to its edge.
    await p.ev(`planx.editor.setSelection(['s'])`);
    await sleep(200);
    await p.mouse('mouseMoved', 180, 468);
    await sleep(200);
    await p.drag([180, 468], [640, 245]);
    await sleep(300);
    expect(await p.ev(`planx.board.linkList().map((l) => l.from + '>' + l.to).join()`), 'near what is on it: to that').toBe('s>tl,s>t');
    await p.ev(`planx.editor.setSelection(['t'])`);
    await sleep(300);
    const dot = await p.ev(`(() => { const t = planx.board.get('t'), s = planx.editor.toScreen({ x: t.x + t.w + 8, y: t.y + t.h / 2 }); return [s.x, s.y]; })()`);
    await p.mouse('mouseMoved', ...dot);
    await sleep(200);
    await p.drag(dot, [900, 500]);
    await sleep(300);
    expect(await p.ev(`planx.board.linkList().filter((l) => l.from === 't').map((l) => planx.board.get(l.to)?.pt ? 'point' : l.to).join()`), 'from what is on it: not to its edge').toBe('point');
  },

  async '"Линия в пустоту": a line let go on nothing stays (an arc), its end at an unseen point; moved there, on an item tied to it; gone with its line'(p) {
    await setLab(p, 'lineEnd', true);
    await p.ev(`(() => { const e = planx.editor, b = planx.board; e.cam = { x: 0, y: 0, z: 1 }; e.camChanged(); b.add(e.newItem('sticky', 300, 300, { id: 's', w: 160, h: 160 })); b.add(e.newItem('rect', 900, 600, { id: 'r', w: 160, h: 160 })); e.setSelection(['s']); })()`);
    await sleep(300);
    const at = (x, y) => p.ev(`(() => { const r = planx.editor.canvas.getBoundingClientRect(), s = planx.editor.toScreen({ x: ${'X'}, y: ${'Y'} }); return [r.left + s.x, r.top + s.y]; })()`.replace('X', x).replace('Y', y));
    const state = () => p.ev(`(() => { const l = planx.board.linkList()[0], t = l && planx.board.get(l.to); return !l ? 'none' : t?.pt ? 'point ' + t.x + ',' + t.y : l.to; })()`);
    await p.mouse('mouseMoved', ...(await at(468, 380)));
    await sleep(200);
    await p.drag(await at(468, 380), await at(700, 380));
    await sleep(300);
    expect(await state(), 'let go on nothing: to a point there').toBe('point 700,380');
    expect(await p.ev(`planx.board.linkList()[0].style`), 'an arc, as it was drawn').toBe('arc');
    await p.drag(await at(700, 380), await at(760, 480));
    await sleep(300);
    expect(await state(), 'its end moved').toBe('point 760,480');
    await p.drag(await at(760, 480), await at(380, 380));
    await sleep(300);
    expect(await state(), 'returned to its source: removed').toBe('none');
    await p.ev(`planx.editor.undo()`);
    expect(await state(), 'undo restores the free end').toBe('point 760,480');
    // Moved again, under its item: its end faces it from there (not as it faced from where it was).
    await p.drag(await at(760, 480), await at(380, 700));
    await sleep(300);
    expect(await p.ev(`(() => { const l = planx.board.linkList()[0], t = planx.board.get(l.to); return [t.x, t.y, l.toSide, !!l.via].join(); })()`), 'facing it from under it').toBe('380,700,top,false');
    await p.ev(`(() => { planx.editor.setSelection([planx.board.linkList()[0].id]); planx.editor.deleteSelection(); })()`);
    expect(await p.ev(`planx.board.list().filter((i) => i.pt).length + ' ' + planx.board.linkList().length`), 'gone with its line').toBe('0 0');
  },

  async '"Текст рамкой": only a selected overflowing box shows the corner arrow'(p) {
    await p.waitForPanels();
    await put(p, `
      e.cam = { x:0, y:0, z:1 }; e.camChanged();
      b.add(e.newItem('text', 350, 300, { id:'box', tb:true, text:'First\\nSecond\\nThird', fs:32,
        w:300, h:84, tc:'#d92424' }));
      e.setSelection([]);`);
    const paint = () => p.ev(`(() => {
      const e = planx.editor, c = e.canvas, ctx = c.getContext('2d'), fill = ctx.fillText;
      const text = [];
      ctx.fillText = function (line, ...args) {
        text.push(line);
        return fill.call(this, line, ...args);
      };
      try { e.render(); } finally { ctx.fillText = fill; }
      // The final word is well clear of the corner. Look for the red text's
      // arrow, ignoring the blue selection frame and its resize handle.
      const k = c.width / c.clientWidth, bottom = 300 + e.board.get('box').h;
      const pixels = ctx.getImageData(627*k, (bottom-23)*k, 21*k, 21*k).data;
      const arrow = pixels.some((v,i) => i%4 === 0 && v - pixels[i+1] > 40 && v - pixels[i+2] > 40);
      return [text.includes('…'), text.includes('Third'), arrow].join();
    })()`);
    expect(await paint(), 'ellipsis alone').toBe('true,false,false');
    await p.click([380,320]);
    expect(await paint(), 'hidden row stays hidden and the arrow appears').toBe('true,false,true');
    await p.click([850,520]);
    expect(await paint(), 'deselect hides the arrow').toBe('true,false,false');
    await p.ev("planx.board.update('box', { h:14 })");
    expect(await paint(), 'ellipsis even when no full row fits').toBe('true,false,false');
    await p.ev("planx.editor.setSelection(['box']); planx.board.update('box', { h:160 })");
    expect(await paint(), 'all text fits, no indicators').toBe('false,true,false');
  },

  async '"Текст рамкой": drag creates a fixed text box that resizes both ways, click makes auto-width text'(p) {
    await p.ev(`(() => { const e = planx.editor; e.cam = { x: 0, y: 0, z: 1 }; e.camChanged(); e.setTool('text'); })()`);
    const a = await p.ev(`(() => { const r = planx.editor.canvas.getBoundingClientRect(), s = planx.editor.toScreen({ x: 400, y: 300 }); return [r.left + s.x, r.top + s.y]; })()`);
    await p.drag(a, [a[0] + 380, a[1] + 120]);
    await sleep(300);
    expect(await p.ev("planx.board.list().find(i => i.type === 'text').fs"), 'new text box size').toBe(16);
    await p.cdp('Input.insertText', { text: 'Длинный текст, который должен переноситься по строкам внутри рамки нужной ширины.' });
    await sleep(200);
    expect(await p.ev(`(() => { const t = planx.board.list().find((i) => i.type === 'text'); return [t.x, t.y, t.w, t.h].join(); })()`), 'the box: its width, lines wrapping, its height').toBe('400,300,380,120');
    // Editing all the text doesn't change the box height.
    await p.cdp('Input.insertText', { text: ' Ещё и ещё строки, чтобы текст точно не поместился в рамку такой высоты.'.repeat(4) });
    await sleep(200);
    expect(await p.ev(`planx.board.list().find((i) => i.type === 'text').h`), 'more than fits: as it is').toBe(120);
    await p.escape();
    await sleep(100);
    // Taller by its bottom side, wider by its right one.
    const id = await p.ev(`planx.board.list().find((i) => i.type === 'text').id`);
    await p.ev(`planx.editor.setSelection(['${id}'])`);
    await sleep(200);
    const side = (x, y) => p.ev(`(() => { const r = planx.editor.canvas.getBoundingClientRect(), s = planx.editor.toScreen({ x: ${'${x}'}, y: ${'${y}'} }); return [r.left + s.x, r.top + s.y]; })()`.replace('${x}', x).replace('${y}', y));
    const bottom = await side(480, 420);
    await p.drag(bottom, [bottom[0], bottom[1] + 80]);
    const right = await side(780, 340);
    await p.drag(right, [right[0] + 40, right[1]]);
    expect(await p.ev(`(() => { const t = planx.board.get('${id}'); return [t.w, t.h].join(); })()`), 'stretched both ways').toBe('420,200');
    await p.escape();
    await p.ev(`planx.editor.setTool('text')`);
    await p.click([a[0], a[1] + 400]);
    await sleep(200);
    const free = () => p.ev(`planx.board.list().find(i => i.type === 'text' && i.id !== '${id}')`);
    const empty = await free();
    expect(empty.autoWidth, 'a click makes free text').toBe(true);
    expect(empty.fs, 'new free text size').toBe(16);
    expect(empty.w, 'minimum width before typing').toBe(24);
    await p.cdp('Input.insertText', { text: 'Строка' });
    await sleep(100);
    const short = await free();
    await p.cdp('Input.insertText', { text: ' без рамки растёт по мере набора текста' });
    await p.escape();
    const typed = await free();
    expect(typed.w > 260, 'the line grows past the old fixed width').toBe(true);
    expect(typed.h, 'still one line').toBe(short.h);
  },

  async "the board menu's New board opens a blank board in another tab"(p) {
    const original = await p.ev('location.href');
    await p.ev("planx.board.add(planx.editor.newItem('sticky', 0, 0, { id: 'keep' })); true");
    const tabs = async () => (await p.cdp('Target.getTargets')).targetInfos.filter(t => t.type === 'page');
    const existing = new Set((await tabs()).map(t => t.targetId));
    await p.menu('Файл', 'Создать новый');
    let opened;
    try {
      await until(async () => {
        opened = (await tabs()).find(t => !existing.has(t.targetId) && t.url.includes('?board='));
        return !!opened;
      }, 'new board tab');
      const id = new URL(opened.url).searchParams.get('board');
      expect(opened.url !== original && !!id, 'fresh board address').toBe(true);
      await until(() => p.ev(`JSON.parse(localStorage.getItem('planx-boards')).some(b => b.id === ${JSON.stringify(id)} && b.items === 0)`), 'blank board on shelf');
      expect(await p.ev('location.href'), 'original address stays put').toBe(original);
      expect(await p.ev("!!planx.board.get('keep')"), 'original contents stay put').toBe(true);
    } finally {
      if (opened) await p.cdp('Target.closeTarget', { targetId: opened.targetId });
    }
  },

  async 'the board menu\'s «Недавнее»: the ten boards opened here last, not this one; a press opens one'(p) {
    await p.ev(`(async () => { const s = await import('/src/shelf/boards.ts'); const now = Date.now(); s.writeShelf([...Array(12).keys()].map((i) => s.newEntry('b' + i, { title: 'Доска ' + i, opened: now - i * 1000 }, now))); })()`);
    await p.submenu('Файл');
    expect(await p.ev(`[...document.querySelectorAll('.board-menu[aria-label="Файл"] > .menu-item > .menu-row')].map(b => b.textContent).join(',')`), 'file actions')
      .toBe('Сохранить как…,Создать новый,Загрузить доску,Недавнее,Импорт,Экспорт');
    await p.mouse('mouseMoved', ...await p.row('Недавнее'));
    await sleep(300);
    expect(await p.ev(`[...document.querySelectorAll('.board-menu[aria-label="Недавнее"] .menu-row')].map((b) => b.textContent).join(',')`), 'ten, the latest first')
      .toBe([...Array(10).keys()].map((i) => `Доска ${i}`).join(','));
    await p.click(await p.ev(`(() => { const r = [...document.querySelectorAll('.board-menu[aria-label="Недавнее"] .menu-row')][2].getBoundingClientRect(); return [r.x + 20, r.y + r.height / 2]; })()`));
    await sleep(800);
    expect(await p.ev('location.search'), 'that one opened').toBe('?board=b2');
  },

  async 'a picked item\'s handle under something solid over it is neither drawn nor taken hold of'(p) {
    await p.ev(`(() => { const e = planx.editor, b = planx.board; e.cam = { x: 0, y: 0, z: 1 }; e.camChanged();
      b.add({ id: 'low', type: 'task', x: 300, y: 300, w: 293, h: 52, z: 1, text: 'Нижняя' }); b.add({ id: 'up', type: 'task', x: 500, y: 320, w: 293, h: 52, z: 2, text: 'Верхняя' }); e.setSelection(['low']); })()`);
    await sleep(300);
    const corner = await p.ev(`(() => { const s = planx.editor.toScreen({ x: 596, y: 355 }), r = planx.editor.canvas.getBoundingClientRect(); return [r.left + s.x, r.top + s.y]; })()`);
    await p.drag(corner, [corner[0] + 80, corner[1] + 40]);
    expect(await p.ev(`[planx.board.get('low').w, planx.board.get('up').x > 500].join()`), 'not stretched: the one over it taken').toBe('293,true');
  },

  async '"Перетаскивание подзадач": a subtask dragged down past another goes there; a click on one still ticks it'(p) {
    await p.ev(`(async () => { const { taskSize } = await import('/src/canvas/task.ts'); const e = planx.editor, b = planx.board; e.cam = { x: 0, y: 0, z: 1 }; e.camChanged();
      const t = { id: 't', type: 'task', x: 300, y: 100, w: 494, h: 52, z: 1, text: 'З', tv: 'full', subs: [{ t: 'Один' }, { t: 'Два' }, { t: 'Три' }] }; t.h = taskSize(t).h; b.add(t); e.setSelection(['t']); })()`);
    await sleep(400);
    const row = (i) => p.ev(`(async () => { const { taskLayout } = await import('/src/canvas/task.ts'); const t = planx.board.get('t'), l = taskLayout(t), s = planx.editor.toScreen({ x: t.x + 140, y: t.y + l.subs[${i}] + 11 }), r = planx.editor.canvas.getBoundingClientRect(); return [r.left + s.x, r.top + s.y]; })()`);
    const subs = () => p.ev(`planx.board.get('t').subs.map((s) => s.t + (s.done ? '✓' : '')).join()`);
    const [a, c] = [await row(0), await row(2)];
    await p.drag(a, [a[0], c[1] + 6]);
    await sleep(200);
    expect(await subs(), 'the first now last').toBe('Два,Три,Один');
    expect(await p.ev(`[planx.board.get('t').x, planx.board.get('t').y].join()`), 'the task stays').toBe('300,100');
    await p.click(await row(0));
    await sleep(200);
    expect(await subs(), 'a click ticks it').toBe('Два✓,Три,Один');
  },

  async 'a task\'s menu (the burger at its foot): pinning details without a pin icon, its buttons shown or not'(p) {
    await p.ev(`(() => { const e = planx.editor, b = planx.board; e.cam = { x: 0, y: 0, z: 1 }; e.camChanged();
      b.add(e.newItem('task', 100, 60, { id: 't', text: 'Задача', desc: 'Описание', w: 494, h: 52, tv: 'full' })); e.setSelection(['t']); })()`);
    await sleep(300);
    const lay = () => p.ev(`(async () => { const t = planx.board.get('t'), l = (await import('/src/canvas/task.ts')).taskLayout(t); return { menu: l.menu, pin: !!(l.pin || l.pinSpot), buttons: !!l.finish, w: t.w }; })()`);
    const open = async () => { const t = await p.ev(`planx.board.get('t')`), l = await lay(); await p.click(await p.ev(`(() => { const s = planx.editor.toScreen({ x: ${t.x} + ${l.menu.x} + 12, y: ${t.y} + ${l.menu.y} + 12 }); return [s.x, s.y]; })()`)); await sleep(200); };
    const pick = async (label) => { await p.click(await p.ev(`(() => { const r = [...document.querySelectorAll('.task-pop .menu-row')].find((b) => b.textContent === '${label}').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`)); await sleep(200); };
    let l = await lay();
    expect([l.menu.x, l.pin, l.buttons].join(), 'its burger at its right, nothing else at its foot').toBe(`${l.w - 35},false,false`);
    await open();
    expect(await p.ev(`[...document.querySelectorAll('.task-pop .menu-row')].map((b) => b.textContent).join()`), 'its menu')
      .toBe('Закрепить подробности,Описание,Подзадачи,Блок с ответственными,Дата завершения,Кнопки,Важное,Чекбокс,Заголовок в одну строку');
    await pick('Закрепить подробности');
    await open();
    await pick('Кнопки');
    l = await lay();
    expect([await p.ev(`planx.board.get('t').keep`), l.pin, l.buttons].join(), 'pinned via menu, no pin icon, buttons shown').toBe('true,false,true');
    expect(await p.ev(`(async () => (await import('/src/canvas/task.ts')).taskLayout(planx.board.get('t')).h)()`), 'as tall as it').toBe(await p.ev(`planx.board.get('t').h`));
    // «Описание» unticked: only the buttons under its header, what's typed in it kept.
    await open();
    await pick('Описание');
    expect(await p.ev(`(async () => { const t = planx.board.get('t'), l = (await import('/src/canvas/task.ts')).taskLayout(t); return [!!l.desc, !!l.finish, t.desc, l.h === t.h, l.lines.length].join(); })()`), 'no description, kept').toBe('false,true,Описание,true,0');
    await open();
    await pick('Описание');
    expect(await p.ev(`(async () => !!(await import('/src/canvas/task.ts')).taskLayout(planx.board.get('t')).desc)()`), 'shown again').toBe(true);
  },

  async 'a task\'s subtask ticked by a click on its text too, typed in on a double click, taken away by the cross left of it'(p) {
    await p.ev(`(() => { const e = planx.editor, b = planx.board; e.cam = { x: 0, y: 0, z: 1 }; e.camChanged();
      b.add(e.newItem('task', 100, 60, { id: 't', text: 'Задача', w: 494, h: 52, tv: 'full', keep: true, subs: [{ t: 'Первая' }, { t: 'Вторая' }] })); e.setSelection([]); })()`);
    await sleep(300);
    const at = (dx, i) => p.ev(`(async () => { const t = planx.board.get('t'), l = (await import('/src/canvas/task.ts')).taskLayout(t), s = planx.editor.toScreen({ x: t.x + ${dx}, y: t.y + l.subs[${i}] + 11 }); return [s.x, s.y]; })()`);
    const subs = () => p.ev(`planx.board.get('t').subs.map((s) => s.t + (s.done ? '+' : '')).join()`);
    await p.click(await at(110, 0));
    expect(await subs(), 'its text clicked: ticked').toBe('Первая+,Вторая');
    await sleep(450);
    await dblClick(p, await at(110, 1));
    await sleep(150);
    expect([await subs(), await p.ev('planx.editor.editingCell')].join('|'), 'a double click: typed in, its tick as it was').toBe('Первая+,Вторая|2');
    await p.key('Escape', 'Escape', 27);
    await sleep(450);
    const cross = await at(33, 0);
    await p.mouse('mouseMoved', ...cross);
    await sleep(100);
    expect(await p.ev('planx.editor.hotPlus'), 'the cross lit').toBe('task:t:del:0');
    await p.click(cross);
    expect(await subs(), 'taken away').toBe('Вторая');
  },

  async 'a shape set to «Без текста» on its panel isn\'t typed in, by a double click or otherwise; set back, it is'(p) {
    await p.ev(`(() => { const e = planx.editor, b = planx.board; e.cam = { x: 0, y: 0, z: 1 }; e.camChanged();
      b.add(e.newItem('rect', 400, 300, { id: 'r', w: 200, h: 120, text: 'Фигура' })); e.setSelection(['r']); })()`);
    await sleep(400);
    await p.click(await p.at('.bar.panel button[aria-label="Без текста"]'));
    expect(await p.ev(`planx.board.get('r').nt`), 'set').toBe(true);
    expect(await p.ev(`document.querySelector('.bar.panel button[aria-label="Текст и шрифт"]')?.disabled !== false`), 'its «Текст и шрифт» off (or not there)').toBe(true);
    await dblClick(p, [500, 360]);
    await sleep(150);
    expect([await p.ev('planx.editor.editingId'), await p.ev(`planx.board.get('r').text`)].join(), 'not typed in, its text as it was').toBe(',Фигура');
    await p.ev(`planx.editor.setSelection(['r'])`);
    await sleep(400);
    await p.click(await p.at('.bar.panel button[aria-label="Без текста"]'));
    await sleep(450);
    await dblClick(p, [500, 360]);
    await sleep(150);
    expect(await p.ev('planx.editor.editingId'), 'set back: typed in').toBe('r');
  },

  async 'any colour for a shape opens on the screen: under its palette when there\'s no room over it'(p) {
    await p.ev(`(async () => (await import('/src/labs/labs.ts')).setLab('panelOver', true))()`);
    await p.ev(`(() => { const e = planx.editor, b = planx.board; e.cam = { x: 0, y: 0, z: 1 }; e.camChanged();
      b.add(e.newItem('rect', 500, 240, { id: 'r', w: 200, h: 120 })); e.setSelection(['r']); })()`);
    await sleep(500);
    await p.click(await p.at('.panel-over button[aria-label="Цвет"]'));
    await sleep(200);
    await p.click(await p.at('.palette-pop .sw.custom'));
    await sleep(400);
    const r = await p.rect('.color-picker');
    expect(r.t >= 8 && r.b <= 792, `on the screen (${r.t}…${r.b})`).toBe(true);
    const channels = () => p.ev(`[...document.querySelectorAll('.cp-hsb input')].map(i => i.value).join()`);
    const enter = async (selector, text) => {
      await p.click(await p.at(selector));
      await p.ev('document.activeElement.select()');
      await p.cdp('Input.insertText', { text });
      await p.key('Enter', 'Enter', 13);
    };
    await enter('.cp-code input', '#ff0000');
    expect(await channels(), 'HEX updates HSB').toBe('0,100,100');
    await enter('.cp-hsb [aria-label="Оттенок"]', '240');
    await enter('.cp-hsb [aria-label="Насыщенность"]', '50');
    await enter('.cp-hsb [aria-label="Яркость"]', '80');
    expect(await p.ev("document.querySelector('.cp-code input').value"), 'HSB updates HEX').toBe('#6666cc');
    expect(await p.ev("planx.board.get('r').color"), 'painted shape').toBe('#6666cc');
    await enter('.cp-hsb [aria-label="Яркость"]', '0');
    expect(await channels(), 'black retains hue and saturation').toBe('240,50,0');
    await enter('.cp-hsb [aria-label="Яркость"]', '108');
    expect(await channels(), 'bounded brightness').toBe('240,50,100');
    await p.click(await p.at('.cp-square'));
    expect(await channels(), 'square updates saturation and brightness').toBe('240,50,50');
    await p.ev(`(async () => (await import('/src/labs/labs.ts')).setLab('panelOver', false))()`);
  },

  async '«Группы»: groups in groups, as in Figma: picked by the outermost, a double click a level in, undone a level at a time; how many on the panel; copies in groups of their own'(p) {
    await p.ev(`(() => { const e = planx.editor, b = planx.board; e.cam = { x: 0, y: 0, z: 1 }; e.camChanged();
      ['a', 'b', 'c', 'd'].forEach((k, i) => b.add(e.newItem('sticky', 200 + i * 260, 300, { id: k }))); b.add(e.newItem('sticky', 200, 600, { id: 'e' })); e.setSelection(['a', 'b']); })()`);
    await sleep(400);
    const gp = (k) => p.ev(`(planx.board.get('${k}').gp ?? []).length`);
    const picked = () => p.ev(`[...planx.editor.selection].sort().join()`);
    const count = () => p.ev(`document.querySelector('.bar.panel .group-count span')?.textContent ?? ''`);
    await p.click(await p.at('.bar.panel button[aria-label^="Сгруппировать"]'));
    await sleep(200);
    // Cmd+G.
    await p.ev(`planx.editor.setSelection(['c', 'd'])`);
    await p.cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'g', code: 'KeyG', modifiers: 4 });
    await sleep(200);
    expect(await p.ev(`(() => { const g = (k) => planx.board.get(k).gp?.join(); return g('a') === g('b') && g('c') === g('d') && g('a') !== g('c') && !g('e'); })()`), 'two groups').toBe(true);
    await p.ev(`planx.editor.setSelection(['a'])`);
    expect(await picked(), 'picked together').toBe('a,b');
    // The two grouped: one group of them.
    await p.ev(`planx.editor.setSelection(['a', 'c'])`);
    expect(await picked(), 'both picked whole').toBe('a,b,c,d');
    await p.ev(`planx.editor.group()`);
    await sleep(300);
    expect([await gp('a'), await gp('d'), await count()].join(), 'a group of the two').toBe('2,2,2 объекта');
    // A double click a level in, then again to the one clicked.
    const at = await p.ev(`(() => { const a = planx.board.get('a'), s = planx.editor.toScreen({ x: a.x + a.w / 2, y: a.y + 10 }), r = planx.editor.canvas.getBoundingClientRect(); return [r.left + s.x, r.top + s.y]; })()`);
    const dbl = async () => {
      // (Apart from the one before, not taken as a double click with it.)
      await sleep(500);
      await p.click(at);
      await p.cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x: at[0], y: at[1], button: 'left', buttons: 1, clickCount: 2 });
      await p.cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x: at[0], y: at[1], button: 'left', buttons: 0, clickCount: 2 });
      await sleep(300);
    };
    await p.ev(`planx.editor.setSelection(['a'])`);
    await dbl();
    expect([await picked(), await count()].join(' '), 'a level in').toBe('a,b 2 объекта');
    await dbl();
    expect(await picked(), 'the one clicked').toBe('a');
    // Undone a level: the two groups again.
    await p.ev(`planx.editor.setSelection(['a'])`);
    await sleep(300);
    await p.click(await p.at('.bar.panel button[aria-label^="Разгруппировать"] span'));
    await sleep(300);
    expect([await gp('a'), await gp('d')].join(), 'the two again').toBe('1,1');
    // Copies in a group of their own.
    await p.ev(`planx.editor.setSelection(['a']); planx.editor.duplicate()`);
    await sleep(300);
    expect(await p.ev(`(() => { const g = planx.board.get('a').gp.join(), copies = planx.board.list().filter((i) => i.type === 'sticky' && !'abcde'.includes(i.id)); return copies.length === 2 && copies[0].gp?.join() === copies[1].gp?.join() && copies[0].gp?.join() !== g; })()`), 'copies grouped apart').toBe(true);
    // Cmd+Shift+G.
    await p.ev(`planx.editor.setSelection(['a'])`);
    await p.cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'G', code: 'KeyG', modifiers: 12 });
    await sleep(200);
    expect(await gp('a'), 'ungrouped by keys').toBe(0);
    await p.ev(`planx.editor.setSelection(['a'])`);
    expect(await picked(), 'picked alone again').toBe('a');
  },

  async 'a group folded and unfolded by the arrow on its panel'(p) {
    await p.ev(`(() => { const e = planx.editor, b = planx.board; e.cam = { x: 0, y: 0, z: 1 }; e.camChanged();
      b.add(e.newItem('sticky', 450, 350, { id: 's' })); b.add(e.newItem('frame', 400, 300, { id: 'f', w: 300, h: 260, members: ['s'], text: 'Группа' })); e.setSelection(['f']); })()`);
    await sleep(400);
    await p.click(await p.at('.bar.panel button[aria-label="Свернуть фрейм"]'));
    await sleep(300);
    expect(!!(await p.ev(`planx.board.get('f').fold`)), 'folded').toBe(true);
    // (Folded: no colour on its panel, and a width-only handle.)
    expect(!!(await p.rect('.bar.panel button[aria-label="Цвет"]')), 'folded: no colour').toBe(false);
    const f = await p.ev(`(() => { const f = planx.board.get('f'), s = planx.editor.toScreen({ x: f.x + f.w, y: f.y + f.h }); return [s.x + 3, s.y + 3]; })()`);
    await p.mouse('mouseMoved', ...f); await sleep(100);
    expect(await p.ev(`planx.editor.canvas.style.cursor`), 'folded: resize handle at its corner').toBe('nwse-resize');
    const before = await p.ev("planx.board.get('f')");
    await p.drag(f, [f[0] + 60, f[1] + 30]);
    const after = await p.ev("planx.board.get('f')");
    expect(after.w > before.w && after.h === before.h, 'only the width changes').toBe(true);
    await p.click(await p.at('.bar.panel button[aria-label="Развернуть фрейм"]'));
    await sleep(300);
    expect(!!(await p.ev(`planx.board.get('f').fold`)), 'unfolded').toBe(false);
    expect(!!(await p.rect('.bar.panel button[aria-label="Цвет"]')), 'unfolded: its colour').toBe(true);
  },

  async 'the usual arrow over items, text and all; a second click on a picked item\'s text types in it'(p) {
    await p.ev(`(() => { const e = planx.editor, b = planx.board; e.cam = { x: 0, y: 0, z: 1 }; e.camChanged();
      b.add(e.newItem('task', 100, 100, { id: 't', text: 'Задача', w: 293, h: 52 }));
      b.add(e.newItem('rect', 100, 250, { id: 'c', code: 'js', text: '', w: 480, h: 120, fs: 14, ff: 'mono', rad: 16 }));
      b.add(e.newItem('sticky', 700, 100, { id: 's', w: 160, h: 160, text: 'Стикер' }));
      b.add(e.newItem('mind', 700, 400, { id: 'm', w: 160, h: 48, text: 'Тема' })); e.setSelection([]); })()`);
    await sleep(200);
    const at = async (x, y) => { await p.mouse('mouseMoved', x, y); await sleep(50); return p.ev(`planx.editor.canvas.style.cursor`); };
    const stickerText = [780, 180]; // The default label is centred in the 160 × 160 note.
    expect([await at(170, 126), await at(340, 330), await at(...stickerText), await at(780, 424)].join(), 'task title, empty code, sticker, mind map text').toBe(',,,');
    // Picked, a second click on its text types in it (the arrow over it all the same).
    await p.click(stickerText);
    await sleep(450);
    expect(await at(...stickerText), 'the sticker picked').toBe('');
    await p.click(stickerText);
    await sleep(200);
    expect(await p.ev('planx.editor.editingId'), 'typed in on a second click').toBe('s');
    await p.key('Escape', 'Escape', 27);
    await p.ev(`planx.editor.setSelection(['t'])`);
    await sleep(450);
    await p.click([170, 126]);
    await sleep(200);
    expect([await p.ev('planx.editor.editingId'), await p.ev('planx.editor.editingCell')].join(), 'a task\'s title, the same').toBe('t,');
  },

  async 'a layer up stops under a task kept open'(p) {
    await p.ev(`(() => { const e = planx.editor, b = planx.board;
      b.add(e.newItem('task', 100, 100, { id: 'k', w: 494, h: 300, tv: 'full', keep: true, z: 600 }));
      b.add(e.newItem('sticky', 200, 200, { id: 's', z: 5 })); e.setSelection(['s']); e.shiftZ(1); })()`);
    expect(await p.ev(`planx.board.list().map((i) => i.id).join()`), 'still under it').toBe('s,k');
  },

  async 'a layer up or down goes past what it lies over, not something elsewhere; an instance takes what it holds along, a new task comes on top'(p) {
    await p.ev(`(() => { const e = planx.editor, b = planx.board; e.cam = { x: 0, y: 0, z: 1 }; e.camChanged();
      b.add(e.newItem('rect', 300, 200, { id: 'r', w: 400, h: 300, z: 1 }));
      b.add(e.newItem('sticky', 900, 600, { id: 'far', w: 100, h: 100, z: 2 }));
      b.add(e.newItem('sticky', 350, 250, { id: 's', w: 100, h: 100, z: 3 })); e.setSelection(['s']); })()`);
    const order = () => p.ev(`planx.board.list().filter((i) => ['r', 'far', 's'].includes(i.id)).sort((m, n) => m.z - n.z).map((i) => i.id).join(' ')`);
    await p.key('ArrowDown', 'ArrowDown', 40, 4);
    expect(await order(), 'under the rectangle at once, past the one far off').toBe('s r far');
    // A task put on the rectangle: on top; a layer down, all of it under the rectangle.
    await p.ev(`planx.editor.setTool('task')`);
    await p.click([600, 420]);
    await sleep(300);
    const over = () => p.ev(`(() => { const t = planx.board.list().find((i) => i.type === 'task'), r = planx.board.get('r'); return t.z > r.z ? 'over' : 'under'; })()`);
    expect(await over(), 'the task over the rectangle').toBe('over');
    // (Opened, it lies over all that isn't: a layer down only once it's closed, back where it was put.)
    await p.ev(`(() => { planx.editor.stopEditing(); planx.editor.setSelection([planx.board.list().find((i) => i.type === 'task').id]); })()`);
    await p.key('ArrowDown', 'ArrowDown', 40, 4);
    await sleep(200);
    expect(await over(), 'opened: still over').toBe('over');
    await p.ev(`(() => { planx.editor.setSelection([]); planx.editor.setSelection([planx.board.list().find((i) => i.type === 'task').id]); })()`);
    await sleep(200);
    expect(await p.ev(`(() => { const t = planx.board.list().find((i) => i.type === 'task'); return [t.tv ?? 'closed', t.z > planx.board.get('r').z && t.z < 400].join(); })()`), 'closed, where it was put').toBe('closed,true');
    await p.key('ArrowDown', 'ArrowDown', 40, 4);
    await sleep(200);
    expect(await over(), 'a layer down: under').toBe('under');
    // An instance of one's own component alike.
    await p.ev(`(() => { const e = planx.editor, b = planx.board;
      b.add(e.newItem('frame', -800, 0, { id: 'comp', comp: true, w: 200, h: 200, members: ['cs'], z: -5 }));
      b.add(e.newItem('sticky', -780, 20, { id: 'cs', w: 100, h: 100, z: 0.5 }));
      b.add(e.newItem('frame', 320, 220, { id: 'in', inst: 'comp', w: 200, h: 200, members: [] })); })()`);
    await sleep(200);
    const mine = () => p.ev(`(() => { const c = planx.board.get('in~cs'), r = planx.board.get('r'); return c ? (c.z > r.z ? 'over' : 'under') : 'none'; })()`);
    expect(await mine(), 'a new instance over the rectangle').toBe('over');
    await p.ev(`planx.editor.setSelection(['in'])`);
    await p.key('ArrowDown', 'ArrowDown', 40, 4);
    await sleep(200);
    expect(await mine(), 'a layer down, what it holds along').toBe('under');
  },

  async 'a picked link gets nodes pulled out of its middles, moved, and gone on a double click; they go with both its ends'(p) {
    await p.ev(`(() => { const e = planx.editor, b = planx.board; e.cam = { x: 0, y: 0, z: 1 }; e.camChanged();
      b.add(e.newItem('sticky', 200, 300, { id: 'a', w: 100, h: 100 }));
      b.add(e.newItem('sticky', 700, 300, { id: 'b', w: 100, h: 100 }));
      b.addLink({ id: 'L', from: 'a', to: 'b', style: 'straight' }); e.setSelection(['L']); })()`);
    await sleep(200);
    const via = () => p.ev(`(() => { const l = planx.board.getLink('L'); return l ? JSON.stringify(l.via ?? null) : 'NO LINK'; })()`);
    // A click on its middle leaves it as it is; pulled, a node.
    await p.click([500, 350]);
    expect(await via(), 'a click: no node').toBe('null');
    await p.drag([500, 350], [500, 200]);
    expect(await via(), 'pulled out: a node there').toBe('[{"x":500,"y":200}]');
    await p.drag([500, 200], [450, 150]);
    expect(await via(), 'moved').toBe('[{"x":450,"y":150}]');
    // Both its ends moved: the node goes along.
    await p.ev(`planx.editor.setSelection(['a', 'b'])`);
    await p.drag([250, 350], [250, 450]);
    expect(await via(), 'along with them').toBe('[{"x":450,"y":250}]');
    await p.ev(`planx.editor.setSelection(['L'])`);
    await sleep(100);
    await p.click([450, 250]);
    await p.click([450, 250]);
    expect(await via(), 'a double click: gone').toBe('null');
  },

  async 'a right-angled link moves by its stretches, square at every turn; the one at the arrow gets a new bend'(p) {
    await p.ev(`(() => { const e = planx.editor, b = planx.board; e.cam = { x: 0, y: 0, z: 1 }; e.camChanged();
      b.add(e.newItem('sticky', 100, 200, { id: 'a', w: 100, h: 100 }));
      b.add(e.newItem('sticky', 600, 450, { id: 'b', w: 100, h: 100 }));
      b.addLink({ id: 'L', from: 'a', to: 'b', style: 'elbow' }); e.setSelection(['L']); })()`);
    await sleep(200);
    const pts = () => p.ev(`(async () => { const g = await import('/src/canvas/geometry.ts'); return g.linkShape(planx.board.getLink('L'), (id) => planx.board.get(id)).pts.map((q) => [Math.round(q.x), Math.round(q.y)]); })()`);
    const square = (ps) => ps.slice(1).every((q, i) => q[0] === ps[i][0] || q[1] === ps[i][1]);
    const p0 = await pts();
    // Its stretch up and down in the middle: moved across.
    const k = p0.findIndex((q, i) => i > 0 && i < p0.length - 1 && p0[i + 1] && q[0] === p0[i + 1][0]);
    const mid = [(p0[k][0] + p0[k + 1][0]) / 2, (p0[k][1] + p0[k + 1][1]) / 2];
    await p.drag(mid, [mid[0] + 80, mid[1]]);
    const p1 = await pts();
    expect(p1[k][0] - p0[k][0], 'that stretch across').toBe(80);
    expect(square(p1), 'square at every turn').toBe(true);
    // The stretch at the arrow, moved: a new bend, its end still on the item.
    const n = p1.length, last = [(p1[n - 2][0] + p1[n - 1][0]) / 2, (p1[n - 2][1] + p1[n - 1][1]) / 2];
    await p.drag(last, [last[0], last[1] - 60]);
    const p2 = await pts();
    expect(p2.length > n, 'more bends').toBe(true);
    expect(p2[p2.length - 1].join(), 'its end where it was').toBe(p1[n - 1].join());
    expect(square(p2), 'still square').toBe(true);
  },

  async 'the picker\'s stickers are the game ones, and one picked goes on the board with its outline'(p) {
    await p.ev(`window.dispatchEvent(new CustomEvent('planx:toggle-icons'))`);
    await sleep(300);
    await p.ev(`[...document.querySelectorAll('.pick-tabs button')].find((b) => b.textContent === 'Стикеры').click()`);
    await sleep(200);
    expect(await p.ev(`[...document.querySelectorAll('.doodle-grid')].map(g => g.dataset.set + ':' + g.children.length).join()`), 'seven sticker sets in display order')
      .toBe('cat:10,capybara:10,bright:27,doodle:15,objects:10,volume:14,people:4');
    const love = '.doodle-grid[data-set="doodle"] button[aria-label="Любовь"]';
    await p.ev(`document.querySelector('${love}').scrollIntoView({block:'center'})`);
    const picture = love + ' .pick-doodle';
    const size = (await p.rect(picture)).w;
    const tile = await p.rect(love);
    await p.mouse('mouseMoved', ...await p.at(love));
    await until(async () => (await p.rect(picture)).w === size * 1.5, 'doodle grows on hover', 2000);
    expect(await p.ev(`getComputedStyle(document.querySelector('${love}')).backgroundColor`), 'no hover tile').toBe('rgba(0, 0, 0, 0)');
    expect((await p.rect(love)).w, 'tile keeps its size').toBe(tile.w);
    await p.mouse('mouseMoved', 800, 400);
    await until(async () => (await p.rect(picture)).w === size, 'doodle shrinks on leave', 2000);
    await p.click(await p.at(love));
    await sleep(300);
    const it = await p.ev(`(() => { const i = planx.board.list().find((x) => x.doodle); return i && i.type + ' ' + i.doodle; })()`);
    expect(it, 'a picture of that sticker').toBe('image 01-love');
  },

  async 'typing in a table\'s cell, a line of it taken: the typing done (what was typed kept), the line moved'(p) {
    const id = await put(p, `const t = e.newItem('table', X, Y, { cols: [120, 120, 120], rows: [40, 40, 40], cells: Array(9).fill(''), w: 360, h: 120 }); b.add(t); e.setSelection([t.id]); e.startEditing(t.id, 4); return t.id;`);
    await sleep(300);
    await p.cdp('Input.insertText', { text: 'Привет' });
    const t0 = await p.ev(`planx.board.get('${id}')`), line = await screen(p, t0.x + 120, t0.y + 100);
    await p.mouse('mouseMoved', line[0] - 30, line[1]);
    await p.drag(line, [line[0] + 50, line[1]], { rest: 700 });
    const t = await p.ev(`planx.board.get('${id}')`);
    expect(t.cols[0], 'the column wider').toBeNear(170, 2);
    expect(await p.ev('planx.editor.editingId'), 'typing done').toBe(null);
    expect(t.cells[4], 'what was typed kept').toBe('Привет');
  },

  async 'a table line\'s cursor at once, lit once waited for; one dragged, the table\'s others lit at once, till something else is done'(p) {
    await p.ev(`(() => { const e = planx.editor, b = planx.board; e.cam = { x: 0, y: 0, z: 1 }; e.camChanged();
      b.add(e.newItem('table', 200, 200, { id: 't', w: 360, h: 120, cols: [120, 120, 120], rows: [40, 40, 40], cells: Array(9).fill('') })); e.setSelection(['t']); })()`);
    const cursor = () => p.ev('planx.editor.canvas.style.cursor');
    const lit = () => p.ev('!!planx.editor.hotLine');
    // Columns meet at x 320 and 440.
    await p.mouse('mouseMoved', 320, 240);
    await sleep(150);
    expect(await cursor(), 'its cursor a moment after').toBe('col-resize');
    expect(await lit(), 'not lit yet').toBe(false);
    await sleep(600);
    expect(await lit(), 'lit after waiting').toBe(true);
    await p.mouse('mouseMoved', 400, 240);
    await sleep(100);
    await p.mouse('mouseMoved', 440, 240);
    await sleep(150);
    expect(await lit(), 'the next one not at once: none dragged yet').toBe(false);
    await sleep(600);
    // Dragged: the others at once from now.
    await p.drag([440, 240], [460, 240]);
    await sleep(100);
    await p.mouse('mouseMoved', 400, 240);
    await sleep(100);
    await p.mouse('mouseMoved', 320, 240);
    await sleep(100);
    expect(await lit(), 'one dragged: the next at once').toBe(true);
    // Something else done, in the table too (a cell clicked): waited for again.
    await p.click([260, 300]);
    await sleep(100);
    await p.mouse('mouseMoved', 320, 240);
    await sleep(150);
    expect(await lit(), 'something else done: waited for again').toBe(false);
  },

  async 'a table line picked, any other of that table taken at once, with its cursor (not a cell)'(p) {
    await p.ev(`(() => { const e = planx.editor, b = planx.board; e.cam = { x: 0, y: 0, z: 1 }; e.camChanged();
      b.add(e.newItem('table', 200, 200, { id: 't', w: 360, h: 120, cols: [120, 120, 120], rows: [40, 40, 40], cells: Array(9).fill('') })); e.setSelection(['t']); })()`);
    await sleep(200);
    await p.mouse('mouseMoved', 320, 260); await sleep(700);
    await p.click([320, 260]); await sleep(200);
    expect(await p.ev('JSON.stringify(planx.editor.pickedLines.map((l) => [l.axis, l.index]))'), 'first picked').toBe('[["col",0]]');
    // Straight onto the next column line and pressed, no waiting.
    await p.mouse('mouseMoved', 400, 290); await sleep(40);
    await p.mouse('mouseMoved', 440, 290); await sleep(40);
    expect(await p.ev('planx.editor.canvas.style.cursor'), 'its cursor').toBe('col-resize');
    await p.click([440, 290]); await sleep(200);
    expect(await p.ev('JSON.stringify([planx.editor.pickedLines.map((l) => [l.axis, l.index]), planx.editor.cells?.length ?? 0])'), 'that line, no cell').toBe('[[["col",1]],0]');
    // A row line too.
    await p.mouse('mouseMoved', 500, 280); await sleep(40);
    await p.mouse('mouseMoved', 500, 240); await sleep(40);
    await p.click([500, 240]); await sleep(200);
    expect(await p.ev('JSON.stringify(planx.editor.pickedLines.map((l) => [l.axis, l.index]))'), 'the row line').toBe('[["row",0]]');
  },

  async 'a shape being drawn moves along with the pointer while Space is held, and goes on growing once it\'s let go'(p) {
    await p.ev(`(() => { const e = planx.editor; e.cam = { x: 0, y: 0, z: 1 }; e.camChanged(); e.setTool('rect'); })()`);
    const space = (type) => p.cdp('Input.dispatchKeyEvent', { type, key: ' ', code: 'Space', windowsVirtualKeyCode: 32 });
    const to = async (x, y) => { await p.mouse('mouseMoved', x, y); await sleep(30); };
    await to(300, 300);
    await p.mouse('mousePressed', 300, 300);
    for (const [x, y] of [[350, 340], [400, 380]]) await to(x, y);
    await space('keyDown');
    for (const [x, y] of [[450, 430], [500, 480]]) await to(x, y);
    await space('keyUp');
    await to(520, 500);
    await p.mouse('mouseReleased', 520, 500);
    await sleep(200);
    expect(await p.ev(`(() => { const r = planx.board.list().find((i) => i.type === 'rect'); return [r.x, r.y, r.w, r.h].join(); })()`), 'moved by 100, 100, then 20 bigger').toBe('400,400,120,100');
  },
};
