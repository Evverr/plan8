import { expect, sleep } from '../lib.mjs';

// Follow the rendered link, including the paper margins and the current zoom.
const linkCenter = (p, url) => p.ev(`(async () => {
  const e = planx.editor, it = planx.board.list().find(it => it.type === 'page');
  const { drawDocPage, pageShown } = await import('/src/labs/docPage.ts');
  const ctx = document.createElement('canvas').getContext('2d');
  let point;
  drawDocPage(ctx, it, pageShown(it), {
    ink:'black', link:'blue', tint:c=>c, onLink:r=>{
      if (r.url !== ${JSON.stringify(url)} || point) return;
      const pt = e.toScreen({ x:r.x + r.w/2, y:r.y + r.h/2 }), box = e.canvas.getBoundingClientRect();
      point = [pt.x + box.left, pt.y + box.top];
    },
  });
  if (!point) throw Error('Link not on the current sheet');
  return point;
})()`);

export const checks = {
  async 'page link from the object menu works in a document being edited'(p) {
    await p.waitForPanels();
    await p.ev(`(async () => {
      const e = planx.editor;
      e.cam = {x:0,y:0,z:1}; e.camChanged();
      const {showPage} = await import('/src/labs/docPage.ts');
      const it=e.newItem('page',280,120,{id:'menu',w:560,h:520,text:'К разделу'+'\\nСтрока'.repeat(44)});
      planx.board.add(it);
      Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async s=>{window.copied=s;}}});
      showPage(it.id, 2); e.setSelection([it.id]);
    })()`);
    await sleep(350);
    await p.itemMenu('Ссылка на объект');
    const url = await p.ev('window.copied');
    expect(url?.endsWith('item=menu#page=3'),'current sheet in copied address').toBeTruthy();
    await p.ev(`(async()=>{
      const {showPage}=await import('/src/labs/docPage.ts');
      planx.board.update('menu',{links:[{s:0,e:9,url:window.copied}]});
      showPage('menu',0); planx.editor.startEditing('menu');
    })()`);
    await sleep(400);
    await p.click(await p.at('.rich-edit [data-link]'));
    await sleep(320);
    expect(await p.ev("import('/src/labs/docPage.ts').then(m=>m.pageShown(planx.board.get('menu')))"),'link inside editor').toBe(2);
  },

  async 'a link to an embedded table turns to the page holding the table'(p) {
    await p.waitForPanels();
    const target = await p.ev(`(async()=>{
      const e=planx.editor; e.cam={x:0,y:0,z:1}; e.camChanged();
      const {slotOf,withObject}=await import('/src/labs/docObjects.ts');
      const {itemUrl}=await import('/src/labs/itemLink.ts');
      const url=itemUrl('embedded');
      const content=withObject({text:'Таблица'+'\\nСтрока'.repeat(45),links:[{s:0,e:7,url}]},'embedded',45);
      const doc=e.newItem('page',280,120,{id:'outer',w:560,h:520,...content});
      planx.board.add(doc);
      planx.board.add(e.newItem('table',400,260,{id:'embedded',inDoc:doc.id,rows:[40],cols:[200],w:200,h:40,cells:['Итог']}));
      e.setSelection([]);
      return {page:slotOf(doc,'embedded').page,url};
    })()`);
    expect(target.page>0,'embedded on another page').toBeTruthy();
    await sleep(350);
    await p.click(await linkCenter(p,target.url));
    await sleep(320);
    expect(await p.ev("import('/src/labs/docPage.ts').then(m=>m.pageShown(planx.board.get('outer')))"),'table page').toBe(target.page);
    expect(await p.ev("planx.editor.shown().some(it=>it.id==='embedded')"),'table visible').toBeTruthy();
  },

  async 'copy selected text on page five, paste its link on page one and follow it'(p) {
    await p.waitForPanels();
    const count = await p.ev(`(async () => {
      const e = planx.editor;
      e.cam = {x:0,y:0,z:1}; e.camChanged();
      const {docLines, pageCount, showPage} = await import('/src/labs/docPage.ts');
      const it = e.newItem('page',280,120,{ id:'five', w:560, h:520, text:'Строка\\n'.repeat(130) });
      const rows = docLines(it).findIndex(l => l.page === 4);
      it.text = 'См. итог\\n' + 'Строка\\n'.repeat(rows) + 'Здесь итог обсуждения';
      planx.board.add(it);
      Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async s=>{window.copied=s;}}});
      showPage(it.id, 4);
      e.startEditing(it.id);
      return pageCount(it);
    })()`);
    expect(count,'number of pages').toBe(5);
    await sleep(450);
    const select = (where, start, end) => p.ev(`(() => {
      const word = document.querySelector('.rich-edit').${where}ElementChild.firstChild;
      getSelection().setBaseAndExtent(word, ${start}, word, ${end});
    })()`);
    await select('last',6,10);
    await p.click(await p.at('.tfmt .item-menu'));
    await sleep(250);
    await p.click(await p.row('Ссылка на текст'));
    const url = await p.ev('window.copied');
    expect(url?.includes('item=five#text='),'selected text copied').toBeTruthy();
    await p.click([970,390]);
    await p.ev(`(async()=>{
      const {showPage} = await import('/src/labs/docPage.ts');
      showPage('five',0); planx.editor.startEditing('five');
    })()`);
    await sleep(450);
    await select('first',4,8);
    await p.click(await p.at('.tfmt button[aria-label="Ссылка"]'));
    await p.cdp('Input.insertText',{text:url});
    await p.key('Enter','Enter',13);
    await p.click([970,390]);
    await sleep(350);
    const before = await p.ev('JSON.stringify(planx.editor.cam)');
    await p.click(await linkCenter(p,url));
    await sleep(400);
    expect(await p.ev("import('/src/labs/docPage.ts').then(m=>m.pageShown(planx.board.get('five')))"),'page five').toBe(4);
    expect(await p.ev('JSON.stringify(planx.editor.cam)'), 'same viewport').toBe(before);
  },

  async 'pasted Markdown contents survives the HTML clipboard fallback'(p) {
    await p.waitForPanels();
    const md = '# План\n\n- [Следующий шаг](#следующий-шаг)\n\n' +
      'Строка\n'.repeat(42) + '\n## Следующий шаг\nОписание';
    const target = await p.ev(`(async () => {
      const e=planx.editor; e.cam={x:0,y:0,z:1}; e.camChanged();
      const {docLines,showPage} = await import('/src/labs/docPage.ts');
      planx.board.add(e.newItem('page',280,120,{id:'paste',w:560,h:520,text:''}));
      e.startEditing('paste');
      await new Promise(r=>setTimeout(r,400));
      const dt = new DataTransfer(), md = ${JSON.stringify(md)};
      dt.setData('text/plain',md); dt.setData('text/html','<pre>'+md+'</pre>');
      const el=document.querySelector('.rich-edit');
      el.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}));
      el.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
      await new Promise(r=>setTimeout(r,250));
      const it=planx.board.get('paste');
      showPage(it.id,0); e.requestRender();
      return docLines(it).find(l=>l.h===2)?.page;
    })()`);
    expect(target>0,'pasted heading on another sheet').toBeTruthy();
    await sleep(300);
    await p.click(await linkCenter(p,'#следующий-шаг'));
    await sleep(300);
    expect(await p.ev("import('/src/labs/docPage.ts').then(m=>m.pageShown(planx.board.get('paste')))"),'pasted link').toBe(target);
  },

  async 'document accepts a page number in the link menu and respects the setting'(p) {
    await p.waitForPanels();
    await p.ev(`(() => {
      const e = planx.editor;
      e.cam = {x:0,y:0,z:1}; e.camChanged();
      planx.board.add(e.newItem('page', 280, 120, { id:'manual', w:560, h:520, text:'Дальше' + '\\nСтрока'.repeat(35) }));
      e.startEditing('manual');
    })()`);
    await sleep(600);
    await p.ev(`(() => {
      const word = document.querySelector('.rich-edit').firstElementChild.firstChild;
      getSelection().setBaseAndExtent(word, 0, word, 6);
    })()`);
    await p.click(await p.at('.tfmt button[aria-label="Ссылка"]'));
    await p.cdp('Input.insertText', { text:'#page=2' });
    await p.key('Enter','Enter',13);
    expect(await p.ev("planx.board.get('manual').links[0].url"), 'keeps a fragment').toBe('#page=2');
    await p.click([965,480]);
    const current = () => p.ev("import('/src/labs/docPage.ts').then(m=>m.pageShown(planx.board.get('manual')))");
    const enable = on => p.ev(`import('/src/labs/labs.ts').then(m=>m.setLab('docLinks',${on}))`);
    await enable(false);
    await p.click(await linkCenter(p,'#page=2'));
    expect(await current(), 'disabled').toBe(0);
    await p.click([965,480]);
    await enable(true);
    await sleep(450);
    await p.click(await linkCenter(p,'#page=2'));
    expect(await current(), 'enabled').toBe(1);
  },

  async 'HTML keeps links to distinct headings with the same title and English hints'(p) {
    await p.waitForPanels();
    const html = '<p><a href="#finish"><b>Jump</b> to the end</a></p><h2>Summary</h2>' +
      '<p>Another line</p>'.repeat(30) + '<h2 id="finish">Summary</h2><p><a href="#gone">Missing</a></p>';
    const target = await p.ev(`(async () => {
      const e = planx.editor;
      e.cam = {x:0,y:0,z:1}; e.camChanged();
      const {setLocale} = await import('/src/i18n/english.ts');
      setLocale('en');
      const {readTextDoc} = await import('/src/labs/docImport.ts');
      const {docLines} = await import('/src/labs/docPage.ts');
      const data = await readTextDoc(new File([${JSON.stringify(html)}], 'toc.html', {type:'text/html'}));
      const it = e.newItem('page',300,100,{id:'html-toc',w:560,h:520,...data});
      planx.board.add(it);
      window.addEventListener('planx:toast', e => window.messageText = e.detail.text);
      return docLines(it).filter(l => l.h).at(-1).page;
    })()`);
    await sleep(250);
    expect(await p.ev("planx.board.get('html-toc').links[0].e"), 'entire formatted label').toBe('Jump to the end'.length);
    await p.click(await linkCenter(p, '#summary-1'));
    await sleep(280);
    expect(await p.ev("import('/src/labs/docPage.ts').then(m => m.pageShown(planx.board.get('html-toc')))"), 'second heading').toBe(target);
    await p.click(await linkCenter(p, '#gone'));
    expect(await p.ev('window.messageText'), 'missing target').toBe('Section or page not found');
  },

  async 'document follows a heading and a page link without opening another window'(p) {
    await p.waitForPanels();
    const md = '[К итогам](#итоги) [Ошибка](#нет) [Сайт](https://example.org/#top)\n' +
      'Ещё одна строка\n'.repeat(30) + '## Итоги\n[В начало](#page=1)';
    const target = await p.ev(`(async () => {
      const e = planx.editor;
      e.cam = {x:0,y:0,z:1}; e.camChanged();
      const {fromMarkdown} = await import('/src/labs/richDoc.ts');
      const {docLines} = await import('/src/labs/docPage.ts');
      const it = e.newItem('page',300,100,{id:'toc',w:560,h:520,...fromMarkdown(${JSON.stringify(md)})});
      planx.board.add(it); e.setSelection([]);
      window.opened = [];
      window.open = url => window.opened.push(url);
      window.addEventListener('planx:toast', e => window.messageText = e.detail.text);
      return docLines(it).find(l => l.h).page;
    })()`);
    expect(target > 0, 'heading on another page').toBeTruthy();
    const current = () => p.ev("import('/src/labs/docPage.ts').then(m => m.pageShown(planx.board.get('toc')))");
    await sleep(250);
    await p.click(await linkCenter(p, '#итоги'));
    await sleep(280);
    expect(await current(), 'jump to heading').toBe(target);
    await p.click(await linkCenter(p, '#page=1'));
    await sleep(280);
    expect(await current(), 'back to first page').toBe(0);
    await p.click(await linkCenter(p, '#нет'));
    expect(await current(), 'broken link stays here').toBe(0);
    expect(await p.ev('window.messageText'), 'missing target').toBe('Раздел или страница не найдены');
    await p.click(await linkCenter(p, 'https://example.org/#top'));
    expect(await p.ev('window.opened.join()'), 'only external link opens a tab').toBe('https://example.org/#top');
  },
};
