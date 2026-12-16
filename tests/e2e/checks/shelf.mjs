// The shelf page ("Мои доски"): boards from elsewhere ("Доски извне", src/labs).
import { expect, sleep, until } from '../lib.mjs';

export const checks = {
  async 'board previews fit wide and tall content with eight pixels of space on the limiting sides'(p) {
    await p.waitForPanels();
    const margins = await p.ev(`(async () => {
      const { previewOf } = await import('/src/shelf/preview.ts');
      const b = planx.board, e = planx.editor;
      b.add(e.newItem('rect', -520, 340, { id:'box', color:'blue', w:1200, h:600 }));
      const result = [];
      for (const [w,h] of [[1200,600], [90,180]]) {
        b.update('box', {w,h});
        const img = new Image();
        img.src = previewOf(b);
        await img.decode();
        const c = document.createElement('canvas'), ctx = c.getContext('2d');
        c.width = 134; c.height = 103;
        const scale = Math.min(c.width / img.width, c.height / img.height);
        const W = img.width * scale, H = img.height * scale;
        ctx.drawImage(img, (c.width - W)/2, (c.height - H)/2, W, H);
        const pixels = ctx.getImageData(0, 0, c.width, c.height).data;
        const row = Array.from({length:c.width}, (_, x) => pixels[(51*c.width+x)*4+3] > 120);
        const col = Array.from({length:c.height}, (_, y) => pixels[(y*c.width+67)*4+3] > 120);
        result.push([row.indexOf(true), row.reverse().indexOf(true), col.indexOf(true), col.reverse().indexOf(true)]);
      }
      return result;
    })()`);
    expect(margins[0].slice(0, 2).join(), 'wide board left and right margins').toBe('8,8');
    expect(margins[1].slice(2).join(), 'tall board top and bottom margins').toBe('8,8');
  },

  async 'home replaces a cached square preview without reopening the board'(p) {
    await p.waitForPanels();
    const id = await p.ev(`(() => {
      planx.board.add(planx.editor.newItem('rect', 10, 20, {w:600, h:300}));
      return new URLSearchParams(location.search).get('board');
    })()`);
    await p.click(await p.at('.topbar .logo'));
    const tile = `[data-shelf-item="board:${id}"] .page-thumbnail img`;
    await until(() => p.rect(tile), 'saved preview');
    await p.ev(`import('/src/shelf/boards.ts').then(s => {
      s.writeThumb('${id}', null);
      const c = document.createElement('canvas');
      c.width = c.height = 360;
      localStorage.setItem('planx-thumb-light:${id}', c.toDataURL());
      window.beforeReload = true;
    })`);
    await p.cdp('Page.reload');
    await until(() => p.ev(`!window.beforeReload && document.querySelector('${tile}')?.naturalWidth === 360`), 'old preview remains visible during loading');
    await until(() => p.ev(`(() => {
      const img = document.querySelector('${tile}');
      return img?.naturalWidth > 0 && img.naturalWidth * 103 === img.naturalHeight * 134 &&
        !localStorage.getItem('planx-thumb-light:${id}');
    })()`), 'rectangular preview replaces the old square');
  },

  async 'shelf previews follow the canvas theme and reuse both versions'(p) {
    await p.waitForPanels();
    const theme = dark => p.ev(`import('/src/labs/theme.ts').then(m => m.setDarkTheme(${dark}))`);
    await theme(false);
    const id = await p.ev(`(() => {
      planx.board.add(planx.editor.newItem('text', 200, 200, { text: 'Plan', fs: 64, w: 180, h: 90 }));
      return new URLSearchParams(location.search).get('board');
    })()`);
    await p.click(await p.at('.topbar .logo'));
    const tile = `[data-shelf-item="board:${id}"] .page-thumbnail img`;
    const pictures = () => p.ev(`[document.querySelector('${tile}'), ...document.querySelectorAll('.fd-sheet img')]
      .map(img => img?.complete && img.naturalWidth ? img.src : '')`);
    await until(async () => (await pictures()).filter(Boolean).length === 4, 'board and three templates');
    const light = await pictures();
    await p.ev("import('/src/labs/darkPanels.ts').then(m => m.setDarkPanels(true))");
    expect((await pictures()).join() === light.join(), 'dark panels leave the canvas light').toBe(true);
    await p.ev("import('/src/labs/darkPanels.ts').then(m => m.setDarkPanels(false))");
    await theme(true);
    await until(async () => {
      const dark = await pictures();
      return dark[0] && dark[0] !== light[0] && dark.slice(1).join() === light.slice(1).join();
    }, 'dark board and unchanged folder sheets', 5000);
    expect(await p.ev("getComputedStyle(document.querySelector('.fd-sheet')).backgroundColor"),
      'folder paper stays white').toBe('rgb(255, 255, 255)');
    const dark = await pictures();
    await p.ev(`window.previewOpens = 0;
      const openBoardDb = indexedDB.open.bind(indexedDB);
      indexedDB.open = (...args) => { window.previewOpens++; return openBoardDb(...args); };`);
    await theme(false);
    await until(async () => (await pictures()).join() === light.join(), 'saved light previews', 1000);
    await theme(true);
    await until(async () => (await pictures()).join() === dark.join(), 'saved dark previews', 1000);
    await sleep(250);
    expect(await p.ev('window.previewOpens'), 'cached toggles never open a board').toBe(0);
    await p.click(await p.at(tile));
    await until(() => p.rect('.topbar'), 'open the board in dark mode');
    await p.waitForPanels();
    await p.ev("planx.board.add(planx.editor.newItem('sticky', 460, 200, { text: 'New' }))");
    await p.click(await p.at('.topbar .logo'));
    await until(() => p.rect(tile), 'return after editing');
    // A board edited in dark mode may only have a dark picture when placed in a folder.
    await p.ev(`import('/src/shelf/boards.ts').then(s => s.updateEntry('${id}', {folder: s.readFolders()[0].id}))`);
    await until(() => p.ev(`import('/src/shelf/boards.ts').then(s => {
      const folder = document.querySelector('[data-shelf-item="folder:' + s.readFolders()[0].id + '"] .fd-sheet img');
      return folder?.src && folder.src === s.readThumb('${id}', false) && folder.src !== document.querySelector('${tile}').src;
    })`), 'white folder sheet for a dark-mode edit', 5000);
    await theme(false);
    await until(async () => {
      const [edited] = await pictures();
      return edited && edited !== light[0] && edited !== dark[0] &&
        await p.ev(`import('/src/shelf/boards.ts').then(s => s.readThumb('${id}', false) === document.querySelector('${tile}').src)`);
    }, 'new light preview includes dark-mode edits', 5000);
  },

  async 'home reuses saved previews without opening those boards and restores missing previews'(p) {
    await p.waitForPanels();
    const id = await p.ev(`(() => {
      planx.board.add(planx.editor.newItem('sticky', 200, 200, { text: 'Preview' }));
      return new URLSearchParams(location.search).get('board');
    })()`);
    await p.click(await p.at('.topbar .logo'));
    await until(() => p.rect('.shelf-all-boards .card-new'), 'home');
    const cached = 'cached' + id;
    await p.ev(`import('/src/shelf/boards.ts').then(s => {
      s.writeThumb('${cached}', document.createElement('canvas').toDataURL());
      s.writeThumb('${id}', null);
      s.writeShelf([s.newEntry('${cached}', {items: 5000}), s.newEntry('${id}', {items: 1})]);
      window.beforeReload = true;
    })`);
    await p.cdp('Page.reload');
    await until(() => p.ev(`!window.beforeReload && !!document.querySelector('[data-shelf-item="board:${cached}"] img')`), 'saved preview');
    await until(() => p.ev(`!!document.querySelector('[data-shelf-item="board:${id}"] img')`), 'missing preview restored');
    expect(await p.ev(`indexedDB.databases().then(dbs => dbs.some(db => db.name === 'planx-${cached}'))`),
      'drawing a saved tile must not open an empty database for it').toBe(false);
    await p.click(await p.at(`[data-shelf-item="board:${id}"]`));
    await until(() => p.rect('.topbar'), 'board opens from its tile');
  },

  async 'full reset is confirmed only from About and can be cancelled safely'(p) {
    await p.click(await p.at('.topbar .logo'));
    await until(() => p.rect('.home-menu-button'), 'home');
    await p.click(await p.at('.home-menu-button'));
    await p.click(await p.row('О программе'));
    const trigger = '.about-page .about-reset', dialog = '.shelf-dialog[aria-label="Полный сброс"]';
    await until(() => p.rect(trigger), 'reset on About');
    await p.ev("localStorage.setItem('planx-reset-test', 'keep')");
    for (const cancel of ['button', 'escape', 'outside']) {
      await p.click(await p.at(trigger));
      await until(() => p.rect(dialog), 'reset confirmation');
      expect(await p.ev("document.activeElement.textContent"), 'safe initial focus').toBe('Отмена');
      expect(await p.ev("document.querySelector('.shelf-dialog p').textContent.includes('Восстановить данные')"), 'warning').toBe(true);
      if (cancel === 'escape') await p.escape();
      else if (cancel === 'outside') await p.click([10, 10]);
      else await p.click(await p.at(dialog + ' .btn:not(.danger)'));
      await until(async () => !await p.rect(dialog), 'cancelled');
      expect(await p.ev("localStorage.getItem('planx-reset-test')"), 'kept data').toBe('keep');
      expect(await p.ev("sessionStorage.getItem('planx-full-reset-pending')"), 'not scheduled').toBe(null);
    }
    await p.click(await p.at(trigger));
    await p.click(await p.at(dialog + ' .btn.danger'));
    await until(() => p.rect('.shelf-all-boards .card-new'), 'fresh shelf after explicit reset');
    expect(await p.ev("localStorage.getItem('planx-reset-test')"), 'cleared test data').toBe(null);
  },

  async 'Shift marquee toggles folders and boards on the home page'(p) {
    await p.click(await p.at('.topbar .logo'));
    await until(() => p.rect('.shelf-all-boards .card-new'), 'shelf ready');
    await p.ev(`(async () => {
      const s=await import('/src/shelf/boards.ts');
      s.writeFolders([]);
      s.addFolder('f0',{title:'Folder'});
      s.writeShelf([s.newEntry('d0',{title:'Board',opened:10})]);
    })()`);
    const folder='[data-shelf-item="folder:f0"]', board='[data-shelf-item="board:d0"]';
    await until(() => p.rect(board),'test board');
    await sleep(450);
    const selected=()=>p.ev(`[...new Set([...document.querySelectorAll('.selected > [data-shelf-item]')].map(el=>el.dataset.shelfItem))].sort().join()`);
    const drag=async (q,modifiers=8)=>{
      const r=await p.rect(q);
      await p.drag([4,r.t+10],[r.l+40,r.t+45],{modifiers,steps:6});
    };
    await drag(folder,0);
    expect(await selected(),'initial folder').toBe('folder:f0');
    await drag(board);
    expect(await selected(),'board added').toBe('board:d0,folder:f0');
    await drag(folder);
    expect(await selected(),'folder removed').toBe('board:d0');
    await drag(board);
    expect(await selected(),'nothing left').toBe('');
  },

  async 'folder sheets show one centred preview, two on the sides or the three last edited boards'(p) {
    await p.click(await p.at('.topbar .logo'));
    await until(() => p.rect('.shelf-all-boards .card-new'), 'shelf ready');
    await p.ev(`(async () => {
      const s = await import('/src/shelf/boards.ts');
      s.writeFolders([]);
      const boards = [];
      for (let n = 0; n <= 4; n++) {
        const folder = 'f' + n;
        s.addFolder(folder, { title: folder });
        for (let i = 1; i <= n; i++) {
          const id = folder + 'b' + i;
          s.writeThumb(id, 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg"/>#' + i);
          boards.push(s.newEntry(id, { folder, items: 1, edited: i, opened: 10 - i }));
        }
      }
      s.writeShelf(boards);
    })()`);
    const sheets = () => p.ev(`[...document.querySelectorAll('.book-cover[data-shelf-item]')].map(folder =>
      [...folder.querySelectorAll('.fd-sheet')].map(sheet => sheet.querySelector('img')?.src.split('#')[1] || '-').join('')
    ).join(',')`);
    expect(await sheets(), 'three slots per folder, newest first').toBe('---,-1-,2-1,321,432');
    await p.ev("import('/src/shelf/boards.ts').then(s => s.updateEntry('f4b1', { edited: 5 }))");
    expect(await sheets(), 'editing an older board updates the preview').toBe('---,-1-,2-1,321,143');
    const folder = '[data-shelf-item="folder:f0"]';
    const total = folder + ' .fd-total';
    expect(await p.rect(total), 'empty folder has no count').toBe(null);
    await p.ev(`import('/src/shelf/boards.ts').then(s => {
      s.updateFolder('f4', { parent: 'f1' });
      s.updateFolder('f1', { parent: 'f0' });
    })`);
    expect(await sheets(), 'empty root uses descendants across levels, newest first').toBe('143,2-1,321');
    expect(await p.ev(`document.querySelector('${total}').textContent`), 'one direct subfolder').toBe('1');
    await p.ev("import('/src/shelf/boards.ts').then(s => s.updateEntry('f1b1', {folder:'f0'}))");
    expect(await sheets(), 'a direct board takes priority over newer nested boards').toBe('-1-,2-1,321');
    expect(await p.ev(`document.querySelector('${total}').textContent`), 'one board and one subfolder').toBe('2');
    const opacity = () => p.ev(`getComputedStyle(document.querySelector('${total}')).opacity`);
    await p.mouse('mouseMoved', ...await p.at(folder));
    await sleep(250);
    expect(await opacity(), 'hovering the folder alone keeps the count hidden').toBe('0');
    const front = await p.rect(folder + ' .fd-front');
    await p.mouse('mouseMoved', front.l + 5, front.t + 2);
    await sleep(250);
    expect(await opacity(), 'the first 4px above the count area stay inactive').toBe('0');
    await p.mouse('mouseMoved', front.l + 5, front.t + 6);
    await until(async () => await opacity() === '0.5', 'count visible across the top left corner');
    await p.mouse('mouseMoved', front.l + 35, front.t + 40);
    await sleep(250);
    expect(await opacity(), 'inner edge of the corner still shows the count').toBe('0.5');
    await p.mouse('mouseMoved', ...await p.at(folder));
    await until(async () => await opacity() === '0', 'count hidden after leaving its area within the folder');
  },

  async 'the initial loading screen shows the correct logo, slogan and progress before the app loads'(p) {
    for (const [lang, theme, title, ink] of [
      ['en', 'dark', 'SPACE FOR IDEAS', 'rgb(255, 255, 255)'],
      ['ru', 'light', 'ПРОСТРАНСТВО ДЛЯ ИДЕЙ', 'rgb(51, 51, 51)'],
    ]) {
      await p.ev(`localStorage.setItem('planx-locale','${lang}');localStorage.setItem('planx-theme','${theme}');window.__oldDocument=true`);
      // Hold the app entry point so only the initial HTML is available.
      await p.cdp('Fetch.enable', { patterns: [{ urlPattern: '*/src/main.tsx*' }] });
      try {
        await p.cdp('Page.reload', { ignoreCache: true });
        await until(() => p.ev("!window.__oldDocument && !!document.querySelector('dialog.boot[open] i')"), 'initial HTML');
        const first = await p.ev(`(() => {
          const boot = document.querySelector('dialog.boot'), svg = boot.querySelector('svg'), bar = boot.querySelector('i');
          const lines = [...boot.querySelectorAll('span')].filter(el => el.offsetHeight && getComputedStyle(el).visibility === 'visible');
          return {
            waiting: !document.querySelector('#root').childElementCount && !boot.getAnimations().length,
            logo: svg?.getBoundingClientRect().width === 144 && svg.getBBox().width > 0,
            ink: svg && getComputedStyle(svg.querySelector('path[fill="currentColor"]')).fill,
            slogan: lines.map(el => el.textContent).join(),
            opacity: lines[0] && getComputedStyle(lines[0]).opacity,
            progress: !!bar.offsetHeight && getComputedStyle(bar, '::after').animationName === 'boot',
          };
        })()`);
        expect(first.waiting, 'app still loading').toBe(true);
        expect(first.logo && first.progress, 'logo and progress together').toBe(true);
        expect(first.ink, 'wordmark for the saved theme').toBe(ink);
        expect(first.slogan, 'one slogan in the saved language').toBe(title);
        expect(first.opacity, 'no delayed reveal').toBe('0.3');
      } finally { await p.cdp('Fetch.disable'); }
      await until(() => p.ev("!!document.querySelector('.topbar') && !document.querySelector('dialog.boot').open"), 'app ready');
    }
  },

  async 'the initial loading screen fades in two stages over 800 ms'(p) {
    await p.ev('window.__oldDocument = true');
    await p.cdp('Page.reload');
    await until(() => p.ev("!window.__oldDocument && !!document.querySelector('dialog.boot')?.getAnimations().length"), 'initial fade');
    const state = await p.ev(`(() => {
      const boot = document.querySelector('dialog.boot');
      const bar = boot.querySelector('i');
      const fade = boot.getAnimations()[0];
      const progress = bar.getAnimations().find(a => a.effect.target === bar && a.effect.getTiming().iterations === 1);
      const sample = time => {
        for (const a of [fade, progress]) { a.pause(); a.currentTime = time; }
        return [getComputedStyle(bar).opacity, getComputedStyle(boot).opacity];
      };
      return [fade.effect.getTiming().duration, getComputedStyle(boot).pointerEvents, ...sample(150), ...sample(300), ...sample(550)];
    })()`);
    expect(state.join(), 'progress fades first, then the screen').toBe('800,none,0.5,1,0,1,0,0.5');
    await p.ev("document.querySelector('dialog.boot').getAnimations()[0].play()");
    await until(() => p.ev("!document.querySelector('dialog.boot').open"), 'initial screen closed');
  },

  async 'touch drags boards and folders on the shelf without opening them or blocking scroll'(p) {
    await p.click(await p.at('.topbar .logo'));
    await until(() => p.rect('.shelf-all-boards .card-new'), 'shelf ready');
    await p.cdp('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 2 });
    await p.ev(`(async () => {
      const s = await import('/src/shelf/boards.ts');
      s.writeFolders([]);
      for (const id of ['a','b','c']) s.addFolder(id, { title: id });
      s.writeShelf(Array.from({length: 12}, (_, i) => s.newEntry('d'+i, { title: 'Board '+i, opened: 100-i })));
    })()`);
    const folder = id => '[data-shelf-item="folder:' + id + '"]';
    const file = '[data-shelf-item="board:d0"]';
    const touch = (type, point) => p.cdp('Input.dispatchTouchEvent', { type, touchPoints: point ? [{ x: point[0], y: point[1] }] : [] });
    const drag = async (source, target, cancel = false) => {
      await touch('touchStart', await p.at(source));
      await sleep(350);
      expect(!!await p.rect('.shelf-drag-preview'), 'hold lifts the tile').toBe(true);
      await touch('touchMove', await p.at(target));
      await sleep(70);
      expect(!!await p.rect('.book.drop, .folder-reorder-zone.active'), 'destination highlighted').toBe(true);
      await touch(cancel ? 'touchCancel' : 'touchEnd');
      await sleep(250);
      expect(!!await p.rect('.shelf-drag-preview'), 'preview removed').toBe(false);
      expect(await p.ev('location.search'), 'no accidental navigation').toBe('');
    };
    const read = expr => p.ev("import('/src/shelf/boards.ts').then(s => " + expr + ")");
    await drag(file, folder('b'), true);
    expect(await read("s.readShelf()[0].folder ?? null"), 'cancel keeps file in place').toBe(null);
    await drag(file, folder('b'));
    expect(await read("s.readShelf()[0].folder"), 'board inside folder').toBe('b');
    await drag(folder('c'), '.book:first-of-type .folder-reorder-zone.before');
    expect(await read("s.readFolders().map(f=>f.id).join()"), 'reorder folders').toBe('c,a,b');
    await drag(folder('a'), folder('b'));
    expect(await read("s.readFolders().find(f=>f.id==='a').parent"), 'nested folder').toBe('b');
    const [x,y] = await p.at(file);
    await touch('touchStart', [x,y]);
    for (let i=1;i<=6;i++) await touch('touchMove', [x,y-20*i]);
    await touch('touchEnd');
    await sleep(350);
    expect(await p.ev("document.querySelector('.shelf-page').scrollTop > 0"), 'quick swipe scrolls').toBe(true);
    await p.ev("document.querySelector('.shelf-page').scrollTop = 0");
    await sleep(150);
    await touch('touchStart', await p.at(folder('b')));
    await touch('touchEnd');
    await until(() => p.rect('.crumbs [aria-current]'), 'tap opens folder');
    expect(!!await p.rect(folder('a')) && !!await p.rect(file), 'moved items in the folder').toBe(true);
  },

  async 'tablet input: profile starts without a photo or time zone and keeps user choices across languages'(p) {
    await p.ev("import('/src/route.ts').then(m => m.navigate('/?page=profile'))");
    await until(() => p.rect('.profile .modal-foot .btn'), 'profile');
    const profile = () => p.ev(`[document.querySelector('.profile-name').textContent,
      !!document.querySelector('.profile-avatar-button img'), document.querySelector('.profile select').value].join('|')`);
    expect(await profile(), 'empty profile').toBe('Пользователь|false|');
    await p.click(await p.at('.profile .modal-foot .btn'));
    expect(await p.ev("new Set([...document.querySelectorAll('.profile option')].map(o=>o.value).filter(Boolean)).size"), 'hourly choices').toBe(24);
    await p.ev(`(() => {
      const s = document.querySelector('.profile select');
      s.value = 'Калининград (UTC+2)';
      s.dispatchEvent(new Event('change',{bubbles:true}));
    })()`);
    await p.click(await p.at('.profile .modal-foot .primary'));
    await p.ev("import('/src/i18n/english.ts').then(m => m.setLocale('en'))");
    await until(async () => await profile() === 'User|false|Калининград (UTC+2)', 'translated default name and preserved selection');
    expect(await p.ev("document.querySelector('.profile select').selectedOptions[0].textContent"), 'translated city').toBe('Kaliningrad (UTC+2)');
  },

  async 'home help toggles softer highlights across dropdowns and board menus'(p) {
    await p.ev("import('/src/route.ts').then(m => m.navigate('/?page=help'))");
    const shortcut = '.help-page .keys-row button[aria-pressed]';
    const toggle = async () => {
      await p.ev(`document.querySelector('${shortcut}').scrollIntoView({block:'center'})`);
      await p.click(await p.at(shortcut));
    };
    await until(() => p.rect(shortcut), 'help shortcut');
    expect(await p.ev(`document.querySelector('${shortcut}').textContent`), 'menu shortcut').toBe('Эта подсказка');
    expect(!!await p.rect('.help-page [role=switch]'), 'no visible switch').toBe(false);
    const highlight = async (first) => {
      await p.mouse('mouseMoved', ...await p.at(first));
      await sleep(180);
      const result = await p.ev(`(() => {
        const row = document.querySelector('${first}'), rect = row.getBoundingClientRect();
        const menu = row.closest('.board-menu, .tile-menu, .tf-menu').getBoundingClientRect(), css = getComputedStyle(row, '::before');
        return [Math.round(rect.left - menu.left + parseFloat(css.left)), Math.round(menu.right - rect.right + parseFloat(css.right)),
          parseFloat(css.top) + parseFloat(css.bottom), parseFloat(css.borderRadius), Number(css.opacity)];
      })()`);
      return result.join(',');
    };
    const home = async (trigger) => {
      await p.click(await p.at(trigger));
      const value = await highlight('.home-menu:not(.gone) .menu-row');
      await p.escape();
      return value;
    };
    const soft = '6,6,2,6,0.5';
    expect(await home('.home-menu-button'), 'soft by default').toBe(soft);
    await toggle();
    await p.ev('window.__leavingHelp = true');
    await p.cdp('Page.reload');
    await until(() => p.ev(`!window.__leavingHelp && !!document.querySelector('${shortcut}')`), 'Help after reload');
    const standard = await home('.home-menu-button');
    expect(standard === soft, 'ordinary highlight survives reload').toBe(false);
    const language = await home('.home-language-button');
    await toggle();
    expect(await home('.home-menu-button'), 'insets, height reduction, radius, opacity').toBe(soft);
    expect(await home('.home-language-button'), 'asymmetric check menu').toBe(soft);
    await p.ev("import('/src/route.ts').then(m => m.navigate('/'))");
    await until(() => p.rect('.book .tile-more'), 'folder menu button');
    await p.ev("document.querySelector('.book .tile-more').click()");
    expect(await highlight('.tile-menu > button'), 'compact folder menu').toBe(soft);
    await p.ev("import('/src/route.ts').then(m => m.navigate('/?board=softmenu'))");
    await until(() => p.rect('.topbar'), 'open board');
    await p.reload();
    await p.waitForPanels();
    await p.submenu('Интерфейс', 'Пресеты');
    expect(await highlight('.topbar .check-menu .menu-row'), 'nested preset menu after reload').toBe(soft);
    await p.escape();
    await p.click([660, 510]);
    for (const type of ['mousePressed', 'mouseReleased']) {
      await p.cdp('Input.dispatchMouseEvent', { type, x: 660, y: 510, button: 'right', buttons: type === 'mousePressed' ? 2 : 0, clickCount: 1 });
    }
    await until(() => p.rect('.context-menu .menu-row'), 'board context menu');
    expect(await highlight('.context-menu .menu-row'), 'plain context menu').toBe(soft);
    await p.escape();
    await p.ev("planx.editor.dropItem('text', { x: 420, y: 400 })");
    const font = '.tfmt button[aria-label^="Шрифт"]';
    await until(() => p.rect(font), 'font picker');
    await p.click(await p.at(font));
    expect(await highlight('.tf-menu > .tf-item:not(.on)'), 'compact font list').toBe(soft);
    await p.escape();
    await p.ev("import('/src/route.ts').then(m => m.navigate('/?page=help'))");
    await until(() => p.rect(shortcut), 'back to Help');
    await p.ev("import('/src/i18n/english.ts').then(m => m.setLocale('en'))");
    expect(await p.ev(`document.querySelector('${shortcut}').textContent`), 'English shortcut').toBe('This help');
    await toggle();
    expect(await home('.home-menu-button'), 'ordinary highlight restored').toBe(standard);
    expect(await home('.home-language-button'), 'ordinary check menu restored').toBe(language);
  },

  async 'AI connection help opens in both languages and preserves the form'(p) {
    // The test server disables AI. Supply an empty provider list without connecting to a service.
    await p.ev(`(() => {
      const original = window.fetch;
      window.fetch = (url, options) => url === '/__plan_ai/settings'
        ? Promise.resolve(Response.json({active:null, providers:[]}))
        : original(url, options);
    })()`);
    await p.ev("import('/src/route.ts').then(m => m.navigate('/?page=ai'))");
    await until(() => p.rect('.ai-help-button'), 'AI settings');
    await sleep(300);
    await p.click(await p.at('.ai-help-button'));
    expect(await p.ev("document.querySelector('dialog.ai-help[open] h2')?.innerText"), 'Russian help').toBe('Как подключить помощника');
    await p.escape();
    expect(await p.ev("!!document.querySelector('.ai-help[open]')"), 'Escape closes help').toBe(false);
    await p.ev("import('/src/i18n/english.ts').then(m => m.setLocale('en'))");
    await p.click(await p.at('.ai-add-row .btn'));
    await p.click(await p.at('input[name=model]'));
    await p.cdp('Input.insertText', { text: 'my-model' });
    await p.click(await p.at('.ai-help-button'));
    expect(await p.ev("document.querySelector('dialog.ai-help[open] h2')?.innerText"), 'English help').toBe('How to connect an assistant');
    await p.click(await p.at('.ai-help .modal-head .ib'));
    expect(await p.ev("document.querySelector('input[name=model]')?.value"), 'form kept').toBe('my-model');
    await p.ev("import('/src/i18n/english.ts').then(m => m.setLocale('ru'))");
  },

  async 'home language menu marks the selected language separately from the hamburger'(p) {
    await p.click(await p.at('.topbar .logo'));
    await until(async () => !!await p.rect('.home-language-button'));
    const open = async () => {
      await p.click(await p.at('.home-language-button'));
      await until(async () => !!await p.rect('.home-menu:not(.gone) [role=menuitemradio]'));
    };
    const checked = () => p.ev("document.querySelector('.home-menu:not(.gone) [aria-checked=true] span')?.lang");
    const first = '.home-menu:not(.gone) .menu-item:first-child button';
    const firstLabel = () => p.ev(`document.querySelector('${first} span')?.textContent`);
    await p.click(await p.at('.home-menu-button'));
    expect(await firstLabel(), 'first item').toBe('Домой');
    expect(await p.ev(`getComputedStyle(document.querySelector('${first} .pi.menu-icon')).maskImage.includes('/home.svg')`), 'house icon').toBe(true);
    expect(await p.ev("document.querySelector('.home-menu:not(.gone)').innerText.includes('Язык')"), 'language removed from main menu').toBe(false);
    await open();
    expect(await checked(), 'Russian selected').toBe('ru');
    await p.click(await p.at('.home-menu:not(.gone) [lang=en]'));
    await until(async () => await p.ev("document.documentElement.lang === 'en'"));
    await p.ev("import('/src/route.ts').then(m => m.navigate('/?page=about'))");
    await p.click(await p.at('.home-menu-button'));
    expect(await firstLabel(), 'English home item').toBe('Home');
    await p.click(await p.at(first));
    await until(() => p.rect('.shelf-all-boards .card-new'), 'back on the home shelf');
    expect(await p.ev("location.pathname === '/' && !location.search"), 'same destination as the logo').toBe(true);
    await open();
    expect(await checked(), 'English selected').toBe('en');
    await p.click(await p.at('.home-menu:not(.gone) [lang=ru]'));
    await until(async () => await p.ev("document.documentElement.lang === 'ru'"));
  },

  async 'touch opens home help even when focus leaves a menu button before click'(p) {
    await p.click(await p.at('.topbar .logo'));
    await sleep(500);
    await p.cdp('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 2 });
    const tap = async (selector) => {
      const [x, y] = await p.at(selector);
      await p.cdp('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      await p.cdp('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await sleep(200);
    };
    try {
      await tap('.home-menu-button');
      expect(await p.ev("document.activeElement.matches('.home-menu [role=menuitem]')"), 'touch leaves menu items unfocused').toBe(false);
      await p.ev(`(() => {
        const item = [...document.querySelectorAll('.home-menu button')].find(b => b.textContent === 'Помощь');
        item.dataset.testTap = 'help';
        item.focus();
        item.addEventListener('pointerdown', () => item.blur(), { once: true });
      })()`);
      await tap('[data-test-tap="help"]');
      expect(!!await p.rect('.help-page .keys-grid kbd'), 'keyboard reference on the help page').toBe(true);
      const last = '.help-page section:last-child .keys-row:last-child kbd';
      await p.ev(`document.querySelector('${last}').scrollIntoView({block:'center'})`);
      await tap(last);
      expect(!!await p.rect('dialog.boot[open] span'), 'last shortcut shows the loading screen').toBe(true);
      expect(!!await p.rect('.shelf-all-boards .card-new'), 'home is already behind the preview').toBe(true);
      await tap('dialog.boot[open] span');
      const fading = () => p.ev("document.querySelector('dialog.boot[open]')?.getAnimations()[0]?.effect.getTiming().duration");
      expect(await fading(), 'tap starts the same fade as startup').toBe(800);
      await until(async () => !await p.rect('dialog.boot[open]'), 'preview fades away');
      expect(await p.ev("location.search === '' && !!document.querySelector('.shelf-all-boards .card-new')"), 'tap reveals home').toBe(true);
      await p.ev('history.back()');
      await until(() => p.rect(last), 'back to Help');
      const label = '.help-page section:last-child .keys-row:last-child button';
      await p.ev(`document.querySelector('${label}').scrollIntoView({block:'center'})`);
      await p.click(await p.at(label));
      expect(await p.ev("getComputedStyle(document.querySelector('dialog.boot i')).opacity"), 'progress restored on reopen').toBe('1');
      await p.escape();
      expect(await fading(), 'Escape fades a reopened preview').toBe(800);
      await until(async () => !await p.rect('dialog.boot[open]'), 'Escape closes the preview');
      expect(!!await p.rect('.shelf-all-boards .card-new'), 'Escape reveals home').toBe(true);
    } finally {
      await p.cdp('Emulation.setTouchEmulationEnabled', { enabled: false });
    }
  },

  async 'only the home shelf stops at five folders'(p) {
    await p.click(await p.at('.topbar .logo'));
    await sleep(600);
    const count = () => p.ev("document.querySelectorAll('.shelf a.book-cover').length");
    const create = async () => {
      await p.ev("document.querySelector('.folder-placeholder button').click()");
      await p.ev("document.querySelector('.folder-dialog button[type=submit]').click()");
    };
    for (let i = await count(); i < 5; i++) await create();
    expect(await count(), 'five home folders').toBe(5);
    expect(!!await p.rect('.folder-placeholder'), 'home is full').toBe(false);
    await p.ev("[...document.querySelectorAll('.shelf a.book-cover')].pop().click()");
    await sleep(200);
    const before = await count();
    for (let i = 0; i < 6; i++) await create();
    expect(await count(), 'six more subfolders').toBe(before + 6);
    expect(!!await p.rect('.folder-placeholder'), 'can still create').toBe(true);
  },

  async 'single board list: recent first, with the new board at the right of row one'(p) {
    await p.cdp('Page.navigate', { url: 'http://localhost:5199/' });
    await until(() => p.rect('.shelf-all-boards .card-new'), 'shelf ready');
    await p.ev(`(async () => {
      const s = await import('/src/shelf/boards.ts');
      s.writeShelf(Array.from({length: 12}, (_, i) => s.newEntry('b' + i, {title: 'Доска ' + i, opened: i})));
    })()`);
    await until(() => p.ev("document.querySelectorAll('.cards a.card-cover').length === 12"), 'all boards visible once');
    expect(await p.ev("document.querySelector('.shelf-sort-trigger').textContent.trim()"), 'default sort').toBe('Недавнее');
    expect(await p.ev("[...document.querySelectorAll('.cards a.card-cover')].map(a=>a.dataset.shelfItem).join()"), 'opening order')
      .toBe(Array.from({length:12}, (_,i) => 'board:b' + (11-i)).join());
    for (const width of [1200, 760, 375]) {
      await p.cdp('Emulation.setDeviceMetricsOverride', { width, height: 840, deviceScaleFactor: 1, mobile: false });
      const correct = await p.ev(`(() => {
        const list = document.querySelector('.shelf-all-boards .cards');
        const columns = getComputedStyle(list).gridTemplateColumns.split(' ').length;
        const boxes = [...list.querySelectorAll('.card:not(.card-placeholder)')].map(c=>c.getBoundingClientRect());
        const plus = list.querySelector('.card-placeholder').getBoundingClientRect();
        return plus.y === boxes[0].y && plus.x > boxes[columns-2].x &&
          boxes.every((b,i) => (i < columns-1) === (b.y === plus.y)) &&
          boxes[columns-1].x === boxes[0].x;
      })()`);
      expect(correct, 'first row and wrapping at ' + width).toBe(true);
    }
  },

  async 'single board list: Safari can blur the checked sort option before click'(p) {
    await p.click(await p.at('.topbar .logo'));
    const trigger = '.shelf-sort-trigger', menu = '.shelf-sort-menu:not(.gone)';
    const byTitle = menu + ' .menu-item:nth-child(4) button';
    await until(() => p.rect(trigger), 'sort trigger');
    await p.click(await p.at(trigger));
    await until(() => p.ev("document.activeElement.matches('.shelf-sort-menu [aria-checked=true]')"), 'checked option focused');
    await p.ev(`document.querySelector('${byTitle}').addEventListener('pointerdown', () => document.activeElement.blur(), {once:true})`);
    await p.click(await p.at(byTitle));
    await until(() => p.ev("localStorage.getItem('planx-shelf-sort') === 'title'"), 'sort applied after blur');
    expect(await p.ev("document.querySelector('.shelf-sort-trigger').textContent.trim()"), 'sort title').toBe('По названию');
    await p.click(await p.at(trigger));
    await until(() => p.rect(menu), 'reopened menu');
    await p.ev("document.querySelector('.home-menu-button').focus()");
    await until(async () => !await p.rect(menu), 'keyboard focus left the menu');
  },

  async 'single board list: favorites include recent boards and update when the star is removed'(p) {
    await p.ev(`planx.board.add(planx.editor.newItem('sticky', 0, 0, { text: 'Проверка избранного' }))`);
    await p.click(await p.at('.topbar .logo'));
    await sleep(600);
    const choose = async (label) => {
      const found = await p.ev(`(() => {
        const b = [...document.querySelectorAll('.shelf-page [role^="menuitem"]')].find(x => x.textContent.trim() === ${JSON.stringify(label)});
        if (!b) return false;
        b.click();
        return true;
      })()`);
      expect(found, label).toBe(true);
      await sleep(100);
    };
    const recent = '.shelf-all-boards .card .tile-more';
    const clickStar = async (selector) => {
      await p.ev(`document.querySelector('${selector}').scrollIntoView({block:'center'})`);
      await p.mouse('mouseMoved', ...await p.at(selector));
      await sleep(220);
      await p.click(await p.at(selector));
      await sleep(100);
    };
    await until(() => p.rect(recent), 'recent board loaded');
    await p.mouse('mouseMoved', ...await p.at(recent));
    expect(!!await p.rect('.shelf-all-boards .card button.card-star'), 'no star on hover').toBe(false);
    await p.click(await p.at(recent));
    await choose('В избранное');
    await p.ev(`document.querySelector('.shelf-sort-trigger').click()`);
    await choose('Избранное');
    const star = '.shelf-all-boards button.card-star';
    expect(!!await p.rect(star), 'a recent favorite is also in the list').toBe(true);
    await clickStar(star);
    expect(!!await p.rect(star), 'removed from favorites').toBe(false);
    expect(!!await p.rect(recent), 'no second copy below the empty favorites list').toBe(false);
    await p.ev(`document.querySelector('.shelf-sort-trigger').click()`);
    await choose('По названию');
    expect(!!await p.rect(recent), 'back to all boards').toBe(true);
    expect(await p.ev("document.querySelector('.shelf-sort-trigger').textContent.trim()"), 'active sort').toBe('По названию');
  },

  async 'one page for all: the shelf from a board by its logo, a board from the shelf, back by the browser, never loaded again'(p) {
    await p.ev(`planx.board.add(planx.editor.newItem('sticky', 0, 0, { id: 's', text: 'Здесь' }))`);
    const first = await p.ev('planx.conn.boardId ?? new URLSearchParams(location.search).get("board")');
    await sleep(1300);
    await p.ev('window.stillHere = 1');
    const bar = await p.rect('.topbar'), sep = await p.rect('.topbar .logo + .sep');
    const x = (bar.l + sep.l) / 2, y = bar.t + bar.h / 2;
    for (const [cx, cy] of [[bar.l + 2, y], [sep.l - 2, y], [x, bar.t + 1], [x, bar.b - 1]]) {
      expect(await p.ev(`!!document.elementFromPoint(${cx}, ${cy})?.closest('.logo.to-shelf')`), 'logo reaches every edge').toBe(true);
    }
    await p.click([bar.l + 2, y]);
    await sleep(800);
    expect([await p.ev('location.search'), !!(await p.rect('.shelf-page')), await p.ev('window.stillHere')].join(), 'the shelf, the page the same').toBe(',true,1');
    await p.click(await p.at(`.card-cover[href*="${first}"]`));
    await sleep(800);
    expect([await p.ev('location.search'), await p.ev(`!!planx.board.get('s')`), await p.ev('window.stillHere')].join(), 'the board again').toBe(`?board=${first},true,1`);
    await p.ev('history.back()');
    await sleep(800);
    expect([await p.ev('location.search'), !!(await p.rect('.shelf-page')), await p.ev('window.stillHere')].join(), 'back to the shelf').toBe(',true,1');
  },

  async 'the new board dialog opens a board by its address, and a board file dropped from the Finder opens'(p) {
    // Kept to this browser: no sync server for the boards opened here.
    await p.cdp('Page.enable');
    const { identifier } = await p.cdp('Page.addScriptToEvaluateOnNewDocument', { source: `window.WebSocket = class { constructor() { this.readyState = 0; } send() {} close() {} };` });
    await p.cdp('Page.navigate', { url: 'http://localhost:5199/' });
    const shelfReady = () => p.ev(`(() => {
      const card = document.querySelector('.card-new');
      if (!card) return false;
      const r = card.getBoundingClientRect();
      return card.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    })()`);
    await until(shelfReady, 'the new board button is ready');
    await p.click(await p.at('.card-new'));
    await until(() => p.rect('.from-row .btn'), 'the new board dialog');
    expect(await p.ev(`[...document.querySelectorAll('.from-row .btn')].map((b) => b.textContent).join(', ')`), 'two more ways')
      .toBe('Загрузить доску из файла, Вставить адрес доски');
    await p.click(await p.ev(`(() => { const r = [...document.querySelectorAll('.from-row .btn')][1].getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`));
    await p.cdp('Input.insertText', { text: 'https://example.org/?board=shared123' });
    await p.click(await p.at('.from-address .btn.primary'));
    await until(() => p.ev("location.search === '?board=shared123' && !!document.querySelector('.topbar')"), 'shared board ready');
    expect(await p.ev('location.search'), 'the shared board opened').toBe('?board=shared123');
    // A board file brought from the Finder.
    await p.cdp('Page.navigate', { url: 'http://localhost:5199/' });
    await until(shelfReady, 'the shelf is ready for a file drop');
    await p.ev(`(async () => {
      const { encodeBoardFile } = await import('/src/collab/boardFile.ts');
      const Y = await import('/node_modules/.vite/deps/yjs.js'), { Board } = await import('/src/model/board.ts');
      const doc = new Y.Doc(), b = new Board(doc);
      b.replaceAll([{ id: 'x', type: 'sticky', x: 0, y: 0, w: 100, h: 100, z: 1, text: 'Из файла' }], [], 'Из Finder');
      const file = new File([encodeBoardFile(doc)], 'Из Finder.plnt');
      const dt = new DataTransfer(); dt.items.add(file);
      const page = document.querySelector('.shelf-page');
      page.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }));
      window.overlay = !!document.querySelector('.shelf-drop');
      page.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
    })()`);
    await until(() => p.ev("location.search.startsWith('?board=') && !!window.planx?.board?.list().length"), 'imported board ready');
    expect(await p.ev('location.search.startsWith("?board=")'), 'opened as a new board').toBe(true);
    expect(await p.ev(`planx.board.list().map((i) => i.text).join()`), 'with what was in it').toBe('Из файла');
    await p.cdp('Page.removeScriptToEvaluateOnNewDocument', { identifier });
  },
};
