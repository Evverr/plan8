import { expect, sleep, until } from '../lib.mjs';

const field = '.params-spacing input';
const value = p => p.ev("document.querySelector('.params-spacing input').value");
const state = p => p.ev("['a','b'].map(id=>planx.board.get(id)).filter(Boolean).map(t=>[t.lh,t.h].join('/')).join()");

async function open(p, items = [{}], english = false) {
  await p.waitForPanels();
  if (english) await p.ev("import('/src/i18n/english.ts').then(m=>m.setLocale('en'))");
  await p.ev(`(() => {
    const e = planx.editor;
    e.cam = {x:0,y:0,z:1}; e.camChanged();
    const ids = ${JSON.stringify(items)}.map(({type='text', ...options}, i) => {
      const id = i ? 'b' : 'a';
      e.board.add(e.newItem(type, 260 + 290*i, 265, {id, text:'One\\nTwo', w:210, h:52, fs:20, ...options}));
      return id;
    });
    e.setSelection(ids);
  })()`);
  await sleep(250);
  await p.itemMenu(english ? 'Settings' : 'Параметры');
  await until(() => p.rect('.params-pop .params-size'), 'text settings');
}

async function type(p, text) {
  await p.click(await p.at(field));
  await p.cdp('Input.insertText', { text });
  await p.key('Enter', 'Enter', 13);
}

export const checks = {
  async 'old spacing survives focus, changes in tenths and undoes with height'(p) {
    await open(p);
    expect(await value(p), 'one decimal place').toBe('1,3');
    await p.click(await p.at(field));
    await p.key('Enter', 'Enter', 13);
    expect(await state(p), 'no change on focus').toBe('/52');
    await p.click(await p.at('.params-spacing .number-steps button:first-child'));
    expect(await state(p), 'one step').toBe('1.4/56');
    await type(p, '1,6');
    expect(await state(p), 'typed comma').toBe('1.6/64');
    expect(await p.ev("planx.board.get('a').w"), 'keeps width').toBe(210);
    await p.escape();
    await p.ev("planx.board.undo()");
    expect(await state(p), 'undo').toBe('1.4/56');
    await p.ev("planx.editor.startEditing('a')");
    await until(() => p.rect('.text-edit.text'), 'editor opens');
    expect(await p.ev("getComputedStyle(document.querySelector('.text-edit.text')).lineHeight"), 'editing matches canvas').toBe('28px');
  },
  async 'English, free text and keyboard stepping'(p) {
    await open(p, [{autoWidth:true}], true);
    expect(await value(p), 'localized decimal').toBe('1.3');
    expect(await p.ev("document.querySelector('.params-spacing input').getAttribute('aria-label')"), 'label').toBe('Line spacing');
    await type(p, '2.1');
    await p.click(await p.at(field));
    await p.key('ArrowDown', 'ArrowDown', 40);
    expect(await state(p), 'two lines').toBe('2/80');
    expect(await value(p), 'trailing zero').toBe('2.0');
    await p.click(await p.at(field));
    await p.cdp('Input.insertText', { text: '1.8' });
    await p.click([980,530]);
    expect(await state(p), 'commit when clicking the canvas').toBe('1.8/72');
  },
  async 'shared spacing resizes each text at its own font size'(p) {
    await open(p, [{}, {fs:30, lh:2, h:120}]);
    await p.click(await p.at('.params-shared'));
    expect(await value(p), 'mixed').toBe('');
    await type(p, '1.5');
    expect(await state(p), 'both updated').toBe('1.5/60,1.5/90');
    await p.escape();
    await p.ev("planx.board.undo()");
    expect(await state(p), 'undo both').toBe('/52,2/120');
  },
  async 'the control is absent on notes and when disabled'(p) {
    await open(p, [{type:'sticky', h:210}]);
    expect(await p.rect(field), 'note').toBe(null);
    await p.escape();
    await p.ev("import('/src/labs/labs.ts').then(m=>m.setLab('lineSpacing',false))");
    await p.ev("planx.board.remove(['a'])");
    await open(p, [{lh:2, h:80}]);
    expect(await p.rect(field), 'disabled').toBe(null);
    expect(await state(p), 'stored value').toBe('2/80');
  },
};
