import { expect, sleep, until } from '../lib.mjs';

async function context(p, x, y) {
  for (const type of ['mousePressed','mouseReleased']) {
    await p.cdp('Input.dispatchMouseEvent', {type, x, y, button:'right', buttons:type === 'mousePressed' ? 2 : 0, clickCount:1});
  }
  await sleep(210);
}

export const checks = {
  async 'matching connectors keep their type and active decorations in either direction'(p) {
    await p.waitForPanels();
    await p.ev(`(() => {
      const e = planx.editor, b = planx.board;
      e.cam = {x:0,y:0,z:1}; e.camChanged();
      const variants = [{}, {heads:'start',startTip:'triangle',endTip:'ring'}, {style:'elbow'},
        {lw:3}, {dashGap:9}, {endTip:'dot'}, {color:'blue'}, {dash:false}, {tipScale:130}, {style:'arc'}, {}];
      variants.forEach((patch,i) => {
        const y = 160+i*76;
        b.add(e.newItem('rect',200,y,{id:'a'+i,w:40,h:40}));
        b.add(e.newItem('rect',780-i*15,y,{id:'b'+i,w:40,h:40}));
        b.addLink({id:'l'+i,from:'a'+i,to:'b'+i,style:'straight',color:'red',lw:2,dash:true,endTip:'triangle',...patch});
      });
      e.setSelection(['l2','l0']);
    })()`);
    await context(p,450,180);
    await p.click(await p.row('Выбрать подобное'));
    expect(await p.ev('[...planx.editor.selection].join()'),'the clicked line is the sample').toBe('l0,l1,l10');
    expect(await p.ev('planx.editor.selectedItems().length'),'no endpoints').toBe(0);
    await context(p,450,180);
    await p.click(await p.row('Параметры'));
    await until(() => p.ev("document.querySelector('.params-title')?.textContent.includes('3')"),'three connectors editable together',3000);
  },

  async 'matching standalone lines ignore length and group membership in English'(p) {
    await p.waitForPanels();
    await p.ev("import('/src/i18n/english.ts').then(m => m.setLocale('en'))");
    await p.ev(`(() => {
      const e = planx.editor, b = planx.board;
      e.cam = {x:0,y:0,z:1}; e.camChanged();
      b.add(e.newItem('rect',230,300,{id:'mate',gp:['column']}));
      [{gp:['column']},{inkHeads:'start',startTip:'ring'},{inkStyle:'elbow'},{fo:.5},{inkHeads:'both'}].forEach((patch,i)=>{
        const width = 580-i*60;
        b.add(e.newItem('ink',250,190+i*85,{ id:'s'+i,w:width,h:4,iw:width,pts:[2,2,width-2,2],
          sw:4,shapeLine:true,sharp:true,inkHeads:'end',endTip:'ring',color:'blue',...patch }));
      });
    })()`);
    await context(p,490,192);
    await p.click(await p.row('Select similar'));
    expect(await p.ev('[...planx.editor.selection].join()'),'only the two standalone lines').toBe('s0,s1');
  },

  async 'selects just the clicked badge and its peers across grouped columns and offscreen'(p) {
    await p.waitForPanels();
    await p.ev(`(() => {
      const e = planx.editor, b = planx.board;
      e.cam = {x:0,y:0,z:1}; e.camChanged();
      for (const [i,x] of [280,610,8000].entries()) {
        const gp = ['column'+i], paper = i === 2 ? 'other' : 'paper';
        b.add(e.newItem('rect',x-1,200,{id:'lane'+i,w:2,h:360,gp,sequence:{paper,role:'lane'}}));
        b.add(e.newItem('ellipse',x-12,310,{id:'n'+i,w:24,h:24,gp,color:'#1f2240',sc:'none',text:String(i+1),sequence:{paper,role:'number'}}));
      }
    })()`);
    await context(p,280,322);
    expect(await p.ev("planx.editor.selection.has('lane0')"),'ordinary right click picks the column').toBe(true);
    await p.click(await p.row('Выбрать подобное'));
    expect(await p.ev('[...planx.editor.selection].sort().join()'),'no lanes or headings').toBe('n0,n1,n2');
    expect(await p.ev("planx.board.get('n0').gp.join()"),'group unchanged').toBe('column0');
    await p.escape();
    await p.ev("import('/src/labs/labs.ts').then(m => m.setLab('selectSimilar', false))");
    await context(p,280,322);
    expect(await p.ev("document.querySelector('.context-menu').textContent.includes('Выбрать подобное')"),'hidden when disabled').toBe(false);
  },

  async 'matches rotated triangles by local dimensions in English'(p) {
    await p.waitForPanels();
    await p.ev("import('/src/i18n/english.ts').then(m => m.setLocale('en'))");
    await p.ev(`(() => {
      const e = planx.editor;
      e.cam = {x:0,y:0,z:1}; e.camChanged();
      [100,103,104,100].forEach((w,i) => e.board.add(e.newItem('polygon',250+i*170,250, {
        id:'t'+i, shape:'triangle', text:i===0?'Start':'Finish', w, h:150, rot:i*90, sc:i===3?'red':'blue',
      })));
    })()`);
    await context(p,300,335);
    await p.click(await p.row('Select similar'));
    await until(() => p.ev("[...planx.editor.selection].sort().join() === 't0,t1'"), 'matching triangles');
  },
};
