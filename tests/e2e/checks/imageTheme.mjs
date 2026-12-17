import { expect, sleep } from '../lib.mjs';

export const checks = {
  async 'picture adaptation follows the canvas theme without altering the source or crop'(p) {
    await p.waitForPanels();
    await p.ev(`(() => {
      const {editor:e,board:b}=planx, c=document.createElement('canvas');
      c.width=400; c.height=100;
      const ctx=c.getContext('2d');
      ['#000000','#212121','#c86400'].forEach((color,i)=>{
        ctx.fillStyle=color; ctx.fillRect(50+i*100,0,100,100);
      });
      e.cam={x:0,y:0,z:1}; e.camChanged();
      window.original=c.toDataURL();
      b.add(e.newItem('image',210,300,{id:'logo',w:300,h:100,src:window.original,imageCrop:{x:.125,y:0,w:.75,h:1}}));
      e.setSelection(['logo']);
    })()`);
    const pixels = () => p.ev(`(() => {
      const e=planx.editor,c=e.canvas,d=c.width/c.clientWidth;
      e.render();
      return [260,360,460].map(x=>Array.from(c.getContext('2d').getImageData(x*d,350*d,1,1).data).slice(0,3).join()).join('/');
    })()`);
    const original='0,0,0/33,33,33/200,100,0';
    const button='.params-pop .image-theme-toggle';
    await sleep(450);
    for (const type of ['mousePressed','mouseReleased']) await p.cdp('Input.dispatchMouseEvent',
      {type,x:300,y:330,button:'right',buttons:type==='mousePressed'?2:0,clickCount:1});
    await sleep(200);
    await p.ev(`[...document.querySelectorAll('.context-menu .menu-row')].find(b=>b.textContent.trim()==='Параметры').click()`);
    await sleep(240);
    expect(await p.ev(`document.querySelector('${button}').getAttribute('aria-checked')`),'off by default').toBe('false');
    await p.click(await p.at(button));
    for(const [dark,panels] of [[false,false],[true,false],[false,true]]) {
      await p.ev(`(async()=>{
        (await import('/src/labs/theme.ts')).setDarkTheme(${dark});
        (await import('/src/labs/darkPanels.ts')).setDarkPanels(${panels});
      })()`);
      await sleep(250);
      expect(await pixels(),'display colours').toBe(dark ? '255,255,255/222,222,222/178,89,0' : original);
    }
    await p.ev("import('/src/labs/theme.ts').then(m=>m.setDarkTheme(true))");
    await sleep(200);
    await p.click(await p.at(button));
    expect(await pixels(),'toggle off in dark mode').toBe(original);
    expect(await p.ev("planx.board.get('logo').src===window.original"),'original data').toBe(true);
  },
};
