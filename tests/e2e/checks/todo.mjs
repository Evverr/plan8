import { expect, sleep, until } from '../lib.mjs';

const field = '.todo-field:not([aria-hidden]) textarea';
const rows = p => p.ev('planx.board.list().find(it => it.todo).todo');
// The toolbar can mount before IndexedDB has restored the board.
async function reloadList(p) {
  await p.reload();
  await until(() => p.ev('planx.board.list().some(it => it.todo)'), 'restored to-do list');
}
const caretAtEnd = p => p.ev('(() => {const f = document.activeElement; return f.selectionStart === f.value.length && f.selectionEnd === f.value.length})()');
const enter = p => p.key('Enter', 'Enter', 13);
const type = (p, text) => p.cdp('Input.insertText', { text });

// Keep coordinate-based interactions on a fixed, compact card. The placement check uses the real defaults.
const compactList = `
  const e = planx.editor;
  e.cam = {x:0,y:0,z:1}; e.camChanged(); e.addTodo({x:541,y:373});
  const it = planx.board.list().find(i=>i.todo);
  planx.board.update(it.id, {x:400,y:200,w:282,h:346});
`;

export const checks = {
  async 'todo drag from Objects previews the list at the pointer before placement'(p) {
    await p.waitForPanels();
    await p.ev("planx.editor.cam = {x:0,y:0,z:.75}; planx.editor.camChanged()");
    await p.click(await p.at('.tools [data-key="objects"]'));
    await p.mouse('mousePressed', ...await p.row('Список дел'));
    await p.mouse('mouseMoved',680,410);
    await sleep(150);
    const ghost = '.obj-ghost.preview';
    const box = await p.rect(ghost);
    expect((box.l + box.r)/2, 'center x').toBeNear(680);
    expect((box.t + box.b)/2, 'center y').toBeNear(410);
    expect(await p.ev("getComputedStyle(document.querySelector('.obj-ghost.preview')).opacity"), 'half opacity').toBe('0.5');
    expect(await p.ev("planx.board.list().some(it => it.todo)"), 'preview only').toBeFalsy();
    await p.mouse('mouseReleased',680,410);
    await sleep(150);
    expect(await p.rect(ghost), 'preview removed').toBeFalsy();
    expect(await p.ev("planx.board.list().filter(it => it.todo).length"), 'one list placed').toBe(1);
  },

  async 'todo list in Objects: add, edit, check and delete a row'(p) {
    await p.waitForPanels();
    await p.ev("import('/src/labs/theme.ts').then(m => m.setDarkTheme(false))");
    await p.click(await p.at('.tools [data-key="objects"]'));
    expect(await p.ev(`import('/src/icons/icons.ts').then(({ICON_BY_ID}) => {
      const rows = [...document.querySelectorAll('.objects-menu [role=menuitem]')];
      return [['Список дел','complete-task-list'],['Голосование','like']].every(([title,id]) => {
        const row = rows.find(b => b.textContent.trim() === title);
        return row && [...row.querySelectorAll('svg.menu-icon path')].map(p => p.getAttribute('d')).join() ===
          ICON_BY_ID.get(id).paths.map(p => p.d).join();
      });
    })`), 'icons for a list and a poll').toBeTruthy();
    await p.click(await p.row('Список дел'));
    await p.click([600,400]);
    await until(() => p.ev('planx.board.list().some(it => it.todo)'), 'list placed');
    const [x,y,z,w,h] = await p.ev(`(() => {
      const e = planx.editor, it = planx.board.list().find(i => i.todo), r = e.canvas.getBoundingClientRect();
      const start = e.toScreen(it);
      return [start.x+r.left, start.y+r.top, e.cam.z, it.w, it.h];
    })()`);
    expect([w,h].join(), 'default list size').toBe('376,480');
    const at = (dx,dy) => [x + dx*z, y + dy*z];
    expect(await p.rect(field), 'no input on placement').toBeFalsy();
    for (const dx of [76,w-65]) {
      await p.mouse('mouseMoved', ...at(dx,35));
      await sleep(100);
      const preview = await p.rect('.todo-hover textarea');
      expect(preview?.w, 'full width over the first hint').toBeNear((w-88)*z);
      expect(preview?.t, 'same first line').toBeNear(y+22*z);
      expect(await p.ev("document.querySelector('.todo-hover textarea').placeholder"), 'canvas draws the hint only once').toBe('');
    }
    for (const dx of [w-65,39]) {
      await p.mouse('mouseMoved', ...at(dx,75));
      await sleep(100);
      expect(await p.rect('.todo-hover'), 'empty plus row never previews the first field').toBeFalsy();
    }
    await p.click(at(76,35));
    const input = await p.rect(field);
    expect(input?.w, 'input width').toBeNear((w-88)*z);
    expect(input?.t, 'input top').toBeNear(y+22*z);
    expect(await p.ev("document.activeElement.placeholder"), 'empty row').toBe('Сделать');
    expect(await p.ev("document.querySelector('.todo-more').disabled"), 'no actions yet').toBeTruthy();
    await p.mouse('mouseMoved', ...at(39,75));
    await sleep(100);
    expect(await p.rect('.todo-hover'), 'no second blank field while the first is focused').toBeFalsy();
    await type(p,'К');
    await sleep(220);
    expect(await p.ev("getComputedStyle(document.querySelector('.todo-more')).opacity"), 'actions after first letter').toBe('1');
    await type(p,'упить хлеб');
    await enter(p);
    expect((await rows(p))[0].text, 'saved').toBe('Купить хлеб');
    expect(await p.ev("document.activeElement.value"), 'Enter edits next item').toBe('');
    expect((await p.rect(field)).t, 'new row after Enter').toBeNear(y+62*z);
    await p.escape();
    await p.click(at(39,75));
    expect(await p.ev("document.activeElement.value"), 'plus focuses a blank row').toBe('');
    expect((await p.rect(field)).t, 'next row').toBeNear(y+62*z);
    await type(p, 'Молоко');
    await enter(p);
    await p.escape();
    await p.click(at(39,35));
    expect((await rows(p))[0].done, 'completed').toBeTruthy();
    await p.click(at(39,35));
    expect((await rows(p))[0].done, 'reopened').toBeFalsy();
    await p.click(at(76,35));
    await p.click(await p.at('button.todo-more'));
    expect(await p.ev("document.querySelector('.todo-menu').textContent.includes('Дублировать')"), 'no duplicate for task').toBeFalsy();
    await p.escape();
    await p.escape();
    await p.click(at(39,115));
    await type(p, 'Убрать');
    await enter(p);
    await p.escape();
    await p.click(at(76,115));
    await p.click(await p.at('button.todo-more'));
    await p.click(await p.row('Удалить'));
    expect((await rows(p)).length, 'one removed').toBe(2);
    await p.click(at(39,115));
    await enter(p);
    expect((await rows(p)).length, 'no empty row').toBe(2);
    await p.click(at(76,75));
    expect(await caretAtEnd(p), 'caret after a single word').toBeTruthy();
    await type(p,'!');
    await p.click(at(90,200));
    expect((await rows(p))[1].text, 'clicking outside saves the edit').toBe('Молоко!');
    await p.click(at(76,35));
    expect(await caretAtEnd(p), 'caret after the whole item').toBeTruthy();
    await type(p, '?');
    await p.escape();
    expect((await rows(p))[0].text, 'Escape cancels').toBe('Купить хлеб');
    await reloadList(p);
    expect((await rows(p)).map(row => row.text).join('/'), 'restored rows').toBe('Купить хлеб/Молоко!');
  },

  async 'todo hover, nested entry and Enter in the middle of a list'(p) {
    await p.waitForPanels();
    await p.ev(`(() => {
      ${compactList}
    })()`);
    const hover = async (x,y) => { await p.mouse('mouseMoved',400+x,200+y); await sleep(100); };
    const active = () => p.ev("document.activeElement.value");
    await p.click([470,235]);
    await type(p,'Один');
    await enter(p);
    await type(p,'Два');
    await enter(p);
    await enter(p);
    expect((await rows(p)).length, 'nothing stored for empty Enter').toBe(2);
    await hover(39,117);
    expect((await p.rect('.todo-hover textarea'))?.t,'plus hover').toBeNear(302);
    expect((await p.rect('.todo-hover textarea'))?.w,'full width over plus').toBe(194);
    expect(await p.ev("document.querySelector('.todo-hover textarea').placeholder"), 'no hint next to the plus').toBe('');
    await hover(270,115);
    expect((await p.rect('.todo-hover textarea'))?.w,'full width over right margin').toBe(194);
    await hover(170,115);
    expect((await p.rect('.todo-hover textarea'))?.t,'blank space hover').toBeNear(302);
    await p.cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
    await p.ev(`(() => {
      window.todoFades = [];
      window.fieldFades = [];
      document.addEventListener('transitionrun', function track(e) {
        if (e.propertyName !== 'opacity') return;
        const leaving = !!e.target.closest('.todo-fading');
        if (e.target.matches('.todo-more img')) window.todoFades.push(leaving ? 'out' : e.target.closest('.hot') ? 'hot' : 'in');
        if (e.target.matches('.todo-field textarea') && e.target.value === 'Один') window.fieldFades.push(leaving || e.target.style.opacity === '0' ? 'out' : 'in');
        if (window.todoFades.length === 3 && window.fieldFades.length === 2) document.removeEventListener('transitionrun', track);
      });
    })()`);
    await hover(90,35);
    expect(await p.ev("document.querySelector('.todo-hover textarea')?.value"),'hover text').toBe('Один');
    expect(await p.rect('.todo-hover .todo-more'),'hover actions').toBeTruthy();
    expect(await p.ev(`(() => {
      const ctx = planx.editor.canvas.getContext('2d');
      const pixel = y => Array.from(ctx.getImageData(570,y,1,1).data).join();
      return pixel(235) === pixel(480);
    })()`), 'hover leaves the row background unchanged').toBeTruthy();
    expect(await p.ev(`(() => {
      const duration = selector => parseFloat(getComputedStyle(document.querySelector('.todo-hover '+selector)).transitionDuration);
      return duration('textarea') > 0 && duration('textarea') < duration('.todo-more img');
    })()`),'field reacts faster than menu').toBeTruthy();
    const hoverBox = await p.rect('.todo-hover textarea');
    expect(hoverBox.w > 42 && hoverBox.w < 65, 'hover wraps one short word').toBeTruthy();
    const icon = await p.rect('.todo-hover .todo-more img');
    expect((icon.l + icon.r) / 2, 'short hover keeps the menu one pixel left of center').toBe(661);
    const opacity = () => p.ev("getComputedStyle(document.querySelector('.todo-hover .todo-more img')).opacity");
    await until(async () => await opacity() === '0.2', 'menu fades in on row hover', 2000);
    const border = () => p.ev("getComputedStyle(document.querySelector('.todo-hover textarea')).opacity");
    expect(await border(), 'outline around the label').toBe('1');
    await hover(195,35);
    await until(async () => await border() === '0', 'no outline right of the label', 2000);
    expect(await opacity(), 'menu remains visible in the gap').toBe('0.2');
    await hover(35,38);
    expect(await opacity(), 'menu remains visible over the checkbox').toBe('0.2');
    expect(await border(), 'circle does not highlight the label').toBe('0');
    await hover(261,35);
    await until(async () => await opacity() === '1', 'menu darkens on icon hover', 2000);
    await hover(195,58);
    await until(() => p.ev("window.todoFades.join() === 'in,hot,out'"), 'menu fades in, darkens and fades out', 2000);
    expect(await p.ev("window.fieldFades.join()"), 'field fades once each way').toBe('in,out');
    expect(await p.rect('.todo-hover'),'outside the row').toBeFalsy();
    await hover(90,35);
    await p.ev(`document.addEventListener('transitionrun', function track(e) {
      if (e.propertyName !== 'width' || !e.target.matches('.todo-row')) return;
      window.todoExpansion = [e.pseudoElement, document.activeElement.offsetWidth];
      document.removeEventListener('transitionrun', track);
    })`);
    await p.mouse('mousePressed',490,235);
    expect((await p.rect('.todo-hover textarea'))?.w, 'preview stays compact until release').toBe(hoverBox.w);
    await p.mouse('mouseReleased',490,235);
    await until(() => p.ev("window.todoExpansion?.join() === '::before,194'"), 'outline expands over a full-width editor', 2000);
    expect((await p.rect('button.todo-more img')).l, 'menu stays still during expansion').toBe(icon.l);
    await enter(p);
    expect(await active(),'next existing item').toBe('Два');
    await p.escape();
    await hover(90,35);
    await p.click([667,234]);
    await p.click(await p.row('Подпункт'));
    expect(await active(),'blank child').toBe('');
    expect((await p.rect(field))?.l,'indent').toBeNear(475);
    await type(p,'Внутри');
    await enter(p);
    expect(await active(),'sibling is blank even before an existing item').toBe('');
    expect((await p.rect(field))?.l,'same level').toBeNear(475);
    await type(p,'Ещё');
    await enter(p);
    await p.escape();
    expect((await rows(p)).map(r => [r.text,r.depth ?? 0].join(':')).join('/'),'nested order').toBe('Один:0/Внутри:1/Ещё:1/Два:0');
    await p.click([463,277]);
    expect((await rows(p))[1].done,'indented checkbox').toBeTruthy();
    await hover(190,240);
    const blueWidth = await p.ev(`(() => {
      const ctx = planx.editor.canvas.getContext('2d'), px = ctx.getImageData(445,277,30,1).data;
      const blue = Array.from({length:30}, (_,i)=>i).filter(i=>px[4*i+2]-px[4*i]>95);
      return blue.at(-1) - blue[0] + 1;
    })()`);
    expect(blueWidth,'checked diameter').toBe(18);
    await hover(100,75);
    await p.click([667,274]);
    await p.click(await p.row('Подпункт'));
    expect((await p.rect(field))?.l,'second level').toBeNear(502);
    await type(p,'Глубже');
    await enter(p);
    await p.escape();
    await p.click([463,317]);
    expect((await rows(p))[1].collapsed, 'collapse just the inner branch').toBeTruthy();
    await p.click([439,277]);
    expect((await rows(p))[0].collapsed, 'collapse the whole branch').toBeTruthy();
    await hover(70,97);
    expect(await p.ev("document.querySelector('.todo-hover textarea')?.value"), 'rows move up').toBe('Два');
    await p.click([480,263]);
    expect((await rows(p))[0].collapsed, 'expand by count').toBeFalsy();
    expect((await rows(p))[1].collapsed, 'nested collapse retained').toBeTruthy();
    await hover(63,97);
    expect(await p.ev("planx.editor.canvas.style.cursor"), 'connector cursor').toBe('pointer');
    await p.click([463,297]);
    expect((await rows(p))[1].collapsed, 'expand nested branch by its connector').toBeFalsy();
    await p.click([463,297]);
    expect((await rows(p))[1].collapsed, 'fold again in place').toBeTruthy();
    await p.click([463,297]);
    await hover(125,117);
    expect(await p.ev("document.querySelector('.todo-hover textarea')?.value"), 'child back at its original position').toBe('Глубже');
    await reloadList(p);
    expect((await rows(p)).map(r => r.depth ?? 0).join(),'depth after reload').toBe('0,1,2,1,0');
    await p.waitForPanels();
    const first = await p.ev(`(() => {
      const list = planx.board.list().find(it => it.todo);
      return planx.editor.toScreen({ x: list.x + 90, y: list.y + 35 });
    })()`);
    await p.mouse('mouseMoved', first.x, first.y);
    await until(() => p.ev("document.querySelector('.todo-hover textarea')?.value === 'Один'"), 'first task after reload');
    await p.click(await p.at('.todo-hover .todo-more img'));
    await p.click(await p.row('Удалить'));
    expect((await rows(p)).map(r => r.text).join(), 'delete includes all descendants').toBe('Два');
  },

  async 'todo Tab and Shift+Tab move through visible tasks only'(p) {
    await p.waitForPanels();
    await p.ev(`(() => {
      ${compactList}
      planx.board.update(it.id, {todo:[
        {id:'a',text:'Первый',done:false},
        {id:'b',text:'Вложенный',depth:1,done:false,collapsed:true},
        {id:'c',text:'Скрытый',depth:2,done:false},
        {id:'d',heading:'Пусто',text:'',done:false},
        {id:'e',heading:'Дом',text:'Последний',done:true}
      ]}); e.setSelection([]);
    })()`);
    const tab = (back = false) => p.key('Tab', 'Tab', 9, back ? 8 : 0);
    const active = () => p.ev('document.activeElement.value');
    await p.click([470,238]);
    await tab(true);
    expect(await active(),'stop at first task').toBe('Первый');
    await type(p,'!');
    await tab();
    expect(await active(),'expanded subitem').toBe('Вложенный');
    expect(await caretAtEnd(p),'caret at end').toBeTruthy();
    expect((await rows(p))[0].text,'edits saved').toBe('Первый!');
    await tab();
    expect(await active(),'skip hidden descendants and empty groups').toBe('Последний');
    await tab();
    expect(await active(),'no new task after last').toBe('Последний');
    await enter(p);
    await tab(true);
    expect(await active(),'back from empty draft').toBe('Последний');
    expect((await rows(p)).length,'draft not saved').toBe(5);
    await tab(true);
    expect(await active(),'back through categories').toBe('Вложенный');
    await tab(true);
    await p.ev('document.activeElement.select()');
    await p.key('Backspace','Backspace',8);
    await tab();
    expect(await active(),'next row after removing text').toBe('Вложенный');
    await type(p,'!');
    await tab();
    expect((await rows(p))[0].text,'new editor for same index').toBe('Вложенный!');
  },

  async 'todo Enter after Shift+Tab inserts consecutive tasks before the old neighbor'(p) {
    await p.waitForPanels();
    await p.ev(`(() => {
      ${compactList}
      planx.board.update(it.id, {todo:[
        {id:'a',text:'Один',done:false}, {id:'b',text:'Четыре',done:false}, {id:'c',text:'Пять',done:false}
      ]}); e.setSelection([]);
    })()`);
    const active = () => p.ev('document.activeElement.value');
    await p.click([475,278]);
    await p.key('Tab','Tab',9,8);
    expect(await active(),'move back').toBe('Один');
    await type(p, '!');
    await enter(p);
    expect(await active(),'new field instead of next task').toBe('');
    await type(p,'Два');
    await enter(p);
    expect(await active(),'continue inserting').toBe('');
    await type(p,'Три');
    await enter(p);
    await p.escape();
    expect((await rows(p)).map(r=>r.text).join('/'),'neighbors preserved').toBe('Один!/Два/Три/Четыре/Пять');
    await p.click([475,238]);
    await enter(p);
    expect(await active(),'regular Enter resumes on fresh click').toBe('Два');
    await p.key('Tab','Tab',9,8);
    await p.key('Tab','Tab',9);
    await enter(p);
    expect(await active(),'forward Tab restores normal Enter').toBe('Три');
  },

  async 'todo Command+Enter inserts a line in the current task or heading'(p) {
    await p.waitForPanels();
    await p.ev(`(() => {
      ${compactList}
    })()`);
    await p.click([475,235]);
    await type(p, 'Купить хлеб');
    await p.ev('document.activeElement.setSelectionRange(6, 7)');
    await p.key('Enter', 'Enter', 13, 4);
    expect(await p.ev('document.activeElement.value'), 'line break replaces selected space').toBe('Купить\nхлеб');
    expect(await p.ev('document.activeElement.selectionStart'), 'caret on second line').toBe(7);
    expect((await rows(p)).length, 'still a draft').toBe(0);
    await enter(p);
    expect((await rows(p))[0].text, 'plain Enter saves both lines').toBe('Купить\nхлеб');
    expect(await p.ev('document.activeElement.value'), 'next task').toBe('');
    await p.escape();
    await p.click([660,238]);
    await p.click(await p.row('Заголовок'));
    await type(p, 'Планы');
    await p.key('Enter', 'Enter', 13, 4);
    await type(p, 'на завтра');
    await enter(p);
    expect((await rows(p))[0].heading, 'multiline heading').toBe('Планы\nна завтра');
    expect(await p.ev('document.activeElement.value'), 'Enter moves to task').toBe('Купить\nхлеб');
    await p.key('Enter', 'Enter', 13, 2);
    expect(await p.ev('document.activeElement.value'), 'Ctrl+Enter also stays in field').toBe('Купить\nхлеб\n');
  },

  async 'todo multiline typing, menu strip and horizontal resize'(p) {
    await p.waitForPanels();
    await p.ev(`(() => {
      ${compactList}
    })()`);
    await p.click([475,235]);
    const text = 'Купить свежий хлеб и молоко в магазине по пути домой. '.repeat(7).trim();
    await type(p, text);
    await sleep(160);
    const box = await p.rect(field);
    expect(box.h > 280, 'grows while typing').toBeTruthy();
    expect(await p.ev("document.activeElement.scrollHeight <= document.activeElement.clientHeight + 1"), 'all lines fit').toBeTruthy();
    for (const type of ['keyDown', 'keyUp']) await p.cdp('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, modifiers: 8, ...(type === 'keyDown' && { text: '\r' }) });
    await type(p, 'Хлеб');
    await enter(p);
    expect((await rows(p))[0].text, 'manual break').toBe(text+'\nХлеб');
    expect((await p.rect(field)).t, 'next item follows full text').toBeNear(box.b + 25);
    await p.escape();
    const list = () => p.ev('planx.board.list().find(i=>i.todo)');
    const tall = await list();
    expect(tall.h > 346, 'card grew').toBeTruthy();
    await p.mouse('mouseMoved',643,290);
    await sleep(120);
    expect(await p.rect('.todo-hover .todo-more.hot'), 'no menu below the icon').toBeFalsy();
    await p.mouse('mouseMoved',643,242);
    await sleep(120);
    expect(await p.rect('.todo-hover .todo-more.hot'), 'immediately after input').toBeTruthy();
    const icon = await p.rect('.todo-hover .todo-more img');
    expect((icon.l + icon.r) / 2, 'menu one pixel left of center').toBe((box.r + tall.x + tall.w) / 2 - 1);
    await p.click([680,242]);
    expect(await p.rect('.todo-menu'), 'outer edge opens menu').toBeTruthy();
    await p.escape();
    await p.escape();
    await p.click([410,210]);
    // The midpoint has a connection handle. Pull the edge a quarter of the way down.
    await p.drag([682,200+tall.h/4],[882,200+tall.h/4]);
    const wide = await list();
    expect(wide.w, 'width after dragging').toBeNear(tall.w + 200);
    expect(wide.h, 'height after reflow').toBe(346);
  },

  async 'todo drag by text and circle, move list by empty space'(p) {
    await p.waitForPanels();
    await p.ev(`(() => {
      ${compactList}
      planx.board.update(it.id, {todo:[
        {id:'a',text:'Купить',done:false}, {id:'b',text:'Хлеб',done:false,depth:1},
        {id:'c',text:'Сыр',done:true,depth:1}, {id:'d',text:'Обед',done:false}
      ]});
      e.setSelection([]);
    })()`);
    const order = async () => (await rows(p)).map(r=>r.id).join('');
    const overCheck = async (x,y) => {
      await p.mouse('mouseMoved',x,y);
      await sleep(90);
      return p.ev("planx.editor.hotPlus?.startsWith('todo:check:')");
    };
    expect(await overCheck(423,238), '3px before circle').toBeTruthy();
    expect(await overCheck(422,238), '4px before circle').toBeFalsy();
    expect(await overCheck(450,278), '3px before nested circle').toBeTruthy();
    expect(await overCheck(449,278), '4px before nested circle').toBeFalsy();
    await p.drag([435,238],[435,369]);
    expect(await order(), 'circle moves the whole branch').toBe('dabc');
    expect((await rows(p))[1].done, 'drag does not toggle').toBeFalsy();
    await p.drag([471,238],[471,396]);
    expect(await order(), 'label moves after all descendants').toBe('abcd');
    await p.click([468,238]);
    await type(p, ' продукты');
    await p.drag([480,238],[480,368]);
    expect(await order(), 'drag while typing').toBe('dabc');
    expect(await p.ev('document.activeElement.value'), 'edited text follows the branch').toBe('Купить продукты');
    await p.drag([607,278],[673,312]);
    const list = await p.ev('planx.board.list().find(i=>i.todo)');
    expect(list.x, 'drag empty part of field horizontally').toBeNear(466);
    expect(list.y, 'drag empty part of field vertically').toBeNear(234);
    expect(await order(), 'moving board object preserves order').toBe('dabc');
    expect(list.todo[1].text, 'edit saved').toBe('Купить продукты');
    await p.drag([488,272],[528,272]);
    expect(await p.ev('planx.board.list().find(i=>i.todo).x'), 'drag left margin moves list').toBeNear(506);
    expect(await order(), 'margin drag keeps rows').toBe('dabc');
  },

  async 'todo input keeps the list colour and plus while strengthening its outline'(p) {
    await p.waitForPanels();
    await p.ev(`(() => {
      ${compactList}
      planx.board.update(it.id, { color: 'blue', todo: [{id:'a', text:'Планы', done:false}] });
      e.setSelection([]);
    })()`);
    // Read a copy, since repeated readbacks can switch the board to software rasterisation.
    const plus = () => p.ev(`(() => {
      const ctx = document.createElement('canvas').getContext('2d');
      ctx.drawImage(planx.editor.canvas,424,266,24,24,0,0,24,24);
      return Math.min(...ctx.getImageData(0,0,24,24).data);
    })()`);
    await p.mouse('mouseMoved',472,238);
    await sleep(250);
    const idle = await plus();
    const border = selector => p.ev(`getComputedStyle(document.querySelector('${selector}')).getPropertyValue('--todo-border')`);
    const hover = await border('.todo-hover');
    await p.click([472,238]);
    await until(caretAtEnd.bind(null,p),'editing a list item');
    await sleep(250);
    expect(await plus(), 'editing does not dim the plus').toBe(idle);
    expect(await border(field) !== hover, 'distinct focus outline').toBeTruthy();
    expect(await p.ev(`getComputedStyle(document.activeElement).backgroundColor`), 'transparent textarea').toBe('rgba(0, 0, 0, 0)');
    expect(await p.ev(`(() => {
      const ctx = document.createElement('canvas').getContext('2d');
      ctx.canvas.height = 441;
      ctx.drawImage(planx.editor.canvas,-580,0);
      const pixel = y => ctx.getImageData(0,y,1,1).data.join();
      return pixel(238) === pixel(440);
    })()`), 'canvas keeps the list fill under the input').toBe(true);
    await p.escape();
    await p.mouse('mouseMoved',436,278);
    await sleep(300);
    expect(await plus() < idle, 'plus darkens on hover').toBe(true);
    await p.mouse('mouseMoved',810,530);
    await sleep(300);
    expect(await plus(), 'normal plus restored').toBe(idle);
  },

  async 'todo row stays unshaded during hover, move and editing'(p) {
    await p.waitForPanels();
    await p.ev("import('/src/labs/theme.ts').then(m => m.setDarkTheme(false))");
    await p.ev(`(() => {
      ${compactList}
      planx.board.update(it.id, {todo:[{id:'a',text:'Планы',done:false},{id:'b',text:'Хлеб',done:false,depth:1}]});
      e.setSelection([]);
    })()`);
    const pixel = (x,y) => p.ev(`planx.editor.canvas.getContext('2d').getImageData(${x},${y},1,1).data[0]`);
    await p.mouse('mouseMoved',610,278);
    await sleep(180);
    expect(await pixel(610,278),'no highlight in gap').toBe(255);
    await p.mouse('mousePressed',610,278);
    await p.mouse('mouseMoved',690,350);
    await sleep(250);
    expect(await pixel(599,350),'no highlight during move').toBe(255);
    expect(await pixel(610,278),'no stale hover').toBe(255);
    await p.mouse('mouseReleased',690,350);
    await p.click([573,350]);
    await until(caretAtEnd.bind(null,p),'editing nested item');
    await p.mouse('mouseMoved',820,510);
    await sleep(220);
    expect(await pixel(495,350),'no highlight at left').toBe(255);
    expect(await pixel(690,350),'unchanged list surface under input').toBe(255);
    expect(await pixel(749,350),'no highlight at right').toBe(255);
  },

  async 'todo heading and item glyphs stay still through focus, input and blur'(p) {
    await p.waitForPanels();
    await p.ev(`(() => {
      ${compactList}
      planx.board.update(it.id,{todo:[{id:'a',heading:'Выбрать день',text:'Выбрать подарок',done:false}]});
      e.setSelection([]);
      e.cam = {x:40.3,y:20.7,z:.9}; e.camChanged();
    })()`);
    for (const [x,y] of [[425,234],[449,276]]) {
      // Compare the unchanged prefix only. Exclude the caret and the animated outline.
      const prefix = async () => {
        await sleep(150);
        return (await p.cdp('Page.captureScreenshot',{format:'png',clip:{x,y:y-9,width:55,height:18,scale:1}})).data;
      };
      const before = await prefix();
      await p.mouse('mouseMoved',595,y);
      await sleep(230);
      expect(await p.ev("getComputedStyle(document.querySelector('.todo-hover .todo-more img')).opacity"), 'gap shows dots').toBe('0.2');
      expect(await p.ev("getComputedStyle(document.querySelector('.todo-hover textarea')).opacity"), 'gap hides outline').toBe('0');
      await p.mouse('mouseMoved',x+15,y);
      await p.click([x+15,y]);
      expect(await caretAtEnd(p), 'editing the label').toBeTruthy();
      expect(await prefix() === before, 'unchanged on focus').toBeTruthy();
      await type(p, '!');
      expect(await prefix() === before, 'unchanged while typing').toBeTruthy();
      await p.click([810,250]);
      expect(await prefix() === before, 'unchanged on blur').toBeTruthy();
    }
    expect((await rows(p))[0].text, 'saved task').toBe('Выбрать подарок!');
  },

  async 'todo heading above top-level items only'(p) {
    await p.waitForPanels();
    await p.ev(`(() => {
      ${compactList}
      planx.board.update(it.id, {todo:[
        {id:'a',text:'Купить молоко',done:false}, {id:'b',text:'Две пачки',done:false,depth:1},
        {id:'c',text:'Заехать на почту',done:false}
      ]}); e.setSelection([]);
    })()`);
    await p.click([660,238]);
    await p.click(await p.row('Заголовок'));
    expect((await p.rect(field)).t, 'first heading inset').toBe(220);
    expect((await p.rect(field)).l, 'heading inset').toBe(421);
    expect(await p.ev('getComputedStyle(document.activeElement).fontSize'), 'heading size').toBe('18px');
    await type(p,'Покупки');
    await enter(p);
    expect((await p.rect(field)).t, '6 before divider and 8 after').toBe(268);
    expect(await p.ev('document.activeElement.value'), 'Enter edits the item below').toBe('Купить молоко');
    expect((await rows(p))[2].breakBefore, 'the next task is outside the new section').toBeTruthy();
    await p.escape();
    await p.click([660,326]);
    expect(await p.ev("document.querySelector('.todo-menu')?.textContent.includes('Заголовок')"), 'no heading for subitems').toBe(false);
    expect(await p.ev("document.querySelector('.todo-menu')?.textContent.includes('Дублировать')"), 'no duplicate for subitems').toBe(false);
    await p.escape();
    await p.escape();
    await p.click([660,366]);
    await p.click(await p.row('Заголовок'));
    expect((await p.rect(field)).t, '12 above middle heading').toBe(360);
    await type(p,'Дела');
    await p.click([570,484]);
    expect((await rows(p))[2].heading, 'heading saved').toBe('Дела');
    await p.click([452,243]);
    expect(await p.ev('document.activeElement.value'), 'click to edit heading').toBe('Покупки');
    expect(await caretAtEnd(p), 'caret after heading').toBeTruthy();
    await p.ev('document.activeElement.select()');
    await p.key('Backspace','Backspace',8);
    await enter(p);
    expect((await rows(p))[0].heading, 'cleared heading removed').toBeFalsy();
    expect((await p.rect(field)).t, 'space restored').toBe(222);
  },

  async 'todo heading actions, hover-only tick and cursor'(p) {
    await p.waitForPanels();
    await p.ev("import('/src/labs/theme.ts').then(m => m.setDarkTheme(false))");
    await p.ev(`(() => {
      ${compactList}
      planx.board.update(it.id, {todo:[
        {id:'a',heading:'Утро',text:'Купить молоко',done:false,collapsed:true},
        {id:'b',text:'Две пачки',done:false,depth:1},
        {id:'c',text:'Завтрак',done:true},
        {id:'d',heading:'Вечер',text:'Кино',done:false}
      ]}); e.setSelection([]);
    })()`);
    const hover = async (x,y) => { await p.mouse('mouseMoved',x,y); await sleep(180); };
    const tick = () => p.ev(`(() => {
      const data = planx.editor.canvas.getContext('2d').getImageData(431,280,10,8).data;
      return Array.from({length:80},(_,i)=>Array.from(data.slice(4*i,4*i+3))).sort((a,b)=>a[0]-b[0])[0];
    })()`);
    await hover(482,284);
    expect(await p.ev('planx.editor.canvas.style.cursor'),'task cursor').toBe('default');
    (await tick()).forEach(channel => expect(channel, 'no shading behind empty circle').toBe(255));
    await hover(435,284);
    const preview = await tick();
    preview.forEach(channel => expect(channel, '18% tick over white').toBeNear(209, 2));
    await hover(470,239);
    expect((await tick()).join(), 'empty circle after hover').toBe('255,255,255');
    expect(await p.ev('planx.editor.canvas.style.cursor'),'heading cursor').toBe('default');
    expect(await p.rect('.todo-hover .todo-heading .todo-more'),'heading actions').toBeTruthy();
    await p.click([660,239]);
    expect(await p.ev("document.querySelectorAll('.todo-menu .menu-row').length"),'two heading commands').toBe(2);
    await p.click(await p.row('Дублировать'));
    const copied = await rows(p);
    expect(copied.map(i=>i.text).join('/'),'copy through last item of section').toBe('Купить молоко/Две пачки/Завтрак/Купить молоко/Две пачки/Завтрак/Кино');
    expect(copied[3].heading, 'heading copied').toBe('Утро');
    await p.click([470,239]);
    await p.click(await p.at('button.todo-more'));
    await p.click(await p.row('Удалить'));
    const cleared = await rows(p);
    expect(cleared[0].heading, 'removed only first title').toBeFalsy();
    expect(cleared.map(r=>r.id).join(), 'all tasks kept').toBe(copied.map(r=>r.id).join());
  },

  async 'todo drag changes depth with mouse and touch, and opens a folded parent locally'(p) {
    await p.waitForPanels();
    await p.ev(`(() => {
      ${compactList}
      planx.board.update(it.id, {todo:[
        {id:'a',text:'Покупки',done:false}, {id:'b',text:'Хлеб',done:false},
        {id:'c',text:'Вечер',done:false,collapsed:true}, {id:'d',text:'Кино',depth:1,done:false}
      ]}); e.setSelection([]);
    })()`);
    const depths = async () => (await rows(p)).map(r=>r.id+(r.depth ?? 0)).join();
    await p.mouse('mousePressed',436,278);
    await p.mouse('mouseMoved',447,278);
    expect(await p.ev('planx.editor.gesture.preview.drop.depth'),'below threshold').toBe(0);
    await p.mouse('mouseMoved',448,278);
    await sleep(220);
    expect(await p.ev('planx.editor.gesture.preview.drop.depth'),'at threshold').toBe(1);
    const blue = x => p.ev(`(() => {const c=planx.editor.canvas.getContext('2d').getImageData(${x},258,1,1).data; return c[2]-c[0]>85})()`);
    expect(await blue(425),'marker skips the old indentation').toBeFalsy();
    expect(await blue(449),'marker starts at child indentation').toBeTruthy();
    await p.mouse('mouseReleased',448,278);
    expect(await depths(),'nested under first item').toBe('a0,b1,c0,d1');
    await p.mouse('mousePressed',460,278);
    await p.mouse('mouseMoved',470,318);
    await sleep(250);
    expect(await p.ev('planx.editor.gesture.preview.drop.target'),'over parent').toBe(2);
    expect(await p.ev('planx.editor.gesture.preview.layout.lines.length'),'still closed').toBe(3);
    await until(()=>p.ev('planx.editor.gesture.preview.layout.lines.length === 4'),'peek after 600ms',2000);
    expect((await rows(p))[2].collapsed,'preview never writes to the board').toBeTruthy();
    await p.mouse('mouseReleased',470,318);
    expect(await depths(),'last child of new parent').toBe('a0,c0,d1,b1');
    expect((await rows(p))[1].collapsed,'parent opened on drop').toBeFalsy();
    await p.cdp('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
    try {
      await p.cdp('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:460,y:358}]});
      await p.cdp('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:436,y:358}]});
      await p.cdp('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      expect(await depths(),'back to top level with a finger').toBe('a0,c0,d1,b0');
    } finally {
      await p.cdp('Emulation.setTouchEmulationEnabled',{enabled:false});
    }
    await p.key('z','KeyZ',90,4);
    expect(await depths(),'one undo restores the branch').toBe('a0,c0,d1,b1');
  },

  async 'todo drag follows the pointer over parents and moves only the hidden items by their count'(p) {
    await p.waitForPanels();
    await p.ev("import('/src/labs/theme.ts').then(m=>m.setDarkTheme(false))");
    await p.ev(`(() => {
      ${compactList}
      planx.board.update(it.id,{todo:[
        {id:'a',text:'Хлеб',done:false},{id:'b',text:'Дом',done:false,collapsed:true},
        {id:'c',text:'Кофе',depth:1,done:false},{id:'d',text:'Чай',depth:1,done:true},
        {id:'e',text:'Офис',done:false}
      ]});e.setSelection([]);
    })()`);
    const hasInk = (x,y) => p.ev(`planx.editor.canvas.getContext('2d').getImageData(${x},${y},38,15).data.some((c,i)=>i%4===0 && c<170)`);
    await p.mouse('mousePressed',436,238);
    await p.mouse('mouseMoved',585,278);
    await sleep(100);
    expect(await p.ev('planx.editor.canvas.style.cursor'),'move task cursor').toBe('move');
    expect(await hasInk(455,230),'old position is empty').toBeFalsy();
    expect(await hasInk(604,270),'dragged label clears the target name').toBeFalsy();
    expect(await hasInk(604,298),'label follows below the pointer').toBeTruthy();
    await p.mouse('mouseReleased',436,238);
    await p.mouse('mousePressed',475,304);
    await p.mouse('mouseMoved',590,338);
    await sleep(120);
    expect(await p.ev('planx.editor.canvas.style.cursor'),'move hidden tasks cursor').toBe('move');
    expect(await hasInk(455,294),'count leaves old position').toBeFalsy();
    expect(await hasInk(570,330),'count clears the target name').toBeFalsy();
    expect(await hasInk(570,356),'count follows below the pointer').toBeTruthy();
    expect((await rows(p))[1].collapsed,'still a preview').toBeTruthy();
    await p.mouse('mouseReleased',590,338);
    const order = async () => (await rows(p)).map(r=>r.id+(r.depth ?? 0)).join();
    expect(await order(),'keep original parent, move both children').toBe('a0,b0,e0,c1,d1');
    expect((await rows(p))[2].collapsed,'new parent shows the folded count').toBeTruthy();
    await p.key('z','KeyZ',90,4);
    await p.drag([475,304],[450,304]);
    expect(await order(),'promote all children').toBe('a0,b0,c0,d0,e0');
    await p.key('z','KeyZ',90,4);
    await p.click([475,304]);
    expect((await rows(p))[1].collapsed,'click still expands').toBeFalsy();
    expect(await order(),'click keeps hierarchy').toBe('a0,b0,c1,d1,e0');
  },

  async 'todo drag preview, return from outside, drop above first and remove branch'(p) {
    await p.waitForPanels();
    await p.ev(`(() => {
      ${compactList}
      planx.board.update(it.id, {todo:[
        {id:'a',text:'Первый',done:false}, {id:'b',text:'Второй',done:false,heading:'План'},
        {id:'c',text:'Вложенный',done:false,depth:1}
      ]}); e.setSelection([]);
    })()`);
    await p.mouse('mousePressed',435,334);
    await p.mouse('mouseMoved',735,315);
    await sleep(280);
    expect(await p.ev('planx.editor.gesture?.outside'), 'outside preview').toBeTruthy();
    await p.mouse('mouseMoved',435,223);
    await sleep(280);
    expect(await p.ev("planx.editor.gesture.shifts.get('a').to"),'space for branch at top').toBe(80);
    expect((await rows(p))[0].id, 'preview is local').toBe('a');
    const blue = await p.ev("Array.from(planx.editor.canvas.getContext('2d').getImageData(500,218,1,1).data)");
    expect(blue[2] - blue[0] > 80,'blue line at top').toBeTruthy();
    await p.mouse('mouseReleased',435,223);
    await sleep(120);
    const moved = await rows(p);
    expect(moved[0].id,'task moved without its title').toBe('b');
    expect(moved[3].heading,'title stays in place').toBe('План');
    expect(moved[3].text,'empty category').toBe('');
    await p.drag([435,238],[752,268]);
    expect((await rows(p)).map(r=>r.text).join(),'removed with children').toBe('Первый,');
  },

  async 'todo category boundaries, empty plus and drop inside'(p) {
    await p.waitForPanels();
    await p.ev(`(() => {
      ${compactList}
      planx.board.update(it.id, {todo:[
        {id:'a',heading:'Дом',text:'Хлеб',done:false},
        {id:'b',heading:'Офис',text:'Письмо',done:false}
      ]}); e.setSelection([]);
    })()`);
    await p.mouse('mousePressed',436,284);
    await p.mouse('mouseMoved',480,312);
    await sleep(240);
    expect(await p.ev('planx.editor.gesture.preview.bounds'), 'between groups').toBeFalsy();
    const line = await p.ev("Array.from(planx.editor.canvas.getContext('2d').getImageData(540,316,1,1).data)");
    expect(line[2]-line[0] > 80, 'blue line for a standalone item').toBeTruthy();
    await p.mouse('mouseMoved',480,337);
    await sleep(240);
    expect(await p.ev('planx.editor.gesture.preview.bounds'), 'inside category rectangle').toBeTruthy();
    await p.mouse('mouseReleased',480,337);
    const moved = await rows(p);
    expect(moved.map(r=>r.text).join(),'empty source and two tasks in destination').toBe(',Хлеб,Письмо');
    expect(moved[1].heading,'destination title').toBe('Офис');
    await p.mouse('mouseMoved',436,284);
    await sleep(120);
    expect((await p.rect('.todo-hover textarea')).t,'plus by the empty category').toBe(268);
    expect((await p.rect('.todo-hover textarea')).w,'full width in empty category').toBe(194);
    await p.click([436,284]);
    expect(await p.ev('document.activeElement.placeholder'),'category placeholder').toBe('Сделать');
    await type(p,'Сыр');
    await p.click([590,490]);
    expect((await rows(p)).map(r=>r.text).join(),'refill in place').toBe('Сыр,Хлеб,Письмо');
    await p.drag([436,424],[500,313]);
    expect((await rows(p))[1].breakBefore,'standalone after first category').toBeTruthy();
    await reloadList(p);
    expect((await rows(p))[1].breakBefore,'boundary restored').toBeTruthy();
  },

  async 'todo pages: add a page after eight tasks and use the document pager'(p) {
    await p.waitForPanels();
    await p.ev(`(() => {
      ${compactList}
      const todo = Array.from({length:7}, (_,i)=>({id:'r'+i, text:'Пункт '+(i+1), done:false}));
      planx.board.update(it.id, {h:480,todo}); e.setSelection([]);
    })()`);
    const hover = async (x,y) => { await p.mouse('mouseMoved',x,y); await sleep(130); };
    const menu = '.todo-hover .todo-more';
    await hover(436,518);
    expect(await p.rect('.todo-hover textarea'),'add field for seven').toBeTruthy();
    expect(await p.rect(menu),'no page button below eight').toBeFalsy();
    await p.click([436,518]);
    await type(p,'Восьмой');
    await p.click([580,624]);
    await hover(436,558);
    expect(await p.rect(menu),'menu for eight tasks').toBeTruthy();
    await hover(655,558);
    expect(await p.rect(menu+'.hot'),'hover menu').toBeTruthy();
    await p.click([655,558]);
    expect(await p.ev("document.querySelector('.todo-field:not([aria-hidden]) textarea').placeholder"), 'no hint beside page menu').toBe('');
    expect(await p.ev("document.querySelector('.todo-menu')?.textContent"), 'only page action').toBe('Добавить страницу');
    await p.click(await p.row('Добавить страницу'));
    const next = () => p.ev("planx.board.list().find(it => it.todo).todoPages");
    expect((await next()).length,'second page added').toBe(1);
    expect(await p.ev('document.activeElement.value'),'first empty field').toBe('');
    await hover(436,277);
    expect((await p.rect(menu))?.t,'dots next to plus while first empty input is focused').toBeNear(262);
    await p.click([655,277]);
    expect((await p.rect('button.todo-more'))?.t,'page menu stays on the plus row').toBeNear(262);
    expect(await p.ev("document.querySelector('.todo-menu')?.textContent"), 'empty page actions').toBe('Удалить страницу');
    await p.escape();
    await p.click([475,237]);
    await type(p,'Девятый');
    await p.click([562,702]);
    expect((await next())[0][0].text,'save on page turn').toBe('Девятый');
    expect((await rows(p)).length,'first page unchanged').toBe(8);
    await p.click([475,237]);
    expect(await p.ev('document.activeElement.value'),'back to first page').toBe('Пункт 1');
    await p.escape();
    await p.click([650,702]);
    await p.click([436,237]);
    expect((await next())[0][0].done,'checkbox on second page').toBeTruthy();
    expect((await rows(p))[0].done,'first page unaffected').toBeFalsy();
    await p.click([606,702]);
    expect(await p.rect('.page-jump'),'number opens page field').toBeTruthy();
    await type(p,'1');
    await enter(p);
    await hover(476,237);
    expect(await p.ev("document.querySelector('.todo-hover textarea')?.value"),'jump to page 1').toBe('Пункт 1');
    await reloadList(p);
    expect((await next())[0][0].text,'second page restored').toBe('Девятый');
  },

  async 'todo pages: delete a middle page and an empty last page from the plus row'(p) {
    await p.waitForPanels();
    await p.ev("import('/src/i18n/english.ts').then(m => m.setLocale('en'))");
    await p.ev("import('/src/labs/theme.ts').then(m => m.setDarkTheme(true))");
    await p.ev(`(async () => {
      ${compactList}
      const middle = Array.from({length:8}, (_,i)=>({id:'r'+i,text:'Item '+i,done:false}));
      planx.board.update(it.id,{h:480,todo:[{id:'a',text:'First',done:false}],todoPages:[middle,[]]});
      (await import('/src/labs/docPage.ts')).showPage(it.id,1);
      e.setSelection([]); e.requestRender();
    })()`);
    const current = () => p.ev("import('/src/labs/docPage.ts').then(m=>m.pageShown(planx.board.list().find(it=>it.todo)))");
    const pages = () => p.ev("planx.board.list().find(it => it.todo).todoPages");
    await p.mouse('mouseMoved',540,558);
    await sleep(220);
    expect(await p.rect('.todo-hover .todo-more'),'dots on long page').toBeTruthy();
    await p.click([655,558]);
    expect(await p.ev("document.querySelector('.todo-menu')?.textContent"), 'both actions').toBe('Add pageDelete page');
    await p.click(await p.row('Delete page'));
    expect(await current(), 'returns to first page').toBe(0);
    expect(JSON.stringify(await pages()), 'only the last page remains after the first').toBe('[[]]');
    await p.click([650,702]);
    expect(await current(), 'empty page now second').toBe(1);
    await p.click([655,277]);
    expect(await p.ev("document.querySelector('.todo-menu')?.textContent"), 'only delete on short page').toBe('Delete page');
    await p.click(await p.row('Delete page'));
    expect((await pages()).length, 'last additional page deleted').toBe(0);
    expect((await rows(p))[0].text, 'first page kept').toBe('First');
    await p.mouse('mouseMoved',540,277);
    await sleep(220);
    expect(await p.rect('.todo-hover .todo-more'),'no page menu on short first page').toBeFalsy();
  },

  async 'todo palette and clipped stripe on rounded corners'(p) {
    await p.waitForPanels();
    await p.ev("import('/src/labs/theme.ts').then(m => m.setDarkTheme(false))");
    await p.ev(`(() => {
      ${compactList}
    })()`);
    const list = () => p.ev("planx.board.list().find(it => it.todo)");
    const defaults = await list();
    expect([defaults.rad, defaults.sc, defaults.so].join(), 'initial corners and stripe').toBe('10,green,0.75');
    await p.click([508,420]);
    await until(() => p.rect('.bar.panel .item-menu'), 'list panel');
    await p.itemMenu('Параметры');
    const rounding = '.params-rounding input';
    expect(await p.ev("document.querySelector('.params-rounding input')?.max"), 'rounding max').toBe('24');
    await p.click(await p.at(rounding));
    await p.ev("document.querySelector('.params-rounding input').select()");
    await type(p,'99');
    await p.escape();
    await sleep(240);
    expect((await list()).rad,'clamped corner radius').toBe(24);
    await p.click(await p.at('.bar.panel button[aria-label="Цвет"]'));
    expect(await p.rect('.palette-pop [aria-label="Цвет обводки red"]'), 'stripe by default').toBeTruthy();
    await p.click(await p.at('.paint-target button[aria-label="Заливка"]'));
    const white = '.palette-pop [aria-label="Цвет #ffffff"]';
    expect(await p.rect(white), 'white in place of graphite').toBeTruthy();
    expect(await p.ev(`getComputedStyle(document.querySelector('${white}')).boxShadow.includes('inset')`), 'white has an inset edge').toBeTruthy();
    expect(await p.rect('.palette-pop [aria-label="Цвет graphite"]'), 'no graphite').toBeFalsy();
    await p.click(await p.at('.palette-pop [aria-label="Цвет yellow"]'));
    await p.click(await p.at('.paint-target button[aria-label="Обводка"]'));
    await p.click(await p.at('.palette-pop [aria-label="Цвет обводки red"]'));
    await p.click([820,470]);
    await sleep(350);
    const it = await list();
    expect(it.color, 'fill').toBe('yellow');
    expect(it.sc, 'left stripe').toBe('red');
    const pixels = await p.ev(`(() => {
      const ctx = planx.editor.canvas.getContext('2d');
      return [[401,265],[680,265],[401,201],[401,544],[560,201]].map(([x,y])=>Array.from(ctx.getImageData(x,y,1,1).data).slice(0,3).join());
    })()`);
    expect(it.so, 'changing color keeps stripe opacity').toBe(.75);
    const stripe = pixels[0].split(',').map(Number);
    [232,129,97].forEach((value, i) => expect(stripe[i], 'red at 75% over yellow').toBeNear(value, 1));
    expect(pixels[1], 'light yellow frame fill without right border').toBe('255,253,248');
    expect(pixels[2] !== pixels[0] && pixels[3] !== pixels[0], 'both ends clipped').toBeTruthy();
    expect(pixels[4], 'no top border').toBe('255,253,248');
    await p.ev("import('/src/labs/theme.ts').then(m => m.setDarkTheme(true))");
    await sleep(350);
    const darkPixel = (x, y) => p.ev(`Array.from(planx.editor.canvas.getContext('2d').getImageData(${x},${y},1,1).data).slice(0,3)`);
    expect((await darkPixel(560,265)).join(), 'yellow list at 73% background brightness').toBe('29,31,32');
    const darkStripe = await darkPixel(401,265);
    [79,40,28].forEach((value, i) => expect(darkStripe[i], 'dark stripe at 54%').toBeNear(value, 1));
    expect((await list()).so, 'saved opacity unchanged').toBe(.75);
    await p.mouse('mouseMoved',436,278);
    await sleep(300);
    const highlighted = await darkPixel(560,278);
    [36,38,39].forEach((value, i) => expect(highlighted[i], 'dark add row at 3%').toBeNear(value, 1));
  },
};
