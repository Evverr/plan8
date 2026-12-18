import { expect, sleep, until } from '../lib.mjs';

const dialog = '.export-pop:not(.gone)';

// Capture the same Blob and filename the browser receives without writing to Downloads.
async function setup(p) {
  await p.waitForPanels();
  await p.ev(`(() => {
    const e = planx.editor, b = planx.board;
    e.cam = { x: 0, y: 0, z: 1 };
    e.camChanged();
    b.setTitle('План');
    b.add(e.newItem('table', 400, 250, { id: 't', w: 320, h: 120, cols: [160, 160], rows: [40, 40, 40],
      cells: ['Имя', 'Цена', 'Кофе; "А"', '42', 'Две\\nстроки', ''] }));
    b.add(e.newItem('rect', 400, 220, { hd: true, tie: 't', icon: 'none', text: 'Меню' }));
    b.add(e.newItem('sticky', 850, 400, { id: 'n', text: 'Чай', url: 'https://example.org/' }));
    const url = URL.createObjectURL;
    URL.createObjectURL = blob => {
      if (blob.type.startsWith('text/csv')) window.csvBlob = blob;
      return url(blob);
    };
    document.addEventListener('click', ev => {
      const a = ev.target.closest('a[download]');
      if (!a?.download.endsWith('.csv')) return;
      ev.preventDefault();
      window.csvName = a.download;
    }, true);
  })()`);
}

async function read(p) {
  await until(() => p.ev('!!window.csvName'), 'CSV was downloaded', 1800);
  return p.ev(`(async () => {
    const name = window.csvName;
    window.csvName = null;
    return { name, text: await window.csvBlob.text() };
  })()`);
}

export const checks = {
  async 'CSV keeps table rows, exports only the selection or the whole board, and respects the setting'(p) {
    await setup(p);
    await p.ev("planx.editor.setSelection(['t'])");
    const open = () => p.menu('Файл', 'Экспорт', 'Экспорт в CSV');
    const save = () => p.at(dialog + ' .primary').then(point => p.click(point));
    await open();
    expect(await p.ev(`document.querySelector('${dialog} [aria-checked=true]')?.textContent`), 'table by default').toBe('Таблица');
    await save();
    const table = await read(p);
    expect(table.name, 'table title').toBe('Меню.csv');
    expect(table.text, 'as separate cells').toBe('"Имя";"Цена"\r\n"Кофе; ""А""";"42"\r\n"Две\nстроки";""\r\n');
    await p.itemMenu('Экспорт в CSV');
    expect((await read(p)).text, 'same file from the object menu').toBe(table.text);
    await p.ev("planx.editor.setSelection(['n'])");
    await open();
    await save();
    const selection = await read(p);
    expect(selection.text.includes('"Стикер";"Чай";"";"https://example.org/"'), 'selected note with link').toBe(true);
    expect(selection.text.includes('Кофе'), 'no unselected rows').toBe(false);
    await open();
    await p.click(await p.at(dialog + ' [role=radio]:last-child'));
    await save();
    const all = await read(p);
    expect(all.name, 'board title').toBe('План.csv');
    expect(all.text.includes('Кофе') && all.text.includes('Чай') && !all.text.includes('Титул'), 'table and note, title folded in').toBe(true);
    await p.ev("import('/src/labs/labs.ts').then(m => m.setLab('csvExport', false))");
    await p.submenu('Файл', 'Экспорт');
    expect(await p.ev("document.querySelector('.board-menu').textContent.includes('Экспорт в CSV')"), 'hidden when off').toBe(false);
  },

  async 'English CSV localizes the dialog and column names while preserving entered text'(p) {
    await setup(p);
    await p.ev("import('/src/i18n/english.ts').then(m => m.setLocale('en'))");
    await sleep(150);
    await p.click(await p.at('.topbar button[aria-label="Menu"]'));
    await p.menu('File', 'Export', 'Export to CSV');
    expect(await p.ev(`document.querySelector('${dialog} .primary')?.textContent`), 'English action').toBe('Download CSV');
    await p.click(await p.at(dialog + ' .primary'));
    const { text } = await read(p);
    expect(text.split('\r\n')[0], 'English headings').toBe('"Object type","Text","Description","Link","Created at"');
    expect(text.includes('"Sticker","Чай"'), 'original text').toBe(true);
  },
};
