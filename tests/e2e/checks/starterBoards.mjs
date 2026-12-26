import { expect, inFreshTab, openTab, until } from '../lib.mjs';

const readBoards = "JSON.parse(localStorage.getItem('planx-boards'))";

async function startHome(p, lang) {
  await p.waitForPanels();
  await p.ev(`localStorage.setItem('planx-boards','[]');
    localStorage.setItem('planx-folders','[]');
    localStorage.removeItem('planx-templates');
    localStorage.removeItem('planx-default-folders-v1');
    localStorage.setItem('planx-locale','${lang}')`);
  await p.cdp('Page.navigate', { url: 'http://localhost:5199/' });
  await until(() => p.ev(`localStorage.getItem('planx-templates')==='12-${lang}'`), 'installed starter boards', 5000);
  await until(() => p.rect('.shelf-all-boards .book-name'), 'new shelf');
}

async function switchTo(p, language) {
  await p.click(await p.at('.home-language-button'));
  await until(() => p.rect('.home-menu:not(.gone) [role=menuitemradio]'), 'language menu');
  await p.click(await p.at('.home-menu:not(.gone) [lang=' + language + ']'));
  await until(() => p.ev(`localStorage.getItem('planx-templates') === '12-${language}'`), 'translated set', 4000);
}

async function clickWelcomeLink(p, label) {
  const { x, y } = await p.ev(`(() => {
    const i = planx.editor.shown().find(i=>i.text==='${label}' && i.links?.length);
    return planx.editor.toScreen({ x:i.x+Math.min(i.w/2,32), y:i.y+i.h/2 });
  })()`);
  await p.click([x, y]);
}

