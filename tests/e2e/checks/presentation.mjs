import JSZip from 'jszip';
import { expect, sleep, until } from '../lib.mjs';

const showStrip = '.bar.panel:not(.gone) [aria-label="Показать панель слайдов"]';
const hideStrip = '.bar.panel:not(.gone) [aria-label="Скрыть панель слайдов"]';

async function openStrip(p) {
  await until(()=>p.rect(showStrip),'show slide panel button',3200);
  await p.click(await p.at(showStrip));
  await until(()=>p.rect('.slide-strip:not(.gone)'),'open slide panel',3200);
  await p.ev("Promise.all(document.querySelector('.slide-strip:not(.gone)').getAnimations().map(a=>a.finished)).then(()=>true)");
}

async function expectDeleteBesideStrip(p) {
  const dialog = '.confirm:not(.gone)';
  await until(() => p.rect(dialog + ' .primary.danger'), 'confirm slide deletion');
  await p.ev("Promise.all(document.querySelector('.confirm:not(.gone)').getAnimations().map(a=>a.finished)).then(()=>true)");
  const strip = await p.rect('.slide-strip:not(.gone)'), box = await p.rect(dialog);
  expect(box.l - strip.r, 'gap beside slide panel').toBeNear(8, 1);
  expect(box.t + box.b, 'centred on slide panel').toBeNear(strip.t + strip.b, 2);
}

