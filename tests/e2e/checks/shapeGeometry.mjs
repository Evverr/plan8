import { expect, sleep, until } from '../lib.mjs';

const field = '.params-shape-value input';
async function open(p, shapes, english = false) {
  await p.waitForPanels();
  if (english) await p.ev("import('/src/i18n/english.ts').then(m => m.setLocale('en'))");
  await p.ev(`(() => {
    const e = planx.editor, b = planx.board;
    e.cam = {x:0,y:0,z:1}; e.camChanged();
    ${JSON.stringify(shapes)}.forEach((shape,i) => b.add(e.newItem('polygon',180+i*260,230,{
      id:shape, shape, w:200, h:160, rad:4, color:'blue'
    })));
    e.setSelection(${JSON.stringify(shapes)});
  })()`);
  await sleep(300);
  for (const type of ['mousePressed','mouseReleased'])
    await p.cdp('Input.dispatchMouseEvent',{type,x:280,y:310,button:'right',buttons:type==='mousePressed'?2:0,clickCount:1});
  await sleep(210);
  await p.click(await p.row(english ? 'Settings' : 'Параметры'));
  await until(() => p.rect(field),'shape settings');
  if (shapes.length > 1) await p.click(await p.at('.params-pop .params-shared'));
}

export const checks = {
  async 'star ray changes resize the star without moving its toolbar or settings'(p) {
    await p.ev("import('/src/labs/labs.ts').then(m=>m.setLab('panelOver',true))");
    await open(p,['star']);
    const button = '.params-count [aria-label="Увеличить: Количество лучей"]';
    await sleep(220);
    const at = await p.at(button);
    const positions = () => p.ev(`JSON.stringify(['.bar.panel-over', '.params-pop', '${button}'].map(q=>{
      const r=document.querySelector(q).getBoundingClientRect(); return [r.left,r.top];
    }))`);
    const start = await positions();
    for (const n of [6,7,8]) {
      await p.click(at);
      await sleep(140);
      expect(await p.ev("planx.board.get('star').corners"),'ray count').toBe(n);
      expect(await positions(),'same panel and button positions at '+n).toBe(start);
    }
    expect(await p.ev("planx.board.get('star').h !== 160"),'bounds still fit the star').toBe(true);
  },
  async 'a signed slope can be dragged on two shapes and undone together'(p) {
    await open(p,['parallelogram','flowManual']);
    expect(await p.ev("document.querySelector('.params-shape-value input').value"),'mixed slope').toBe('');
    const [x,y] = await p.at(field);
    await p.drag([x,y],[x-100,y]);
    const angles = () => p.ev("planx.board.list().map(i=>i.shapeAngle).join(',')");
    expect(await angles(),'same negative angle').toBe('-8,-8');
    await p.ev('planx.board.undo()');
    expect(await angles(),'single undo restores original shapes').toBe(',');
  },
  async 'star depth sits between count and rounding and updates independently'(p) {
    await open(p,['star'],true);
    const count = await p.rect('.params-count:not(.params-shape-value) input');
    const depth = await p.rect(field), rounding = await p.rect('.params-rounding input');
    expect(count.b < depth.t && depth.b < rounding.t,'three separate rows').toBe(true);
    expect(depth.l,'aligned fields').toBeNear(rounding.l,1);
    await p.click(await p.at('.params-shape-value [aria-label="Increase: Ray depth"]'));
    expect(await p.ev("planx.board.get('star').rayDepth"),'depth').toBe(39);
    expect(await p.ev("document.querySelector('.params-count input').value"),'rays').toBe('5');
  },
  async 'the wave height can be typed into the document shape field'(p) {
    await open(p,['flowDocument']);
    await p.click(await p.at('.params-shape-value input[aria-label="Высота волны"]'));
    await p.cdp('Input.insertText',{text:'35'});
    expect(await p.ev("planx.board.get('flowDocument').waveHeight"),'wave height').toBe(35);
  },
};
