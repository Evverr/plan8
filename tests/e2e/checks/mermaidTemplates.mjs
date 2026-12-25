import { expect, sleep, until } from '../lib.mjs';

const area = '.web-dialog textarea';
const value = 'document.querySelector(".web-dialog textarea").value';
const open = async p => {
  await p.waitForPanels();
  await p.ev('planx.editor.cam = {x:0,y:0,z:1}; planx.editor.camChanged()');
  await p.click(await p.at('.tools [data-key="objects"]'));
  await p.click(await p.row('Текстовая диаграмма'));
  await p.click([600,400]);
  await until(() => p.rect('.diagram-more'), 'template picker');
};

export const checks = {
  async 'Mermaid session loads the protected script in Plan and renders only in the sandbox'(p) {
    // Model a protected asset: one expired session, then a successful same-origin request.
    const failed = await p.ev(`(async () => {
      const {readFlowchart} = await import('/src/labs/mermaidEngine.ts');
      const original = window.fetch.bind(window);
      window.mermaidRequests = 0;
      window.fetch = async (input, options) => {
        const request = new Request(input, options);
        const url = new URL(request.url);
        if (!url.pathname.includes('mermaid.min')) return original(input, options);
        if (++window.mermaidRequests === 1 || url.origin !== location.origin || request.credentials === 'omit')
          return new Response('', {status:401});
        return original(request);
      };
      return readFlowchart('flowchart LR; A-->B').then(() => false, () => true);
    })()`);
    expect(failed, 'a refused request reports a load failure').toBe(true);
    await open(p);
    await p.click(await p.at('[data-template=flow]'));
    await until(() => p.rect('.diagram-preview img'), 'flowchart preview after retry');
    await p.click(await p.at('.diagram-more'));
    await until(() => p.rect('[data-template=trends]'), 'audience trends template');
    await p.ev("document.querySelector('[data-template=trends]').click()");
    await until(() => p.ev(value + ".startsWith('xychart-beta') && !!document.querySelector('.diagram-preview img')"), 'chart preview');
    const series = await p.ev(`(async () => {
      const {readFlowchart} = await import('/src/labs/mermaidEngine.ts');
      return (await readFlowchart(${value})).chartData.series.length;
    })()`);
    expect(series, 'chart conversion').toBe(3);
    expect(await p.ev('window.mermaidRequests'), 'reuse library for conversion').toBe(2);
    expect(await p.ev(`(() => {
      const frame = document.querySelector('.diagram-engine');
      return !window.mermaid && frame.sandbox.value === 'allow-scripts' && !frame.srcdoc.includes('mermaid.min');
    })()`), 'no script request from the isolated frame or execution in Plan').toBe(true);
  },

  async 'Mermaid picker protects edits and converts through the board menu'(p) {
    await open(p);
    expect(await p.ev("document.querySelectorAll('[data-template]').length"), 'shortcuts').toBe(4);
    await p.click(await p.at('[data-template=class]'));
    await p.click(await p.at('.diagram-more'));
    await until(() => p.rect('[data-template=pie]'), 'more examples');
    await p.key('Escape','Escape',27);
    expect(!!await p.rect(area),'editor stays open').toBe(true);
    await p.click(await p.at('.diagram-more'));
    await p.click(await p.at('[data-template=pie]'));
    await until(() => p.ev(value+".startsWith('pie')"),'selected pie');
    await p.ev(`(() => {
      const el = document.querySelector('.web-dialog textarea');
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,el.value+'\\n  "Extra" : 10');
      el.dispatchEvent(new Event('input',{bubbles:true}));
    })()`);
    const edited = await p.ev(value);
    await p.click(await p.at('[data-template=class]'));
    await until(() => p.rect('.diagram-replace'),'confirm overwrite');
    await p.click(await p.at('.diagram-palette button:first-child'));
    expect(await p.ev(value),'cancel keeps changes').toBe(edited);
    await p.click(await p.at('[data-template=class]'));
    await p.click(await p.at('.diagram-replace'));
    await until(() => p.rect('.diagram-preview img'), 'class preview');
    const original = await p.ev(value);
    expect(original.startsWith('classDiagram'),'class template').toBe(true);
    await p.click(await p.at('.web-dialog .primary'));
    for (const type of ['mousePressed','mouseReleased']) {
      await p.cdp('Input.dispatchMouseEvent',{type,x:600,y:400,button:'right',buttons:type==='mousePressed'?2:0,clickCount:1});
    }
    await sleep(220);
    await p.click(await p.row('Преобразовать в объекты'));
    await until(() => p.ev('planx.board.linkList().length === 1'),'editable relationship');
    expect(await p.ev("planx.board.list().some(i=>i.text==='Project' && i.type==='text')"),'class name').toBe(true);
    await p.key('z','KeyZ',90,4);
    expect(await p.ev('planx.board.list()[0]?.webObject?.code'),'single undo').toBe(original);
  },

  async 'Mermaid templates render, become native objects and undo in both languages'(p) {
    const count = await p.ev(`(async () => {
      const {mermaidTemplates} = await import('/src/labs/mermaidTemplates.ts');
      const {connectMermaid} = await import('/src/labs/mermaidEngine.ts');
      const {canConvertFlowchart,replaceFlowchart} = await import('/src/labs/flowchart.ts');
      const {Board} = await import('/src/model/board.ts');
      const {diagramSize} = await import('/src/labs/embed.ts');
      const frame = document.createElement('iframe');
      frame.className = 'diagram-engine';
      frame.sandbox.add('allow-scripts');
      let stop;
      const ready = new Promise(resolve => { stop = connectMermaid(frame,resolve,true); });
      document.body.appendChild(frame);
      const port = await ready;
      const all = ['ru','en'].flatMap(lang => mermaidTemplates(lang).map(t => ({...t,lang})));
      let rev = 0;
      const read = (code,convert) => new Promise((resolve,reject) => {
        const timer = setTimeout(() => reject(Error('timeout')),10000);
        port.onmessage = ({data}) => { clearTimeout(timer); resolve(data); };
        port.postMessage({id:++rev,code,convert});
      });
      const links = {flow:4,org:4,sequence:4,class:1,er:1,state:5,c4:2,swimlane:2,architecture:2,
        usecase:2,agent:2,requirement:1,elk:4,containers:1,components:1,dynamic:1,deploy:1,c4beta:1,block:2,json:1,yaml:1};
      window.runMermaidSample = async i => {
        const {lang,id,code} = all[i];
        const verify = (ok,label) => { if(!ok) throw Error(lang+' '+id+' '+label); };
        const {preview,w,h} = await read(code,false);
        verify(preview?.startsWith('data:image/png;base64,') && w>0 && h>0,'preview');
        const {flow} = await read(code,true);
        verify(flow?.nodes.length,'conversion');
        const board = new Board();
        try {
          const source = {id:'source',type:'rect',x:0,y:0,z:1,...diagramSize(w,h),webObject:{kind:'mermaid',code,preview}};
          verify(canConvertFlowchart(source),'menu');
          board.add(source);
          board.undoManager.stopCapturing();
          replaceFlowchart(board,source,flow);
          const items=board.list();
          verify(items.length>1 && items.every(n => !n.webObject && n.type!=='image' && n.w>0 && n.h>0 &&
            Number.isFinite(n.x+n.y+n.w+n.h) && (n.pts??[]).every(Number.isFinite)),'geometry');
          verify(items.some(n => n.text || n.cells?.some(Boolean)),'editable labels');
          if (links[id]) verify(board.linkList().length===links[id],'live links');
          if (id==='mind') verify(items.every(n => n.type==='mind') && items.filter(n => n.parent && board.get(n.parent)).length===6,'branches');
          if (id==='biggantt') verify(items.some(n=>n.type==='rect' && Math.abs(n.rot-45)<.01),'milestone');
          if (id==='bigmind') verify(items.length===31 && items.every(n => n.type==='mind'),'large mind map');
          const expected = {pie:['pie'],bar:['bar'],line:['line'],radar:['radar'],year:['bar'],trends:['line'],
            expenses:['pie'],compare:['radar'],combo:['bar','line']}[id];
          if (expected) {
            const table = items.find(n=>n.type==='table'), charts = items.filter(n=>n.type==='chart');
            verify(table && charts.map(n=>n.chart.kind).join()===expected.join(),'chart kinds');
            verify(charts.every(n=>n.chart.source===table.id) && board.linkList().length===charts.length,'shared table');
            if (id==='year') verify(table.rows.length===13 && table.cols.length===4 && charts[0].chart.series[2].values[11]===335,'12 months');
            if (id==='compare') verify(charts[0].chart.labels.length===8 && charts[0].chart.series.length===3,'radar data');
            for (const n of charts) {
              const col=n.chart.series[0], cells=table.cells.slice();
              const next=col.values[0]+1;
              cells[table.cols.length+col.index]=String(next);
              board.undoManager.stopCapturing();
              board.update(table.id,{cells});
              verify(board.get(n.id).chart.series[0].values[0]===next,'edit chart from table');
              if (id==='combo') verify(charts.every(c=>board.get(c.id).chart.series.length===1),'independent series');
              board.undo();
              verify(board.get(n.id).chart.series[0].values[0]===col.values[0],'undo edit');
            }
          }
          if (id==='venn') verify(items.filter(n => n.type==='ellipse').length===2,'ellipses');
          board.undo();
          verify(board.list().length===1 && board.get('source')?.webObject?.code===code && !board.linkList().length,'undo');
        } finally { board.doc.destroy(); }
      };
      window.closeMermaidSamples = () => { stop(); frame.remove(); delete window.runMermaidSample; delete window.closeMermaidSamples; };
      return all.length;
    })()`);
    try {
      for (let i=0;i<count;i++) await p.ev('window.runMermaidSample('+i+')');
    } finally { await p.ev('window.closeMermaidSamples()'); }
  },
};