export const checks = {
  async 'slide panel toggle and both diagonal corners keep the deck in place'(p) {
    await p.waitForPanels();
    await p.ev(`(()=>{
      const e=planx.editor;
      e.cam={x:0,y:0,z:1}; e.camChanged(); e.addPresentation({x:840,y:400});
      window.deckId=[...e.selection][0];
    })()`);
    const data=()=>p.ev("JSON.stringify(planx.board.get(deckId))");
    const original=await data(), strip='.slide-strip:not(.gone)';
    await until(()=>p.rect(showStrip),'toggle');
    expect(await p.rect(strip),'initially hidden').toBeFalsy();
    await openStrip(p);
    const start=await p.rect(strip);
    const pull=async(side,dx,dy,cursor)=>{
      const target=strip+' .slide-strip-corner.'+side+'-left';
      const [x,y]=await p.at(target);
      expect(await p.ev(`getComputedStyle(document.elementFromPoint(${x},${y})).cursor`),side+' cursor').toBe(cursor);
      await p.drag([x,y],[x+dx,y+dy]);
      const box=await p.rect(strip);
      expect(box.r,'fixed right edge').toBe(start.r);
      expect(box.b+box.t,'fixed vertical centre').toBeNear(start.t+start.b);
      return box;
    };
    const larger=await pull('top',-114,-30,'nwse-resize');
    expect(larger.w,'extra column').toBe(start.w+114);
    expect(larger.h,'growth at both ends').toBeNear(start.h+60);
    const smaller=await pull('bottom',114,-60,'nesw-resize');
    expect(smaller.w,'back to one column').toBe(start.w);
    expect(smaller.h,'height limited by slide').toBe(start.h);
    await p.click(await p.at(hideStrip));
    await until(async()=>!await p.rect(strip),'panel hidden');
    expect(await p.rect(showStrip+':not(.on)'),'toggle returns to normal').toBeTruthy();
    expect(await data(),'deck unchanged').toBe(original);
    await p.click(await p.at('.slide-title-play'));
    await until(()=>p.rect('.slide-stage canvas'),'play without opening the strip');
  },
  async 'slide palette keeps literal text, shape and connector colours in either theme'(p) {
    await p.waitForPanels();
    await p.ev(`(()=>{
      const e=planx.editor,b=e.board;
      e.cam={x:0,y:0,z:1}; e.camChanged();
      e.addPresentation({x:600,y:400});
      const deck=[...e.selection][0];
      b.add(e.newItem('text',350,235,{id:'title',text:'Презентация',w:390,h:64,fs:36,tc:'blue'}));
      for(const [id,x] of [['left',350],['right',720],['outside',1030]])
        b.add(e.newItem('rect',x,410,{id,w:140,h:100,color:'green',sc:'none'}));
      b.update(deck,{color:'#000000',members:['title','left','right']});
      b.addLink({id:'arrow',from:'left',to:'right',style:'straight',lw:6});
      e.setSelection(['title']); e.startEditing('title',null,'end');
    })()`);
    const click=async q=>p.click(await p.at(q));
    const choose=label=>click('.slide-colors [aria-label="'+label+'"]');
    await until(()=>p.rect('.tfmt [aria-label="Цвет текста"]'),'formatting text');
    await sleep(250);
    await click('.tfmt [aria-label="Цвет текста"]');
    const palette=()=>p.ev(`[...document.querySelectorAll('.tfmt .slide-colors .sw')].map(b=>b.style.backgroundColor).join('|')`);
    const light=await palette();
    expect(light.split('|').length,'22 colours and a custom picker').toBe(23);
    await choose('Цвет текста: Белый');
    expect(await p.ev("planx.board.get('title').tc"),'white text').toBe('#FFFFFF');
    await p.ev("import('/src/labs/theme.ts').then(m=>m.setDarkTheme(true))");
    await sleep(250);
    expect(await palette(),'same colours in dark mode').toBe(light);
    expect(await p.ev("planx.board.get('title').tc"),'still white').toBe('#FFFFFF');
    await p.escape();
    await p.escape();
    const select=async id=>{
      await p.ev(`planx.editor.setSelection(['${id}'])`);
      await sleep(300);
    };
    await select('left');
    const button='.bar.panel:not(.gone) [aria-label="Цвет"]';
    await click(button);
    const grid=await p.ev(`(()=>{
      const chips=[...document.querySelectorAll('.palette-pop > .slide-colors .sw')];
      const boxes=chips.map(chip=>chip.getBoundingClientRect());
      return [chips.length,new Set(boxes.map(b=>b.top)).size,
        boxes.every((b,i)=>chips[i]===document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)
          && (!i || b.top!==boxes[i-1].top || b.left>boxes[i-1].right))].join();
    })()`);
    expect(grid,'three rows, each swatch separately clickable beside the opacity slider').toBe('24,3,true');
    await choose('Заливка: #55ACFB');
    await click('.palette-pop [aria-label="Обводка"]');
    await choose('Обводка: Белый');
    expect(await p.ev("planx.board.get('left').color+' '+planx.board.get('left').sc"),'exact fill and outline').toBe('#55ACFB #FFFFFF');
    await click(button);
    await p.itemMenu('Параметры');
    await choose('Заливка: Чёрный');
    expect(await p.ev("planx.board.get('left').color"),'black via properties').toBe('#000000');
    await p.escape();
    await select('arrow');
    await click('.bar.panel [aria-label="Цвет и стрелки линий"]');
    await choose('Цвет: Белый');
    expect(await p.ev("planx.board.getLink('arrow').color"),'white connector').toBe('#FFFFFF');
    await select('outside');
    await click(button);
    expect(await p.rect('.palette-pop .slide-colors'),'ordinary canvas palette outside').toBe(null);
    expect(await p.rect('.palette-pop .ink-palette-row'),'standard shape colours').toBeTruthy();
  },
  async 'exact slide colours on the board, thumbnail, stage and in exports'(p) {
    await p.waitForPanels();
    await p.ev(`(async()=>{
      (await import('/src/labs/theme.ts')).setDarkTheme(false);
      const e=planx.editor,b=e.board;
      e.cam={x:0,y:0,z:1};e.camChanged();
      e.addPresentation({x:600,y:400});
      window.deckId=[...e.selection][0];
      const add=(kind,id,x,y,props)=>b.add(e.newItem(kind,x,y,{id,w:160,h:100,sc:'none',...props}));
      add('text','title',300,240,{text:'Проект',fs:40,w:350,h:64});
      add('rect','first',300,350,{color:'green'});
      add('frame','inside',690,325,{w:220,h:150,color:'none',members:['last']});
      add('rect','last',720,350,{color:'yellow'});
      add('rect','outside',1050,350,{color:'green',w:100});
      b.update(deckId,{members:['title','first','inside']});
      b.addLink({id:'arrow',from:'first',to:'last',style:'straight',color:'red',lw:8});
      e.setSelection([deckId]);
      await document.fonts.ready;
      window.slidePixel=(selector,x,y)=>{
        const c=selector?document.querySelector(selector):e.canvas;
        if(!c?.width) return '';
        const px=selector?(x-200)*c.width/800:x*c.width/innerWidth;
        const py=selector?(y-175)*c.height/450:y*c.height/innerHeight;
        return c.getContext('2d').getImageData(px,py,1,1).data.slice(0,3).join();
      };
    })()`);
    await openStrip(p);
    await until(()=>p.rect('.slide-list canvas'),'thumbnail');
    const palette='.bar.panel [aria-label="Цвет"]';
    await p.click(await p.at(palette));
    const checkBackground=async rgb=>{
      await until(()=>p.ev(`slidePixel('',930,220)==='${rgb}' && slidePixel('.slide-list canvas',930,220)==='${rgb}'`),'exact board and thumbnail '+rgb,3500);
    };
    await p.click(await p.at('.palette-pop [aria-label="Светлый фрейм green"]'));
    await checkBackground('214,245,215');
    await p.click(await p.at('.palette-pop [aria-label="Контрастный фрейм blue"]'));
    await checkBackground('85,172,251');
    expect(await p.ev("document.querySelector('.palette-pop .paint-fill').style.backgroundColor"),'fill indicator').toBe('rgb(85, 172, 251)');
    await p.click(await p.at(palette));
    const colours=selector=>p.ev(`[380,580,800].map(x=>slidePixel('${selector}',x,400)).join('|')`);
    const expected='214,245,215|224,87,46|255,238,195';
    expect(await colours(''),'two shapes and their connector').toBe(expected);
    const outside=await p.ev("slidePixel('',1100,400)");
    await p.ev("import('/src/labs/theme.ts').then(m=>m.setDarkTheme(true))");
    await until(async()=>await p.ev("slidePixel('',1100,400)")!==outside,'outside shape changes with the board',3500);
    await checkBackground('85,172,251');
    expect(await colours(''),'slide artwork in dark mode').toBe(expected);
    await p.click(await p.at('.slide-title-play'));
    const stage='.slide-stage > canvas';
    await until(()=>p.ev(`slidePixel('${stage}',930,220)==='85,172,251'`),'stage background',3500);
    expect(await colours(stage),'playing the slide').toBe(expected);
    await p.key('Escape','Escape',27);
    const files=await p.ev(`(async()=>{
      const {writeSlideHtml}=await import('/src/labs/slideHtml.ts');
      const {writePptx}=await import('/src/labs/pptxExport.ts');
      const e=planx.editor,deck=e.board.get(deckId);
      const html=await (await writeSlideHtml(e,deck)).text();
      const page=new DOMParser().parseFromString(html,'text/html').querySelector('.motion-page');
      const pptx=await writePptx(e,deck), reader=new FileReader();
      return new Promise(resolve=>{
        reader.onload=()=>resolve([page.style.backgroundColor,reader.result.split(',')[1]]);
        reader.readAsDataURL(pptx);
      });
    })()`);
    expect(files[0],'HTML background').toBe('rgb(85, 172, 251)');
    const zip=await JSZip.loadAsync(files[1],{base64:true});
    const xml=await zip.file('ppt/slides/slide1.xml').async('string');
    expect(xml.match(/<p:bg>.*?<\/p:bg>/s)?.[0].includes('55ACFB'),'PPTX background').toBe(true);
  },
  async 'pick a presentation before its contents, then switch freely within the slide'(p) {
    await p.waitForPanels();
    await p.ev(`(()=>{
      const e=planx.editor, b=e.board;
      e.cam={x:0,y:0,z:1}; e.camChanged();
      e.addPresentation({x:600,y:400});
      window.deckId=[...e.selection][0];
      e.addItem(e.newItem('text',340,280,{id:'heading',text:'Кофейня',fs:32,w:200,h:50}));
      e.addItem(e.newItem('rect',700,415,{id:'block',text:'Кофе',color:'blue',w:140,h:90}));
      b.add(e.newItem('frame',320,645,{id:'ordinary',w:340,h:105,members:['child']}));
      b.add(e.newItem('rect',430,665,{id:'child',w:120,h:60,color:'yellow'}));
      e.setSelection([]);
    })()`);
    const picked=()=>p.ev('[...planx.editor.selection].join()');
    const deck=await p.ev('deckId');
    const heading=[390,301],block=[770,460];
    await p.click(heading);
    expect(await picked(),'first click on text').toBe(deck);
    await openStrip(p);
    await until(()=>p.rect('.slide-strip'),'slide controls');
    await p.click(heading);
    expect(await picked(),'next click on text').toBe('heading');
    expect(await p.ev('planx.editor.editingId'),'not yet typing').toBeFalsy();
    await p.click(block);
    expect(await picked(),'another member').toBe('block');
    await p.click([1080,665]);
    expect(await picked(),'deselected').toBe('');
    await p.click(block);
    expect(await picked(),'back from outside').toBe(deck);
    await p.click([490,695]);
    expect(await picked(),'ordinary frame stays unchanged').toBe('child');
    const panels=()=>p.ev("!!document.querySelector('.slide-strip,.pop.slide-buttons')");
    await p.mouse('mouseMoved',...block);
    await p.mouse('mousePressed',...block);
    await until(async()=>await picked()===deck,'provisional pick');
    expect(await panels(),'no controls on press').toBe(false);
    await p.mouse('mouseMoved',785,475);
    await p.mouse('mouseMoved',810,490);
    await until(()=>p.ev("planx.board.get(deckId).x>220"),'moving the deck');
    expect(await panels(),'no controls during a fresh drag').toBe(false);
    await p.mouse('mouseReleased',810,490);
    expect(await p.ev("planx.board.get(deckId).x>220 && planx.board.get('block').x-planx.board.get(deckId).x===500"),'drag from outside moves the whole presentation').toBe(true);
    expect(await picked(),'a fresh drag does not select the deck').toBe('');
    expect(await panels(),'no controls after a fresh drag').toBe(false);
    await p.click([810,490]);
    await until(panels,'click opens controls');
    await p.mouse('mouseMoved',430,390);
    await p.mouse('mousePressed',430,390);
    await p.mouse('mouseMoved',470,390);
    await until(async()=>!await panels(),'hide controls while moving a picked deck');
    await p.mouse('mouseReleased',470,390);
    await until(panels,'restore controls on an already selected deck');
    await p.click(await p.at('.slide-title-play'));
    await until(()=>p.rect('.slide-stage canvas'),'play from the title');
  },
  async 'slide menu: start the current slide just like the title play button'(p) {
    await p.waitForPanels();
    await p.ev(`(async()=>{
      const e=planx.editor, {addSlide}=await import('/src/labs/presentation.ts');
      e.cam={x:0,y:0,z:1}; e.camChanged();
      e.addPresentation({x:680,y:400});
      addSlide(e,[...e.selection][0]);
    })()`);
    await openStrip(p);
    const first='.slide-file-menu button:first-child';
    await p.click(await p.at('.slide-actions [aria-haspopup="menu"]'));
    await until(()=>p.rect(first),'first menu action');
    expect(await p.ev(`document.querySelector('${first}').innerText`)).toBe('Включить презентацию');
    for (const trigger of [first,'.slide-title-play']) {
      await p.click(await p.at(trigger));
      await until(()=>p.rect('.slide-stage canvas'),'playing the slide');
      expect(await p.ev("document.querySelector('.slide-stage .slide-buttons span').innerText"),'current slide').toBe('2 / 2');
      await p.key('Escape','Escape',27);
      await until(()=>p.rect('.slide-strip:not(.gone)'),'return to slide previews');
      expect(await p.rect('.slide-strip:not(.gone) .slide-file-menu'),'menu closed on return').toBeFalsy();
    }
  },
  async 'slide focus: keep the frame and controls while dragging and open its settings from the slide menu'(p) {
    await p.waitForPanels();
    await p.ev(`(()=>{
      const e=planx.editor;
      e.cam={x:0,y:0,z:1}; e.camChanged();
      e.addPresentation({x:600,y:400});
      window.deckId=[...e.selection][0];
      e.addItem(e.newItem('rect',450,310,{id:'piece',w:140,h:90,color:'blue'}));
      e.setSelection([deckId]);
    })()`);
    await openStrip(p);
    await until(()=>p.rect('.slide-strip'),'slide strip');
    await p.ev("window.panels=[document.querySelector('.slide-strip'),document.querySelector('.slide-actions')];void 0");
    const controls=()=>p.ev('panels.every(el=>el?.isConnected && el.offsetHeight>0)');
    const outlined=()=>p.ev(`(()=>{
      const e=planx.editor,k=e.dpr;
      const pixels=e.canvas.getContext('2d').getImageData(410*k,170*k,1,5*k).data;
      return pixels.some((v,i)=>i%4===2 && v>pixels[i-2]+65);
    })()`);
    await until(outlined,'deck selected');
    await p.mouse('mouseMoved',520,355);
    await p.mouse('mousePressed',520,355);
    await p.mouse('mouseMoved',540,370);
    await p.mouse('mouseMoved',611,416);
    await until(()=>p.ev("planx.board.get('piece').x>500"),'move a child');
    expect(await controls(),'mounted during the drag').toBe(true);
    expect(await outlined(),'deck stays outlined').toBe(true);
    await p.mouse('mouseReleased',611,416);
    expect(await p.ev('[...planx.editor.selection].join()'),'back to the deck after a fresh drag').toBe(await p.ev('deckId'));
    await p.click([611,416]);
    await p.drag([611,416],[660,450]);
    expect(await p.ev('[...planx.editor.selection].join()'),'already selected child stays selected').toBe('piece');
    expect(await p.ev("planx.board.get(deckId).x===200 && planx.board.get(deckId).y===175 && planx.board.get('piece').x>560"),'only the child moved').toBe(true);
    expect(await controls(),'same panels after release').toBe(true);
    expect(await outlined(),'outline after release').toBe(true);
    await p.click(await p.at('.slide-actions [aria-haspopup="menu"]'));
    expect(await p.ev("Array.from(document.querySelector('.slide-file-menu').children,b=>b.innerText||b.role).join('|')"))
      .toBe('Включить презентацию|Параметры презентации|separator|Удалить слайд|Добавить слайд|Дублировать слайд|separator|Импорт|Экспорт');
    expect(await p.ev("document.querySelector('.slide-file-menu .danger').disabled"),'cannot delete the only slide').toBe(true);
    await p.click(await p.row('Параметры презентации'));
    await until(()=>p.rect('.params-pop .slide-settings select'),'presentation settings from a selected child');
    await p.click(await p.at('.params-pop .pptx-slides-toggle'));
    expect(await p.ev("!!planx.board.get(deckId).pptxSlidesAsImages && !planx.board.get('piece').pptxSlidesAsImages"),'apply to deck only').toBe(true);
    await p.escape();
    await p.click([1080,665]);
    await until(async()=>!await controls(),'panels close on deselection');
  },
  async 'hybrid: real text and vectors, high-resolution graphics, local fonts and safe selection'(p) {
    await p.waitForPanels();
    const check = async () => {
      const { writeSlideHtml } = await import('/src/labs/slideHtml.ts');
      const { chartExample } = await import('/src/labs/chartExample.ts');
      const { addSlide } = await import('/src/labs/presentation.ts');
      const e = planx.editor;
      e.addPresentation({ x: 400, y: 225 });
      const id = [...e.selection][0];
      const label = 'Plan </text><script>window.injected=true</script> & Мир';
      e.addItem(e.newItem('text', 18, 12, { text: label, w: 755, h: 50, fs: 18 }));
      e.addItem(e.newItem('text', 30, 64, { text: 'Скрыто', hid: true }));
      e.addItem(e.newItem('ellipse', 25, 64, { w: 116, h: 54, text: 'Start', color: 'blue' }));
      e.addItem(e.newItem('ink', 160, 90, { w: 124, h: 4, iw: 124, pts: [2,2,122,2], shapeLine: true, sw: 3 }));
      e.addItem(e.newItem('sticky', 300, 57, { w: 112, h: 112, color: 'yellow', text: 'Заметка' }));
      e.addItem(e.newItem('text', 425, 84, { text: 'Onest', w: 130, h: 48, ff: 'onest', rot: .2 }));
      e.addItem(e.newItem('text', 530, 138, { text: 'Курсив', w: 160, h: 42, fi: true, ff: 'shantell' }));
      const { parts: [table, chart] } = chartExample('bar', 'ru');
      e.addItem({ ...table, x: 28, y: 174 });
      e.addItem({ ...chart, x: 367, y: 183, w: 416, h: 250 });
      addSlide(e, id);
      e.addItem(e.newItem('text', 24, 40, { text: 'Plan & Мир', fs: 26, fw: 700, w: 350, h: 72 }));
      const original = document.createElement('canvas');
      original.width = 80; original.height = 48;
      original.getContext('2d').fillRect(0, 0, 80, 48);
      e.addItem(e.newItem('image', 70, 155, { src: original.toDataURL(), w: 200, h: 120 }));
      const html = await (await writeSlideHtml(e, e.board.get(id))).text();
      const f = document.createElement('iframe');
      const loaded = new Promise(resolve => f.onload = resolve);
      f.width = '900'; f.height = '530'; f.srcdoc = html;
      document.body.append(f); await loaded;
      const d = f.contentDocument, w = f.contentWindow, page = d.querySelector('section');
      const text = page.querySelector('text');
      await d.fonts.ready;
      const fonts = [...d.fonts].map(face => [face.family, face.status]);
      const images = await Promise.all([...page.querySelectorAll('image')].map(async node => {
        const img = new w.Image();
        img.src = node.getAttribute('href');
        await img.decode();
        return img.src.startsWith('data:image/png;base64,') && img.naturalWidth === 2 * Number(node.getAttribute('width'));
      }));
      const range = d.createRange();
      range.selectNodeContents(text);
      const selection = w.getSelection();
      selection.addRange(range);
      d.querySelector('main').click();
      const result = {
        copy: !page.hidden && selection.toString() === label && w.getComputedStyle(text).userSelect === 'text',
        safe: !w.injected && !html.includes('Скрыто') && d.scripts.length === 1 &&
          !d.querySelector('script[src],link[href]') && !w.performance.getEntriesByType('resource').some(r=>/^https?:/.test(r.name)),
        vector: !!page.querySelector('path[d*="A"]') && !!page.querySelector('path[stroke-width="3"]') &&
          !!page.querySelector('clipPath') && ['Заметка','Январь','Курсив','Onest'].every(s=>page.textContent.includes(s)),
        images, fonts: fonts.length === 4 && fonts.every(([,state])=>state==='loaded') ? true : fonts,
      };
      selection.removeAllRanges();
      d.querySelector('main').click();
      result.next = page.hidden;
      const photo = new w.Image();
      photo.src = d.querySelector('section:not([hidden]) image').getAttribute('href');
      await photo.decode();
      result.original = [photo.naturalWidth, photo.naturalHeight];
      f.remove();
      return result;
    };
    const result = await p.ev('(' + check.toString() + ')()');
    expect(JSON.stringify(result), 'offline selection, shapes, pen, table, chart and only the four used font files')
      .toBe('{"copy":true,"safe":true,"vector":true,"images":[true,true],"fonts":true,"next":true,"original":[80,48]}');
  },
  async 'display: animated slides redraw live text at screen resolution after moving and resizing'(p) {
    await p.waitForPanels();
    const resize = (width,scale) => p.cdp('Emulation.setDeviceMetricsOverride',
      {width,height:800,deviceScaleFactor:scale,mobile:false});
    await p.ev(`(async () => {
      const e=planx.editor;
      e.cam={x:0,y:0,z:1};e.camChanged();
      e.addPresentation({x:600,y:380});
      const id=[...e.selection][0];
      e.board.update(id,{slidePlayback:'click',slideSpeed:'fast'});
      e.addItem(e.newItem('text',270,215,{text:'Чёткий текст 123',fs:18,w:260,h:40}));
      e.addItem(e.newItem('text',270,350,{text:'Следующий шаг',fs:22,w:310,h:50}));
      e.setSelection([id]);
      await document.fonts.ready;
    })()`);
    await p.click(await p.at('.slide-title-play'));
    const matches = (width,scale,all) => p.ev(`(async () => {
      const c=document.querySelector('.slide-stage > canvas');
      if (!c || c.width!==${width*scale} || c.height!==${Math.round(width*scale*9/16)}) return false;
      const {drawSlide}=await import('/src/canvas/renderer.ts');
      const {peekView}=await import('/src/editor/frames.ts');
      const {slideTheme,visibleSlides}=await import('/src/labs/slideScene.ts');
      const e=planx.editor, deck=e.board.list().find(i=>i.slides);
      const ids=visibleSlides(e.board,deck).get(deck.slides[0]);
      if (!${all}) for(const id of ids) if(e.board.get(id).y>300) ids.delete(id);
      // Use the same on-page font environment and canvas backend for the still frame.
      const ref=document.createElement('canvas');ref.width=c.width;ref.height=c.height;
      ref.style.display='none';
      c.after(ref);
      const ctx=ref.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);
      drawSlide(ctx,peekView(e.board,deck.id,slideTheme(),c.width/devicePixelRatio,c.height/devicePixelRatio,devicePixelRatio,0,0,ids));
      const x=Math.floor(c.width*.06), y=Math.floor(c.height*.1);
      const pixels=canvas=>canvas.getContext('2d').getImageData(x,y,Math.ceil(c.width*.48),Math.ceil(c.height*.52)).data;
      const a=pixels(ref),b=pixels(c);ref.remove();
      return a.some(v=>v<80) && a.every((v,i)=>Math.abs(v-b[i])<=1);
    })()`);
    await until(()=>matches(1200,1,false),'first step at normal resolution');
    await resize(1200,2);
    await until(()=>matches(1200,2,false),'same step after moving to a Retina screen');
    await p.key('ArrowRight','ArrowRight',39);
    await until(()=>matches(1200,2,true),'final frame at Retina resolution');
    await resize(1073,2);
    await until(()=>matches(1073,2,true),'resized canvas stays sharp without resetting to step one');
    await p.key('ArrowLeft','ArrowLeft',37);
    await until(()=>matches(1073,2,false),'back to the first step at full resolution');
    await p.key('Escape','Escape',27);
    await resize(1200,1);
  },
  async 'effects: automatic, simultaneous and still playback preserve the final layout'(p) {
    await p.waitForPanels();
    const result = await p.ev(`(async () => {
      const {motionPage} = await import('/src/labs/slideHtml.ts');
      const {SlideFonts} = await import('/src/labs/slideFonts.ts');
      const {slideTheme, visibleSlides} = await import('/src/labs/slideScene.ts');
      const {drawSlide} = await import('/src/canvas/renderer.ts');
      const {peekView} = await import('/src/editor/frames.ts');
      const e=planx.editor;
      e.addPresentation({x:400,y:225});
      const id=[...e.selection][0];
      e.addItem(e.newItem('text',380,220,{w:170,h:110,text:'List item that wraps\\nNext item',ls:'bullet',fs:18}));
      e.addItem(e.newItem('rect',50,40,{w:270,h:140,text:'Header\\nAnother line',color:'blue',fs:20}));
      const deck=e.board.get(id);
      const scene=peekView(e.board,id,slideTheme(),800,450,1,0,0,visibleSlides(e.board,deck).get(deck.slides[0]));
      const fonts = new SlideFonts();
      const auto=await motionPage(scene,{...deck,slidePlayback:'auto'},fonts,0);
      const together=await motionPage(scene,{...deck,slidePlayback:'together',slideEffect:'fade'},fonts,1);
      const still=await motionPage(scene,deck,fonts,2);
      // SVG and canvas smooth edges differently. Compare every line, its baseline and
      // advance against the ordinary slide renderer, including the wrapped list entry.
      const ctx=document.createElement('canvas').getContext('2d'), original=[];
      ctx.fillText=(s,x,y)=>{
        const width=ctx.measureText(s).width;
        const left=x-(ctx.textAlign==='center'?width/2:ctx.textAlign==='right'?width:0);
        original.push([s,left,y,width]);
      };
      drawSlide(ctx,scene);
      const same=page=>{
        const text=[...page.querySelectorAll('text')];
        return !page.querySelector('image') && !!page.querySelector('path') && text.length===original.length &&
          text.every((t,i)=>t.textContent===original[i][0] && ['x','y','textLength'].every((k,j)=>
            Math.abs(Number(t.getAttribute(k))-original[i][j+1])<.01));
      };
      const steps=page=>page.querySelectorAll('[data-step]');
      const delay=auto.querySelector('[data-step="1"]').style.animationDelay;
      return [steps(auto).length,auto.dataset.effect,Math.round(parseFloat(delay)*(delay.endsWith('ms') ? 1 : 1000)),
        steps(together).length,together.dataset.effect,steps(still).length,!still.dataset.effect,
        [auto,together,still].every(same)&&original.length>=5];
    })()`);
    expect(JSON.stringify(result),'correct timing, original positions and paragraph split').toBe('[4,"rise",416,1,"fade",1,true,true]');
  },
  async 'motion: paragraphs, list items and controls work in Plan and in a standalone HTML file'(p) {
    await p.waitForPanels();
    await p.ev(`(async () => {
      const e = planx.editor;
      e.cam={x:0,y:0,z:1};e.camChanged();
      e.addPresentation({x:600,y:380});
      const id = [...e.selection][0];
      e.board.update(id,{text:'Plan </title><script>window.injected=true</script>'});
      e.addItem(e.newItem('text',300,200,{text:'Первый пункт с переносом строки\\nВторой пункт',ls:'number',w:170,h:180,fs:18}));
      e.addItem(e.newItem('rect',300,405,{text:'Финал',w:220,h:70,color:'blue'}));
      e.addItem(e.newItem('text',350,505,{text:'Never show this',hid:true}));
      const {addSlide,showSlide} = await import('/src/labs/presentation.ts');
      addSlide(e,id);
      showSlide(e,id,e.board.get(id).slides[0]);
    })()`);
    await p.itemMenu('Параметры');
    const select = async (n, value) => p.ev(`(() => {
      const field = document.querySelectorAll('.slide-settings select')[${n}];
      field.value = '${value}';
      field.dispatchEvent(new Event('change',{bubbles:true}));
    })()`);
    await until(() => p.rect('.slide-settings select'), 'animation settings');
    await select(0, 'click');
    await select(1, 'right');
    await select(2, 'slow');
    await p.escape();
    const click = async sel => p.click(await p.at(sel));
    await click('.slide-title-play');
    const pixels = () => p.ev(`(() => {
      const c=document.querySelector('.slide-stage > canvas');
      const ctx=c.getContext('2d'), k=c.width/800;
      const area=(y,h)=>ctx.getImageData(60*k,y*k,340*k,h*k).data.reduce((n,v)=>n+Number(v<235),0);
      return [area(35,195),area(240,90)];
    })()`);
    await until(async () => (await pixels())[0] > 200, 'first paragraph');
    const first = (await pixels())[0];
    await click('.slide-stage > canvas');
    await until(async () => (await pixels())[0] > first * 1.15, 'second paragraph');
    expect((await pixels())[1], 'shape is still hidden').toBe(0);
    await p.key('ArrowRight','ArrowRight',39);
    await until(async () => (await pixels())[1] > 500, 'shape');
    await p.key('ArrowLeft','ArrowLeft',37);
    await until(async () => (await pixels())[1] === 0, 'one step back');
    expect((await pixels())[0] > first * 1.15, 'both paragraphs still visible').toBe(true);
    await p.key('Escape','Escape',27);
    await openStrip(p);
    await until(() => p.rect('.slide-actions [aria-haspopup="menu"]'), 'presentation file menu');
    const result = await p.ev(`(async () => {
      const {writeSlideHtml}=await import('/src/labs/slideHtml.ts');
      const e=planx.editor, deck=e.board.list().find(i=>i.slides);
      const html=await (await writeSlideHtml(e,deck)).text();
      const f=document.createElement('iframe');
      const ready=new Promise(resolve=>f.onload=resolve);
      f.srcdoc=html; document.body.append(f); await ready;
      const d=f.contentDocument, w=f.contentWindow, first=d.querySelector('section');
      const visible=()=>first.querySelectorAll('[data-step]:not([hidden])').length;
      const counts=[visible()];
      d.querySelector('main').click(); counts.push(visible());
      d.getElementById('next').click(); counts.push(visible());
      d.dispatchEvent(new w.KeyboardEvent('keydown',{key:'ArrowRight'})); counts.push(first.hidden);
      d.getElementById('prev').click(); counts.push(visible());
      d.getElementById('prev').click(); counts.push(visible());
      const clean=!w.injected && !html.includes('Never show this') && !d.querySelector('script[src],link[href]') &&
        !first.querySelector('image') && first.textContent.includes('Второй пункт') &&
        first.querySelector('path') && html.includes('data:font/woff2;base64,');
      const result=[counts,clean,first.dataset.effect,first.style.getPropertyValue('--time'),d.querySelectorAll('section').length];
      f.remove();
      return result;
    })()`);
    expect(JSON.stringify(result),'offline slide steps, vector text and settings').toBe('[[1,2,3,true,3,2],true,"right","900ms",2]');
  },
  async 'strip: bottom edge resizes both ways about the centre and the open menu clears the selection bar'(p) {
    await p.waitForPanels();
    await p.ev(`(async()=>{
      const e=planx.editor,{addSlide}=await import('/src/labs/presentation.ts');
      (await import('/src/labs/labs.ts')).setLab('panelOver',false);
      e.cam={x:0,y:0,z:1};e.camChanged();e.addPresentation({x:innerWidth/2+230,y:innerHeight/2});
      window.deckId=[...e.selection][0];
      for(let i=1;i<6;i++) addSlide(e,deckId);
    })()`);
    await openStrip(p);
    const strip='.slide-strip', grip='.slide-strip-resize';
    const overflows=()=>p.ev("(()=>{const list=document.querySelector('.slide-list');return list.scrollHeight>list.clientHeight})()");
    await until(()=>p.rect(grip),'resize edge');
    const before=await p.rect(strip);
    expect(await overflows(),'scrollbar before resize').toBe(true);
    const [x,y]=await p.at(grip);
    await p.mouse('mousePressed',x,y);
    await p.mouse('mouseMoved',x,y+40);
    await until(async()=>(await p.rect(strip)).h===before.h+80,'resize during the drag',2500);
    const larger=await p.rect(strip);
    expect(larger.t).toBe(before.t-40);
    expect(larger.b).toBe(before.b+40);
    expect(await overflows(),'all previews fit').toBe(false);
    await p.mouse('mouseMoved',x,y-25);
    await until(async()=>(await p.rect(strip)).t===before.t,'stop at the slide top',2500);
    await p.mouse('mouseReleased',x,y-25);
    expect((await p.rect(strip)).b,'stop at the slide bottom').toBe(before.b);
    await p.ev("document.querySelector('.slide-strip-resize').focus()");
    await p.key('ArrowUp','ArrowUp',38);
    expect((await p.rect(strip)).h,'keyboard honours the same minimum').toBe(before.h);
    expect(await overflows(),'scrollbar comes back').toBe(true);
    expect(await p.ev("planx.board.get(deckId).h"),'slide size unchanged').toBe(450);
    const height=await p.ev('innerHeight');
    await p.drag(await p.at(grip),[x,height-1]);
    expect((await p.rect(strip)).t,'upper limit').toBe(8);
    expect((await p.rect(strip)).b,'lower limit').toBe(height-8);
    await p.click(await p.at('.slide-actions [aria-haspopup]'));
    await until(()=>p.rect('.slide-file-menu'),'burger menu',2500);
    const hit=await p.ev(`(()=>{
      const bar=document.querySelector('.bar.panel').getBoundingClientRect();
      for(const row of document.querySelectorAll('.slide-file-menu button')){
        const r=row.getBoundingClientRect();
        const l=Math.max(bar.left,r.left),t=Math.max(bar.top,r.top);
        const right=Math.min(bar.right,r.right),bottom=Math.min(bar.bottom,r.bottom);
        if(right-l>12 && bottom-t>12) return document.elementFromPoint((l+right)/2,(t+bottom)/2)?.closest('button')===row;
      }
      return 'no overlap';
    })()`);
    expect(hit,'menu receives pointer events where it overlaps the selection bar').toBe(true);
  },
  async 'strip: left edge adds full columns, centres the footer and supports horizontal slide drags'(p) {
    await p.waitForPanels();
    await p.ev(`(async()=>{
      const e=planx.editor,{addSlide}=await import('/src/labs/presentation.ts');
      e.cam={x:0,y:0,z:1};e.camChanged();e.addPresentation({x:840,y:400});
      const id=[...e.selection][0];
      for(let i=1;i<13;i++) addSlide(e,id);
      window.order=()=>e.board.get(id).slides;
    })()`);
    await openStrip(p);
    const strip='.slide-strip', grip='.slide-strip-width';
    const item=n=>'.slide-cell:nth-child('+n+') .slide-preview';
    await until(()=>p.rect(grip),'left resize edge');
    await p.ev("Promise.all(document.querySelector('.slide-strip').getAnimations().map(a=>a.finished)).then(()=>true)");
    const layout=()=>p.ev(`(()=>{
      const panel=document.querySelector('.slide-strip').getBoundingClientRect();
      const footer=document.querySelector('.slide-actions');
      const [prev,counter,next,menu]=Array.from(footer.children,b=>b.getBoundingClientRect());
      const line=getComputedStyle(footer,'::before');
      return {centre:(prev.left+menu.right-panel.left-panel.right)/2,buttons:menu.right-prev.left,
        line:footer.clientWidth-parseFloat(line.left)-parseFloat(line.right)};
    })()`);
    const original=await p.rect(strip), footer=await layout();
    const [x,y]=await p.at(grip);
    await p.mouse('mousePressed',x,y);
    await p.mouse('mouseMoved',x-32,y);
    expect((await p.rect(strip)).w,'no partial columns').toBe(original.w);
    await p.mouse('mouseMoved',x-100,y);
    await until(async()=>(await p.rect(strip)).w===original.w+114,'second column',2500);
    const two=await p.rect(strip), twoFooter=await layout();
    expect(two.r,'right edge is anchored').toBe(original.r);
    expect(twoFooter.centre,'centred pager and menu').toBe(0);
    expect(twoFooter.buttons,'button spacing unchanged').toBe(footer.buttons);
    expect(twoFooter.line,'full width separator').toBe(footer.line+114);
    expect(await p.ev(`(()=>{
      const list=document.querySelector('.slide-list'), cells=list.children;
      const gap=cells[2].getBoundingClientRect().top-cells[0].getBoundingClientRect().bottom;
      return list.scrollHeight>list.clientHeight && Math.abs(gap-8)<.1;
    })()`),'scrolling rows retain their gap').toBe(true);
    expect((await p.rect(item(2))).t).toBe((await p.rect(item(1))).t);
    expect((await p.rect(item(3))).l).toBe((await p.rect(item(1))).l);
    await p.mouse('mouseMoved',x-230,y);
    await p.mouse('mouseReleased',x-230,y);
    await until(async()=>(await p.rect(strip)).w===original.w+228,'third column',2500);
    expect((await p.rect(item(3))).t).toBe((await p.rect(item(1))).t);
    expect(await p.rect('.slide-list [aria-pressed=true]'),'layout does not pick a preview').toBeFalsy();
    const [a,b,c]=await p.ev('order()');
    const [tx,ty]=await p.at(item(3));
    await p.mouse('mousePressed',...await p.at(item(1)));
    await p.mouse('mouseMoved',tx-15,ty);
    await until(()=>p.rect('.slide-drop-line'),'horizontal drag indicator',2500);
    const line=await p.rect('.slide-drop-line');
    expect(line.w===2 && line.h>45 && line.l>(await p.rect(item(2))).r && line.r<(await p.rect(item(3))).l,
      'vertical line in the gap').toBe(true);
    await p.mouse('mouseReleased',tx-15,ty);
    await until(()=>p.rect(item(2)+'[aria-pressed=true]'),'selected moved slide',2500);
    expect(await p.ev('order().slice(0,3).join()')).toBe([b,a,c].join());
    await p.click(await p.at(item(13)));
    await p.drag(await p.at(grip),[x+20,y]);
    expect((await p.rect(strip)).w,'one column again').toBe(original.w);
    expect((await p.rect(item(13)+'[aria-pressed=true]')).b<=(await p.rect('.slide-list')).b,'selection stays visible').toBe(true);
  },
  async 'strip: full width leaves room to use the menu when neither side fits'(p) {
    await p.waitForPanels();
    await p.ev(`(()=>{
      const e=planx.editor;
      e.cam={x:0,y:0,z:1};e.camChanged();e.addPresentation({x:innerWidth+360,y:400});
    })()`);
    await openStrip(p);
    const grip='.slide-strip-width';
    await until(()=>p.rect(grip),'edge beside the slide');
    const start=await p.at(grip);
    await p.drag(start,[20,start[1]]);
    const width=await p.ev('innerWidth'), panel=await p.rect('.slide-strip');
    expect(panel.l>=70 && panel.l<200 && panel.r>width-100,'maximum columns within the rails').toBe(true);
    await p.click(await p.at('.slide-actions [aria-haspopup]'));
    const menu=await p.rect('.slide-file-menu');
    expect(menu.l>=0 && menu.r<=width,'menu fits the viewport').toBe(true);
    await p.click(await p.row('Добавить слайд'));
    await until(()=>p.rect('.slide-cell:nth-child(2) .slide-preview'),'menu action at full width',2500);
  },
  async 'strip: wheel zooms over short lists, scrolls overflowing previews and always zooms with Cmd'(p) {
    await p.waitForPanels();
    await p.ev(`(async()=>{
      const e=planx.editor;
      e.cam={x:0,y:0,z:1};e.camChanged();e.addPresentation({x:720,y:400});
      window.deckId=[...e.selection][0];
      window.zoomKeys=await import('/src/labs/wheelZoom.ts');
    })()`);
    await openStrip(p);
    await until(()=>p.rect('.slide-strip'),'slide previews');
    const turn=async (selector,modifiers,deltaY=-100)=>{
      const [x,y]=await p.at(selector);
      await p.cdp('Input.dispatchMouseEvent',{type:'mouseWheel',x,y,deltaX:0,deltaY,modifiers});
    };
    const zoom=async (selector,modifiers)=>{
      const z=await p.ev('planx.editor.cam.z');
      await turn(selector,modifiers);
      await until(()=>p.ev('planx.editor.cam.z > '+z),'zoom over '+selector+' with modifiers '+modifiers,2000);
    };
    await p.ev('zoomKeys.setZoomsWithKey(false)');
    await zoom('.slide-list .slide-preview',0);
    await zoom('.slide-list',4);
    await p.ev(`(async()=>{
      const {addSlide}=await import('/src/labs/presentation.ts');
      for(let i=0;i<10;i++) addSlide(planx.editor,deckId);
    })()`);
    await until(()=>p.ev("document.querySelector('.slide-list').scrollTop>0"),'long strip');
    await zoom('.slide-list',4);
    await p.ev('zoomKeys.setZoomsWithKey(true)');
    await zoom('.slide-actions',4);
    await zoom('.slide-list',2);
    const z=await p.ev('planx.editor.cam.z');
    await turn('.slide-list',0,-900);
    await until(()=>p.ev("document.querySelector('.slide-list').scrollTop===0"),'native scrolling');
    await turn('.slide-actions',0,100);
    await until(()=>p.ev("document.querySelector('.slide-list').scrollTop>0"),'scroll from footer');
    expect(await p.ev('planx.editor.cam.z'),'only the previews scrolled').toBe(z);
    await p.ev('planx.editor.cam={x:576,y:320,z:.2};planx.editor.camChanged()');
    await until(()=>p.rect('.slide-tray.compact'),'short strip at low zoom');
    await zoom('.slide-tray.compact',4);
  },
  async 'strip: hover plus inserts a blank slide after the pointed preview'(p) {
    await p.waitForPanels();
    await p.ev(`(async()=>{
      const e=planx.editor, {addSlide}=await import('/src/labs/presentation.ts');
      e.cam={x:0,y:0,z:1};e.camChanged();e.addPresentation({x:720,y:400});
      const id=[...e.selection][0];
      e.addItem(e.newItem('rect',520,300,{w:180,h:70,color:'blue',text:'Plan'}));
      addSlide(e,id);
      window.order=()=>e.board.get(id).slides;
    })()`);
    const icon=selector=>p.ev('getComputedStyle(document.querySelector('+JSON.stringify(selector+' .pi')+')).maskImage');
    await until(()=>p.rect(showStrip),'closed panel');
    const closed=await icon(showStrip);
    await openStrip(p);
    expect(await icon(hideStrip+'.on'),'same icon when open').toBe(closed);
    const first='.slide-cell:first-child', plus=first+' .slide-add';
    const original=await p.ev('order()');
    const opacity=()=>p.ev('getComputedStyle(document.querySelector('+JSON.stringify(plus)+')).opacity');
    expect(await opacity(),'plus hidden at rest').toBe('0');
    await p.mouse('mouseMoved',...await p.at(first));
    await until(async()=>await opacity()==='1','hover plus');
    expect(await p.rect('.slide-cell:nth-child(2) [aria-current=true]'),'hover keeps active slide').toBeTruthy();
    await p.click(await p.at(plus));
    await until(()=>p.ev('order().length===3'),'one new slide');
    const inserted=await p.ev('order()');
    expect(inserted[0],'first unchanged').toBe(original[0]);
    expect(inserted[2],'last unchanged').toBe(original[1]);
    expect(await p.rect('.slide-cell:nth-child(2) [aria-current=true]'),'inserted slide active').toBeTruthy();
    expect(await p.ev("planx.editor.shown().some(i=>i.text==='Plan')"),'slide is blank').toBe(false);
    expect(await p.rect('.slide-drag-ghost'),'no drag').toBeFalsy();
  },
  async 'strip: copy just the focused slide with Cmd+D, Alt arrows and Alt drag'(p) {
    await p.waitForPanels();
    await p.ev(`(()=>{
      const e=planx.editor;
      e.cam={x:0,y:0,z:1};e.camChanged();e.addPresentation({x:720,y:400});
      window.deckId=[...e.selection][0];
      e.addItem(e.newItem('rect',520,300,{w:180,h:70,color:'blue',text:'Plan'}));
      e.setSelection([deckId]);
      window.order=()=>e.board.get(deckId).slides;
    })()`);
    await openStrip(p);
    const slide=n=>'.slide-cell:nth-child('+n+') .slide-preview';
    const current=n=>until(()=>p.rect(slide(n)+'[aria-current=true]'),'active copy '+n);
    await current(1);
    expect(await p.rect('.slide-list [aria-pressed=true]'),'current slide initially has no selection ring').toBeFalsy();
    await p.click(await p.at(slide(1)));
    await until(()=>p.rect(slide(1)+'[aria-pressed=true]:focus'),'focused selection');
    const original=await p.ev('order()[0]');
    await p.key('d','KeyD',68,4);
    await current(2);
    const copy=await p.ev('order()[1]');
    await p.key('ArrowUp','ArrowUp',38,1);
    await until(()=>p.ev('order().length===3'),'insert copy above');
    await current(2);
    expect(await p.ev('order()[2]'),'previous copy stays below').toBe(copy);
    await p.key('ArrowDown','ArrowDown',40,1);
    await current(3);
    expect(await p.ev('order()[3]'),'insert below the current slide').toBe(copy);
    const before=await p.ev('order().join()');
    const [x,y]=await p.at(slide(4));
    await p.mouse('mousePressed',...await p.at(slide(1)),1);
    await p.mouse('mouseMoved',x,y+12,1);
    await until(()=>p.rect('.slide-drag-ghost canvas'),'visible drag copy');
    const insertion=await p.rect('.slide-drop-line');
    expect(insertion.t>(await p.rect(slide(4))).b,'insertion line below the fourth slide').toBe(true);
    await p.mouse('mouseReleased',x,y+12,1);
    await current(5);
    expect(await p.rect('.slide-drop-line,.slide-drag-ghost'),'drag preview removed').toBeFalsy();
    expect(await p.ev('order().slice(0,4).join()'),'all originals stay in place').toBe(before);
    expect(await p.ev('order()[0]')).toBe(original);
    expect(await p.ev('planx.board.list().filter(i=>i.slides).length'),'no extra decks').toBe(1);
    expect(await p.ev("planx.board.list().filter(i=>i.text==='Plan').length"),'each slide has its own object').toBe(5);
    await p.click([590,330]);
    await p.key('d','KeyD',68,4);
    expect(await p.ev('order().length'),'copy on the canvas leaves the slides alone').toBe(5);
    expect(await p.ev("planx.board.list().filter(i=>i.text==='Plan').length"),'the object was duplicated').toBe(6);
  },
  async 'strip: moves and duplicates a Shift range in slide order with a tilted preview and insertion line'(p) {
    await p.waitForPanels();
    await p.ev(`(async()=>{
      const e=planx.editor, {addSlide}=await import('/src/labs/presentation.ts');
      e.cam={x:0,y:0,z:1};e.camChanged();e.addPresentation({x:720,y:400});
      const id=[...e.selection][0];
      for(let i=1;i<5;i++) addSlide(e,id);
      window.order=()=>e.board.get(id).slides;
    })()`);
    await openStrip(p);
    const slide=i=>'.slide-cell:nth-child('+i+') .slide-preview';
    const selected=indices=>until(()=>p.ev(`Array.from(document.querySelectorAll('.slide-list .slide-preview'),
      (b,i)=>b.getAttribute('aria-pressed')==='true'?i+1:0).filter(Boolean).join()==='${indices}'`),'selected slides '+indices);
    await until(()=>p.rect(slide(5)),'five previews');
    const [a,b,c,d,e]=await p.ev('order()');
    await p.click(await p.at(slide(3)));
    const point=await p.at(slide(2));
    await p.mouse('mousePressed',...point,8);
    await p.mouse('mouseReleased',...point,8);
    await selected('2,3');
    const [x,y]=await p.at(slide(5));
    await p.mouse('mousePressed',...await p.at(slide(3)));
    await p.mouse('mouseMoved',x+10,y+12);
    await until(()=>p.rect('.slide-drag-ghost canvas'),'move preview without Alt');
    expect(await p.ev(`(()=>{
      const css=getComputedStyle(document.querySelector('.slide-list .slide-preview:focus'));
      return css.outlineStyle==='none'||parseFloat(css.outlineOffset)+parseFloat(css.outlineWidth)<=-1;
    })()`),'focus ring stays inside the thumbnail during a drag').toBe(true);
    expect(await p.ev("document.querySelector('.slide-drag-ghost span').innerText")).toBe('2');
    expect(await p.ev("parseFloat(getComputedStyle(document.querySelector('.slide-drag-ghost')).rotate)<0"),'tilted preview').toBe(true);
    expect((await p.rect('.slide-drop-line')).t>(await p.rect(slide(5))).b,'insert after the fifth').toBe(true);
    await p.mouse('mouseReleased',x+10,y+12);
    await selected('4,5');
    const moved=[a,d,e,b,c].join();
    expect(await p.ev('order().join()'),'move both slides in order').toBe(moved);
    const [left,top]=await p.at(slide(1));
    await p.drag(await p.at(slide(4)),[left,top-12],{modifiers:1});
    await selected('1,2');
    expect(await p.ev('order().slice(2).join()'),'Alt drag keeps all originals').toBe(moved);
    await p.key('d','KeyD',68,4);
    await selected('3,4');
    const pair=await p.ev('order().slice(2,4).join()');
    await p.key('ArrowUp','ArrowUp',38,1);
    await selected('3,4');
    expect(await p.ev('order().slice(4,6).join()'),'insert before the pair').toBe(pair);
    await p.key('ArrowDown','ArrowDown',40,1);
    await selected('5,6');
    await p.click(await p.at('.slide-actions [aria-haspopup]'));
    await p.click(await p.row('Дублировать слайды'));
    await selected('7,8');
    expect(await p.ev('new Set(order()).size'),'five pairs of copies and five originals').toBe(15);
  },
  async 'strip: Shift picks a range for deletion by keyboard and menu without deleting the deck'(p) {
    await p.waitForPanels();
    await p.ev(`(async()=>{
      const e=planx.editor;
      const {addSlide}=await import('/src/labs/presentation.ts');
      e.cam={x:0,y:0,z:1};e.camChanged();e.addPresentation({x:720,y:400});
      window.deckId=[...e.selection][0];
      for(let i=1;i<6;i++) addSlide(e,deckId);
      window.originalSlides=e.board.get(deckId).slides;
    })()`);
    await openStrip(p);
    const slide=i=>'.slide-cell:nth-child('+i+') .slide-preview';
    const count=()=>p.ev("document.querySelectorAll('.slide-list .slide-preview[aria-pressed=true]').length");
    await until(()=>p.rect(slide(6)),'six previews');
    await p.click(await p.at(slide(2)));
    const point=await p.at(slide(4));
    await p.mouse('mousePressed',...point,8);
    await p.mouse('mouseReleased',...point,8);
    await until(async()=>await count()===3,'shift range');
    await p.key('Backspace','Backspace',8);
    await expectDeleteBesideStrip(p);
    expect(await p.ev("document.querySelector('.confirm p').innerText.includes('выбранные слайды')")).toBe(true);
    await p.escape();
    expect(await count(),'cancel keeps selected range').toBe(3);
    await p.click(await p.at('.slide-actions [aria-haspopup]'));
    await p.click(await p.row('Удалить слайды'));
    await expectDeleteBesideStrip(p);
    await p.click(await p.at('.confirm .primary'));
    expect(await p.ev("planx.board.get(deckId).slides.join()===originalSlides.filter((_,i)=>i===0||i>=4).join()"),'only the picked slides are removed').toBe(true);
    await p.drag(await p.at(slide(2)),await p.at(slide(1)),{modifiers:8});
    expect(await count(),'backwards Shift drag').toBe(2);
    await p.key('Delete','Delete',46);
    await p.click(await p.at('.confirm .primary'));
    expect(await p.ev("planx.board.get(deckId).slides.join()===originalSlides[5]"),'last slide remains').toBe(true);
  },
  async 'strip: follows the slide, scrolls separately and keeps slide and file actions in the slide menu'(p) {
    await p.waitForPanels();
    const click = async sel => p.click(await p.at(sel));
    const menuButton = '.slide-actions [aria-haspopup="menu"]', menu = '.slide-file-menu';
    await p.ev(`(async()=>{
      const e=planx.editor, {addSlide}=await import('/src/labs/presentation.ts');
      e.cam={x:0,y:0,z:1};e.camChanged();
      e.addPresentation({x:660,y:400});
      const id=[...e.selection][0];
      e.board.update(id,{text:'Coffee'});
      for(let i=0;i<9;i++) addSlide(e,id);
      window.saved=[];
      document.addEventListener('click',event=>{
        if(event.target.matches('a[download]')) {
          event.preventDefault();
          const a=event.target;
          fetch(a.href).then(r=>r.blob()).then(async b=>saved.push({name:a.download,header:await b.slice(0,16).text()}));
        }
      },true);
      document.addEventListener('click',event=>{
        if(event.target.matches('.slide-strip input[type=file]')) {
          event.preventDefault();window.askedFor=event.target.accept;
        }
      },true);
    })()`);
    await openStrip(p);
    await until(()=>p.rect(menuButton),'slide menu button');
    expect(await p.rect('.pop.slide-buttons'),'no separate bottom panel').toBeFalsy();
    expect(await p.ev("Array.from(document.querySelectorAll('.slide-strip .slide-actions button'),b=>b.title).join('|')"))
      .toBe('Предыдущий слайд|Следующий слайд|Меню презентации');
    expect(await p.ev("document.querySelector('.slide-actions span').innerText")).toBe('10 / 10');
    expect(await p.ev(`(()=>{
      const [prev,counter,next,menu]=Array.from(document.querySelectorAll('.slide-actions :is(button,span)'),el=>el.getBoundingClientRect());
      const mid=r=>r.top+r.height/2;
      return [prev,counter,next,menu].every(r=>Math.abs(mid(r)-mid(counter))<.6) &&
        Math.abs(counter.left-prev.right-(next.left-counter.right))<.6 && prev.right<=counter.left && next.right<=menu.left;
    })()`),'centred counter with symmetric chevron spacing').toBe(true);
    await click('.slide-actions button:first-child');
    expect(await p.ev("document.querySelector('.slide-actions span').innerText")).toBe('9 / 10');
    await click('.slide-actions span + button');
    expect(await p.ev("document.querySelector('.slide-actions span + button').disabled"),'last slide').toBe(true);
    expect(await p.rect('.slide-html'),'no direct download').toBeFalsy();
    await p.ev('planx.editor.cam={x:528,y:320,z:.2};planx.editor.camChanged()');
    await until(()=>p.ev("document.querySelector('.slide-strip').clientHeight===90"),'small strip',3000);
    await p.ev("document.querySelector('.slide-actions').scrollIntoView({block:'nearest'})");
    await click(menuButton);
    await until(()=>p.rect(menu),'file menu at 20%',3000);
    await p.escape();
    for(const scale of [1,.6,1.25]){
      await p.ev(`(()=>{const e=planx.editor,z=${scale};e.cam={x:660-660*z,y:400-400*z,z};e.camChanged()})()`);
      await until(()=>p.ev(`(()=>{
        const strip=document.querySelector('.slide-strip').getBoundingClientRect(),list=document.querySelector('.slide-list');
        const active=list.querySelector('[aria-current=true]').getBoundingClientRect(),box=list.getBoundingClientRect();
        return Math.abs(strip.height-450*${scale})<1 && Math.abs(strip.top-(400-225*${scale}))<1 &&
          list.scrollHeight>list.clientHeight && active.bottom<=box.bottom+1;
      })()`),'aligned strip and visible last slide at '+scale,3000);
      if(scale===1) await click('.slide-list .slide-preview[aria-current=true]');
      expect(await p.ev(`(()=>{
        const list=document.querySelector('.slide-list'), thumb=list.querySelector('[aria-current=true]');
        const right=list.getBoundingClientRect().right, edge=list.closest('.slide-strip').getBoundingClientRect().right;
        const gutter=list.offsetWidth-list.clientWidth, css=getComputedStyle(thumb), rim=getComputedStyle(thumb,'::after');
        // Chrome may hide the native scrollbar in headless runs.
        const inside=gutter ? right-gutter-thumb.getBoundingClientRect().right : parseFloat(getComputedStyle(list).paddingRight);
        const plain=getComputedStyle(list.querySelector('[aria-pressed=false]'),'::after');
        const focusInside=css.outlineStyle==='none'||parseFloat(css.outlineOffset)+parseFloat(css.outlineWidth)<=-1;
        return focusInside && rim.borderLeftWidth==='2px' && plain.borderLeftWidth==='1px' &&
          [rim,plain].every(b=>[b.top,b.right,b.bottom,b.left].every(v=>v==='1px')) &&
          rim.borderColor==='rgb(77, 163, 255)' && Math.abs(inside-(edge-right))<.6;
      })()`),'equal space on both sides of the scroll thumb at '+scale).toBe(true);
    }
    const [x,y]=await p.at('.slide-list');
    await p.cdp('Input.dispatchMouseEvent',{type:'mouseWheel',x,y,deltaX:0,deltaY:-800});
    await until(()=>p.ev("document.querySelector('.slide-list').scrollTop===0"),'scroll to the first slide',3000);
    expect(await p.ev('planx.editor.cam.z'),'wheel does not zoom board').toBe(1.25);
    await click(menuButton);
    await p.click(await p.row('Импорт'));
    expect(await p.ev('window.askedFor'),'import picker').toBe('.pptx');
    for(const ext of ['html','pptx']){
      await click(menuButton);
      await click(menu+' button:last-child');
      await until(()=>p.rect('.confirm button.primary'),'format selection');
      expect(await p.ev("Array.from(document.querySelectorAll('.confirm button')).map(b=>b.innerText).slice(-2).join()")).toBe('HTML,PPTX');
      expect(await p.ev("new Set(Array.from(document.querySelectorAll('.confirm button'),b=>b.offsetTop)).size"),'one row of choices').toBe(1);
      await click(ext==='html'?'.confirm button:nth-last-child(2)':'.confirm button.primary');
      await until(()=>p.ev("saved.at(-1)?.name==='Coffee."+ext+"'"),ext+' download',8000);
      expect(await p.ev("saved.at(-1).header.startsWith('"+(ext==='html'?'<!doctype html>':'PK')+"')"),'actual file format').toBe(true);
    }
  },
  async 'create, duplicate, reorder and present slides with editable objects'(p) {
    await p.waitForPanels();
    await p.ev('planx.editor.cam = {x:0,y:0,z:1}; planx.editor.camChanged()');
    await p.click(await p.at('.tools [data-key="objects"]'));
    await p.click(await p.row('Презентация'));
    await p.click([600, 400]);
    await openStrip(p);
    const slide = i => '.slide-cell:nth-child(' + i + ') .slide-preview';
    const button = name => 'button[aria-label="' + name + '"]';
    const click = async selector => p.click(await p.at(selector));
    const action = async name => {
      await click('.slide-actions [aria-haspopup="menu"]');
      await p.click(await p.row(name));
      expect(await p.rect('.slide-file-menu'),'menu closes after a slide action').toBeFalsy();
    };
    const active = i => until(() => p.rect(slide(i) + '[aria-current="true"]'), 'selected slide ' + i);
    await active(1);
    expect(await p.ev(`(()=>{
      const list=document.querySelector('.slide-list'), strip=list.closest('.slide-strip').getBoundingClientRect();
      const thumb=list.firstElementChild.getBoundingClientRect();
      return list.scrollHeight===list.clientHeight && Math.abs((thumb.left-strip.left)-(strip.right-thumb.right))<.5;
    })()`),'thumbnail centred without scrolling').toBe(true);
    await p.ev("(()=>{const ed=planx.editor;ed.addItem(ed.newItem('rect',420,300,{w:180,h:70,color:'blue',text:'Plan'}))})()");
    const count = () => p.ev("planx.editor.shown().filter(i=>i.text==='Plan').length");
    await action('Дублировать слайд');
    await active(2);
    expect(await count(), 'copied item').toBe(1);
    await action('Добавить слайд');
    await active(3);
    expect(await count(), 'empty slide').toBe(0);
    await p.ev("planx.editor.setTool('sticky')");
    await p.click([600, 350]);
    await p.escape();
    const sticky = () => p.ev("planx.editor.shown().some(i=>i.type==='sticky')");
    expect(await sticky(), 'native sticky placed on last slide').toBe(true);
    const [x, y] = await p.at('.slide-title-play');
    await p.click([x + 45, y]);
    await active(3);
    await click(button('Предыдущий слайд'));
    await active(2);
    expect(await sticky(), 'sticky hidden on another slide').toBe(false);
    await p.drag(await p.at(slide(3)), await p.at(slide(1)));
    await active(1);
    expect(await sticky(), 'sticky moved to first slide').toBe(true);
    await p.click([1080, 680]);
    expect(await p.rect('.pop.slide-buttons'), 'pager hidden when deselected').toBeFalsy();
    expect(await p.rect('.slide-strip'), 'filmstrip hidden when deselected').toBeFalsy();
    await click('.slide-title-play');
    await until(() => p.rect('.slide-stage canvas'), 'slideshow');
    await p.key('ArrowRight', 'ArrowRight', 39);
    await until(async () => (await count()) === 1, 'slide with content');
    await p.key('Escape', 'Escape', 27);
    await active(2);
    await action('Удалить слайд');
    await expectDeleteBesideStrip(p);
    await click('.confirm .primary');
    await until(async () => (await p.ev("document.querySelectorAll('.slide-list .slide-preview').length")) === 2, 'one slide deleted');
  },
  async 'PPTX preserves slides, editable content, chart values and graphics on round trip'(p) {
    await p.waitForPanels();
    const result = await p.ev(`(async () => {
      const {writePptx} = await import('/src/labs/pptxExport.ts');
      const {readPptx} = await import('/src/labs/pptxImport.ts');
      const {addSlide} = await import('/src/labs/presentation.ts');
      const {chartExample} = await import('/src/labs/chartExample.ts');
      const e = planx.editor;
      e.addPresentation({x:400,y:225});
      const id = [...e.selection][0];
      const rect = e.newItem('rect',35,35,{text:'Plan & Co',w:250,h:100,color:'#3388FF'});
      e.addItem(rect);
      e.addItem(e.newItem('sticky',400,35,{text:'Plan',w:145,h:145,color:'yellow'}));
      e.addItem(e.newItem('text',40,250,{text:'Private',hid:true}));
      e.addItem(e.newItem('text',1050,250,{text:'Outside'}));
      addSlide(e,id);
      const {parts:[table, chart]}=chartExample('bar');
      e.addItem({...table,x:10,y:100});
      e.addItem({...chart,x:385,y:90});
      e.board.update(id,{pptxChartsAsImages:false});
      e.setSelection([id]);
      (await import('/src/labs/presentation.ts')).toggleSlideStrip(e,id);
      const data = await writePptx(e, e.board.get(id));
      const {pages} = await readPptx(data);
      const t = pages[1].find(i=>i.type==='table'), c = pages[1].find(i=>i.type==='chart');
      const file = new File([data], 'Deck.pptx', {type:data.type});
      const dt = new DataTransfer();dt.items.add(file);
      const input=document.querySelector('.slide-strip input[type=file]');
      input.files=dt.files;
      input.dispatchEvent(new Event('change',{bubbles:true}));
      return [pages.length, pages[0].length, pages[0][0].text, pages[0][1].src?.startsWith('data:image/png'),
        JSON.stringify(t?.cells)===JSON.stringify(table.cells),JSON.stringify(c?.chart.series[0].values)===JSON.stringify(chart.chart.series[0].values)];
    })().catch(e=>e.message)`);
    expect(JSON.stringify(result),'two slides with editable shapes and a table, picture and chart').toBe('[2,2,"Plan & Co",true,true,true]');
    await until(async () => (await p.ev("document.querySelectorAll('.slide-list .slide-preview').length")) === 4, 'slides inserted');
  },
  async 'PPTX keeps each chart as a picture by default and supports editable charts on request'(p) {
    await p.waitForPanels();
    await p.ev(`(async () => {
      const {chartExample} = await import('/src/labs/chartExample.ts');
      const e = planx.editor;
      e.cam={x:0,y:0,z:1};e.camChanged();
      e.addPresentation({x:600,y:380});
      const id = [...e.selection][0];
      const {parts:[,chart]} = chartExample('radar');
      e.addItem({...chart, x:310, y:201, chart:{...chart.chart, source:undefined}});
      e.addItem(e.newItem('text',310,165,{text:'Продажи',w:150,h:22}));
      e.addItem(e.newItem('text',500,165,{text:'Plan',ff:'montserrat',w:130,h:22}));
      e.setSelection([id]);
    })()`);
    const exportFile = async () => JSZip.loadAsync(await p.ev(`(async () => {
      const {writePptx} = await import('/src/labs/pptxExport.ts');
      const e = planx.editor;
      const file = await writePptx(e, e.board.list().find(it=>it.slides));
      const reader = new FileReader();
      return new Promise(resolve => {
        reader.onload = () => resolve(reader.result.split(',')[1]);
        reader.readAsDataURL(file);
      });
    })()`), { base64: true });
    const pictures = await exportFile();
    const slide = await pictures.file('ppt/slides/slide1.xml').async('string');
    const theme = await pictures.file('ppt/theme/theme1.xml').async('string');
    expect(slide.includes('<a:latin typeface="Arial"'), 'editable text uses a common sans-serif font').toBe(true);
    expect(slide.includes('<a:latin typeface="Montserrat"'), 'explicit font kept').toBe(true);
    expect(theme.match(/<a:latin typeface="Arial"/g)?.length, 'heading and body theme').toBe(2);
    expect(pictures.file(/\.xlsx$/).length, 'no embedded spreadsheet').toBe(0);
    expect(pictures.file(/^ppt\/charts\/chart\d+\.xml$/).length, 'no duplicate chart').toBe(0);
    const images = pictures.file(/^ppt\/media\/.*\.png$/);
    expect(images.length,'one separate image').toBe(1);
    const png = await images[0].async('nodebuffer');
    expect(png.readUInt32BE(16) >= 2240 && png.readUInt32BE(20) >= 1360, 'high-resolution chart').toBe(true);
    await p.itemMenu('Параметры');
    const toggle = '.params-pop .pptx-charts-toggle';
    await until(() => p.rect(toggle),'chart export setting');
    const checked = () => p.ev(`document.querySelector('${toggle}').getAttribute('aria-checked')`);
    expect(await checked(), 'default').toBe('true');
    await p.click(await p.at(toggle));
    expect(await checked(), 'editable mode').toBe('false');
    const ppt = await exportFile();
    const xml = await ppt.file('ppt/charts/chart1.xml').async('string');
    expect(xml.includes('<c:radarChart>'), 'editable radar chart').toBe(true);
    expect(xml.includes('<a:alpha val="30000"/>'), 'overlapping radar series remain visible').toBe(true);
    const book = await JSZip.loadAsync(await ppt.file(/\.xlsx$/)[0].async('uint8array'));
    const table = await book.file('xl/tables/table1.xml').async('string');
    expect(table.includes('ref="A1:C6"'), 'two series plus categories and five data rows').toBe(true);
    const whole = '.params-pop .pptx-slides-toggle';
    expect(await p.ev(`document.querySelector('${whole}').getAttribute('aria-checked')`), 'slides editable by default').toBe('false');
    await p.click(await p.at(whole));
    expect(await p.ev(`document.querySelector('${toggle}').disabled`), 'whole-slide mode takes priority').toBe(true);
    const rendered = await exportFile();
    const complete = await rendered.file('ppt/slides/slide1.xml').async('string');
    expect(complete.match(/<p:pic>/g)?.length, 'one picture for the entire slide').toBe(1);
    expect(/<a:t>|<p:graphicFrame>|<p:timing>|<p:sp>/.test(complete),'no separate text or animations').toBe(false);
    const screenshot = await rendered.file(/^ppt\/media\/.*\.png$/)[0].async('nodebuffer');
    expect(screenshot.readUInt32BE(16), 'width').toBe(3200);
    expect(screenshot.readUInt32BE(20), 'height').toBe(1800);
    await p.click(await p.at(whole));
    expect(await checked(), 'original chart preference restored').toBe('false');
    await p.click(await p.at(toggle));
    expect(await checked(), 'back to images').toBe('true');
  },
};
