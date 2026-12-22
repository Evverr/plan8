import { createRequire } from 'node:module';
import { expect, until } from '../lib.mjs';

// Use Word preview's own ZIP dependency to make a small document without storing a binary fixture.
async function wordFile() {
  const require = createRequire(import.meta.url);
  const Zip = createRequire(require.resolve('docx-preview'))('jszip');
  const zip = new Zip();
  zip.file('[Content_Types].xml', '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  zip.file('_rels/.rels', '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  zip.file('word/document.xml', '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Plan PRD</w:t></w:r></w:p></w:body></w:document>');
  return zip.generateAsync({ type: 'base64', compression: 'DEFLATE' });
}

export const checks = {
  async 'partial PRD: one warning for missing content, including desktop refresh and the page limit'(p) {
    const drop = (files) => p.ev(`(() => {
      const dt = new DataTransfer();
      for (const [name, data] of ${JSON.stringify(files)}) dt.items.add(new File([data], name));
      document.querySelector('.board-canvas').dispatchEvent(new DragEvent('drop',
        { dataTransfer: dt, clientX: 600, clientY: 400, bubbles: true, cancelable: true }));
    })()`);
    const message = () => p.ev(`document.querySelector('.confirm p')?.textContent.replace(/\\s+/g, ' ')`);
    const close = async (label) => {
      expect(await p.ev(`[...document.querySelectorAll('.confirm button')].map(b => b.textContent).join()`), 'acknowledge only').toBe(label);
      await p.click(await p.at('.confirm button.primary'));
      await until(async () => !(await p.rect('.confirm')), 'warning closed', 3000);
    };
    await p.ev(`window.prdWarnings = 0; window.addEventListener('planx:confirm', () => window.prdWarnings++)`);
    await drop([['ok.prd', '# Plan\n- Item'], ['ordinary.md', '![a](photo.png)']]);
    await until(() => p.ev('planx.board.list().length === 2'), 'complete documents imported');
    expect(await p.ev('prdWarnings'), 'no warning on normal drop').toBe(0);
    await drop([['one.PRD', '<h1>Title</h1><img src="data:,">'], ['two.prd', '# Plan\n![Preview](preview.png)']]);
    await until(async () => (await message())?.includes('Часть содержимого могла потеряться'), 'Russian warning');
    expect(await p.ev('prdWarnings'), 'one popup per batch').toBe(1);
    expect(await p.ev("planx.board.list().some(i => i.text === 'Title')"), 'kept supported content').toBe(true);
    await close('Понятно');
    await p.ev("import('/src/labs/theme.ts').then(m => m.setDarkTheme(true))");
    await p.ev("import('/src/i18n/english.ts').then(m => m.setLocale('en'))");
    await drop([['long.prd', 'Long line\n'.repeat(5000)]]);
    await until(async () => (await message())?.includes('first 100 pages'), 'page limit');
    await close('Got it');
    await p.ev("import('/src/labs/theme.ts').then(m => m.setDarkTheme(false))");
    await p.ev("import('/src/labs/darkPanels.ts').then(m => m.setDarkPanels(true))");
    await p.ev(`import('/src/labs/desktopDocument.ts').then(m => m.openDocument('test', planx.editor,
      {name:'new.prd', text:'![updated](picture.png)', target:{itemId:planx.board.list()[0].id,tables:[]}}, () => {}))`);
    await until(async () => (await message())?.includes('Some content may have been lost during import'), 'English warning on refresh');
    await close('Got it');
  },

  async 'PRD: mixed drop reads content in order and skips unknown binaries'(p) {
    const word = await wordFile();
    await p.ev(`(() => {
      const dt = new DataTransfer();
      const add = (data, name) => dt.items.add(new File([data], name, {type:'application/octet-stream'}));
      add('# План\\n\\n**Цель**', 'notes.PRD');
      add('Один\\n\\nДва', 'notes.prd');
      add(new Uint8Array([0, 9, 0]), 'unknown.prd');
      add('<h1>HTML</h1><p>Текст</p>', 'web.prd');
      add('<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><circle r="4"/></svg>', 'image.prd');
      add(Uint8Array.from(atob('${word}'), c => c.charCodeAt(0)), 'word.prd');
      document.querySelector('.board-canvas').dispatchEvent(new DragEvent('drop',
        { dataTransfer: dt, clientX: 600, clientY: 400, bubbles: true, cancelable: true }));
    })()`);
    await until(() => p.ev('planx.board.list().length > 0'), 'PRD files loaded');
    const data = await p.ev(`planx.board.list().sort((a,b) => a.x-b.x).map(i => [i.type,i.text || i.dn || '',!!i.doc])`);
    expect(JSON.stringify(data), 'recognized documents').toBe(JSON.stringify([
      ['page', 'План\nЦель', false], ['page', 'Один\n\nДва', false], ['page', 'HTML\nТекст', false],
      ['image', '', false], ['image', 'word.prd', true],
    ]));
    await p.ev('planx.editor.undo()');
    expect(await p.ev('planx.board.list().length'), 'one undo for the drop').toBe(0);
  },
};
