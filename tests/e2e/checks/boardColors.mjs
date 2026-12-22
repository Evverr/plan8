import { expect, sleep, until } from '../lib.mjs';

async function toggleTheme(p) {
  await p.ev("import('/src/labs/theme.ts').then(m => m.toggleTheme())");
  await sleep(200);
}

async function openBoardPreview(p) {
  const menuRow = label => p.ev(`(() => {
      const r = [...document.querySelectorAll('.board-menu .menu-row')].find(el => el.textContent.trim() === '${label}')?.getBoundingClientRect();
      return r && [r.x + r.width/2, r.y + r.height/2];
    })()`);

  await p.click(await p.at('.menu-wrap > button'));
  await p.mouse('mouseMoved', ...await menuRow('Интерфейс'));
  await sleep(300);
  await p.click(await menuRow('Настройка тёмной темы'));
  await until(() => p.ev("!!document.querySelector('#bp-objects')"), 'preview sliders');
  await sleep(200);
}

export const checks = {
  async 'mind side strips follow left branch alignment in both themes'(p) {
    await p.waitForPanels();
    await p.ev(`(() => {
      const {editor:e,board:b}=planx;
      e.cam={x:0,y:0,z:1}; e.camChanged();
      const add=(id,x,y,extra)=>b.add(e.newItem('mind',x,y,{id,w:120,h:56,sc:'blue',fo:1,mrd:false,mns:false,...extra}));
      add('root',540,320,{text:'Центр'});
      add('left',320,320,{parent:'root',text:'Слева'});
      add('leaf',120,320,{parent:'left',text:'Ветка'});
      add('right',760,320,{parent:'root',text:'Справа'});
      add('top',500,160,{parent:'root',up:true,text:'Сверху'});
      e.setSelection([]);
    })()`);
    // Compare both edges to the card interior, away from corners and branch lines.
    const edges=()=>p.ev(`(() => {
      const c=planx.editor.canvas,d=c.width/c.clientWidth,ctx=c.getContext('2d');
      return ['root','left','leaf','right','top'].map(id=>{
        const i=planx.board.get(id);
        const pixel=x=>ctx.getImageData((i.x+x)*d,(i.y+16)*d,1,1).data.slice(0,3).join();
        return [1,i.w-2].map((x,n)=>pixel(x)!==pixel(n?i.w-8:8)?(n?'R':'L'):'').join('')||'-';
      }).join();
    })()`);
    for(const dark of [false,true]){
      await p.ev("import('/src/labs/theme.ts').then(m=>m.setDarkTheme("+dark+"))");
      for(const side of ['right','left']){
        await p.ev("planx.board.update('root',{mindLeftAlign:'"+side+"'})");
        await sleep(260);
        expect(await edges(),'mind strips '+side+' dark='+dark).toBe(side==='right'? '-,R,R,L,L':'-,L,L,L,L');
      }
    }
  },

  async 'theme changes only from the theme control on the canvas and home'(p) {
    await p.waitForPanels();
    const mod = await p.ev("import('/src/device.ts').then(m => m.device.apple ? 4 : 2)");
    const theme = () => p.ev('document.documentElement.dataset.theme');
    await p.ev("import('/src/labs/theme.ts').then(m => m.setDarkTheme(false))");
    await p.key('Я', 'KeyZ', 90, mod | 1 | 8);
    expect(await theme(), 'no theme shortcut on canvas').toBe('light');
    await toggleTheme(p);
    expect(await theme(), 'theme control still works').toBe('dark');
    expect(await p.ev("localStorage.getItem('planx-theme')"), 'preference saved').toBe('dark');
    await p.ev("import('/src/route.ts').then(m => m.navigate('/'))");
    await until(() => p.ev("!!document.querySelector('.shelf-page')"), 'home');
    await p.key('Z', 'KeyZ', 90, mod | 1 | 8);
    expect(await theme(), 'no theme shortcut on home').toBe('dark');
  },

  async 'local dark preview compares themes without changing the board'(p) {
    await p.waitForPanels();
    await p.ev(`(async () => {
      (await import('/src/labs/theme.ts')).setDarkTheme(true);
      const { editor: e, board: b } = planx;
      e.cam = { x:0, y:0, z:1 }; e.camChanged();
      b.add(e.newItem('rect', 230, 240, { w:140, h:140, color:'#ff0000', sc:'none', text:'' }));
      e.setSelection([]);
      Object.defineProperty(navigator, 'clipboard', { configurable:true, value:{ writeText:async t => window.previewCopy = t } });
    })()`);
    await sleep(300);
    const original = await p.ev('JSON.stringify(planx.board.list())');
    const pixel = () => p.ev(`(() => {
      const c = planx.editor.canvas, d = c.width / c.clientWidth;
      return c.getContext('2d').getImageData(300*d, 310*d, 1, 1).data[0];
    })()`);
    expect(await pixel(), 'initial dark fill').toBeNear(212);
    await openBoardPreview(p);
    const [x,y] = await p.at('.bp-head'), before = await p.rect('.board-preview');
    await p.drag([x,y],[x-130,y+60]);
    expect((await p.rect('.board-preview')).l, 'move by header').toBeNear(before.l-130);
    await p.click(await p.at('#bp-objects'));
    expect(await pixel(), 'slider redraw').toBeNear(128, 3);
    const artwork = () => p.ev(`(async () => {
      const { dimArtwork } = await import('/src/canvas/dimArtwork.ts');
      const source = window.artSample ??= document.createElement('canvas');
      const ctx = source.getContext('2d');
      ctx.fillStyle = 'white';
      ctx.fillRect(0, 0, 1, 1);
      return dimArtwork(source).getContext('2d').getImageData(0, 0, 1, 1).data[0];
    })()`);
    expect(await artwork(), 'original artwork').toBeNear(227);
    await p.ev(`(async () => {
      const { dimArtwork } = await import('/src/canvas/dimArtwork.ts');
      planx.editor.underlays.add(() => {
        window.artPixel = dimArtwork(window.artSample).getContext('2d').getImageData(0, 0, 1, 1).data[0];
      });
    })()`);
    await p.click(await p.at('#bp-art'));
    expect(await p.ev('window.artPixel'), 'cached artwork updates on the live canvas').toBeNear(128, 2);
    expect(await artwork(), 'other draws retain the original palette').toBeNear(227);
    await p.click(await p.at('label[for="bp-art"] + button'));
    expect(await p.ev('window.artPixel'), 'reset a single field').toBeNear(227);
    await p.click(await p.at('.bp-copy'));
    expect(await p.ev('window.previewCopy'), 'only the changed slider').toBe('Тёмная тема Plan\nЦветные объекты · Яркость заливки — 83% → 50%');
    await p.escape();
    expect(await pixel(), 'original colours on close').toBeNear(212);
    await openBoardPreview(p);
    expect(await pixel(), 'saved draft on reopen').toBeNear(128, 3);
    await p.click(await p.at('.bp-groups details:nth-child(3) summary'));
    await p.click(await p.at('#bp-bg span'));
    const enter = async (selector, text) => {
      await p.click(await p.at(selector));
      await p.ev('document.activeElement.select()');
      await p.cdp('Input.insertText', { text });
      await p.key('Enter', 'Enter', 13);
    };
    await enter('.cp-code input', '#ff0000');
    await enter('.cp-hsb input[aria-label="Оттенок"]', '240');
    expect(await p.ev("document.querySelector('#bp-bg').textContent"), 'HSB changes the background').toBe('#0000FF');
    await p.escape();
    expect(await p.rect('.color-picker'), 'Escape closes the colour picker').toBe(null);
    expect(!!await p.rect('.board-preview'), 'preview still open').toBe(true);
    const scroll = await p.ev("document.querySelector('.bp-groups').scrollTop = 120");
    await toggleTheme(p);
    expect(await pixel(), 'ordinary light colour').toBe(255);
    expect(await p.ev("document.querySelector('.bp-groups').scrollTop"), 'scroll position in light mode').toBe(scroll);
    expect(await p.ev("document.querySelector('#bp-bg').textContent"), 'keeps the dark colour draft').toBe('#0000FF');
    await toggleTheme(p);
    expect(await pixel(), 'dark preview resumes').toBeNear(128, 3);
    expect(await p.ev("document.querySelector('#bp-bg').closest('details').open"), 'section stays open').toBe(true);
    await p.click(await p.at('.bp-actions button'));
    expect(await pixel(), 'reset colours').toBeNear(212);
    await p.ev("import('/src/i18n/english.ts').then(m => m.setLocale('en'))");
    await sleep(200);
    expect(await p.ev("document.querySelector('label[for=bp-objects]').textContent"), 'English controls').toBe('Fill brightness');
    await p.ev("import('/src/labs/theme.ts').then(m => m.setDarkTheme(false))");
    await sleep(300);
    expect(!!await p.rect('.board-preview'), 'panel stays open in light mode').toBe(true);
    await p.escape();
    await until(() => p.ev("!document.querySelector('.board-preview')"), 'can close manually in light mode');
    expect(await pixel(), 'ordinary light colour').toBe(255);
    expect(await p.ev('JSON.stringify(planx.board.list())'), 'unchanged board').toBe(original);
  },

  async 'local dark preview palettes follow sliders, override and reset individual fills'(p) {
    await p.waitForPanels();
    await p.ev(`(async () => {
      (await import('/src/labs/theme.ts')).setDarkTheme(true);
      const { editor: e, board: b } = planx;
      e.cam = { x:0, y:0, z:1 }; e.camChanged();
      ['rect', 'frame', 'sticky'].forEach((type,i) =>
        b.add(e.newItem(type, 130 + i*180, 200, { w:140, h:140, color:'blue', sc:'none', text:'' })));
      e.setSelection([]);
      Object.defineProperty(navigator, 'clipboard', { configurable:true, value:{ writeText:async t => window.previewCopy = t } });
    })()`);
    await sleep(300);
    const original = await p.ev('JSON.stringify(planx.board.list())');
    const pixel = i => p.ev(`(() => {
      const c = planx.editor.canvas, d = c.width / c.clientWidth;
      return Array.from(c.getContext('2d').getImageData((190 + ${i}*180)*d, 230*d, 1, 1).data).slice(0,3).join(',');
    })()`);
    const click = async selector => {
      await p.ev(`document.querySelector('${selector}').scrollIntoView({block:'center'})`);
      await sleep(140);
      await p.click(await p.at(selector));
      await sleep(120);
    };
    const edit = async (id, text) => {
      await click('#bp-fill-' + id);
      await p.click(await p.at('.cp-code input'));
      await p.ev('document.activeElement.select()');
      await p.cdp('Input.insertText', { text });
      await sleep(120);
      await p.escape();
    };
    await openBoardPreview(p);
    await click('.bp-groups details:has(.bp-palettes) summary');
    expect(await p.ev("document.querySelectorAll('.bp-chip').length"), 'fills including cards').toBe(60);
    await edit('shape-C6E4FE', '#ff0000');
    await edit('frame-blue', '#00ff00');
    await edit('sticky-C6E4FE', '#0000ff');
    await click('#bp-objects');
    expect(await pixel(0), 'shape is fixed').toBe('255,0,0');
    expect(await pixel(1), 'frame is independent').toBe('0,255,0');
    expect(await pixel(2), 'sticky is independent').toBe('0,0,255');
    await p.click(await p.at('.bp-copy'));
    expect(await p.ev("window.previewCopy.includes('Фреймы · #C6E4FE → #00FF00')"), 'copy palette').toBe(true);
    await p.escape();
    expect(await pixel(1), 'approved blue frame after close').toBe('24,29,35');
    expect(await pixel(0), 'closing restores normal fill').toBe('164,189,211');
    await openBoardPreview(p);
    expect(await pixel(0), 'override restored from draft').toBe('255,0,0');
    await click('.bp-groups details:has(.bp-palettes) summary');
    await click('#bp-fill-shape-C6E4FE + .bp-auto');
    expect(await pixel(0), 'reset to current brightness').toBe('99,114,127');
    expect(await pixel(2), 'sticky remains fixed').toBe('0,0,255');
    expect(await p.ev('JSON.stringify(planx.board.list())'), 'no board edits').toBe(original);
  },

  async 'local dark preview separates lines, mind nodes and lists'(p) {
    await p.waitForPanels();
    await p.ev(`(async () => {
      (await import('/src/labs/theme.ts')).setDarkTheme(true);
      const e = planx.editor, b = planx.board;
      e.cam = {x:0, y:0, z:1}; e.camChanged();
      const draft = {
        'fill-link-55ACFB':'#ff0000', 'fill-branch-55ACFB':'#00ff00', 'fill-mindFill-C6E4FE':'#2222FF',
        'fill-todo-C6E4FE':'#123456', 'fill-stripe-55ACFB':'#abcdef',
      };
      localStorage.setItem('planx-local-dark-preview-v1', JSON.stringify(draft));
      const add = (type,id,x,y,props={}) => b.add(e.newItem(type,x,y,{id,w:130,h:100,color:'blue',text:'',...props}));
      add('rect','a',130,140); add('rect','b',480,140);
      b.addLink({id:'link',from:'a',to:'b',color:'blue',lw:6});
      add('mind','root',130,300,{hideMindColors:false,sc:'blue',fo:1});
      add('mind','node',480,300,{parent:'root',fc:'blue',sc:'blue',fo:1});
      add('rect','list',130,440,{todo:[],sc:'blue',sw:10,so:1,w:400,h:160,fo:1});
      e.setSelection([]);
    })()`);
    await sleep(320);
    const original = await p.ev('JSON.stringify(planx.board.list())');
    await openBoardPreview(p);
    const pixel = (x,y) => p.ev(`(() => {
      const c=planx.editor.canvas, d=c.width/c.clientWidth;
      return Array.from(c.getContext('2d').getImageData(${x}*d,${y}*d,1,1).data).slice(0,3).join(',');
    })()`);
    expect(await pixel(360,190), 'connector').toBe('255,0,0');
    expect(await pixel(450,320), 'mind branch').toBe('0,255,0');
    expect(await pixel(533,320), 'mind fill').toBe('34,34,255');
    expect(await pixel(135,530), 'list stripe').toBe('171,205,239');
    expect(await pixel(300,530), 'list background').toBe('18,52,86');
    await p.ev("document.querySelectorAll('.bp-palettes').forEach(g => g.closest('details').open = true)");
    await until(() => p.ev("!!document.querySelector('#bp-fill-frameTitle-C6E4FE')"), 'frame title palette');
    expect(await p.ev("document.querySelector('#bp-fill-branch-55ACFB span').style.backgroundColor"), 'branch chip').toBe('rgb(0, 255, 0)');
    expect(await p.ev("[...document.querySelectorAll('.bp-chip span')].every(el => el.style.backgroundColor !== '')"), 'all calculated samples').toBe(true);
    await p.click(await p.at('.bp-tabs button:last-child'));
    expect(await pixel(360,190), 'switching tabs keeps canvas preview').toBe('255,0,0');
    await p.click(await p.at('.bp-tabs button:first-child'));
    expect(await p.ev("!!document.querySelector('#bp-fill-stripe-55ACFB')"), 'open palettes restored after switching tabs').toBe(true);
    await p.escape();
    expect(await pixel(533,320), 'approved blue mind fill after close').toBe('55,79,98');
    expect(await pixel(300,530), 'blue list keeps its own calculated fill').toBe('26,30,35');
    expect(await p.ev('JSON.stringify(planx.board.list())'), 'no saved colour edits').toBe(original);
  },

  async 'local dark preview compares themes on home and shares board changes'(p) {
    await p.waitForPanels();
    await p.ev(`(async () => {
      (await import('/src/labs/theme.ts')).setDarkTheme(true);
      localStorage.setItem('planx-local-dark-preview-v1', JSON.stringify({art: 75}));
      Object.defineProperty(navigator, 'clipboard', { configurable:true, value:{ writeText:async t => window.previewCopy = t } });
      (await import('/src/route.ts')).navigate('/');
    })()`);
    await until(() => p.ev("!!document.querySelector('.shelf-page')"), 'home');
    await sleep(400);
    const open = async () => {
      await p.click(await p.at('.home-menu-button'));
      await p.ev("[...document.querySelectorAll('.home-menu .menu-row')].find(el => el.textContent.trim() === 'Настройка тёмной темы').click()");
      await until(() => p.ev("!!document.querySelector('#bp-home-shelf')"), 'home palette');
      await sleep(250);
    };
    const bg = () => p.ev("getComputedStyle(document.querySelector('.shelf-page')).backgroundColor");
    const original = await bg();
    await open();
    expect(await p.ev("document.querySelectorAll('.bp-field').length"), 'settings on home').toBe(25);
    await p.click(await p.at('#bp-home-shelf'));
    await p.click(await p.at('.cp-code input'));
    await p.ev('document.activeElement.select()');
    await p.cdp('Input.insertText', { text: '#ff0000' });
    await sleep(150);
    expect(await bg(), 'live home colour').toBe('rgb(255, 0, 0)');
    await p.click(await p.at('.cp-hsb input[aria-label="Яркость"]'));
    await p.ev('document.activeElement.select()');
    await p.cdp('Input.insertText', { text: '80' });
    await sleep(150);
    expect(await bg(), 'live HSB').toBe('rgb(204, 0, 0)');
    await p.escape();
    await p.click(await p.at('.bp-copy'));
    expect(await p.ev('window.previewCopy'), 'one list for both views').toBe('Тёмная тема Plan\nЭмодзи и рисунки · Яркость иллюстраций — 89% → 75%\nМои доски · Фон главной — #16171C → #CC0000');
    await p.escape();
    expect(await bg(), 'restored on close').toBe(original);
    const [x, y] = await p.at('.home-tagline');
    for (const type of ['mousePressed', 'mouseReleased']) {
      await p.cdp('Input.dispatchMouseEvent', { type, x, y, button: 'right', clickCount: 1 });
    }
    await until(() => p.ev("!!document.querySelector('#bp-home-shelf')"), 'open by right-click on tagline');
    await sleep(250);
    expect(await p.ev("document.querySelector('.home-logo-dark').dispatchEvent(new MouseEvent('contextmenu', {bubbles:true,cancelable:true}))"), 'logo keeps native menu').toBe(true);
    const before = await p.rect('.board-preview'), [rx, ry] = await p.at('.bp-resize');
    await p.drag([rx, ry], [rx-340, ry-80]);
    const after = await p.rect('.board-preview');
    expect(after.w, 'resized width').toBeNear(before.w+340, 2);
    expect(after.h, 'resized height').toBeNear(before.h-80, 2);
    await p.click(await p.at('.bp-tabs button:first-child'));
    expect(await p.ev("document.querySelector('#bp-art').value"), 'same canvas draft').toBe('75');
    expect(await bg(), 'home preview remains live').toBe('rgb(204, 0, 0)');
    await toggleTheme(p);
    expect(await bg(), 'ordinary light home background').toBe('rgb(245, 246, 247)');
    expect((await p.rect('.board-preview')).w, 'keeps resized panel').toBe(after.w);
    expect(await p.ev("document.querySelector('#bp-art').value"), 'keeps active tab').toBe('75');
    await toggleTheme(p);
    await p.click(await p.at('.bp-tabs button:last-child'));
    expect(await bg(), 'draft restored').toBe('rgb(204, 0, 0)');
    await p.click(await p.at('.bp-actions button'));
    expect(await bg(), 'reset on home').toBe(original);
    expect(await p.ev("localStorage.getItem('planx-local-dark-preview-v1')"), 'reset both views').toBe('{}');
    await p.ev("import('/src/labs/theme.ts').then(m => m.setDarkTheme(false))");
    await sleep(300);
    expect(!!await p.rect('.board-preview'), 'panel stays open on light home').toBe(true);
    await p.click(await p.at('.bp-head button'));
    expect(await p.rect('.board-preview'), 'close button works in light mode').toBe(null);
  },

  async 'dark panel colours follow the panel theme without dimming a light canvas'(p) {
    await p.waitForPanels();
    for (const [dark, panels] of [[false, false], [true, false], [false, true]]) {
      const { glass, shadow, pixel } = await p.ev(`(async () => {
        (await import('/src/labs/theme.ts')).setDarkTheme(${dark});
        (await import('/src/labs/darkPanels.ts')).setDarkPanels(${panels});
        (await import('/src/labs/glass.ts')).setGlass(true);
        const tool = document.querySelector('.tools:not(.labs-rail)');
        const style = getComputedStyle(tool);
        const img = document.createElement('canvas');
        img.width = img.height = 1;
        const ctx = img.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0,0,1,1);
        const art = (await import('/src/canvas/dimArtwork.ts')).dimArtwork(img);
        return {
          glass:style.getPropertyValue('--glass-density').trim(), shadow:style.boxShadow,
          pixel:art.getContext('2d').getImageData(0,0,1,1).data[0],
        };
      })()`);
      const label = dark ? 'dark' : panels ? 'mixed' : 'light';
      expect(glass, label + ' glass density').toBe(dark || panels ? '77%' : '89%');
      expect(shadow.includes(dark || panels ? '0.16)' : '0.18)'), label + ' shadow').toBe(true);
      expect(pixel, '89% brightness of artwork for dark canvas').toBeNear(227, 1);
    }
  },

  async 'link colours follow the canvas theme in text, documents and the editor'(p) {
    await p.waitForPanels();
    await p.ev(`(() => {
      const { editor: e, board: b } = planx;
      e.cam = { x:0, y:0, z:1 }; e.camChanged();
      const url = 'https://example.org/', links = [{ s:0, e:4, url }];
      b.add(e.newItem('text', 200, 210, {id:'whole', text:'Whole', url, tc:'blue'}));
      b.add(e.newItem('text', 200, 285, {id:'part', text:'Part of text', links}));
      b.add(e.newItem('page', 500, 150, {id:'doc', w:480, h:430, text:'Page link', links}));
      e.setSelection([]);
    })()`);
    for (const [dark, panels] of [[false,false], [true,false], [false,true]]) {
      await p.ev(`(async () => {
        (await import('/src/labs/theme.ts')).setDarkTheme(${dark});
        (await import('/src/labs/darkPanels.ts')).setDarkPanels(${panels});
      })()`);
      await sleep(300);
      const inks = await p.ev(`(() => {
        const e = planx.editor, ctx = e.canvas.getContext('2d'), fill = ctx.fillText, result = {};
        ctx.fillText = function (text, ...args) {
          if (['Whole','Part','Page'].includes(text)) result[text] = this.fillStyle;
          return fill.call(this, text, ...args);
        };
        try { e.render(); } finally { ctx.fillText = fill; }
        return result;
      })()`);
      for (const key of ['Whole','Part','Page']) expect(inks[key], key).toBe(dark ? '#59b1ff' : '#007ceb');
      await p.ev("planx.editor.startEditing('doc', null, 'end')");
      await sleep(220);
      expect(await p.ev("getComputedStyle(document.querySelector('.rich-edit [data-link]')).color"), 'document editor')
        .toBe(dark ? 'rgb(89, 177, 255)' : 'rgb(0, 124, 235)');
      await p.ev('planx.editor.stopEditing(); planx.editor.setSelection([])');
      await sleep(200);
    }
  },

  async 'board colours: stickers, shapes and cards share one tone independently of the panels'(p) {
    await p.waitForPanels();
    await p.ev(`(() => {
      const { editor: e, board: b } = planx;
      e.cam = { x:0, y:0, z:1 }; e.camChanged();
      const add = (type, x, y, props) => b.add(e.newItem(type, x, y, { w:140, h:140, color:'blue', sc:'none', text:'', ...props }));
      add('frame', 145, 165, { w:910, h:455, text:'План', sc:'blue' });
      add('sticky', 185, 215, { color:'#fff2b0', text:'Идея' });
      add('sticky', 375, 215, { pad:true, w:188, h:212, color:'#fff2b0' });
      add('rect', 610, 215, { sc:'blue', sw:8, so:1, text:'Макет' });
      add('ellipse', 810, 215, {});
      add('polygon', 185, 425, { shape:'rhombus' });
      e.addCard({x:780,y:485});
      e.setSelection([]);
    })()`);
    await sleep(350);
    const original = await p.ev('JSON.stringify(planx.board.list())');
    for (const [dark, panels] of [[false,false], [true,false], [false,true]]) {
      const tones = await p.ev(`(async () => {
        (await import('/src/labs/theme.ts')).setDarkTheme(${dark});
        (await import('/src/labs/darkPanels.ts')).setDarkPanels(${panels});
        return (await import('/src/model/boardColors.ts')).boardTones(${dark});
      })()`);
      await sleep(300);
      const rgb = await p.ev(`(() => {
        const e = planx.editor, canvas = e.canvas, ctx = canvas.getContext('2d');
        e.render();
        const d = canvas.width / canvas.clientWidth;
        const at = (x,y) => Array.from(ctx.getImageData(Math.floor(d*x), Math.floor(d*y), 1, 1).data).slice(0,3).join();
        return {
          note:at(201,231), pad:at(415,279), rect:at(680,285), ellipse:at(880,285),
          polygon:at(255,495), card:at(780,550), edge:at(610,265), frame:at(165,200),
        };
      })()`);
      const label = dark ? 'dark' : panels ? 'dark panels' : 'light';
      const scaled = (channels, factor) => channels.map(c => Math.round(c * factor)).join();
      for (const name of ['note','pad']) expect(rgb[name], label+' '+name).toBe(scaled([255,242,176], tones.objects));
      for (const name of ['rect','ellipse','polygon','card']) expect(rgb[name], label+' '+name).toBe(scaled([198,228,254], tones.objects));
      expect(rgb.edge, label+' outline').toBe(scaled([85,172,251], tones.accents));
      expect(rgb.frame, label+' frame').toBe(dark ? '24,29,35' : '248,252,255');
      expect(await p.ev('JSON.stringify(planx.board.list())') === original, 'theme switch preserves saved colours').toBe(true);
    }
  },
};
