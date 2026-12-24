import { expect, sleep, until } from '../lib.mjs';

async function place(p, name) {
  await p.waitForPanels();
  await p.ev('planx.editor.cam = {x:0,y:0,z:1}; planx.editor.camChanged()');
  await p.click(await p.at('.tools [data-key="objects"]'));
  await p.click(await p.row(name));
  await p.click([600, 400]);
  await until(() => p.rect('.web-dialog'), name);
}

async function enter(p, selector, value) {
  await p.ev(`(() => {
    const field = document.querySelector(${JSON.stringify(selector)});
    const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value').set;
    setter.call(field, ${JSON.stringify(value)});
    field.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
}

async function context(p, x, y) {
  for (const type of ['mousePressed', 'mouseReleased']) {
    await p.cdp('Input.dispatchMouseEvent', { type, x, y, button: 'right', buttons: type === 'mousePressed' ? 2 : 0, clickCount: 1 });
  }
  await sleep(210);
}

async function params(p, x, y) {
  await context(p, x, y);
  await p.click(await p.row('Параметры'));
}

const object = 'planx.board.list().find(it => it.webObject)?.webObject';
async function twice(p) {
  for (let n = 0; n < 2; n++) {
    await p.mouse('mousePressed', 600, 400);
    await p.mouse('mouseReleased', 600, 400);
    await sleep(65);
  }
  await sleep(220);
}

export const checks = {
  async 'Mermaid converts sequence messages, actors, nested alternatives and a self-call'(p) {
    const code = ['sequenceDiagram', 'autonumber', 'actor A as Visitor', 'participant B as Desk',
      'rect rgb(234,245,255)', 'Note over A,B: Ticket', 'A->>+B: Book', 'alt Available',
      'B->>B: Issue', 'B-->>-A: Ready', 'else Sold out', 'opt Waiting list', 'B-->>A: Wait',
      'end', 'end', 'end'].join('\n');
    await place(p, 'Текстовая диаграмма');
    await enter(p, '.web-dialog textarea', code);
    await until(() => p.rect('.diagram-preview img'), 'sequence preview', 8000);
    await p.click(await p.at('.web-dialog .primary'));
    await sleep(350);
    const { x, y } = await p.ev('planx.editor.toScreen({x:600,y:400})');
    await context(p,x,y);
    await p.click(await p.row('Преобразовать в объекты'));
    await until(() => p.ev('planx.board.linkList().length === 4'), 'editable messages', 8000);
    expect(await p.ev('planx.board.linkList().filter(l=>l.dash).length'), 'two replies').toBe(2);
    expect(await p.ev('planx.board.list().filter(i=>i.aboveLine).length'), 'attached captions').toBe(4);
    expect(await p.ev('planx.board.list().filter(i=>i.type==="ellipse").map(i=>i.text).join()'), 'numbering').toBe('1,2,3,4');
    expect(await p.ev('planx.board.linkList().some(l=>l.from===l.to && l.via?.length===2)'), 'return bend').toBe(true);
    expect(await p.ev('new Set(planx.board.list().flatMap(i=>i.gp||[])).size'), 'participant groups').toBe(2);
    expect(await p.ev('planx.board.list().some(i=>i.type==="rect" && i.color==="#eaf5ff")'), 'phase behind links').toBe(true);
    const handle = () => p.ev("(async () => (await import('/src/labs/multi.ts')).groupHandle(planx.editor))()");
    const desk = () => p.ev("planx.board.list().find(i => i.text === 'Desk')");
    const fixed = () => p.ev(`JSON.stringify(planx.board.list().filter(i=>['header','number','tab'].includes(i.sequence?.role))
      .map(i=>[i.id,i.w,i.h,i.fs]))`);
    const oldSizes = await fixed();
    const paper = () => p.ev("planx.board.list().find(i=>i.sequence?.role==='paper')");
    const original = await paper();
    const begin = await desk(), grip = await handle(), count = await p.ev('planx.board.list().length');
    expect(!!grip, 'sequence handle without enabling group scaling').toBe(true);
    const corner = [grip.x+6, grip.y+6];
    await p.drag(corner, [corner[0]+48,corner[1]]);
    expect(await fixed(), 'free resize preserves the size of headers, badges and tabs').toBe(oldSizes);
    expect((await desk()).x > begin.x, 'column spacing grows').toBe(true);
    expect((await paper()).h, 'horizontal drag changes width only by default').toBe(original.h);
    await p.key('z','KeyZ',90,4);
    expect((await desk()).x, 'one undo restores spacing').toBe(begin.x);
    await p.drag(corner, [corner[0]+48,corner[1]], { modifiers:8 });
    const resized = await paper();
    expect(resized.w > original.w, 'Shift grows the diagram').toBe(true);
    expect(resized.h / original.h, 'Shift keeps proportions without group scaling').toBeNear(resized.w / original.w, 0.001);
    expect(await fixed(), 'proportional resize also preserves fixed elements').toBe(oldSizes);
    await p.key('z','KeyZ',90,4);

    // Deleting the white rectangle must not turn a complete sequence into a generic group.
    await p.ev("planx.board.remove([planx.board.list().find(i=>i.sequence?.role==='paper').id])");
    await p.key('a','KeyA',65,4);
    expect(!!await handle(), 'no background required for the special resize handle').toBe(true);
    const multi = enabled => p.ev("import('/src/labs/labs.ts').then(m=>m.setLab('multi',"+enabled+"))");
    await multi(true);
    const loopX = () => p.ev("planx.board.linkList().find(l=>l.from===l.to).via[0].x");
    const oldX = await loopX(), right = await handle();
    const edge = [right.x+6, right.y-80];
    await p.drag(edge, [edge[0]+65,edge[1]]);
    expect((await desk()).x > begin.x, 'side resize spreads columns without the paper').toBe(true);
    expect(await fixed(), 'number badges, actors, headers and tabs keep their size').toBe(oldSizes);
    expect(await loopX() > oldX, 'return bend follows the lifeline').toBe(true);
    await p.key('z','KeyZ',90,4);
    expect(await loopX(), 'undo also restores the self-call').toBe(oldX);
    await multi(false);
    await p.key('z','KeyZ',90,4);
    expect(await p.ev('planx.board.list().length'), 'the background can be restored').toBe(count);

    await p.ev(`planx.editor.setSelection(planx.board.list().map(it => it.id)); planx.editor.cam = {x:${600-begin.x-begin.w/2},y:${240-begin.y-begin.h/2},z:1}; planx.editor.camChanged()`);
    await p.drag([600,240],[624,280]);
    expect((await desk()).y, 'a complete diagram moves freely').toBe(Math.round(begin.y+40));
    expect(!!await p.rect('.message-pop'), 'no hint for a whole diagram').toBe(false);
    await p.key('z','KeyZ',90,4);
    await p.ev('planx.editor.setSelection([])');
    await p.drag([600,240],[650,243]);
    expect((await desk()).y, 'small pointer wobble ignored').toBe(begin.y);
    expect((await desk()).x > begin.x, 'column moved').toBe(true);
    expect(!!await p.rect('.message-pop'), 'no hint for horizontal drag').toBe(false);
    await p.key('z','KeyZ',90,4);
    await p.drag([600,240],[600,290]);
    expect((await desk()).y, 'vertical drag blocked').toBe(begin.y);
    expect(await p.ev("document.querySelector('.message-pop')?.textContent.includes('Option')"), 'first blocked drag explains Option').toBe(true);
    await p.click(await p.at('.message-pop .primary'));
    await p.drag([600,240],[600,195]);
    expect(!!await p.rect('.message-pop'), 'hint is shown once').toBe(false);
    await p.drag([600,240],[600,291],{ modifiers:1 });
    expect((await desk()).y, 'Option unlocks vertical movement').toBe(begin.y+51);
    expect(await p.ev('planx.board.list().length'), 'does not duplicate').toBe(count);
    await p.key('z','KeyZ',90,4);
    await p.ev(`planx.editor.setSelection(['${begin.id}'])`);
    expect(await handle(), 'no handle for a single participant').toBe(null);
    await p.key('ArrowUp','ArrowUp',38);
    expect((await desk()).y, 'keyboard movement also respects the axis').toBe(begin.y);
    await p.key('ArrowDown','ArrowDown',40,1);
    expect((await desk()).y, 'Option with arrow keys').toBe(begin.y+1);
    await p.key('z','KeyZ',90,4);
    await p.key('z','KeyZ',90,4);
    expect(await p.ev(object + '?.code'), 'one undo restores the code').toBe(code);
  },

  async 'Mermaid converts a large flowchart at natural scale with frame and symbol colours'(p) {
    const code = ['flowchart TB','subgraph S[Release]','A{{Build}} --> B[Send]','end',
      'B --> C --> D --> E --> F --> G --> H --> I --> J --> K',
      'style A fill:#ffcc33,stroke:#005577,color:#003355'].join('\n');
    await place(p, 'Текстовая диаграмма');
    await enter(p, '.web-dialog textarea', code);
    await until(() => p.rect('.diagram-preview img'), 'diagram preview', 8000);
    await p.click(await p.at('.web-dialog .primary'));
    const item = await p.ev('planx.board.list().find(i=>i.webObject)');
    expect(item.h > 900, 'no fixed size cap').toBe(true);
    await until(() => p.ev('planx.editor.cam.z < 1'), 'board zoomed out', 3000);
    await sleep(320);
    const { x, y } = await p.ev('planx.editor.toScreen({x:600,y:400})');
    await context(p,x,y);
    await p.click(await p.row('Преобразовать в объекты'));
    await until(() => p.ev("planx.board.list().some(i=>i.shape==='longHexagon')"), 'preparation symbol', 8000);
    const a = await p.ev("planx.board.list().find(i=>i.shape==='longHexagon')");
    expect([a.color,a.sc,a.tc].join(), 'explicit fill, stroke and text').toBe('#ffcc33,#005577,#003355');
    const frame = await p.ev("planx.board.list().find(i=>i.type==='frame')");
    expect([frame.color,frame.sc].join(), 'cluster palette').toBe('#fdf4ff,#e879f9');
    expect(await p.ev("planx.board.list().find(i=>i.text==='Send').fs >= 13"), 'readable at 100%').toBe(true);
    expect(await p.ev("planx.board.linkList().every(l=>l.style==='elbow')"), 'editable elbow lines').toBe(true);
  },

  async 'Mermaid converts decisions into live connectors, editable labels and a single undo'(p) {
    const code = 'flowchart LR\n A[Write a draft] --> B{Approved?}\n B -->|Yes| C[Publish]\n B -->|No| D[Revise]';
    await place(p, 'Текстовая диаграмма');
    await enter(p, '.web-dialog textarea', code);
    await until(() => p.rect('.diagram-preview img'), 'diagram preview', 8000);
    await p.click(await p.at('.web-dialog .primary'));
    await context(p, 600, 400);
    await p.click(await p.row('Преобразовать в объекты'));
    await until(() => p.ev('planx.board.linkList().length === 3'), 'native links', 8000);
    expect(await p.ev('planx.board.linkList().every(l => l.scaleWithZoom)'), 'every new connector scales').toBe(true);
    expect(await p.ev("planx.board.list().filter(i => i.type === 'rect' && !i.webObject && !i.joint).length"), 'native rectangles').toBe(3);
    expect(await p.ev("planx.board.list().find(i => i.shape === 'rhombus')?.text"), 'decision').toBe('Approved?');
    expect(await p.ev("planx.board.list().filter(i => i.type === 'rect' && i.joint).map(i => i.text).sort().join()"), 'condition boxes').toBe('No,Yes');
    expect(await p.ev('planx.editor.selection.size'), 'all parts selected').toBe(9);
    await p.key('z','KeyZ',90,4);
    expect(await p.ev(object + '?.code'), 'one undo restores Mermaid').toBe(code);
    expect(await p.ev('planx.board.linkList().length'), 'no leftover edges').toBe(0);
  },

  async 'Mermaid converts sloping sides and keeps white line captions above a dragged frame'(p) {
    const code = ['flowchart LR','subgraph F[Гости]','W{Есть места?} -->|Да| X[/Выдать билеты/]',
      'W -->|Нет| Y[Лист ожидания]','Y -. Отмена брони .-> W','end','style F fill:#effbf6,stroke:#81cdb6'].join('\n');
    await place(p, 'Текстовая диаграмма');
    await enter(p, '.web-dialog textarea', code);
    await until(() => p.rect('.diagram-preview img'), 'diagram preview', 8000);
    await p.click(await p.at('.web-dialog .primary'));
    await context(p, 600, 400);
    await p.click(await p.row('Преобразовать в объекты'));
    await until(() => p.ev('planx.board.linkList().length === 3'), 'converted links', 8000);
    await p.click([120, 710]);
    const items = await p.ev('planx.board.list()');
    const frame = items.find(i => i.type === 'frame'), labels = items.filter(i => i.joint);
    expect(labels.map(i=>i.text).sort().join(), 'all edge labels').toBe('Да,Нет,Отмена брони');
    expect(labels.every(i => i.type === 'rect' && i.color === '#ffffff' && frame.members.includes(i.id)), 'white boxes in frame').toBe(true);
    const sizes = items.flatMap(i => [i.fs, i.sw, i.rad, i.w, i.h]);
    sizes.push(...await p.ev('planx.board.linkList().map(l=>l.lw)'));
    expect(sizes.every(n => n == null || n === Number(n.toFixed(1))), 'editable sizes in tenths').toBe(true);
    const tickets = items.find(i=>i.text === 'Выдать билеты');
    expect(Math.abs(tickets.parallelogramSlope - .25) < .001, 'original sides').toBe(true);
    const x = frame.x + 14, y = frame.y + 14;
    await p.drag([x,y], [x+65,y+45]);
    const after = await p.ev(`import('/src/editor/frames.ts').then(m => m.stacked(planx.board, planx.board.list()))`);
    const pos = id => after.findIndex(i=>i.id === id);
    const index = pos(frame.id), dx = after[index].x-frame.x, dy = after[index].y-frame.y;
    expect(dx > 30 && dy > 20, 'frame moved').toBe(true);
    for (const label of labels) {
      const next = after[pos(label.id)];
      expect(pos(label.id) > index, 'caption above the fill').toBe(true);
      expect(Math.hypot(next.x-label.x-dx, next.y-label.y-dy) < 1, 'caption travelled with its connector').toBe(true);
    }
  },

  async 'old converted sizes are short in both text controls without changing the board'(p) {
    await p.waitForPanels();
    await p.ev(`(() => {
      const e = planx.editor;
      e.cam = {x:0,y:0,z:1}; e.camChanged();
      e.board.add(e.newItem('text', 340, 320, {id:'title', text:'Заголовок', fs:18.000629921259844, w:300, h:32}));
      e.setSelection(['title']);
    })()`);
    await until(() => p.rect('.bar.panel .item-menu'), 'title selected');
    await p.itemMenu('Параметры');
    await until(() => p.rect('.params-size'), 'text settings');
    expect(await p.ev("document.querySelector('.params-size').textContent"), 'compact size in settings').toBe('18');
    await p.escape();
    await p.ev("planx.editor.startEditing('title', null, 'end')");
    const size = '.tfmt button[aria-label^="Размер"]';
    await until(() => p.rect(size), 'font size in the text toolbar', 3500);
    expect(await p.ev(`document.querySelector('${size}').textContent`), 'compact font in the toolbar').toBe('18');
    expect(await p.ev("planx.board.get('title').fs"), 'no rewrite on selection').toBe(18.000629921259844);
  },

  async 'Mermaid converts frames and compound symbols and edits their text'(p) {
    await place(p, 'Текстовая диаграмма');
    await enter(p, '.web-dialog textarea', '---\ntitle: Архив\n---\nflowchart LR\n subgraph S[Группа]\n A@{ shape: docs, label: "Файлы" } -.-> B[(База)]\n end');
    await until(() => p.rect('.diagram-preview img'), 'vector preview', 8000);
    await p.click(await p.at('.web-dialog .primary'));
    await context(p, 600, 400);
    await p.click(await p.row('Преобразовать в объекты'));
    await until(() => p.ev("planx.board.list().some(i => i.vectorParts)"), 'vector parts', 8000);
    const doc = await p.ev("planx.board.list().find(i=>i.vectorParts)");
    expect(doc.text,'editable caption').toBe('Файлы');
    expect(doc.vectorParts.length,'stacked paths').toBe(3);
    expect(await p.ev("planx.board.list().some(i=>i.type==='text' && i.text==='Архив')"), 'title').toBe(true);
    const frame = await p.ev("planx.board.list().find(i=>i.type==='frame')");
    expect(frame.members.length, 'two symbols and the title').toBe(3);
    expect(frame.hideFrameTitle, 'no oversized plaque').toBe(true);
    const title = await p.ev("planx.board.list().find(i=>i.type==='text' && i.text==='Группа')");
    expect(frame.members.includes(title.id) && title.y >= frame.y && title.y < doc.y, 'title in frame header').toBe(true);
    expect(await p.ev("planx.board.list().some(i=>i.shape==='cylinder')"), 'database').toBe(true);
    expect(await p.ev('planx.board.linkList()[0].dash'), 'dotted line').toBe(true);
    await p.click([300,710]);
    for (let i = 0; i < 2; i++) {
      await p.mouse('mousePressed', doc.x + doc.w/2,doc.y + doc.h/2);
      await p.mouse('mouseReleased', doc.x + doc.w/2,doc.y + doc.h/2);
      await sleep(70);
    }
    await until(() => p.ev('planx.editor.editingId === ' + JSON.stringify(doc.id)), 'double-click edits the caption');
    await p.escape();
  },

  async 'Mermaid renders live, handles mistakes and reopens the saved source'(p) {
    await place(p, 'Текстовая диаграмма');
    expect(await p.ev("document.querySelector('.web-dialog h2').textContent"), 'Russian diagram name').toBe('Текстовая диаграмма');
    await enter(p, '.web-dialog textarea', 'noSuchDiagram\n hello');
    await until(() => p.rect('.diagram-preview [role=alert]'), 'invalid diagram message');
    expect(await p.ev("document.querySelector('.web-dialog .primary').disabled"), 'invalid diagram disabled').toBe(true);
    await enter(p, '.web-dialog textarea', 'flowchart LR\n A[План] --> B[Готово]');
    await until(() => p.rect('.diagram-preview img'), 'flowchart preview', 8000);
    await p.click(await p.at('.web-dialog .primary'));
    expect(await p.ev(object + ".preview.startsWith('data:image/png;base64,')"), 'rasterised locally').toBe(true);
    await twice(p);
    expect(await p.ev("document.querySelector('.web-dialog textarea')?.value"), 'editable on double-click').toBe('flowchart LR\n A[План] --> B[Готово]');
    await enter(p, '.web-dialog textarea', 'sequenceDiagram\n Alice->>Bob: Hi');
    await until(() => p.rect('.diagram-preview img'), 'sequence diagram');
    await p.click(await p.at('.web-dialog .primary'));
    expect(await p.ev(object + '.code'), 'edited diagram').toBe('sequenceDiagram\n Alice->>Bob: Hi');
    expect(await p.ev('planx.board.list().filter(i=>i.webObject).length'), 'same object').toBe(1);
  },

  async 'iframe failure card opens the original address and ignores stale failures'(p) {
    await p.cdp('Network.enable');
    await p.cdp('Network.setBlockedURLs', { urls: ['*example.invalid*'] });
    await place(p, 'Встраивание');
    const url = 'https://example.invalid/site?q=1#about';
    await enter(p, '.web-dialog textarea', url);
    await p.click(await p.at('.web-dialog .primary'));
    const name = () => p.ev("document.querySelector('.live-site iframe')?.name");
    const report = (id, reason) => p.ev(`window.dispatchEvent(new CustomEvent('planx:embed-failed', {
      detail: {name:${JSON.stringify(id)}, reason:${JSON.stringify(reason)}}
    }))`);
    const token = await name();
    await report('plan-embed-unrelated', 'blocked');
    expect(await name(), 'another frame is unaffected').toBe(token);
    await report(token, 'blocked');
    await until(() => p.rect('.site-fallback a'), 'blocked card');
    expect(await p.ev("document.querySelector('.site-fallback a').href"), 'the saved address is used').toBe(url);
    expect(await p.ev("document.querySelector('.site-fallback a').textContent"), 'Russian action').toBe('Открыть в браузере');
    await p.click([120,400]);
    await until(() => p.rect('.live-site.passive .site-fallback'), 'passive card remains');
    await twice(p);
    expect(!!await p.rect('.site-fallback a'), 'reopen card without another blocked request').toBe(true);
    await p.ev(`(() => {
      const it=planx.board.list().find(i=>i.webObject);
      planx.board.update(it.id,{webObject:{kind:'embed',url:'https://example.invalid/replaced'}});
    })()`);
    await until(async () => !await p.rect('.live-site'), 'wait for deliberate activation of a changed address');
    await sleep(350);
    await twice(p);
    const next = await name();
    await report(token, 'blocked');
    expect(await name(), 'late failure ignored').toBe(next);
    await report(next, 'failed');
    await until(() => p.rect('.site-fallback a'), 'network failure');
    expect(await p.ev("document.querySelector('.site-fallback span').textContent"), 'no false claim of a ban').toBe('Не удалось загрузить сайт на доске.');
    await p.click(await p.at('.site-actions button'));
    await sleep(350);
    await twice(p);
    await until(() => p.rect('.live-site iframe'), 'network error can be retried');
  },

  async 'iframe uses only HTTPS src, requires interaction and leaves the board editable'(p) {
    await p.cdp('Network.enable');
    await p.cdp('Network.setBlockedURLs', { urls: ['*example.invalid*'] });
    await place(p, 'Встраивание');
    const value = '<iframe allow="camera" src="https://example.invalid/demo?a=1&amp;b=2" onload="alert(1)"></iframe>';
    for (const bad of ['javascript:alert(1)', '<iframe srcdoc="hi" src="https://example.invalid"></iframe>']) {
      await enter(p, '.web-dialog textarea', bad);
      expect(await p.ev("document.querySelector('.web-dialog .primary').disabled"), 'unsafe markup refused').toBe(true);
    }
    await enter(p, '.web-dialog textarea', value);
    await p.click(await p.at('.web-dialog .primary'));
    expect(await p.ev(object + '.url'), 'only src saved').toBe('https://example.invalid/demo?a=1&b=2');
    expect(await p.ev("document.querySelector('.live-site iframe')?.sandbox.value"), 'fixed sandbox').toBe('allow-scripts');
    await p.ev("window.openedSite = document.querySelector('.live-site iframe'); void 0");
    const samePage = () => p.ev("document.querySelector('.live-site iframe') === window.openedSite");
    await p.click([150, 400]);
    expect(await samePage(), 'outside click keeps the page mounted').toBe(true);
    expect(await p.ev("document.querySelector('.live-site').inert"), 'passive page cannot receive focus').toBe(true);
    expect(await p.ev("document.elementFromPoint(600, 400).matches('.board-canvas')"), 'board receives clicks').toBe(true);
    expect(await p.ev(`(() => {
      const c = planx.editor.canvas, k = c.width / c.clientWidth;
      return c.getContext('2d').getImageData(600*k,400*k,1,1).data[3];
    })()`), 'address card does not conceal the page').toBe(0);
    const before = await p.rect('.live-site');
    await p.drag([600, 400], [664, 430]);
    await sleep(250);
    const moved = await p.rect('.live-site');
    expect(moved.l > before.l + 50 && moved.t > before.t + 20, 'passive site follows drag').toBe(true);
    await twice(p);
    expect(await samePage(), 'drag and double-click preserve the page').toBe(true);
    expect(await p.ev("!document.querySelector('.live-site').inert && !!document.querySelector('.site-actions')"), 'interactive again').toBe(true);
    await p.escape();
    await until(() => p.rect('.live-site.passive'), 'back on canvas');
    expect(await samePage(), 'Escape leaves the page visible').toBe(true);
    await twice(p);
    expect(!!await p.rect('.site-actions'), 'opens by double-click').toBe(true);
    await p.ev(`(() => {
      const item = planx.board.list().find(i => i.webObject);
      planx.board.update(item.id, {webObject: {kind:'embed', url:'https://example.invalid/changed'}});
    })()`);
    await until(async () => !(await p.rect('.live-site')), 'changed addresses wait for another local activation');
    await sleep(400);
    await twice(p);
    await p.click(await p.at('.site-actions button'));
    expect(!!await p.rect('.live-site.passive iframe'), 'Done leaves the page visible').toBe(true);
    await params(p, 600, 400);
    expect(!!await p.rect('.params-pop .shadow-toggle'), 'shadow available').toBe(true);
    await p.escape();
    await p.ev("import('/src/i18n/english.ts').then(m=>m.setLocale('en'))");
    await sleep(250);
    await place(p, 'Embed');
    expect(await p.ev("document.querySelector('.web-dialog label').textContent.includes('Link or iframe code')"), 'English editor').toBe(true);
    await enter(p, '.web-dialog textarea', 'https://example.invalid/second');
    await p.click(await p.at('.web-dialog .primary'));
    expect(await p.ev("document.querySelectorAll('.live-site iframe').length"), 'previous site is still visible').toBe(2);
    await p.click([125, 400]);
    await p.ev("planx.board.remove(planx.board.list().filter(i=>i.webObject).map(i=>i.id))");
    await until(async () => !(await p.rect('.live-site')), 'removed sites unload');
    await p.ev('planx.board.undo()');
    await sleep(260);
    expect(await p.ev("planx.board.list().filter(i => i.webObject).length"), 'undo restores both cards').toBe(2);
    expect(await p.rect('.live-site'), 'undo does not open URLs').toBe(null);
    await p.ev("import('/src/i18n/english.ts').then(m=>m.setLocale('ru'))");
  },

  async 'table colours follow the selected cells and reset by direction on the whole table'(p) {
    await p.waitForPanels();
    await p.ev(`(() => {
      const e = planx.editor;
      e.cam = {x:0,y:0,z:1}; e.camChanged();
      e.board.add(e.newItem('table', 300, 240, {id:'grid', cols:[100,100,100,100], rows:[50,50,50,50],
        w:400,h:200,cells:Array(16).fill(''),sc:'green',vc:'gray'}));
      e.setSelection(['grid']); e.pickCell(5,'one'); e.pickCell(10,'range');
    })()`);
    const pick = async name => p.click(await p.at('.table-colors [aria-label="' + name + '"]'));
    const lines = color => p.ev(`import('/src/labs/tableGrid.ts').then(m => m.gridRuns(planx.board.get('grid'))
      .filter(l=>l.color==='${color}').map(l=>[l.at,l.start,l.end].join()).join('|'))`);
    await params(p, 445, 316);
    expect(await p.rect('.table-size'), 'no dimensions for cells').toBe(null);
    await pick('Вертикальные линии: blue');
    await pick('Горизонтальные линии: red');
    await pick('Фон ячеек: yellow');
    expect(await lines('blue'), 'only vertical edges of the selected block').toBe('100,50,150|200,50,150|300,50,150');
    expect(await lines('red'), 'only horizontal edges of the selected block').toBe('50,100,300|100,100,300|150,100,300');
    expect(await p.ev("planx.board.get('grid').cellFmt.flatMap((f,i)=>f?.bg==='yellow'?[i]:[]).join()"), 'fill').toBe('5,6,9,10');
    await p.escape();
    await p.click([180,490]);
    await params(p, 445, 316);
    expect(!!await p.rect('.table-size'), 'whole table includes dimensions').toBe(true);
    await pick('Вертикальные линии: purple');
    expect(await lines('blue'), 'whole column strokes clear overrides').toBe('');
    expect(await lines('red'), 'horizontal overrides survive').toBe('50,100,300|100,100,300|150,100,300');
    await pick('Фон ячеек: teal');
    expect(await p.ev("planx.board.get('grid').cellFmt.filter(f=>f?.bg==='teal').length"), 'all cells').toBe(16);
  },

  async 'table size from the context menu preserves cells and warns before deleting content'(p) {
    await p.waitForPanels();
    await p.ev(`(() => {
      const e = planx.editor;
      e.cam = {x:0,y:0,z:1}; e.camChanged();
      e.board.add(e.newItem('table', 300, 240, {id:'grid', cols:[120,120], rows:[48,48], w:240,h:96,cells:['A','B','C','D']}));
      e.setSelection([]);
    })()`);
    await params(p, 355, 278);
    const palette = await p.rect('.table-colors'), fields = await p.rect('.table-dimensions');
    expect((await p.rect('.params-pop')).w, 'standard properties width').toBeNear(await p.ev("parseFloat(getComputedStyle(document.querySelector('.params-pop')).getPropertyValue('--k')) * 376"), 2);
    expect(fields.t > palette.b, 'size controls follow the palettes').toBe(true);
    expect(await p.ev("getComputedStyle(document.querySelector('.table-size')).borderTopWidth"), 'divider').toBe('1px');
    expect(fields.w < palette.w * .55, 'compact size controls').toBe(true);
    expect((await p.rect('.table-size .primary')).w, 'button matches both inputs').toBeNear(fields.w,1);
    const field = name => '.table-size input[aria-label="' + name + '"]';
    const submit = async () => p.click(await p.at('.table-size .primary'));
    const [x, y] = await p.at(field('Столбцы'));
    await p.drag([x, y], [x + 20, y], {steps: 5});
    await p.drag([x, y], [x - 8, y], {steps: 2});
    await p.click(await p.at(field('Ряды') + ' + .number-steps button:first-child'));
    expect(await p.ev("planx.editor.tablePreview('grid').cells.length"), 'live preview grows').toBe(15);
    expect(await p.ev("planx.board.get('grid').cells.length"), 'only applies the draft on submit').toBe(4);
    await submit();
    expect(await p.ev("planx.board.get('grid').cells[6]"), 'cell D kept at second row and column').toBe('D');
    expect(await p.ev("planx.board.get('grid').cells.length"), 'new dimensions').toBe(15);
    await enter(p, field('Ряды'), '1');
    expect(await p.ev("planx.editor.tablePreview('grid').rows.length"), 'live preview shrinks').toBe(1);
    await submit();
    expect(!!await p.rect('.table-size [role=alert]'), 'warns on data loss').toBe(true);
    expect(await p.ev("planx.board.get('grid').rows.length"), 'has not removed data').toBe(3);
    await p.ev(`(() => {
      const cells = [...planx.board.get('grid').cells];
      cells[7] = 'E';
      planx.board.update('grid', { cells });
    })()`);
    await submit();
    expect(await p.ev("planx.board.get('grid').cells[7]"), 'rechecks data added after the first warning').toBe('E');
    await submit();
    expect(await p.ev("planx.board.get('grid').rows.length"), 'removed after confirmation').toBe(1);
    await enter(p, field('Ряды'), '4');
    await p.click([175, 600]);
    expect(await p.ev("!!planx.editor.tablePreview('grid')"), 'no preview after dismissal').toBe(false);
    expect(await p.ev("planx.board.get('grid').rows.length"), 'discarded draft').toBe(1);
  },
};
