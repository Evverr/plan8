import { expect, until, sleep } from '../lib.mjs';

const pick = async (p, text) => {
  await p.ev(`(() => {
    const input = document.querySelector('input[accept*=".csv"]');
    const dt = new DataTransfer();
    dt.items.add(new File([${JSON.stringify(text)}], 'board.csv', {type:'text/csv'}));
    input.files = dt.files;
    input.dispatchEvent(new Event('change', {bubbles:true}));
  })()`);
};

export const checks = {
  async 'board CSV via File: cancel, create a new board for each file and reject malformed CSV'(p) {
    await p.waitForPanels();
    const original = await p.ev('location.search');
    await p.ev(`(() => {
      planx.board.add({id:'old',type:'sticky',text:'Old',x:300,y:240,w:160,h:160,z:1});
      document.querySelector('input[accept*=".csv"]').addEventListener('click',e=>{ e.preventDefault(); window.picker=true; });
    })()`);
    await p.menu('Файл', 'Импорт');
    expect(await p.ev('window.picker'),'opens CSV picker').toBe(true);
    const csv = '\uFEFFType;Text;Created At\nSTICKER;"А;Б\nВ";2026-12-12\nRECTANGLE;Текст;\nTEXT;Заголовок;';
    await pick(p, csv);
    await until(() => p.ev("document.querySelector('.confirm p')?.textContent.includes('(3)')"), 'object count');
    const count = () => p.ev('planx.board.list().length');
    expect(await count(), 'confirmation before changes').toBe(1);
    await p.escape();
    await sleep(220);
    expect(await count(), 'cancelled').toBe(1);
    await pick(p, csv);
    await until(() => p.rect('.confirm .primary'), 'retry');
    await p.click(await p.at('.confirm .primary'));
    await until(() => p.ev("planx.board.title === 'board' && planx.board.list().length === 3"), 'new CSV board');
    const first = await p.ev('location.search');
    expect(first !== original, 'new board address').toBe(true);
    const objects = await p.ev('planx.board.list()');
    expect(objects.map(i=>i.type).join(), 'editable objects').toBe('sticky,rect,text');
    expect(objects[0].text, 'quoted sticky').toBe('А;Б\nВ');
    await p.ev("import('/src/labs/theme.ts').then(m => m.setDarkTheme(true))");
    await pick(p, 'Text,Description,Tags\nMiro,https://example.org,tag');
    await until(() => p.rect('.confirm .primary'), 'Miro confirmation');
    await p.click(await p.at('.confirm .primary'));
    await until(() => p.ev("planx.board.list()[0]?.url === 'https://example.org'"), 'Miro link');
    const second = await p.ev('location.search');
    expect(second !== first && second !== original, 'same filename creates another board').toBe(true);
    await p.ev("import('/src/labs/theme.ts').then(m => m.setDarkTheme(false))");
    await p.ev("import('/src/labs/darkPanels.ts').then(m => m.setDarkPanels(true))");
    await pick(p, 'Text\n"unclosed');
    await until(() => p.ev("document.querySelector('.toast')?.textContent.includes('кавычки')"), 'bad CSV explanation');
    expect(await count(), 'no partial import').toBe(1);
    expect(await p.ev('location.search'), 'same board on error').toBe(second);
    await p.ev('history.back()');
    await until(() => p.ev("planx.board.list().length === 3 && planx.board.title === 'board'"), 'first CSV still intact');
    await p.ev('history.back()');
    await until(() => p.ev("planx.board.list().length === 1 && planx.board.get('old')?.text === 'Old'"), 'original still intact');
  },
};
