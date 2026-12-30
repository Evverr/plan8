// The shelf page ("Мои доски"): boards from elsewhere ("Доски извне", src/labs).
import { expect, openTab, sleep, until } from '../lib.mjs';

export const checks = {
  async 'home column view creation follows the pointer and keeps its destination'(p) {
    await p.ev("import('/src/route.ts').then(m => m.navigate('/'))");
    await until(() => p.rect('.card-new'), 'home');
    await until(() => p.ev("!!localStorage.getItem('planx-templates')"), 'templates');
    await p.ev(`import('/src/shelf/boards.ts').then(s => {
      s.writeFolders([]);
      s.addFolder('a', {title:'Проекты'});
      s.addFolder('b', {title:'Архив', parent:'a'});
      s.writeShelf([s.newEntry('file', {folder:'b'})]);
    })`);
    const click = async q => p.click(await p.at(q));
    const column = i => '.sc-column:nth-child(' + i + ')';
    const actions = '.sc-actions:not([inert])';
    const hover = async i => {
      await p.mouse('mouseMoved', ...await p.at(column(i) + ' .sc-list'));
      await until(() => p.rect(column(i) + ' ' + actions), 'actions under column ' + i);
      expect(await p.ev(`document.querySelectorAll('${actions}').length`), 'one active pair of buttons').toBe(1);
      expect((await p.rect(actions)).t, 'same baseline').toBeNear((await p.rect('.sc-expand')).t + 1);
    };
    const heading = () => p.ev("document.querySelector('.shelf-dialog h3')?.textContent");
    await click('.shelf-view-switch');
    await click('[data-shelf-item="folder:a"]');
    await click('[data-shelf-item="folder:b"]');
    const height = (await p.rect(column(2) + ' .sc-list')).h;
    await hover(3);
    await hover(1);
    await click(actions + ' button:last-child');
    expect(await heading(), 'root even when a nested folder is open').toBe('Доска');
    await p.escape();
    await hover(2);
    expect((await p.rect(column(2) + ' .sc-list')).h, 'no jump as buttons enter').toBe(height);
    await click(actions + ' button:first-child');
    expect(await heading(), 'folder destination').toBe('Новая папка в «Проекты»');
    await click('.folder-dialog button[type=submit]');
    expect(await p.ev("JSON.parse(localStorage.getItem('planx-folders')).find(f => !['a','b'].includes(f.id)).parent"), 'created in the middle column').toBe('a');
    await click('.crumbs a');
    await click('.sc-expand');
    await click('[data-shelf-item="folder:b"]');
    await hover(2);
    await click(actions + ' button:last-child');
    expect(await heading(), 'tree side column destination').toBe('Доска в «Архив»');
    await click('.name-dialog button[type=submit]');
    await until(() => p.rect('.topbar'), 'new board opened');
    expect(await p.ev("JSON.parse(localStorage.getItem('planx-boards')).find(b => b.id === new URL(location.href).searchParams.get('board')).folder"), 'created in the tree side column').toBe('b');
  },

  async 'home column view Shift selects folders and boards in list order'(p) {
    await p.ev("import('/src/route.ts').then(m => m.navigate('/'))");
    await until(() => p.rect('.card-new'), 'home');
    await until(() => p.ev("!!localStorage.getItem('planx-templates')"), 'templates');
    await p.ev(`import('/src/shelf/boards.ts').then(s => {
      s.writeFolders([]);
      s.addFolder('a', {title:'Проекты'});
      s.addFolder('sub', {title:'Черновики', parent:'a'});
      s.addFolder('b', {title:'Архив'});
      s.writeShelf([s.newEntry('first', {folder:'a', opened:1}), s.newEntry('last', {folder:'a', opened:5}),
        s.newEntry('hidden', {folder:'sub'}), s.newEntry('root', {opened:2})]);
    })`);
    const row = key => '[data-shelf-item="' + key + '"]';
    const click = async key => p.click(await p.at(row(key)));
    const shift = async key => {
      const [x,y] = await p.at(row(key));
      for (const type of ['mouseMoved','mousePressed','mouseReleased']) await p.mouse(type, x, y, 8);
    };
    const selected = () => p.ev("[...document.querySelectorAll('.sc-row.selected > .sc-link')].map(el => el.dataset.shelfItem).join()");
    await p.click(await p.at('.shelf-view-switch'));
    await click('folder:a');
    await shift('board:root');
    expect(await selected(), 'folder anchor survives opening a column').toBe('folder:a,folder:b,board:root');
    await click('board:first');
    expect(await selected(), 'regular click clears the range').toBe('');
    await shift('folder:sub');
    expect(await selected(), 'upwards in the second column').toBe('folder:sub,board:last,board:first');
    expect(await p.rect('.sc-column:nth-child(3)'), 'Shift does not open another folder').toBe(null);
    await shift('board:last');
    expect(await selected(), 'shrink from the same start').toBe('board:last,board:first');
    await p.key('Escape','Escape',27);
    expect(await selected(), 'clear the selection').toBe('');
    await p.click(await p.at('.crumbs a'));
    await p.click(await p.at('.sc-expand'));
    await click('folder:sub');
    await shift('board:first');
    expect(await selected(), 'inline rows only, no hidden children or adjacent columns').toBe('folder:sub,board:last,board:first');
    await p.drag(await p.at(row('board:last')), await p.at(row('folder:b')));
    await until(() => p.ev(`JSON.parse(localStorage.getItem('planx-folders')).find(f => f.id === 'sub').parent === 'b'`), 'drag selected folder');
    expect(await p.ev("JSON.parse(localStorage.getItem('planx-boards')).map(b=>b.folder || '-').join()"), 'drag both boards and preserve nested ownership').toBe('b,b,sub,-');
  },

  async 'home column view remembers the expandable root folder list'(p) {
    await p.ev("import('/src/route.ts').then(m => m.navigate('/'))");
    await until(() => p.rect('.card-new'), 'home');
    await until(() => p.ev("!!localStorage.getItem('planx-templates')"), 'templates');
    await p.ev(`import('/src/shelf/boards.ts').then(s => {
      s.writeFolders([]);
      s.addFolder('a', {title:'Проекты'});
      s.addFolder('b', {title:'Материалы'});
      s.addFolder('sub', {title:'Архив', parent:'a'});
      s.writeShelf([
        s.newEntry('first', {title:'Схема', folder:'a', opened:1}),
        s.newEntry('second', {title:'Тикет', folder:'a', opened:2}),
        s.newEntry('third', {title:'Бриф', folder:'b'}),
        s.newEntry('deep', {title:'Черновик', folder:'sub'}),
        s.newEntry('root', {title:'Заметки'})
      ]);
    })`);
    const click = async selector => p.click(await p.at(selector));
    const rows = () => p.ev("[...document.querySelectorAll('.sc-column:first-child .sc-link')].map(e => e.dataset.shelfItem).join()");
    const reload = async () => {
      await p.ev('window.__leavingShelf = true');
      await p.cdp('Page.reload');
      await until(() => p.ev("!window.__leavingShelf && !!document.querySelector('.sc-link[data-shelf-item=\"board:root\"]')"), 'restore first column');
    };
    const closed = 'folder:a,folder:b,board:root';
    const opened = 'folder:a,folder:sub,board:second,board:first,folder:b,board:third,board:root';
    const folder = id => '[data-shelf-item="folder:' + id + '"]';
    const arrow = id => folder(id) + ' + .sc-folder-toggle';
    const toggle = '.sc-expand', file = '[data-shelf-item="board:second"]';
    await click('.shelf-view-switch');
    expect(await rows(), 'starts closed').toBe(closed);
    const start = await p.rect(toggle);
    const center = r => (r.t + r.b) / 2;
    for (const q of ['.sc-actions button:first-child', '.sc-actions button:last-child']) {
      expect(center(await p.rect(q)), 'actions aligned with the chevron').toBeNear(center(start));
    }
    expect((await p.rect(folder('a'))).t - (await p.rect('.sc-list')).t, 'top inset').toBeNear(18);
    expect(!!await p.rect('.sc-expand[aria-expanded="false"][aria-label="Развернуть папки в корне"]'), 'right chevron').toBe(true);
    await click(toggle);
    expect(await rows(), 'each root folder followed by just its own sorted boards').toBe(opened);
    expect((await p.rect(toggle)).t, 'chevron stays put').toBeNear(start.t);
    expect((await p.rect(file + ' .sc-page')).l - (await p.rect('.sc-folder')).l, 'file indentation').toBeNear(24);
    await click(file);
    await until(() => p.rect('.sc-preview'), 'inline preview');
    expect(await p.ev("document.querySelector('.sc-details h2').textContent"), 'inline board title').toBe('Тикет');
    await click('.home-tagline');
    await reload();
    expect(await rows(), 'expanded after reload').toBe(opened);
    await until(() => p.ev("document.querySelector('.home-logo-outline')?.naturalWidth > 0"), 'restored outline mark');
    expect(await p.ev("document.querySelector('.sc-details h2')?.textContent"), 'restored inline preview').toBe('Тикет');
    await click(folder('a'));
    expect(await p.ev("document.querySelectorAll('.sc-column').length"), 'folder click does not open another column').toBe(1);
    expect(await p.ev("location.search"), 'no folder navigation').toBe('');
    expect(await p.ev("document.querySelector('.sc-details h2').textContent"), 'folder info').toBe('Проекты');
    expect(await rows(), 'folder click leaves the tree alone').toBe(opened);
    const side = () => p.ev("[...document.querySelectorAll('.sc-column:nth-child(2) .sc-link')].map(el => el.dataset.shelfItem).join()");
    const width = (await p.rect('.sc-column')).w;
    await click(folder('sub'));
    expect(await side(), 'closed subfolder files on the right').toBe('board:deep');
    expect((await p.rect('.sc-column')).w, 'tree width unchanged').toBeNear(width);
    expect(await rows(), 'clicking a closed subfolder leaves it closed').toBe(opened);
    await click(arrow('sub'));
    expect(await p.rect('.sc-column:nth-child(2)'), 'opening the subfolder dismisses the extra column').toBe(null);
    expect(!!await p.rect('[data-shelf-item="board:deep"]'), 'subfolder opens inline').toBe(true);
    await click(arrow('a'));
    const partial = 'folder:a,folder:b,board:third,board:root';
    expect(await rows(), 'fold one folder only').toBe(partial);
    expect(await side(), 'collapsing alone does not open a column').toBe('');
    await click(folder('a'));
    expect(await rows(), 'a closed folder stays closed on click').toBe(partial);
    const contents = 'folder:sub,board:deep,board:second,board:first';
    expect(await side(), 'subfolder with its saved expansion, then sorted boards').toBe(contents);
    await click(arrow('sub'));
    expect(await side(), 'collapse the subfolder in the right column').toBe('folder:sub,board:second,board:first');
    await click(folder('sub'));
    const deep = '[data-shelf-item="board:deep"]';
    expect(!!await p.rect('.sc-column:nth-child(3) ' + deep), 'next closed level gets its own column').toBe(true);
    await click(deep);
    expect(await p.ev("document.querySelector('.sc-details h2').textContent"), 'nested preview').toBe('Черновик');
    await reload();
    expect(!!await p.rect('.sc-column:nth-child(3) ' + deep), 'nested columns after reload').toBe(true);
    expect(await p.ev("document.querySelector('.sc-details h2')?.textContent"), 'restored nested preview').toBe('Черновик');
    await click(arrow('sub'));
    expect(await p.rect('.sc-column:nth-child(3)'), 'remove just the open level').toBe(null);
    expect(await side(), 'nested contents move into the second column').toBe(contents);
    expect(await p.ev(`document.querySelectorAll('${deep}').length`), 'no duplicate nested board').toBe(1);
    await click(file);
    expect(await side(), 'preview keeps the file list').toBe(contents);
    expect(await p.ev("document.querySelector('.sc-details h2').textContent"), 'right column board preview').toBe('Тикет');
    await click(arrow('a'));
    expect(await side(), 'no right list once expanded').toBe('');
    expect(await p.ev(`document.querySelectorAll('${file}').length`), 'one copy of the board').toBe(1);
    expect(!!await p.rect('.sc-children ' + file), 'selected board moves inline').toBe(true);
    expect(!!await p.rect('.sc-preview'), 'preview stays visible').toBe(true);
    await click(arrow('a'));
    await click(folder('a'));
    await click(folder('b'));
    expect(await side(), 'an expanded folder shows just its details').toBe('');
    await reload();
    expect(await rows(), 'individual folder stays closed after reload').toBe(partial);
    await p.ev("import('/src/i18n/english.ts').then(m => m.setLocale('en'))");
    await until(() => p.rect('.sc-expand[aria-label="Collapse top-level folders"]'), 'English collapse action');
    await click(toggle);
    expect(await rows(), 'folds the first column').toBe(closed);
    await reload();
    expect(await rows(), 'collapsed after reload').toBe(closed);
    expect(!!await p.rect('.sc-expand[aria-label="Expand top-level folders"]'), 'English expand action').toBe(true);
    await click(toggle);
    expect(await rows(), 'restore individual choices after switching modes').toBe(partial);
    expect(!!await p.rect(arrow('a') + '[title="Expand folder"]'), 'English folder action').toBe(true);
    await click(arrow('a'));
    expect(!!await p.rect('[data-shelf-item="board:deep"]'), 'nested expansion remembered too').toBe(true);
    await click(toggle);
    await click(folder('a'));
    expect(!!await p.rect('.sc-column:nth-child(2) ' + file), 'standard column navigation restored').toBe(true);
  },

  async 'home column view remembers folder and scroll position'(p) {
    await p.ev("import('/src/route.ts').then(m => m.navigate('/'))");
    await until(() => p.rect('.card-new'), 'home');
    await until(() => p.ev("!!localStorage.getItem('planx-templates')"), 'templates');
    await p.ev(`import('/src/shelf/boards.ts').then(s => {
      s.writeFolders([]);
      s.addFolder('project', {title:'Проекты'});
      s.writeShelf(Array.from({length:60}, (_, i) => s.newEntry('file' + i, {title:'План ' + i, folder:'project', opened:100 - i})));
    })`);
    const click = async selector => p.click(await p.at(selector));
    const toggle = '.shelf-view-switch';
    const list = "document.querySelector('.sc-column:nth-child(2) .sc-list')";
    const restored = async () => {
      await until(() => p.ev("!window.__leavingShelf && document.querySelector('.sc-details h2')?.textContent === 'План 0'"), 'restored preview');
      expect(await p.ev(list + '.scrollTop'), 'restored list offset').toBeNear(500);
      expect(!!await p.rect('.home-logo-outline'), 'retained logo').toBe(true);
    };
    await click(toggle);
    await click('.home-tagline');
    await click('[data-shelf-item="folder:project"]');
    await click('[data-shelf-item="board:file0"]');
    const top = (await p.rect('.sc-actions:not([inert])')).t;
    await p.ev(list + '.scrollTop = 500');
    expect((await p.rect('.sc-actions:not([inert])')).t, 'creation actions stay at the bottom').toBeNear(top);
    await click(toggle);
    await until(() => p.rect('.card-new'), 'tiles');
    await click(toggle);
    await restored();
    await p.ev('window.__leavingShelf = true');
    await p.cdp('Page.navigate', { url: await p.ev("location.origin + '/'") });
    await restored();
  },

  async 'home column view resize list and preview'(p) {
    await p.ev("import('/src/route.ts').then(m => m.navigate('/'))");
    await until(() => p.rect('.card-new'), 'home');
    await until(() => p.ev("!!localStorage.getItem('planx-templates')"), 'templates');
    await p.ev(`import('/src/shelf/boards.ts').then(s => {
      s.writeFolders([]);
      s.addFolder('project', {title:'Проекты'});
      s.writeShelf([s.newEntry('inside', { title:'План', folder:'project' })]);
    })`);
    await p.click(await p.at('.shelf-view-switch'));
    const root = '.sc-column:first-child', last = '.sc-column:last-child';
    const resize = async (selector, dx) => {
      const [x, y] = await p.at(selector + ' .sc-divider');
      await p.drag([x+3,y], [x+3+dx,y], {steps:5});
    };
    const initial = (await p.rect(root)).w;
    await resize(root, 50);
    expect((await p.rect(root)).w, 'resize root from the right side of its divider').toBeNear(initial + 50);
    await p.click(await p.at('[data-shelf-item="folder:project"]'));
    expect((await p.rect(root)).w, 'width follows navigation').toBeNear(initial + 50);
    await p.click(await p.at('[data-shelf-item="board:inside"]'));
    const second = (await p.rect(last)).w, detail = (await p.rect('.sc-details')).w;
    await resize(root, -65);
    expect((await p.rect(root)).w, 'left side shrinks').toBeNear(initial - 15);
    expect((await p.rect(last)).w, 'right side grows').toBeNear(second + 65);
    expect((await p.rect('.sc-details')).w, 'details unchanged').toBeNear(detail);
    await resize(last, 40);
    expect((await p.rect(last)).w, 'last column grows').toBeNear(second + 105);
    expect((await p.rect('.sc-details')).w, 'preview shrinks').toBeNear(detail - 40);
    expect(await p.rect('.shelf-marquee'), 'divider does not select files').toBe(null);
    await p.cdp('Emulation.setDeviceMetricsOverride', { width:390, height:700, deviceScaleFactor:1, mobile:false });
    await until(async () => (await p.rect('.sc-details')).r <= 390 && (await p.rect('.sc-details')).w > 120, 'narrow preview');
    await p.cdp('Emulation.clearDeviceMetricsOverride');
    await until(async () => Math.abs((await p.rect(root)).w - initial + 15) <= 1, 'restore widths');
    await p.click(await p.at('.shelf-view-switch'));
    await until(() => p.rect('.card-new'), 'tiles');
    await p.click(await p.at('.shelf-view-switch'));
    expect((await p.rect(root)).w, 'root width after switching views').toBeNear(initial - 15);
    expect((await p.rect(last)).w, 'folder width after switching views').toBeNear(second + 105);
    await p.ev("document.querySelector('.sc-column:last-child .sc-divider').focus()");
    await p.key('ArrowLeft', 'ArrowLeft', 37);
    await p.ev('window.__leavingShelf = true');
    await p.cdp('Page.reload');
    await until(() => p.ev("!window.__leavingShelf && !!document.querySelector('.shelf-columns')"), 'column view after reload');
    expect((await p.rect(root)).w, 'dragged width after reload').toBeNear(initial - 15);
    expect((await p.rect(last)).w, 'keyboard adjustment after reload').toBeNear(second + 97);
  },

  async 'home column view switch hover and Shift wheel'(p) {
    await p.ev("import('/src/route.ts').then(m => m.navigate('/'))");
    await until(() => p.rect('.card-new'), 'home');
    await until(() => p.ev("!!localStorage.getItem('planx-templates')"), 'templates');
    await p.ev(`import('/src/shelf/boards.ts').then(s => {
      s.writeFolders([]);
      for (let i = 0; i < 4; i++) s.addFolder('f'+i, {title:'Folder '+i, parent:i ? 'f'+(i-1) : null});
      s.writeShelf(Array.from({length:35}, (_,i)=>s.newEntry('b'+i, {title:'Board '+i, folder:'f3'})));
    })`);
    const opacity = () => p.ev("getComputedStyle(document.querySelector('.shelf-view-switch')).opacity");
    const aligned = async () => {
      const [globe, icon] = await p.ev(`['.home-language-button svg','.shelf-view-switch .pi'].map(s => {
        const r = document.querySelector(s).getBoundingClientRect();
        return r.left + r.width / 2;
      })`);
      expect(icon, 'view switch centred under globe').toBeNear(globe, 0.1);
    };
    await aligned();
    await p.mouse('mouseMoved', 5, 5);
    await until(async () => await opacity() === '0', 'view switch hidden away from the path');
    await p.mouse('mouseMoved', ...await p.at('.shelf-view-head'));
    await sleep(200);
    expect(await opacity(), 'middle of the row does not reveal switch').toBe('0');
    const row = await p.rect('.shelf-view-head');
    await p.mouse('mouseMoved', row.r - 145, row.t + row.h / 2);
    await until(async () => await opacity() === '1', 'rightmost folder slot reveals switch');
    await p.click(await p.at('.shelf-view-switch'));
    await aligned();
    const sort = '.shelf-view-head .shelf-sort-trigger';
    expect(await p.ev(`getComputedStyle(document.querySelector('${sort}')).fontSize`), 'compact sort label').toBe('12px');
    expect((await p.rect(sort + ' .pi')).w, 'no sort chevron').toBe(0);
    await p.click(await p.at(sort));
    await until(() => p.rect('.shelf-sort-menu'), 'label opens sorting');
    await p.escape();
    await until(() => p.ev("!document.querySelector('.shelf-sort-menu')"), 'sort menu closed');
    const crumbTop = (await p.rect('.crumbs > a')).t;
    const browserTop = (await p.rect('.sc-browser')).t;
    for (let i=0; i<4; i++) {
      const selector = '[data-shelf-item="folder:f'+i+'"]';
      await until(() => p.rect(selector), 'next folder');
      await p.click(await p.at(selector));
      await until(() => p.rect('.crumbs > span:nth-of-type(' + (i + 1) + ')'), 'folder in path');
      expect((await p.rect('.crumbs > a')).t, 'stable breadcrumb position').toBe(crumbTop);
      expect((await p.rect('.sc-browser')).t, 'stable column position').toBe(browserTop);
    }
    await p.mouse('mouseMoved', 5, 5);
    await sleep(200);
    expect(await opacity(), 'switch stays visible away from the path in column view').toBe('1');
    const left = () => p.ev("document.querySelector('.shelf-columns').scrollLeft");
    const top = () => p.ev("document.querySelector('.sc-column:last-child .sc-list').scrollTop");
    const end = await left();
    expect(end > 200, 'overflowing columns').toBe(true);
    const wheel = async (deltaX, deltaY, modifiers) => {
      const [x,y] = await p.at('.sc-column:last-child');
      await p.cdp('Input.dispatchMouseEvent', {type:'mouseWheel', x, y, deltaX, deltaY, modifiers});
      await sleep(200);
    };
    await wheel(0, 105, 0);
    const down = await top();
    expect(down > 0, 'normal wheel scrolls down').toBe(true);
    expect(await left(), 'normal wheel stays in column').toBe(end);
    await wheel(0, -45, 8);
    expect(await left(), 'short Shift wheel scrolls left').toBeNear(end-45);
    expect(await top(), 'Shift keeps vertical position').toBe(down);
    await wheel(45, 0, 8);
    expect(await left(), 'native horizontal Shift delta applied once').toBeNear(end);
    await p.mouse('mouseMoved', ...await p.at('.crumbs a'));
    expect(await opacity(), 'switch remains visible over the folder label').toBe('1');
    await p.click(await p.at('.shelf-view-switch'));
    await p.mouse('mouseMoved', 5, 5);
    await until(async () => await opacity() === '0', 'switch hides again in tile view');
    expect((await p.rect('.shelf-all-boards .shelf-sort-trigger .pi')).w > 0, 'tile sort keeps its chevron').toBe(true);
  },

  async 'home column view previews on click and opens on double click'(p) {
    await p.waitForPanels();
    const id = await p.ev(`(() => {
      planx.board.add(planx.editor.newItem('rect', 10, 20, {w:600, h:300, color:'blue'}));
      return new URLSearchParams(location.search).get('board');
    })()`);
    await p.click(await p.at('.topbar .logo'));
    await until(() => p.rect('.card-new'), 'tiles');
    await p.ev(`import('/src/shelf/boards.ts').then(s => {
      s.writeFolders([]);
      s.updateEntry('${id}', { folder:null, items:1 });
      s.writeThumb('${id}',null);
    })`);
    await p.click(await p.at('.shelf-view-switch'));
    const file = '[data-shelf-item="board:' + id + '"]';
    await until(() => p.rect(file), 'file row');
    const [x,y] = await p.at(file);
    await p.click([x,y]);
    await until(() => p.ev("document.querySelector('.sc-preview img')?.naturalWidth > 0"), 'recover preview without opening');
    expect(await p.ev("new URLSearchParams(location.search).has('board')"), 'single click stays home').toBe(false);
    expect((await p.rect('.sc-preview')).l >= (await p.rect(file)).r, 'preview on the right').toBe(true);
    expect(await p.ev("getComputedStyle(document.querySelector('.sc-browser')).borderWidth"), 'outer frame').toBe('1px');
    expect(await p.ev("getComputedStyle(document.querySelector('.sc-browser')).borderColor === getComputedStyle(document.querySelector('.sc-column')).borderRightColor"), 'matching dividers').toBe(true);
    for (const clickCount of [1, 2]) for (const type of ['mousePressed','mouseReleased']) {
      await p.cdp('Input.dispatchMouseEvent', { type, x, y, button:'left', buttons:type === 'mousePressed' ? 1 : 0, clickCount });
    }
    await until(() => p.rect('.topbar'), 'double click opens board');
    expect(await p.ev("new URLSearchParams(location.search).get('board')"), 'same board').toBe(id);
  },

  async 'home column view'(p) {
    await p.ev("import('/src/route.ts').then(m => m.navigate('/'))");
    await until(() => p.rect('.card-new'), 'tiles on first visit');
    await until(() => p.ev("!!localStorage.getItem('planx-templates')"), 'templates');
    await p.ev(`(async () => {
      const s = await import('/src/shelf/boards.ts');
      s.writeFolders([]);
      s.addFolder('a', { title: 'Проекты', color: '#4A7FC1' });
      s.addFolder('b', { title: 'Рабочие материалы', color: '#E0A93A' });
      s.addFolder('sub', { title: 'Иллюстрации', color: '#3C9A72', parent: 'a' });
      s.writeShelf([s.newEntry('doc', { title: 'План на декабрь' }),
        s.newEntry('middle', { title: 'Календарь', folder: 'a', pinned: true }),
        s.newEntry('last', { title: 'Финальный вариант', folder: 'sub' })]);
    })()`);
    const rows = () => p.ev("[...document.querySelectorAll('.sc-link')].map(el => el.dataset.shelfItem).join()");
    const click = async selector => p.click(await p.at(selector));
    expect(await p.ev("document.querySelectorAll('.shelf-view-head button').length"), 'one view button').toBe(1);
    await click('.shelf-view-switch');
    await until(() => p.rect('.sc-link'), 'columns');
    expect(await p.ev("getComputedStyle(document.querySelector('.shelf-columns')).backgroundColor"), 'page background shows through').toBe('rgba(0, 0, 0, 0)');
    expect(await p.ev("getComputedStyle(document.querySelector('.home-logo')).objectFit"), 'crop to the wordmark').toBe('cover');
    expect(await p.ev("getComputedStyle(document.querySelector('.home-logo')).width"), 'wordmark only').toBe('59px');
    expect(await p.ev("new Set([...document.querySelectorAll('.sc-folder')].map(el => getComputedStyle(el).color)).size"), 'same grey for all folders').toBe(1);
    expect(await rows(), 'folder order and root boards only').toBe('folder:a,folder:b,board:doc');
    await click('[data-shelf-item="folder:a"]');
    await until(() => p.rect('[data-shelf-item="folder:sub"]'), 'child column');
    await click('.home-tagline');
    await until(() => p.ev("document.querySelector('.home-logo-outline')?.naturalWidth > 0"), 'outline mark loaded');
    expect(await p.ev("getComputedStyle(document.querySelector('.home-logo-outline')).objectFit"), 'full outline mark').toBe('contain');
    await click('.home-tagline');
    expect(!!await p.rect('.home-logo-outline'), 'second click restores wordmark').toBe(false);
    expect(await p.ev("document.querySelector('.sc-details h2').textContent"),'folder name').toBe('Проекты');
    expect(await p.ev("[...document.querySelectorAll('.sc-details dd')].slice(0,2).map(e=>e.textContent).join()"),'immediate boards and folders').toBe('1,1');
    await click('[data-shelf-item="folder:sub"]');
    await until(() => p.rect('[data-shelf-item="board:last"]'), 'nested board');
    expect(await rows(), 'path stays visible').toBe('folder:a,folder:b,board:doc,folder:sub,board:middle,board:last');
    await p.ev("import('/src/i18n/english.ts').then(m => m.setLocale('en'))");
    await until(() => p.rect('.shelf-view-switch[aria-label="Show as tiles"]'), 'English controls');
    expect(await p.ev("document.querySelector('.sc-title').textContent"), 'personal name stays intact').toBe('Проекты');
    await p.drag(await p.at('[data-shelf-item="board:last"]'), await p.at('[data-shelf-item="folder:b"]'));
    await until(async () => !(await rows()).includes('board:last'), 'drag to another column');
    await p.key('z','KeyZ',90,4);
    await until(async () => (await rows()).includes('board:last'), 'undo move');
    const sub = '[data-shelf-item="folder:sub"]', file = '[data-shelf-item="board:last"]';
    const parent = () => p.ev("JSON.parse(localStorage.getItem('planx-folders')).find(f => f.id === 'sub').parent");
    await p.drag(await p.at(sub), await p.at('.sc-column:first-child'));
    expect(await parent(), 'drop folder into empty space at root').toBe(null);
    expect(!!await p.rect('.sc-column:first-child ' + sub), 'returned folder is in the first column').toBe(true);
    expect(!!await p.rect(file), 'moved folder retains its contents').toBe(true);
    await p.key('z','KeyZ',90,4);
    await until(async () => (await parent()) === 'a', 'undo move to root');
    await p.drag(await p.at(file), await p.at('.sc-column:nth-child(2)'));
    expect(!!await p.rect('.sc-column:nth-child(2) ' + file), 'drop file one level up').toBe(true);
    await p.key('z','KeyZ',90,4);
    await until(() => p.rect('.sc-column:last-child ' + file), 'undo file move');
    for (const selector of [sub, file]) {
      const [x, y] = await p.at(selector);
      await p.mouse('mouseMoved', x, y);
      expect(await p.ev("document.querySelectorAll('.sc-row .tile-more').length"), 'no hover menus').toBe(0);
      for (const type of ['mousePressed','mouseReleased']) {
        await p.cdp('Input.dispatchMouseEvent', { type, x, y, button:'right', buttons:type === 'mousePressed' ? 2 : 0, clickCount:1 });
      }
      await until(() => p.rect(selector + ' ~ .tile-menu'), 'context menu for ' + selector);
      expect(await p.ev("document.querySelector('.tile-menu').getBoundingClientRect().bottom <= innerHeight"), 'menu fits').toBe(true);
      await p.key('Escape','Escape',27);
      await until(async () => !await p.rect('.sc-row .tile-menu'), 'dismiss menu');
    }
    await p.cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 670, deviceScaleFactor: 1, mobile: false });
    await until(() => p.ev("document.querySelector('.sc-column:last-child').getBoundingClientRect().right <= innerWidth"), 'newest column in view');
    await click(file);
    await until(() => p.rect('.sc-preview'), 'narrow screen shows preview');
    const detail = await p.rect('.sc-preview');
    expect(detail.l >= (await p.rect(file)).r && detail.r <= 390, 'preview stays on the right on narrow screens').toBe(true);
    expect(await p.ev("document.querySelector('.sc-preview').textContent"),'empty board').toBe('Empty board');
    await p.cdp('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 2 });
    const [x,y] = await p.at('.sc-column:last-child .sc-link');
    const touch = (type, dx) => p.cdp('Input.dispatchTouchEvent', { type, touchPoints: dx == null ? [] : [{ x:x+dx, y }] });
    const before = await p.ev("document.querySelector('.shelf-columns').scrollLeft");
    await touch('touchStart', -55);
    for (let step=1; step<=6; step++) await touch('touchMove', -55+step*23);
    await touch('touchEnd');
    await until(() => p.ev("document.querySelector('.shelf-columns').scrollLeft < " + (before - 120)), 'swipe back instead of dragging');
    await p.cdp('Emulation.setTouchEmulationEnabled', { enabled: false });
    await p.cdp('Emulation.clearDeviceMetricsOverride');
    await click('.shelf-view-switch');
    await until(() => p.rect('.card-new'), 'back to tiles');
    expect(await p.ev("getComputedStyle(document.querySelector('.home-logo')).width"), 'tile logo restores the full mark').toBe('90px');
    expect(!!await p.rect('.card [data-shelf-item="board:last"]'), 'same folder').toBe(true);
    expect(!!await p.rect('.card .tile-more'), 'tiles retain their actions button').toBe(true);
  },

  async 'live shelf colours and smooth deletion confirmation'(p) {
    await p.ev("import('/src/route.ts').then(m => m.navigate('/'))");
    await until(() => p.rect('.card-new'), 'home ready');
    await p.ev(`(async () => {
      const s = await import('/src/shelf/boards.ts');
      s.writeFolders([]);
      s.addFolder('sample', { title: 'Folder', color: s.FOLDER_COLORS[0].color });
      s.writeShelf([s.newEntry('sample', { title: 'Board', color: s.PAGE_COLORS[0][1] })]);
    })()`);
    const menu = async (kind, text) => {
      const more = `[data-shelf-item="${kind}:sample"] ~ .tile-more`;
      await until(() => p.rect(more), 'tile visible');
      await p.click(await p.at(more));
      await until(() => p.rect('.tile-menu'), 'menu');
      const covered = await p.ev(`(async () => {
        const tile = document.querySelector('[data-shelf-item="${kind}:sample"]');
        [...document.querySelectorAll('.tile-menu button')].find(b => b.textContent.includes('${text}')).click();
        await new Promise(requestAnimationFrame);
        const { left, top } = tile.getBoundingClientRect();
        return !!document.elementFromPoint(left + 24, top + 60)?.closest('.shelf-backdrop');
      })()`);
      if (text !== 'В корзину') expect(covered, 'colour dialog covers the tile from its first frame').toBe(true);
      await until(() => p.rect('.shelf-dialog'), 'dialog');
    };
    const color = selector => p.ev(`getComputedStyle(document.querySelector('${selector}')).backgroundColor`);
    const checkPreview = async selector => {
      const stable = await p.ev(`(async () => {
        const dimmer = document.querySelector('.shelf-backdrop');
        const shade = getComputedStyle(dimmer).backgroundColor;
        const tiles = [...document.querySelectorAll('${selector}')];
        const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
        const choices = dimmer.querySelectorAll('.color-choice');
        let transitioned = false;
        for (const index of [4, 3]) {
          choices[index].click();
          await frame();
          transitioned ||= tiles.every(t => t.getAnimations().some(a => a.transitionProperty === 'background-color'));
          if (!dimmer.isConnected || getComputedStyle(dimmer).backgroundColor !== shade) return false;
        }
        await Promise.all(tiles.flatMap(t => t.getAnimations().map(a => a.finished)));
        return tiles.length > 0 && (transitioned || matchMedia('(prefers-reduced-motion: reduce)').matches);
      })()`);
      expect(stable, 'rapid colour changes keep the same dimmer and transition just the fill').toBe(true);
    };
    const folder = () => p.ev("document.querySelector('.book-cover .fd').style.getPropertyValue('--folder')");
    for (const dark of [false, true]) {
      await p.ev(`import('/src/labs/theme.ts').then(m => m.setDarkTheme(${dark}))`);
      const before = await folder();
      await menu('folder', 'Название и цвет');
      await p.click(await p.at('.folder-dialog .color-choice:nth-child(2)'));
      const preview = await folder();
      expect(preview !== before && !!await p.rect('.folder-dialog'), 'folder changes behind dialog').toBe(true);
      await checkPreview('.book-cover .fd-front, .book-cover .fd-back, .folder-preview .fd-front');
      await p.key('Escape', 'Escape', 27);
      expect(await folder(), 'cancel restores original colour').toBe(before);
      const corner = await color('.page-corner');
      await menu('board', 'Цвет уголка');
      await p.click(await p.at(`.corner-dialog .color-choice:nth-child(${dark ? 3 : 2})`));
      expect(await color('.page-corner') !== corner && !!await p.rect('.corner-dialog'), 'corner updates live').toBe(true);
      await checkPreview('.page-corner');
      await p.click(await p.at('.corner-dialog .primary'));
      await menu('board', 'В корзину');
      expect(await p.ev("getComputedStyle(document.querySelector('.shelf-backdrop')).animationName"), 'dimmer animates').toBe('shelf-dim-in');
      await p.click(await p.at('.shelf-dialog .btn:not(.danger)'));
    }
  },

  async 'trash drop undo protects local data until the grace period ends'(p) {
    await p.ev("import('/src/route.ts').then(m => m.navigate('/?trash'))");
    await until(() => p.rect('.card-new'), 'trash ready');
    await p.ev(`(async () => {
      const s = await import('/src/shelf/boards.ts');
      const trashedAt = Date.now();
      s.addFolder('discard', { title: 'Folder', trashedAt });
      s.writeShelf([...s.readShelf(), s.newEntry('inside', { title: 'Nested', folder: 'discard', trashedAt }),
        s.newEntry('single', { title: 'Single', trashedAt })]);
      await new Promise((resolve, reject) => {
        const req = indexedDB.open('planx-single');
        req.onupgradeneeded = () => req.result.createObjectStore('test').put('kept', 1);
        req.onsuccess = () => { req.result.close(); resolve(); };
        req.onerror = () => reject(req.error);
      });
    })()`);
    const folder = '[data-shelf-item="folder:discard"]', nested = '[data-shelf-item="board:inside"]';
    const board = '[data-shelf-item="board:single"]', undo = '.shelf-toast .toast-undo';
    const drop = async selector => p.drag(await p.at(selector), await p.at('.card-new'), { steps: 48 });
    const hasData = () => p.ev("indexedDB.databases().then(dbs => dbs.some(db => db.name === 'planx-single'))");
    await until(() => p.rect(folder), 'folder visible');
    await drop(folder);
    expect(!await p.rect(folder) && !await p.rect(nested), 'dropped subtree hidden').toBe(true);
    await drop(board);
    expect(!await p.rect(board) && await hasData(), 'board hidden but data kept').toBe(true);
    expect(await p.ev("document.querySelector('.toast-undo').textContent"), 'Russian cancellation').toBe('Отменить');
    await p.click(await p.at(undo));
    expect(!!await p.rect(folder) && !!await p.rect(nested) && !!await p.rect(board), 'batch restored to trash').toBe(true);
    await p.ev("import('/src/i18n/english.ts').then(m => m.setLocale('en'))");
    await drop(board);
    await until(() => p.ev("document.querySelector('.toast-undo')?.textContent === 'Undo'"), 'English undo');
    await until(async () => !await hasData() && !await p.rect(undo), 'permanent deletion after timeout', 10000);
    expect(!!await p.rect(folder) && !!await p.rect(nested) && !await p.rect(board), 'cancelled subtree kept').toBe(true);
    await p.ev("import('/src/i18n/english.ts').then(m => m.setLocale('ru'))");
  },

  async 'empty folder moves only its contents to trash and supports undo'(p) {
    await p.ev(`import('/src/route.ts').then(m => m.navigate('/'))`);
    await until(() => p.rect('.card-new'), 'shelf loaded');
    await p.ev(`(async () => {
      const s = await import('/src/shelf/boards.ts');
      s.writeFolders([]);
      s.addFolder('keep', { title: 'Plan' });
      s.addFolder('sub', { title: 'Sub', parent: 'keep' });
      s.addFolder('deep', { title: 'Deep', parent: 'sub' });
      s.addFolder('other', { title: 'Other' });
      s.writeShelf([s.newEntry('direct', { folder: 'keep' }), s.newEntry('nested', { folder: 'deep' }),
        s.newEntry('old', { folder: 'deep', trashedAt: 1 }), s.newEntry('unrelated', { folder: 'other' })]);
    })()`);
    const trashed = () => p.ev(`['planx-folders','planx-boards'].flatMap(k => JSON.parse(localStorage.getItem(k)))
      .filter(item => item.trashedAt).map(item => item.id).sort().join(',')`);
    const openMenu = async () => {
      const more = '[data-shelf-item="folder:keep"] ~ .tile-more';
      await until(() => p.rect(more), 'folder still on the shelf');
      await p.click(await p.at(more));
      await until(() => p.rect('.tile-menu .empty-folder'), 'empty folder action');
    };
    await openMenu();
    await p.click(await p.at('.tile-menu .empty-folder'));
    expect(await p.ev("document.querySelector('.shelf-dialog h3').textContent"), 'confirmation names folder').toBe('Очистить папку «Plan»?');
    await p.click(await p.at('.shelf-dialog .btn:not(.danger)'));
    expect(await trashed(), 'cancel leaves contents alone').toBe('old');
    await p.ev("import('/src/i18n/english.ts').then(m => m.setLocale('en'))");
    await openMenu();
    expect(await p.ev("document.querySelector('.empty-folder').textContent"), 'English menu').toBe('Empty folder');
    await p.click(await p.at('.tile-menu .empty-folder'));
    expect(await p.ev("document.querySelector('.shelf-dialog h3').textContent"), 'English confirmation').toBe('Empty the folder “Plan”?');
    await p.click(await p.at('.shelf-dialog .danger'));
    expect(await trashed(), 'whole subtree except the folder itself').toBe('deep,direct,nested,old,sub');
    await openMenu();
    expect(await p.ev("document.querySelector('.empty-folder').disabled"), 'empty folder action disabled').toBe(true);
    await p.click(await p.at('.shelf-toast .toast-undo'));
    expect(await trashed(), 'undo leaves earlier trash untouched').toBe('old');
    await p.ev("import('/src/i18n/english.ts').then(m => m.setLocale('ru'))");
  },

  async 'empty trash confirms before deleting all local boards and nested folders'(p) {
    await p.ev(`import('/src/route.ts').then(m => m.navigate('/'))`);
    await until(() => p.rect('.card-new'), 'shelf loaded');
    await p.ev(`(async () => {
      const { readShelf, writeShelf, newEntry, addFolder } = await import('/src/shelf/boards.ts');
      const trashedAt = Date.now();
      addFolder('bin-top', { title: 'Top', trashedAt });
      addFolder('bin-sub', { title: 'Sub', parent: 'bin-top', trashedAt });
      writeShelf([...readShelf(), newEntry('bin-first', { trashedAt }),
        newEntry('bin-second', { folder: 'bin-sub', trashedAt })]);
      (await import('/src/route.ts')).navigate('/?trash&folder=bin-sub');
    })()`);
    const active = () => p.ev(`['planx-boards','planx-folders'].map(k =>
      JSON.parse(localStorage.getItem(k)).filter(i => !i.trashedAt).map(i => i.id).join(',')).join('|')`);
    const before = await active();
    const tile = '.card-new[aria-label="Очистить корзину"]';
    await until(() => p.rect(tile), 'empty trash tile in a nested folder');
    await p.click(await p.at(tile));
    await until(() => p.rect('.shelf-dialog .danger'), 'confirmation');
    expect(await p.ev('document.activeElement.textContent'), 'cancel focused').toBe('Отмена');
    await p.click(await p.at('.shelf-dialog .btn:not(.danger)'));
    const left = () => p.ev(`['planx-boards','planx-folders'].flatMap(k =>
      JSON.parse(localStorage.getItem(k)).filter(i => i.trashedAt)).length`);
    expect(await left(), 'cancel keeps both boards and both folders').toBe(4);
    await p.ev("import('/src/i18n/english.ts').then(m => m.setLocale('en'))");
    await until(() => p.rect('.card-new[aria-label="Empty trash"]'), 'translated tile');
    await p.click(await p.at('.card-new'));
    await until(() => p.ev("document.querySelector('.shelf-dialog .danger')?.textContent === 'Delete forever'"), 'translated confirmation');
    await p.click(await p.at('.shelf-dialog .danger'));
    await until(() => p.ev("document.querySelector('.shelf-toast')?.textContent === 'Trash emptied'"), 'trash emptied');
    expect(await left(), 'includes items outside the current folder').toBe(0);
    expect(await active(), 'active boards and folders preserved').toBe(before);
    expect(await p.ev("location.search === '?trash' && document.querySelector('.card-new').disabled"), 'empty trash at root').toBe(true);
    await p.ev("import('/src/i18n/english.ts').then(m => m.setLocale('ru'))");
  },

  async 'board title stays in sync between tabs and survives a cancelled or failed save'(p) {
    await p.waitForPanels();
    const id = await p.ev("planx.board.setTitle('Мой план'); planx.conn.boardId");
    const home = await openTab('http://localhost:5199/');
    const card = () => home.ev(`document.querySelector('[data-shelf-item="board:${id}"] .book-name')?.textContent`);
    try {
      await until(async () => await card() === 'Мой план', 'the home tab shows the original title');
      await home.ev(`import('/src/shelf/docs.ts').then(m => m.renameBoard('${id}', 'Другая вкладка'))`);
      await until(() => p.ev("document.querySelector('#board-title').value === 'Другая вкладка'"), 'home rename on the live canvas', 4000);
      await p.ev(`(async () => {
        const { saveBoardFileAs } = await import('/src/collab/boardFile.ts');
        window.showSaveFilePicker = async () => { throw new DOMException('Cancelled', 'AbortError'); };
        if (await saveBoardFileAs(planx.editor)) throw Error('Cancelled');
        window.showSaveFilePicker = async () => ({name:'Не записано.plnt',createWritable:async()=>({
          write:async()=>{}, close:async()=>{throw Error('Write failed');}
        })});
        try { await saveBoardFileAs(planx.editor); } catch (error) { if (error.message !== 'Write failed') throw error; }
      })()`);
      expect(await p.ev('planx.board.title'), 'unchanged after unsuccessful saves').toBe('Другая вкладка');
      await p.ev("planx.board.setTitle('Обновлено на холсте')");
      await until(async () => await card() === 'Обновлено на холсте', 'the shelf receives the canvas rename');
    } finally { await home.close(); }
  },

  async 'board name follows renames from the canvas, shelf and Save As'(p) {
    const id = await p.ev('planx.conn.boardId');
    const card = '[data-shelf-item="board:' + id + '"]';
    const shelfTitle = () => p.ev(`JSON.parse(localStorage.getItem('planx-boards')).find(b => b.id === '${id}').title`);
    const renameFromHome = async (selector, title) => {
      await until(() => p.rect(selector), 'board card');
      await p.ev(`document.querySelector('${selector}').parentElement.querySelector('.tile-more').click()`);
      await p.ev(`[...document.querySelectorAll('.tile-menu button')].find(b => b.textContent === 'Переименовать').click()`);
      await until(() => p.rect('.name-dialog input'), 'rename dialog');
      await p.ev("document.querySelector('.name-dialog input').select()");
      await p.cdp('Input.insertText', { text: title });
      await until(() => p.ev(`(() => {
        const button = document.querySelector('.name-dialog button.primary'), r = button.getBoundingClientRect();
        return button.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      })()`), 'Save button ready', 3000);
      await p.click(await p.at('.name-dialog button.primary'));
      await until(() => p.ev(`document.querySelector('${selector} .book-name')?.textContent === '${title}'`), 'new title on the shelf', 3000);
      await p.ev(`document.querySelector('${selector}').click()`);
      await until(() => p.ev(`document.querySelector('#board-title')?.value === '${title}' && planx.conn.local.synced`), 'new title on first open', 3000);
      expect(await p.ev('document.title'), 'browser tab').toBe(title + ' · Plan');
    };
    await p.waitForPanels();
    await p.ev("document.querySelector('#board-title').select()");
    await p.cdp('Input.insertText', { text: '  На холсте  ' });
    await p.key('Enter','Enter',13);
    expect(await shelfTitle(), 'immediate title on shelf').toBe('На холсте');
    expect(await p.ev("document.querySelector('#board-title').value")).toBe('На холсте');
    await p.ev("document.querySelector('.topbar .logo').click()");
    await renameFromHome(card, 'На главной');
    await sleep(1150);
    expect(await shelfTitle(), 'the delayed item count keeps the new title').toBe('На главной');
    await p.ev(`(async () => {
      const { saveBoardFileAs } = await import('/src/collab/boardFile.ts');
      window.showSaveFilePicker = async ({suggestedName}) => {
        window.suggested = suggestedName;
        return {name:'После сохранения.plnt',createWritable:async()=>({write:async()=>{}, close:async()=>{}})};
      };
      await saveBoardFileAs(planx.editor);
    })()`);
    expect(await p.ev('window.suggested')).toBe('На главной.plnt');
    expect(await shelfTitle(), 'the saved filename reaches the shelf').toBe('После сохранения');
    await p.ev("document.querySelector('.topbar .logo').click()");
    await until(() => p.rect(card), 'home again');
    await p.ev(`(async () => {
      const s = await import('/src/shelf/boards.ts');
      localStorage.setItem('planx-copy:pending', JSON.stringify({ title:'Шаблон',items:[],links:[] }));
      s.updateEntry('pending',{title:'Шаблон',defaultTitle:'Шаблон'});
    })()`);
    await renameFromHome('[data-shelf-item="board:pending"]', 'Мой шаблон');
  },

  async 'board name stays editable without suggestions or hover tips, even when empty'(p) {
    await p.waitForPanels();
    const field = '.topbar .title-input';
    await p.ev("planx.board.setTitle('')");
    await until(() => p.ev("document.querySelector('#board-title').value === ''"), 'empty name');
    const quiet = async () => {
      await p.mouse('mouseMoved', ...await p.at(field));
      await sleep(1100);
      expect(await p.ev("!!document.querySelector('#board-title').closest('[title], [data-tip]')")).toBe(false);
      expect(await p.rect('[role=tooltip]')).toBe(null);
    };
    await quiet();
    await p.click(await p.at(field));
    expect(await p.ev("document.activeElement.autocomplete")).toBe('off');
    await p.cdp('Input.insertText', { text: 'Планы' });
    await p.key('Enter', 'Enter', 13);
    expect(await p.ev('planx.board.title')).toBe('Планы');
    await p.mouse('mouseMoved', 500, 400);
    await quiet();
  },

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
    // The ten starter boards can put this tile below the fold. Only visible tiles refresh.
    await p.ev(`document.querySelector('${tile}').scrollIntoView({block:'center'})`);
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
    await until(async () => (await pictures()).filter(Boolean).length === 8, 'board and seven previews across three starter folders');
    const light = await pictures();
    await p.ev(`document.querySelector('${tile}').scrollIntoView({block:'center'})`);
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
    await sleep(400);
    expect(await opacity(), 'a quick pass over the corner does not reveal the count').toBe('0');
    await p.mouse('mouseMoved', ...await p.at(folder));
    await sleep(100);
    await p.mouse('mouseMoved', front.l + 5, front.t + 6);
    expect(await p.ev(`getComputedStyle(document.querySelector('${total}')).transitionDelay`), 'one second before showing').toBe('1s');
    await sleep(800);
    expect(await opacity(), 'leaving the corner resets the delay').toBe('0');
    await until(async () => await opacity() === '0.5', 'count visible across the top left corner');
    await p.mouse('mouseMoved', front.l + 35, front.t + 40);
    await sleep(250);
    expect(await opacity(), 'inner edge of the corner still shows the count').toBe('0.5');
    await p.mouse('mouseMoved', ...await p.at(folder));
    await until(async () => await opacity() === '0', 'count hides without a delay on exit', 700);
  },

  async 'the initial loading screen shows the correct logo, slogan and progress before the app loads'(p) {
    for (const [lang, theme, title, ink] of [
      ['en', 'dark', 'SPACE FOR IDEAS', 'rgb(255, 255, 255)'],
      ['ru', 'light', 'ПРОСТРАНСТВО ДЛЯ ИДЕЙ', 'rgb(38, 38, 38)'],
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
            ink: svg && getComputedStyle(svg.querySelector('#plan-word-3 path')).fill,
            accent: svg && getComputedStyle(svg.querySelector('#plan-mark-3 rect')).fill,
            slogan: lines.map(el => el.textContent).join(),
            opacity: lines[0] && getComputedStyle(lines[0]).opacity,
            progress: !!bar.offsetHeight && getComputedStyle(bar, '::after').animationName === 'boot',
          };
        })()`);
        expect(first.waiting, 'app still loading').toBe(true);
        expect(first.logo && first.progress, 'logo and progress together').toBe(true);
        expect(first.ink, 'wordmark for the saved theme').toBe(ink);
        expect(first.accent, 'green accent in both themes').toBe('rgb(43, 239, 114)');
        expect(first.slogan, 'one slogan in the saved language').toBe(title);
        expect(first.opacity, 'no delayed reveal').toBe('0.3');
      } finally { await p.cdp('Fetch.disable'); }
      await until(() => p.ev("!!document.querySelector('.topbar') && !document.querySelector('dialog.boot').open"), 'app ready');
    }
  },

  async 'the initial loading screen fades in two stages over 800 ms'(p) {
    await p.ev('window.__oldDocument = true');
    await p.cdp('Page.reload');
    // Pause in the same browser turn that found the fade, before the dialog can close.
    await until(() => p.ev(`(() => {
      if (window.__oldDocument) return false;
      const fade = document.querySelector('dialog.boot')?.getAnimations()[0];
      if (!fade) return false;
      fade.pause();
      return true;
    })()`), 'initial fade');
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

  async 'undo shelf moves of folders and boards without intercepting search undo'(p) {
    await p.click(await p.at('.topbar .logo'));
    await until(() => p.rect('.shelf-sort-trigger'), 'shelf ready');
    await until(() => p.ev("!!localStorage.getItem('planx-templates')"), 'starter installation complete before replacing folders');
    await p.ev(`(async () => {
      const s = await import('/src/shelf/boards.ts');
      s.writeFolders([]);
      for (const id of ['a','b','c']) s.addFolder(id, { title: id });
      s.writeShelf([s.newEntry('doc', { title: 'Document', folder: 'a' })]);
    })()`);
    const folder = id => '[data-shelf-item="folder:' + id + '"]';
    const file = '[data-shelf-item="board:doc"]';
    const order = () => p.ev("[...document.querySelectorAll('.book-cover[data-shelf-item]')].map(el => el.dataset.shelfItem.slice(7)).join()");
    const where = () => p.ev("JSON.parse(localStorage.getItem('planx-boards')).find(b => b.id === 'doc').folder");
    const undo = (modifier = 4) => p.key('z', 'KeyZ', 90, modifier);
    await p.drag(await p.at(folder('b')), await p.at(folder('a')));
    expect(await order(), 'nested folder').toBe('a,c');
    await p.drag(await p.at(file), await p.at(folder('c')));
    expect(await where(), 'board moved out of its source folder').toBe('c');
    await p.ev("document.querySelector('.shelf-search input').focus()");
    expect(await p.ev('document.activeElement.autocomplete'), 'home search opts out of browser history suggestions').toBe('off');
    await p.cdp('Input.insertText', { text: 'Doc' });
    await undo();
    expect(await where(), 'search keeps its own undo').toBe('c');
    await p.ev("document.querySelector('.shelf-search input').blur()");
    await p.ev("document.querySelector('.search-clear')?.click(); document.activeElement.blur()");
    await undo();
    expect(await where(), 'Cmd+Z restores original folder').toBe('a');
    expect(await order(), 'only one move undone').toBe('a,c');
    await undo(2);
    expect(await order(), 'Ctrl+Z restores original position').toBe('a,b,c');
    const [ax, ay] = await p.at(folder('a')), [bx] = await p.at(folder('b'));
    await p.drag(await p.at(folder('c')), [(ax + bx) / 2, ay]);
    expect(await order(), 'swapped folders').toBe('a,c,b');
    await undo();
    expect(await order(), 'manual order restored').toBe('a,b,c');
    await p.drag(await p.at(folder('a')), await p.at(folder('b')));
    await p.click(await p.at('.shelf-toast .toast-undo'));
    expect(await order(), 'undo via toast').toBe('a,b,c');
    expect(await where(), 'nested contents stay inside').toBe('a');
  },

  async 'manual folder order survives board sorting and reload'(p) {
    await p.click(await p.at('.topbar .logo'));
    await until(() => p.rect('.shelf-sort-trigger'), 'shelf ready');
    await until(() => p.ev("!!localStorage.getItem('planx-templates')"), 'starter installation complete before replacing folders');
    await p.ev(`(async () => {
      const s = await import('/src/shelf/boards.ts');
      s.writeFolders([]);
      for (const id of ['a','b','c']) s.addFolder(id, { title: id });
    })()`);
    const order = () => p.ev("[...document.querySelectorAll('.book-cover[data-shelf-item]')].map(el => el.dataset.shelfItem.slice(7)).join()");
    const synced = ids => p.ev(`import('/src/labs/labs.ts').then(l => !l.sharedShelfOn() ||
      JSON.parse(localStorage.getItem('planx-shared-home-v1'))?.folders.map(f => f.id).join() === '${ids}')`);
    await until(() => synced('a,b,c'), 'initial folders saved');
    const folder = id => '[data-shelf-item="folder:' + id + '"]';
    const [ax, ay] = await p.at(folder('a')), [bx] = await p.at(folder('b'));
    await p.drag(await p.at(folder('c')), [(ax + bx) / 2, ay]);
    expect(await order(), 'insert between folders').toBe('a,c,b');
    await until(() => synced('a,c,b'), 'manual order saved');
    await p.click(await p.at('.shelf-sort-trigger'));
    await p.click(await p.at('.shelf-sort-menu .menu-item:nth-child(4) button'));
    expect(await p.ev("localStorage.getItem('planx-shelf-sort')"), 'boards sorted by title').toBe('title');
    expect(await order(), 'folder order independent of sort').toBe('a,c,b');
    await p.cdp('Page.reload');
    await until(() => p.ev("performance.getEntriesByType('navigation')[0]?.type === 'reload' && !!document.querySelector('.shelf-sort-trigger')"), 'shelf reloaded');
    expect(await order(), 'saved order').toBe('a,c,b');
    await p.ev(`document.querySelector('.book .tile-more').click()`);
    await until(() => p.rect('.book .tile-menu'), 'folder menu');
    await p.ev(`[...document.querySelectorAll('.book .tile-menu button')].find(b => b.textContent.includes('Переместить')).click()`);
    await until(() => p.rect('.move-row'), 'move dialog');
    expect(await p.ev("[...document.querySelectorAll('.move-row')].slice(1).map(el => el.textContent.trim()).join()"), 'same order in move dialog').toBe('a,c,b');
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
    expect(await p.ev(`[...document.querySelectorAll('.book .tile-more')].every(button =>
      getComputedStyle(button).opacity === '1' && Number(getComputedStyle(button.querySelector('img')).opacity) > 0)`),
      'folder menu dots visible without hover').toBe(true);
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
    await until(() => p.rect('.shelf-sort-trigger'), 'shelf ready');
    await until(() => p.ev("!!localStorage.getItem('planx-templates')"), 'starter folders installed');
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
    await p.waitForPanels();
    await until(() => p.ev(`(() => {
      const logo = document.querySelector('.topbar .logo'), r = logo.getBoundingClientRect();
      return logo.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    })()`), 'the logo is clickable');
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

  async 'the board logo opens home on middle click and allows the native link menu'(p) {
    await p.waitForPanels();
    const original = await p.ev('location.href');
    const home = await p.ev('location.origin + location.pathname');
    const [x, y] = await p.at('.topbar .logo');
    await p.mouse('mouseMoved', x, y);
    await sleep(250);
    await p.ev(`window.leftBoard = false;
      window.addEventListener('planx:leave', () => { window.leftBoard = true; }, {once:true});
      window.addEventListener('contextmenu', e => { window.logoMenu = e; }, {capture:true, once:true});`);
    const press = async (button, buttons) => {
      for (const type of ['mousePressed', 'mouseReleased']) {
        await p.cdp('Input.dispatchMouseEvent', { type, x, y, button, buttons: type === 'mousePressed' ? buttons : 0, clickCount: 1 });
      }
    };
    const tabs = async () => (await p.cdp('Target.getTargets')).targetInfos.filter(t => t.type === 'page');
    const existing = new Set((await tabs()).map(t => t.targetId));
    let opened;
    try {
      await press('middle', 4);
      await until(async () => {
        opened = (await tabs()).find(t => !existing.has(t.targetId) && t.url === home);
        return !!opened;
      }, 'home opened in a new tab');
    } finally {
      if (opened) {
        await p.cdp('Target.closeTarget', { targetId: opened.targetId });
        await until(async () => !(await tabs()).some(t => t.targetId === opened.targetId), 'home tab closed');
      }
    }
    await press('right', 2);
    expect(await p.ev("window.logoMenu?.target.closest('a[href]')?.href"), 'context menu targets home').toBe(home);
    expect(await p.ev('window.logoMenu.defaultPrevented'), 'browser menu allowed').toBe(false);
    expect(await p.ev('location.href'), 'still on this board').toBe(original);
    expect(await p.ev('window.leftBoard'), 'no leave event').toBe(false);
  },

  async 'one page for all: the shelf from a board by its logo, a board from the shelf, back by the browser, never loaded again'(p) {
    await p.ev(`planx.board.add(planx.editor.newItem('sticky', 0, 0, { id: 's', text: 'Здесь' }))`);
    const first = await p.ev('planx.conn.boardId ?? new URLSearchParams(location.search).get("board")');
    await sleep(1300);
    await p.ev('window.stillHere = 1');
    const bar = await p.rect('.topbar'), sep = await p.rect('.topbar .logo + .sep');
    const x = (bar.l + sep.l) / 2, y = bar.t + bar.h / 2;
    const word = '.topbar .logo.to-shelf > span';
    const chevron = () => p.ev(`getComputedStyle(document.querySelector('${word}'), '::before').opacity`);
    const separator = () => p.ev("getComputedStyle(document.querySelector('.topbar .logo + .sep')).opacity");
    const title = await p.rect('.topbar .title-input');
    const start = await p.rect(word);
    expect(await chevron(), 'no chevron at rest').toBe('0');
    await p.mouse('mouseMoved', x, y);
    await until(async () => await chevron() === '0.78' && await separator() === '0', 'home chevron fades in and separator fades out');
    expect((await p.rect(word)).l - start.l, 'logo slides right').toBe(8);
    expect((await p.rect('.topbar .title-input')).l, 'title stays put').toBe(title.l);
    expect((await p.rect('.topbar .logo + .sep')).l, 'separator stays put').toBe(sep.l);
    await p.mouse('mouseMoved', x, bar.b + 20);
    await until(async () => await chevron() === '0' && await separator() === '1', 'home chevron fades out and separator returns');
    expect((await p.rect(word)).l, 'logo returns').toBe(start.l);
    for (const [cx, cy] of [[bar.l + 2, y], [sep.l - 2, y], [x, bar.t + 1], [x, bar.b - 1]]) {
      expect(await p.ev(`!!document.elementFromPoint(${cx}, ${cy})?.closest('.logo.to-shelf')`), 'logo reaches every edge').toBe(true);
    }
    await p.click([bar.l + 2, y]);
    await sleep(800);
    expect([await p.ev('location.search'), !!(await p.rect('.shelf-page')), await p.ev('window.stillHere')].join(), 'the shelf, the page the same').toBe(',true,1');
    const cover = `.card-cover[href*="${first}"]`;
    await p.ev(`document.querySelector('${cover}').scrollIntoView({block:'center'})`);
    await p.click(await p.at(cover));
    await sleep(800);
    expect([await p.ev('location.search'), await p.ev(`!!planx.board.get('s')`), await p.ev('window.stillHere')].join(), 'the board again').toBe(`?board=${first},true,1`);
    await p.ev('history.back()');
    await sleep(800);
    expect([await p.ev('location.search'), !!(await p.rect('.shelf-page')), await p.ev('window.stillHere')].join(), 'back to the shelf').toBe(',true,1');
  },

  async 'the new board dialog opens by address, a board file dropped from the Finder gets focus on home and inside folders'(p) {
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
    const dropFile = (selector = '.shelf-page') => p.ev(`(async () => {
      const { encodeBoardFile } = await import('/src/collab/boardFile.ts');
      const Y = await import('/node_modules/.vite/deps/yjs.js'), { Board } = await import('/src/model/board.ts');
      const doc = new Y.Doc(), b = new Board(doc);
      b.replaceAll([{ id: 'x', type: 'sticky', x: 0, y: 0, w: 100, h: 100, z: 1, text: 'Из файла' }], [], 'Из Finder');
      const file = new File([encodeBoardFile(doc)], 'Переименовано в Finder.PLNT');
      const dt = new DataTransfer(); dt.items.add(file);
      const page = document.querySelector(${JSON.stringify(selector)});
      page.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }));
      // React can commit dragover after the first animation frame.
      const deadline = performance.now() + 1000;
      while (!document.querySelector('.shelf-drop') && performance.now() < deadline) {
        await new Promise(requestAnimationFrame);
      }
      window.dropHint = document.querySelector('.shelf-drop')?.textContent;
      window.folderLit = !!document.querySelector('.book.drop');
      page.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
    })()`);
    const importedFolder = () => p.ev(`import('/src/shelf/boards.ts').then(s =>
      s.readShelf().find(b => b.id === new URLSearchParams(location.search).get('board')).folder ?? null)`);
    const focused = () => p.ev(`document.activeElement.matches('.card-cover[data-imported]')`);
    await dropFile();
    await until(focused, 'the imported card has focus');
    expect(await p.ev("document.activeElement.querySelector('.book-name').textContent"), 'renamed in Finder').toBe('Переименовано в Finder');
    expect(await p.ev('location.search'), 'no automatic navigation').toBe('');
    expect(await p.ev('window.dropHint')).toBe('Отпустите, чтобы добавить доску');
    const ring = () => p.ev(`(() => { const s = getComputedStyle(document.activeElement); return [s.outlineStyle, s.outlineWidth, s.outlineOffset, s.outlineColor].join(); })()`);
    const droppedRing = await ring();
    expect(droppedRing.split(',').slice(0, 3).join(), 'visible focus outline').toBe('solid,2px,2px');
    await p.cdp('Page.bringToFront');
    await p.key('Tab', 'Tab', 9);
    await p.key('Tab', 'Tab', 9, 8);
    expect(await ring(), 'the same ring as keyboard focus').toBe(droppedRing);
    await p.key('Enter', 'Enter', 13);
    await until(() => p.ev("location.search.startsWith('?board=') && !!window.planx?.board?.list().length"), 'Enter opens the imported board');
    expect(await p.ev(`planx.board.list().map((i) => i.text).join()`), 'with what was in it').toBe('Из файла');
    expect(await p.ev('planx.board.title'), 'the renamed file also sets the canvas title').toBe('Переименовано в Finder');
    expect(await importedFolder(), 'a drop on the home page stays at the top').toBe(null);
    await p.ev(`(async () => {
      const s = await import('/src/shelf/boards.ts');
      s.addFolder('outer', { title: 'Проекты' });
      s.addFolder('inner', { title: 'Макеты', parent: 'outer' });
      history.back();
    })()`);
    const outer = '[data-shelf-item="folder:outer"]';
    await until(() => p.rect(outer), 'a folder on the home page');
    await dropFile(outer);
    await until(focused, 'a board dropped onto a folder also gets focus in the home list');
    expect(await p.ev('window.folderLit')).toBe(true);
    expect(await p.ev(`import('/src/shelf/boards.ts').then(s =>
      s.readShelf().find(b => 'board:' + b.id === document.activeElement.dataset.shelfItem).folder)`)).toBe('outer');
    await p.key('Tab', 'Tab', 9);
    expect(!!await focused(), 'Tab leaves the imported card').toBe(false);
    await p.ev(`import('/src/route.ts').then(({navigate}) => navigate('/?folder=inner'))`);
    await until(shelfReady, 'the nested folder is ready for a file drop');
    await dropFile();
    await until(focused, 'the new card gets focus inside the nested folder');
    expect(await p.ev('location.search'), 'the open folder stays in view').toBe('?folder=inner');
    expect(await p.ev('window.dropHint')).toBe('Отпустите, чтобы добавить доску');
    expect(await ring(), 'the same focus ring as on home').toBe(droppedRing);
    await p.key('Enter', 'Enter', 13);
    await until(() => p.ev("location.search.startsWith('?board=') && !!window.planx?.board?.list().length"), 'Enter opens the board from the nested folder');
    expect(await importedFolder(), 'the file belongs to the open nested folder').toBe('inner');
    const importedId = await p.ev("new URLSearchParams(location.search).get('board')");
    await p.ev('history.back()');
    await until(() => p.rect(`[data-shelf-item="board:${importedId}"]`), 'the imported board appears inside the folder');
    expect(await p.ev('location.search')).toBe('?folder=inner');
    await p.cdp('Page.removeScriptToEvaluateOnNewDocument', { identifier });
  },
};