export const checks = {
  'embedded Hello opens all four headings from the last word on the first line': inFreshTab(async p => {
    await startHome(p, 'ru');
    const id = await p.ev(`${readBoards}[0].id`);
    const here = 'http://localhost:5199/tests/e2e/portal.html';
    await p.ev(`window.embed = document.createElement('iframe');
      embed.style.cssText = 'position:fixed;inset:0;border:0;width:100%;height:100%;z-index:20000';
      embed.src = '${here}?board=${id}'; document.body.append(embed)`);
    await until(() => p.ev("embed.contentWindow.planx?.board.list().length===38 && !!embed.contentDocument.querySelector('.topbar')"), 'embedded welcome');
    // A relative target would open against the portal base instead of this copy of Plan.
    await p.ev(`embed.contentDocument.head.append(Object.assign(document.createElement('base'), {href:'/portal/'}));
      embed.contentWindow.open = url => { window.opened = new URL(url, embed.contentDocument.baseURI).href; return null; };
      embed.contentDocument.fonts.ready.then(() => true)`);
    for (const [label, query] of [['Панели', '?welcome=panels'], ['Базовые действия', '?welcome=basics'],
      ['Объекты', '?welcome=objects'], ['Пожелания', '?wishlist']]) {
      const pt = await p.ev(`(async () => {
        window.opened = null;
        const win = embed.contentWindow, ed = win.planx.editor;
        const i = ed.shown().find(it => it.from === 'welcome15' && it.text === '${label}');
        const { textContentSize } = await win.loadText();
        return ed.toScreen({ x: i.x + textContentSize(i).w - 3, y: i.y + i.h / 2 });
      })()`);
      await p.click([pt.x, pt.y]);
      expect(await p.ev('window.opened'), label).toBe(here + query);
    }
    const lesson = await openTab(here + '?welcome=panels');
    try {
      await until(() => lesson.ev("window.planx?.board.title === 'Панели' && planx.board.list().length === 104"), 'nonempty local lesson');
    } finally { await lesson.close(); }
  }),

  'public Hello opens a personal set before visiting home and reuses it on a second visit': inFreshTab(async p => {
    await p.ev("localStorage.setItem('planx-locale','ru'); localStorage.setItem('planx-boards','[]')");
    const visit = async () => {
      await p.cdp('Page.navigate', { url: 'http://localhost:5199/?welcome' });
      await until(() => p.ev("window.planx?.board.title === 'Привет!' && planx.board.list().length === 38"), 'personal welcome');
      return p.ev('planx.conn.boardId');
    };
    const id = await visit();
    const entries = await p.ev(readBoards);
    expect(entries.length, 'one complete set').toBe(10);
    expect(entries.find(b => b.starter.key === 'welcome').id, 'personal welcome').toBe(id);
    for (const [label, key] of [['Панели', 'panels'], ['Базовые действия', 'basics'], ['Объекты', 'objects']]) {
      const entry = entries.find(b => b.starter.key === key);
      const link = await p.ev(`planx.editor.shown().find(i => i.text === '${label}' && i.links?.length).links[0].url`);
      expect(link, label).toBe('?board=' + entry.id);
      const lesson = await openTab('http://localhost:5199/' + link);
      try {
        await until(() => lesson.ev(`window.planx?.board.title === '${label}' && planx.board.list().length === ${entry.items}`), label);
      } finally { await lesson.close(); }
    }
    await p.cdp('Page.navigate', { url: 'about:blank' });
    await until(() => p.ev("location.href === 'about:blank'"), 'left welcome');
    expect(await visit(), 'kept the same local welcome').toBe(id);
    expect(await p.ev(readBoards + '.length'), 'no duplicate set').toBe(10);
  }),

  'Ticket opens from Templates and follows the interface language without rewriting edits': inFreshTab(async p => {
    await startHome(p, 'en');
    const entry = await p.ev(readBoards + ".find(b=>b.starter.key==='ticket')");
    expect(entry.title, 'English title').toBe('Ticket');
    const folder = await p.ev("JSON.parse(localStorage.getItem('planx-folders')).find(f=>f.defaultTitle==='Шаблоны')");
    expect(entry.folder, 'Templates').toBe(folder.id);
    await p.click(await p.at('[data-shelf-item="folder:' + entry.folder + '"]'));
    const tile = '[data-shelf-item="board:' + entry.id + '"]';
    await until(() => p.rect(tile), 'ticket on shelf');
    await p.ev(`document.querySelector('${tile}').scrollIntoView({block:'center'})`);
    await until(() => p.rect(tile + ' .page-thumbnail img'), 'ticket preview', 7000);
    await p.click(await p.at(tile));
    await until(() => p.ev("window.planx?.board?.title === 'Ticket' && planx.board.linkList().length === 23"), 'open Ticket', 7000);
    await p.waitForPanels();
    expect(await p.ev("planx.board.get('ticket22').text"), 'English column').toBe('Box office');
    const caption = () => p.ev(`import('/src/canvas/text.ts').then(m => {
      const i = planx.board.get('ticket87');
      return { center: i.x + i.w / 2, fits: m.itemTextHeight(i) <= i.h };
    })`);
    const before = await caption();
    expect(before.fits, 'Ticket and receipt fits on one line').toBe(true);
    await p.ev("planx.board.update('ticket76',{text:'Row A'})");
    await p.ev("import('/src/i18n/english.ts').then(m=>m.setLocale('ru'))");
    await until(() => p.ev("planx.board.title==='Тикет' && planx.board.get('ticket22').text==='Касса'"), 'Russian title and header');
    expect(await p.ev("planx.board.get('ticket76').text"), 'custom label preserved').toBe('Row A');
    expect(await p.ev("planx.board.get('ticket86').text"), 'Russian label').toBe('Создать уникальный QR-код');
    expect((await caption()).center, 'caption stays centred on its arrow').toBeNear(before.center, 0.01);

    // Select All includes the locked backdrop of this template.
    await p.key('a', 'KeyA', 65, 4);
    const grip = await p.ev("import('/src/labs/multi.ts').then(m => m.groupHandle(planx.editor))");
    expect(!!grip, 'the whole Ticket can be resized over its locked frame').toBe(true);
    const fixed = () => p.ev(`JSON.stringify(planx.board.list()
      .filter(i => i.lock || ['header','number','tab'].includes(i.sequence?.role))
      .map(i => [i.id, i.w, i.h, i.fs, i.lock && i.x, i.lock && i.y]))`);
    const area = () => p.ev("planx.board.list().find(i => i.sequence?.role === 'area')");
    const sizes = await fixed(), initial = await area();
    const x = grip.x + grip.w / 2, y = grip.y + grip.h / 2;
    await p.drag([x, y], [x - 40, y]);
    const narrower = await area();
    expect(narrower.w < initial.w, 'horizontal drag narrows Ticket').toBe(true);
    expect(narrower.h, 'vertical spacing stays put').toBe(initial.h);
    expect(await fixed(), 'frame, actors, headers, numbers and tabs keep their sizes').toBe(sizes);
    await p.key('z', 'KeyZ', 90, 4);
    await p.ev("import('/src/labs/labs.ts').then(m => m.setLab('multi', true))");
    await p.drag([x, y], [x + 25, y], { modifiers: 8 });
    const larger = await area();
    expect(larger.w > initial.w, 'Shift drag grows Ticket').toBe(true);
    expect(larger.h / initial.h, 'Shift preserves spacing proportions').toBeNear(larger.w / initial.w, 0.001);
    expect(await fixed(), 'fixed elements survive proportional resizing too').toBe(sizes);
  }),

  'Museum diagram opens from Templates and moves as one after unlocking the white frame': inFreshTab(async p => {
    await startHome(p, 'en');
    const folder = await p.ev("JSON.parse(localStorage.getItem('planx-folders')).find(f=>f.defaultTitle==='Шаблоны')");
    const entry = await p.ev(readBoards + ".find(b=>b.starter.key==='diagram')");
    expect(entry.title, 'localized title').toBe('Diagram');
    await p.click(await p.at('[data-shelf-item="folder:' + folder.id + '"]'));
    const tile = '[data-shelf-item="board:' + entry.id + '"]';
    await until(() => p.rect(tile + ' .page-thumbnail img'), 'diagram preview', 7000);
    await p.ev(`document.querySelector('${tile}').scrollIntoView({block:'center'})`);
    await p.click(await p.at(tile));
    await until(() => p.ev("window.planx?.board?.title === 'Diagram' && planx.board.linkList().length === 50"), 'diagram', 6000);
    await p.waitForPanels();
    const frame = await p.ev("planx.board.list().find(i=>i.type==='frame' && i.text==='Diagram')");
    expect(frame.lock, 'only the white backdrop is locked').toBe(true);
    expect(await p.ev("planx.board.list().filter(i=>i.lock).length"), 'editable contents').toBe(1);
    await p.ev("import('/src/i18n/english.ts').then(m=>m.setLocale('ru'))");
    await until(() => p.ev("planx.board.title==='Схема' && planx.board.get('diagram29').text==='Выдать билеты'"), 'Russian diagram');
    await p.ev(`planx.board.update('${frame.id}', { lock:undefined })`);
    const pos = () => p.ev(`planx.board.list().map(i=>[i.id,i.x,i.y])`);
    const before = new Map((await pos()).map(([id,x,y])=>[id,{x,y}]));
    const {x,y} = await p.ev(`planx.editor.toScreen({x:${frame.x+350},y:${frame.y+80}})`);
    await p.drag([x,y], [x+45,y+30]);
    const moved = await p.ev(`planx.board.get('${frame.id}')`);
    const dx = moved.x - frame.x, dy = moved.y - frame.y;
    expect(dx > 10 && dy > 10, 'outer frame moved').toBe(true);
    for (const [id,x,y] of await pos()) {
      const start = before.get(id);
      expect(Math.hypot(x-start.x-dx,y-start.y-dy) < 1, id + ' moved with the frame').toBe(true);
    }
  }),

  'Capybara stickers switch artwork without changing the Components board': inFreshTab(async p => {
    await startHome(p, 'en');
    const id = await p.ev(`${readBoards}.find(b => b.starter.key === 'components').id`);
    await p.click(await p.at('[data-shelf-item="board:' + id + '"]'));
    const art = () => p.ev(`import('/src/canvas/doodles.ts').then(m => m.doodlePicture(planx.board.get('components10')))`);
    await until(async () => (await art())?.endsWith('/capybara/en/approved.png'), 'English example');
    const raw = () => p.ev("JSON.stringify(planx.board.items.get('components10').toJSON())");
    const saved = await raw();
    await p.ev("window.dispatchEvent(new CustomEvent('planx:toggle-icons'))");
    await until(() => p.rect('.pick-tabs'), 'picker');
    await p.click(await p.at('.pick-tabs button:nth-child(2)'));
    const loaded = dir => p.ev(`(() => {
      const images = [...document.querySelectorAll('.doodle-grid[data-set="capybara"] img')];
      return images.length === 10 && images.every(img => new URL('.', img.src).pathname.endsWith('/capybara/${dir}') && img.naturalWidth === 256);
    })()`);
    await until(() => loaded('en/'), 'all ten English images');
    await p.ev("import('/src/i18n/english.ts').then(m=>m.setLocale('ru'))");
    await until(() => loaded(''), 'Russian picker');
    await until(async () => (await art())?.endsWith('/capybara/approved.png'), 'Russian example');
    expect(await raw(), 'saved sticker unchanged').toBe(saved);
  }),

  'Welcome card translations never resize shared instances': inFreshTab(async p => {
    await startHome(p, 'en');
    const id = await p.ev(`${readBoards}[0].id`);
    await p.click(await p.at('[data-shelf-item="board:' + id + '"]'));
    await until(() => p.ev("window.planx?.board.get('welcome1~welcome15')?.text === 'The basics'"), 'English card');
    const result = await p.ev(`(async () => {
      const { starterView } = await import('/src/labs/starterBoards.ts');
      const { board, editor } = planx;
      await document.fonts.ready;
      editor.syncNow();
      const ids = new Set(board.items.keys()), version = board.getDataVersion();
      const cards = [], captions = [];
      for (const locale of ['ru', 'en', 'ru', 'en']) {
        board.setPresentation(starterView(ids, locale));
        editor.syncNow();
        cards.push(board.get('welcome1~welcome15').text);
        captions.push(board.get('quovw8v99n0g').text);
      }
      return { cards, captions, writes: board.getDataVersion() - version };
    })()`);
    expect(result.cards.join('|'), 'language of the same card').toBe('Базовые действия|The basics|Базовые действия|The basics');
    expect(result.captions.join('|'), 'portrait caption').toBe('Поехали!|Let’s go!|Поехали!|Let’s go!');
    expect(result.writes, 'shared document changes when switching languages').toBe(0);
  }),

  'Welcome action creates numbered blank boards in Projects on every visit': inFreshTab(async p => {
    await startHome(p, 'ru');
    const welcome = await p.ev(`${readBoards}[0].id`);
    const projects = await p.ev("JSON.parse(localStorage.getItem('planx-folders')).find(f => f.title === 'Проекты').id");
    await p.ev(`document.addEventListener('animationstart', function watch(e) {
      if (e.animationName !== 'welcome-action-in') return;
      document.removeEventListener('animationstart', watch);
      const host = e.target, gap = host.querySelector('.glass-action-gap');
      window.welcomeGapAtStart = gap.style.width;
      host.addEventListener('animationend', event => {
        if (event.animationName !== 'welcome-action-in') return;
        const start = performance.now();
        requestAnimationFrame(function watchPair() {
          if (planx.editor.welcomeOpacity > 0) window.pairDelay = performance.now() - start;
          else requestAnimationFrame(watchPair);
        });
      });
      new MutationObserver((_, observer) => {
        if (!parseFloat(gap.style.width)) return;
        window.welcomeOpacityAtSplit = getComputedStyle(host).opacity;
        observer.disconnect();
      }).observe(gap, { attributes: true, attributeFilter: ['style'] });
    })`);
    const start = await p.ev('performance.now()');
    await p.click(await p.at('[data-shelf-item="board:' + welcome + '"]'));
    const button = '.board-action-demo .demo-create';
    await until(() => p.rect(button), 'welcome button');
    expect(await p.ev('planx.editor.welcomeOpacity'), 'portrait and caption hidden during button fade').toBe(0);
    expect(await p.ev("planx.board.get('quovw8v99n0g').text"), 'welcome caption').toBe('Поехали!');
    expect(await p.ev('performance.now()') - start >= 2950, 'wait three seconds before showing the button').toBe(true);
    await until(() => p.ev('window.welcomeOpacityAtSplit'), 'arrow separates after the fade');
    expect(await p.ev('window.welcomeGapAtStart'), 'arrow starts inside button').toBe('0px');
    expect(await p.ev('window.welcomeOpacityAtSplit'), 'fully visible before separating').toBe('1');
    await until(() => p.ev('planx.editor.welcomeOpacity === 1'), 'portrait and caption fade in', 3500);
    expect(await p.ev('window.pairDelay >= 990'), 'one second after the button is fully visible').toBe(true);
    await p.waitForPanels();
    const setButton = on => p.ev(`import('/src/labs/labs.ts').then(m => m.setLab('welcomeButton', ${on}))`);
    await setButton(false);
    await until(async () => !await p.rect(button), 'disabled welcome button');
    await setButton(true);
    await until(() => p.rect(button), 'enabled welcome button');
    const tabs = async () => (await p.cdp('Target.getTargets')).targetInfos.filter(t => t.type === 'page');
    const count = (await tabs()).length;
    const ids = new Set();
    for (const name of ['Новая', 'Новая 2', 'Новая 3', 'New']) {
      if (name === 'Новая 2') {
        // Moving Projects must not create a second copy of the folder on the next visit.
        await p.ev(`import('/src/shelf/boards.ts').then(m => m.updateFolder('${projects}', { parent: m.readFolders()[3].id }))`);
        await p.cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
        await p.reload();
      }
      if (name === 'New') await p.ev("import('/src/i18n/english.ts').then(m => m.setLocale('en'))");
      const label = name === 'New' ? 'Create a board' : 'Создать доску';
      await until(() => p.rect(button + '[data-state="idle"][aria-label="' + label + '"]'), label);
      await until(() => p.ev("document.querySelector('.board-action-demo .glass-action-gap')?.offsetWidth > 0"), 'arrow released even with reduced motion');
      await p.ev("planx.editor.cam = {x: -70, y: 50, z: 0.8}; planx.editor.camChanged()");
      await until(async () => (await p.rect('.board-action-demo')).h === Math.round(48 * 0.84 * 0.8), 'button follows zoom');
      const [x, y] = await p.at(button);
      const card = await p.ev("planx.board.get('welcome23~welcome29')");
      expect(x, '12px right of Feedback centre after zoom').toBeNear(-70 + (card.x + card.w / 2 + 12) * 0.8, 2);
      expect(y, 'below Feedback').toBeNear(50 + (card.y + card.h + 62.5) * 0.8, 2);
      if (name === 'Новая') {
        await p.mouse('mousePressed', x, y);
        await p.mouse('mouseMoved', x + 45, y);
        if (await p.rect(button + '[data-glass-ready]')) {
          await until(async () => (await p.at(button))[0] > x + 5, 'follows pointer inside the label');
        }
        await p.mouse('mouseMoved', x - 200, y - 100);
        await p.mouse('mouseReleased', x - 200, y - 100);
        await until(async () => Math.abs((await p.at(button))[0] - x) < 1, 'spring back');
        expect(!!await p.rect(button + '[data-state="idle"]'), 'release outside cancels').toBe(true);
        expect(await p.ev(readBoards + '.length'), 'no accidental board').toBe(10);
      }
      const sweep = name === 'Новая' && await p.ev(`!!document.startViewTransition &&
        !matchMedia('(prefers-reduced-motion: reduce)').matches && !!document.querySelector('${button}[data-glass-ready]')`);
      await p.click([x, y]);
      if (name === 'Новая') {
        if (sweep) {
          await until(() => p.rect('canvas[data-glass-gather]'), 'page pulls towards the button', 2000);
          await until(() => p.rect('canvas[data-sweep-band]'), 'wave follows the pull', 3000);
          // Inspect the old page actually used by the lens. An empty shell used to
          // turn the whole picture grey, and missing SVG masks painted solid squares.
          const [board, icon] = await p.ev(`(() => {
            const picture = [...document.body.querySelectorAll(':scope > canvas[data-glass-skip]')]
              .find(c => c.style.visibility === 'hidden' && c.width >= innerWidth);
            const scale = picture.width / innerWidth;
            const pixels = (x, y, w, h) => picture.getContext('2d')
              .getImageData(x * scale, y * scale, w * scale, h * scale).data;
            const board = pixels(innerWidth / 2 - 100, 80, 200, innerHeight - 160);
            const r = document.querySelector('.tools .fb.solid-on .pi').getBoundingClientRect();
            // White glyph on blue. Anti-aliasing varies by GPU, so check their contrast.
            const red = pixels(r.x, r.y, r.width, r.height).filter((_, i) => i % 4 === 0);
            return [new Set(new Uint32Array(board.buffer)).size, Math.max(...red) - Math.min(...red)];
          })()`);
          expect(board > 50, 'wave bends the board content').toBe(true);
          expect(icon > 100, 'wave keeps the active tool icon').toBe(true);
        }
        await until(() => p.rect('dialog.boot[open]'), 'splash before navigation');
        expect(await p.ev('planx.conn.boardId'), 'wait for splash').toBe(welcome);
      }
      await until(() => p.ev(`window.planx?.board.title === '${name}'`), name + ' in this tab', 9000);
      const id = await p.ev('planx.conn.boardId');
      ids.add(id);
      const entry = await p.ev(`${readBoards}.find(b => b.id === '${id}')`);
      expect(entry?.title, 'numbered title').toBe(name);
      expect(entry.folder, 'Projects').toBe(projects);
      expect(await p.ev('planx.board.list().length'), 'blank board').toBe(0);
      expect((await tabs()).length, 'no additional tab').toBe(count);
      await p.ev('history.back()');
      await until(() => p.rect(button), 'back to welcome');
    }
    expect(ids.size, 'different boards').toBe(4);
    expect(await p.ev('planx.conn.boardId'), 'returned to welcome').toBe(welcome);
    expect(await p.ev('planx.board.list().length'), 'original items').toBe(38);
  }),

  'Welcome action in an iframe opens a new tab and leaves the embedded board in place': inFreshTab(async p => {
    await startHome(p, 'en');
    const id = await p.ev(`${readBoards}[0].id`);
    await p.ev(`window.embed = document.createElement('iframe');
      embed.style.cssText = 'position:fixed;inset:0;border:0;width:100%;height:100%;z-index:20000';
      embed.src = '/?board=${id}'; document.body.append(embed)`);
    const rect = () => p.ev("embed.contentDocument.querySelector('.demo-create')?.getBoundingClientRect().toJSON()");
    await until(async () => (await rect())?.width > 100 && !await p.ev("!!embed.contentDocument.querySelector('dialog.boot[open]')"), 'embedded Hello!');
    const tabs = async () => (await p.cdp('Target.getTargets')).targetInfos.filter(t => t.type === 'page');
    const existing = new Set((await tabs()).map(t => t.targetId));
    const created = async () => (await tabs()).filter(t => !existing.has(t.targetId));
    try {
      const r = await rect();
      await p.click([r.x + r.width / 2, r.y + r.height / 2]);
      await until(async () => (await created()).some(t => t.title === 'New · Plan'), 'new tab from embedded Hello!', 9000);
      expect((await created()).length, 'one new tab').toBe(1);
      expect(await p.ev('embed.contentWindow.planx.conn.boardId'), 'embedded welcome preserved').toBe(id);
    } finally {
      for (const tab of await created()) await p.cdp('Target.closeTarget', { targetId: tab.targetId });
    }
  }),

  'Russian welcome stays first on home and returns there from Temporary': inFreshTab(async p => {
    await startHome(p, 'ru');
    const [welcome, basics] = await p.ev(readBoards);
    const folder = await p.ev("JSON.parse(localStorage.getItem('planx-folders')).find(f=>f.title==='Временное')");
    expect(welcome.folder, 'Temporary').toBe(folder.id);
    const order = () => p.ev(`[...document.querySelectorAll('.shelf-all-boards .card-cover[data-shelf-item]')].map(a=>a.dataset.shelfItem)`);
    const first = 'board:' + welcome.id;
    await p.click(await p.at('[data-shelf-item="board:' + basics.id + '"]'));
    await until(() => p.ev("window.planx?.board?.title === 'Базовые действия'"), 'opened another board');
    await p.ev('history.back()');
    await until(() => p.rect('.shelf-all-boards .book-name'), 'recent boards');
    expect((await order())[0], 'first after opening another guide').toBe(first);
    await p.click(await p.at('.shelf-sort-trigger'));
    await p.click(await p.at('.shelf-sort-menu .menu-item:nth-child(4) button'));
    await until(() => p.ev("localStorage.getItem('planx-shelf-sort')==='title'"), 'sorted by title');
    expect((await order())[0], 'first even by title').toBe(first);
    await p.click(await p.at('[data-shelf-item="folder:' + folder.id + '"]'));
    await until(async () => (await order()).length === 1, 'inside Temporary');
    await p.click(await p.at('[data-shelf-item="' + first + '"]'));
    await until(() => p.ev("window.planx?.board?.title === 'Привет!'"), 'Russian welcome');
    await p.waitForPanels();
    await clickWelcomeLink(p, 'На главную');
    await until(async () => (await order()).length === 10, 'root shelf in the same tab');
    expect(await p.ev('location.search'), 'root, outside Temporary').toBe('');
    expect((await order())[0], 'welcome first').toBe(first);
  }),

  'English Hello opens boards and feedback in new tabs and returns home in place': inFreshTab(async p => {
    await startHome(p, 'en');
    const entries = await p.ev(readBoards);
    expect(entries.length, 'a clean browser').toBe(10);
    const id = entries.find(b => b.title === 'Hello!').id;
    const tile = '[data-shelf-item="board:' + id + '"]';
    await until(() => p.rect(tile + ' .page-thumbnail img'), 'Welcome preview');
    await p.click(await p.at(tile));
    await until(() => p.ev("window.planx?.board?.title === 'Hello!'"), 'Hello!');
    await p.waitForPanels();
    await p.ev('document.fonts.ready.then(() => true)');
    const labels = await p.ev(`planx.editor.shown().filter(i=>i.links?.length).map(i=>i.text)`);
    expect(labels.sort().join(), 'all five visible links').toBe('Back home,Feedback,Objects,The basics,Toolbars');
    expect(await p.ev("planx.editor.shown().some(i=>i.text === 'Hello! I’m')"), 'header visible on default layers').toBe(true);
    // Capture new tabs for the four cards, then click the footer in place.
    const tabs = async () => (await p.cdp('Target.getTargets')).targetInfos.filter(t => t.type === 'page').length;
    const before = await tabs();
    await p.ev("window.open = (url, target, flags) => {window.opened = [new URL(url,location.href).href,target,flags]; return null;}");
    for (const label of labels.filter(label => label !== 'Back home')) {
      await p.ev('window.opened = null');
      await clickWelcomeLink(p, label);
      const opened = await p.ev('window.opened');
      expect(opened, label).toBeTruthy();
      const [url, target, flags] = opened;
      expect(target, 'open a new tab').toBe('_blank');
      expect(flags, 'isolate the new tab').toBe('noopener');
      const entry = entries.find(b => b.title === label);
      const search = entry ? '?board=' + entry.id : '?wishlist';
      expect(new URL(url).search, label + ' destination').toBe(search);
      expect(new URL(url).origin, 'same installation').toBe('http://localhost:5199');
      const next = await openTab(url);
      try {
        if (entry) {
          await until(() => next.ev(`window.planx?.board?.title === '${label}' && planx.board.list().length === ${entry.items}`), label + ' loaded', 7000);
          if (label === 'Objects') {
            expect(await next.ev("planx.board.get('objects47').to"), 'Objects heading opacity').toBe(0.95);
          }
          expect(await next.ev("planx.board.list().every(i => i.type !== 'sticky' || i.va === undefined)"), label + ' centered notes').toBe(true);
          if (label === 'The basics' || label === 'Toolbars') {
            expect(await next.ev("planx.board.list().filter(i => i.iconArt?.paths?.length).length"), label + ' editable icons')
              .toBe(label === 'The basics' ? 9 : 33);
            expect(await next.ev("planx.board.list().some(i => i.type === 'image' && !i.doodle)"), label + ' no screenshots').toBe(false);
            if (label === 'The basics') {
              expect(await next.ev("planx.board.get('basics3')?.type"), 'outer frame').toBe('frame');
              expect(await next.ev("planx.board.get('basics3')?.text"), 'localized hidden title').toBe('Frame');
              expect(await next.ev("planx.board.get('basics0-background')?.fo"), 'translucent inner backdrop').toBe(0.09);
            }
          }
        } else {
          await until(() => next.ev("!!document.querySelector('.home-page-title')"), label, 5000);
        }
      } finally { await next.close(); }
    }
    await until(async () => await tabs() === before, 'all destination tabs closed');
    await p.ev('window.opened = null');
    await clickWelcomeLink(p, 'Back home');
    await until(() => p.rect('.shelf-all-boards .book-name'), 'home in the current tab', 5000);
    expect(await p.ev('location.search'), 'root shelf').toBe('');
    expect(await p.ev('window.opened'), 'no extra tab').toBe(null);
  }),

  'translate an open Russian guide, preserve edits and reopen it in English': inFreshTab(async p => {
    await startHome(p, 'ru');
    const entries = await p.ev(readBoards);
    const url = 'http://localhost:5199/?board=' + entries[1].id;
    const sample = (tab, text) => until(() => tab.ev(`window.planx?.board.list().some(i =>
      i.type === 'sticky' && i.text === '${text}')`), text + ' on the canvas', 6000);
    const tabs = async () => (await p.cdp('Target.getTargets')).targetInfos.filter(t => t.type === 'page').length;
    const count = await tabs();
    const guide = await openTab(url);
    try {
      await sample(guide, 'Панель основных действий');
      await guide.ev(`(() => {
        const b = planx.board;
        const own = b.list().find(i=>i.type === 'sticky' && i.text !== 'Панель основных действий');
        b.update(own.id, { text:'Моя правка' });
        window.stored = JSON.stringify(b.items.toJSON());
      })()`);
      await switchTo(p, 'en');
      await sample(guide, 'The main toolbar');
      expect(await guide.ev("planx.board.title"), 'translated title').toBe('The basics');
      expect(await guide.ev("planx.board.list().some(i=>i.text==='Моя правка')"), 'user note').toBe(true);
      await switchTo(p, 'ru');
      await sample(guide, 'Панель основных действий');
      expect(await guide.ev('JSON.stringify(planx.board.items.toJSON()) === window.stored'), 'stored content unchanged').toBe(true);
    } finally { await guide.close(); }
    await until(async () => await tabs() === count, 'Russian board closed');
    await switchTo(p, 'en');
    const reopened = await openTab(url);
    try {
      await sample(reopened, 'The main toolbar');
      expect(await reopened.ev("planx.board.list().some(i=>i.text==='Моя правка')"), 'saved user note').toBe(true);
    } finally { await reopened.close(); }
    await until(async () => await tabs() === count, 'English board closed');
  }),

  'switch languages, then add an independent set without losing earlier boards': inFreshTab(async p => {
    await p.waitForPanels();
    await p.ev("localStorage.setItem('planx-labs', JSON.stringify(['starterLanguage']))");
    await startHome(p, 'ru');
    expect(await p.ev("JSON.parse(localStorage.getItem('planx-labs')).includes('starterLanguage')"), 'previous opt-out removed').toBe(false);
    const first = await p.ev(readBoards);
    expect(first[0].title, 'in Russian').toBe('Привет!');
    await switchTo(p, 'en');
    expect(await p.ev(readBoards + '[0].title'), 'translated in place').toBe('Hello!');
    await p.ev("import('/src/route.ts').then(m=>m.navigate('/?page=settings'))");
    const add = '[data-action=add-starters]';
    await until(() => p.rect(add), 'starter settings');
    expect(await p.ev(`import('/src/labs/labs.ts').then(({ SETTINGS_LABS }) => {
      const ids = [...document.querySelectorAll('.settings-row[data-setting]')].map(row => row.dataset.setting);
      return ids.sort().join() === ['wheel-zoom', ...SETTINGS_LABS.map(lab => lab.id)].sort().join();
    })`), 'home settings include every configurable switch exactly once').toBe(true);
    expect(await p.ev("document.querySelector('[data-setting=welcomeButton] b').textContent"), 'localized welcome switch').toBe('“Create a board” button');
    expect(await p.ev("document.querySelector('[data-setting=shelfColumns] b').textContent"), 'localized home columns switch').toBe('Column view on the home page');
    expect(await p.ev("document.querySelector('[data-setting=docInk] b').textContent"), 'document drawing switch').toBe('Drawing in documents');
    expect(await p.ev("document.querySelector('[data-setting=tableCopy] b').textContent"), 'table duplication switch').toBe('Duplicate rows and columns');
    await p.ev("document.querySelector('[data-action=add-starters]').scrollIntoView({block:'center'})");
    expect(await p.rect('[data-setting=starterLanguage]'), 'automatic translation has no switch').toBe(null);
    const other = await openTab('http://localhost:5199/?page=settings');
    try {
      await until(() => other.ev("!!document.querySelector('[data-action=add-starters]')"), 'second settings tab');
      await p.cdp('Page.bringToFront');
      await switchTo(p, 'ru');
      await until(() => other.ev("document.documentElement.lang === 'ru'"), 'Russian settings in the other tab');
      await until(() => other.ev(readBoards + "[0].title === 'Привет!'"), 'automatic translation in both tabs');
    } finally { await other.close(); }
    await switchTo(p, 'en');
    await p.click(await p.at(add));
    await until(() => p.rect('.shelf-dialog .btn.primary'), 'confirm adding examples', 3500);
    expect(await p.ev("document.querySelector('.shelf-dialog .btn.primary').textContent"), 'English confirmation').toBe('Add ten boards');
    await p.click(await p.at('.shelf-dialog .btn.primary'));
    await until(() => p.rect('.shelf-all-boards .book-name'), 'back on home');
    const all = await p.ev(readBoards);
    expect(all.length, 'ten more').toBe(20);
    expect(new Set(all.map(b => b.id)).size, 'independent copies').toBe(20);
    expect(all[0].id, 'original ID').toBe(first[0].id);
    await switchTo(p, 'ru');
    const after = await p.ev(readBoards);
    expect(after[0].title, 'original language follows the interface').toBe('Привет!');
    expect(after[first.length].title, 'manual copy follows the interface').toBe('Привет!');
  }),
};
