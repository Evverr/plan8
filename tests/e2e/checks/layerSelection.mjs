import { expect, sleep } from '../lib.mjs';

export const checks = {
  async 'layer thumbnail shows the component contents without its red editing frame'(p) {
    await p.waitForPanels();
    await p.ev(`(() => {
      const {editor:e,board:b}=planx;
      b.add(e.newItem('rect',300,220,{id:'part',w:200,h:125,color:'blue'}));
      e.setSelection(['part']);
      e.makeComponent();
      e.stopEditing();
    })()`);
    expect(await p.ev('!!planx.editor.compHere'),'editing the component').toBe(true);
    await p.click(await p.at('.labs-rail button[aria-label="Слои"]'));
    const result = await p.ev(`(async () => {
      const img=document.querySelector('.layer-row .layer-preview img');
      await img.decode();
      const c=document.createElement('canvas'), ctx=c.getContext('2d');
      ctx.drawImage(img,0,0);
      const data=ctx.getImageData(0,0,img.naturalWidth,img.naturalHeight).data;
      let red=false, blue=false;
      for(let i=0; i<data.length; i+=4) {
        if (data[i] > data[i+2]+40) red=true;
        if (data[i+2] > data[i]+30) blue=true;
      }
      return {red,blue};
    })()`);
    expect(result.blue,'blue rectangle still visible').toBe(true);
    expect(result.red,'no component chrome').toBe(false);
  },

  async 'layers: selection outlines follow objects without switching the new item destination'(p) {
    await p.waitForPanels();
    await p.ev(`(() => {
      const {editor:e,board:b} = planx;
      e.cam = { x:0, y:0, z:1 }; e.camChanged();
      b.add(e.newItem('sticky', 200, 200, {id:'a'}));
    })()`);
    await p.click(await p.at('.labs-rail button[aria-label="Слои"]'));
    const row = n => '.layer-row:nth-child(' + n + ')';
    const outlines = () => p.ev(`[...document.querySelectorAll('.layer-row')].map(r=>getComputedStyle(r).outlineStyle).join()`);
    await p.click(await p.at(row(2) + ' .layer-visibility'));
    expect(await outlines(), 'visibility tick does not change the destination').toBe('solid,none,none');
    await p.click(await p.at(row(2) + ' .layer-name'));
    expect(await outlines(), 'picked the second layer').toBe('none,solid,none');
    await p.ev(`(() => {
      const {editor:e,board:b} = planx;
      b.add(e.newItem('sticky', 520, 200, {id:'b'}));
      e.setSelection(['a']);
    })()`);
    await sleep(120);
    expect(await outlines(), 'first layer has selection').toBe('dashed,solid,none');
    await p.click(await p.at(row(3) + ' .layer-visibility'));
    await p.click(await p.at(row(3) + ' .layer-name'));
    await p.ev("planx.editor.setSelection(['a','b'])");
    await sleep(120);
    expect(await outlines(), 'selection on two other layers').toBe('dashed,dashed,solid');
    expect(await p.ev("planx.editor.newItem('sticky', 0, 0).ly"), 'new item stays on third layer').toBe('default-3');
    await p.click(await p.at(row(1) + ' .layer-visibility'));
    expect(await outlines(), 'hiding clears that selection only').toBe('none,dashed,solid');
    await p.ev('planx.editor.setSelection([])');
    await sleep(120);
    expect(await outlines(), 'clearing selection leaves active layer only').toBe('none,none,solid');
  },
};
