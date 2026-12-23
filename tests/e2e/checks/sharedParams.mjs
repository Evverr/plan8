import { expect, sleep, until } from '../lib.mjs';

const filter = '.params-pop .params-shared';
async function open(p, types, english = false, extra = {}) {
  await p.waitForPanels();
  if (english) await p.ev("import('/src/i18n/english.ts').then(m=>m.setLocale('en'))");
  await p.ev(`(() => {
    const e=planx.editor,b=planx.board;
    e.cam={x:0,y:0,z:1}; e.camChanged();
    ${JSON.stringify(types)}.forEach((type,i)=>b.add(e.newItem(type,240+270*i,270,{
      id:'s'+i, w:180, h:140, text:type==='frame'?'Project':type==='text'?(i?'Heading':'Sample'):'',
      rad:i?16:8, color:i?'blue':'red', sc:i?'purple':'green', so:i ? 0.35 : 0.8, ...${JSON.stringify(extra)}
    })));
    e.setSelection(${JSON.stringify(types.map((_,i)=>'s'+i))});
  })()`);
  await sleep(250);
  for(const type of ['mousePressed','mouseReleased'])
    await p.cdp('Input.dispatchMouseEvent',{type,x:240,y:335,button:'right',buttons:type==='mousePressed'?2:0,clickCount:1});
  await sleep(210);
  await p.click(await p.row(english?'Settings':'Параметры'));
  await until(()=>p.rect('.params-pop .params-title'), 'parameters popup');
}
const pair = (p, key) => p.ev(`['s0','s1'].map(id=>planx.board.get(id).${key}).join()`);
export const checks = {
  async 'actor has stroke width instead of rounding and can turn its outline back on'(p) {
    await open(p, ['polygon'], true, { shape:'flowActor', sc:'none' });
    expect(await p.rect('.params-rounding'), 'no rounding on the actor').toBe(null);
    const width = '.params-pop input[aria-label="Stroke width, px"]';
    expect(await p.ev(`document.querySelector('${width}').value`), 'default stroke').toBe('2');
    await p.click(await p.at(width));
    expect(await p.ev("planx.board.get('s0').sw > 2 && planx.board.get('s0').sc !== 'none'"), 'visible stroke').toBe(true);
  },
  async 'shape stroke width changes together without replacing colours or opacity'(p) {
    await open(p, ['rect','ellipse']);
    await p.ev("planx.board.update('s1',{sw:5})");
    await p.click(await p.at(filter));
    const width = '.params-pop input[aria-label="Толщина обводки, px"]';
    expect(await p.ev("document.querySelector('.params-pop .pen-width span:last-child').textContent"), 'mixed widths').toBe('—');
    const [x,y] = await p.at(width);
    await p.drag([x,y], [x-25,y]);
    const [a,b] = (await pair(p,'sw')).split(',').map(Number);
    expect(a === b && a > 2,'same width').toBe(true);
    expect(await pair(p,'sc'),'stroke colours').toBe('green,purple');
    expect(await pair(p,'so'),'stroke opacity').toBe('0.8,0.35');
    await p.ev('planx.board.undo()');
    expect(await pair(p,'sw'),'one undo for a whole drag').toBe(',5');
  },
  async 'shape text padding can be shared, edited independently and reset'(p) {
    await open(p, ['rect','ellipse']);
    await p.click(await p.at(filter));
    const x = '.shape-padding input[aria-label="По горизонтали"]';
    const y = '.shape-padding input[aria-label="По вертикали"]';
    await p.click(await p.at(x));
    await p.cdp('Input.insertText',{text:'7'});
    expect(await pair(p,'textPaddingX'),'same horizontal padding').toBe('7,7');
    expect(await pair(p,'textPaddingY'),'vertical still automatic').toBe(',');
    await p.click(await p.at(y));
    await p.cdp('Input.insertText',{text:'0'});
    expect(await pair(p,'textPaddingY'),'zero vertical padding').toBe('0,0');
    await p.click(await p.at('.shape-padding button[aria-label="Увеличить: По горизонтали"]'));
    expect(await pair(p,'textPaddingX'),'one more pixel').toBe('8,8');
    await p.click(await p.at('.padding-heading button'));
    expect(await pair(p,'textPaddingX'),'automatic horizontal').toBe(',');
    expect(await pair(p,'textPaddingY'),'automatic vertical').toBe(',');
  },

  async 'diagram action and rounding align with the title, with equal side insets'(p) {
    await open(p, ['rect'], false, { nt:true, webObject:{kind:'mermaid', code:'graph LR; A-->B', preview:''} });
    const popup = await p.rect('.params-pop');
    const textLeft = selector => p.ev(`(() => {
      const range = document.createRange();
      range.selectNodeContents(document.querySelector(${JSON.stringify(selector)}));
      return Math.round(range.getBoundingClientRect().left);
    })()`);
    const left = await textLeft('.params-title');
    expect(left - popup.l, 'title inset').toBeNear(18, 1);
    expect(await textLeft('.params-item > .menu-row'), 'edit code').toBe(left);
    expect(await textLeft('.params-rounding .params-label'), 'corner radius').toBe(left);
    expect(popup.r - (await p.rect('.params-pop .shadow-toggle')).r, 'right inset').toBeNear(left - popup.l, 1);
  },

  async 'common fill and rounding apply once and undo together'(p) {
    await open(p, ['rect','frame']);
    expect(await p.ev("document.querySelector('.params-shared').textContent"), 'caption').toBe('Совпадающие');
    await p.click(await p.at(filter));
    expect(await p.ev("document.querySelector('.params-shared').getAttribute('aria-pressed')"), 'enabled').toBe('true');
    expect(await p.ev("[...document.querySelectorAll('.params-label')].map(el=>el.textContent).join()"), 'common only').toBe('Заливка,Обводка,Скругление');
    await p.click(await p.at('.params-pop .shadow-toggle'));
    expect(await pair(p,'shadow'), 'shadow applies to both frame and shape').toBe('true,true');
    expect(await p.rect('.params-colors .sw.on'), 'no selected mixed color').toBe(null);
    const field = '.params-rounding input';
    expect(await p.ev("document.querySelector('.params-rounding input').value"), 'mixed radius').toBe('');
    await p.click(await p.at('.params-pop [aria-label="Заливка: orange"]'));
    expect(await pair(p,'color'), 'both fills').toBe('orange,orange');
    expect(await pair(p,'sc'), 'individual strokes preserved').toBe('green,purple');
    await p.click(await p.at(field));
    await p.cdp('Input.insertText',{text:'23'});
    expect(await pair(p,'rad'), 'both radii').toBe('23,23');
    await p.click(await p.at(filter));
    expect(await p.ev("document.querySelectorAll('.params-rounding').length"),'separate again').toBe(2);
    await p.escape();
    await p.ev('planx.board.undo()');
    expect(await pair(p,'rad'),'one undo restores both').toBe('8,16');
    expect(await pair(p,'color'),'previous action intact').toBe('orange,orange');
  },
  async 'frame shadow can be adjusted, exported, disabled and restored'(p) {
    await open(p, ['frame']);
    const toggle = '.params-pop .shadow-toggle';
    expect(await p.ev("!!planx.board.get('s0').shadow"), 'off by default').toBe(false);
    await p.click(await p.at(toggle));
    await p.click(await p.at('.params-pop .shadow-link'));
    const box = await p.rect('.shadow-pop'), row = await p.rect('.shadow-pop .shadow-field');
    expect((await p.rect('.shadow-header span')).l, 'shadow heading').toBe(row.l);
    expect(row.l - box.l, 'shadow insets').toBeNear(box.r - row.r, 1);
    for (const [label, value] of [['Размытие', '0'], ['Смещение по X', '45']]) {
      await p.click(await p.at(`.shadow-pop input[type="number"][aria-label="${label}"]`));
      await p.cdp('Input.insertText', { text: value });
    }
    await p.escape();
    const alpha = () => p.ev(`import('/src/labs/exportPng.ts').then(m => {
      const c = m.renderPicture(planx.editor, {what:'selection', scale:2, bg:'none'});
      const ctx = c.getContext('2d');
      // Right edge +45 units, allowing for the stroke and the transparent export margin.
      const data = ctx.getImageData(c.width-76, 160, 12, 1).data;
      return data.some((v,i) => i%4 === 3 && v > 0);
    })`);
    expect(await alpha(), 'filled frame shadow in export').toBe(true);
    await p.ev("planx.board.update('s0',{color:'none'})");
    expect(await alpha(), 'outline alone casts a shadow').toBe(true);
    await p.click(await p.at(toggle));
    expect(await p.ev("!!planx.board.get('s0').shadow"), 'off').toBe(false);
    await p.click(await p.at(toggle));
    expect(await p.ev("planx.board.get('s0').shadowX"), 'saved offset').toBe(45);
  },
  async 'single frame has no filter and the hover ends at the switch'(p) {
    await open(p, ['frame']);
    expect(await p.rect(filter),'only on multiple objects').toBe(null);
    const button = '.frame-title-toggle';
    const track = await p.rect(button+' .menu-switch'), name = await p.rect(button+' > span:first-child');
    expect(name.l, 'title aligns with labels').toBe((await p.rect('.params-label')).l);
    expect(Math.abs(name.t+name.b-track.t-track.b)<=2,'vertical centering').toBe(true);
    await p.mouse('mouseMoved',track.r+18,track.t+10);
    expect(await p.ev("document.querySelector('.frame-title-toggle').matches(':hover')"),'outside hover').toBe(false);
  },
  async 'selection with no shared settings and English translation'(p) {
    await open(p, ['rect','text'], true);
    expect(await p.ev("document.querySelector('.params-shared').textContent"), 'English filter').toBe('Shared');
    await p.click(await p.at(filter));
    expect(await p.ev("document.querySelector('.params-label').textContent"), 'no controls in common').toBe('No shared properties');
    await p.click(await p.at(filter));
    expect(await p.ev("document.querySelectorAll('.params-item').length"), 'both items back').toBe(2);
  },
  async 'batch text formatting keeps each object’s text'(p) {
    await open(p, ['text','text']);
    await p.click(await p.at(filter));
    await p.click(await p.at('.params-size'));
    await p.ev("[...document.querySelectorAll('.params-pop .tf-item.num')].find(b=>b.textContent==='36').click()");
    await until(async () => await pair(p,'fs') === '36,36','both font sizes');
    await p.click(await p.at('.params-pop [aria-label="Жирный"]'));
    expect(await pair(p,'fw'),'both bold').toBe('700,700');
    expect(await pair(p,'text'),'both strings kept').toBe('Sample,Heading');
  },
  async 'batch link properties can be separated and joined again'(p) {
    await p.waitForPanels();
    await p.ev(`(() => {
      const e=planx.editor,b=e.board;
      e.cam={x:0,y:0,z:1}; e.camChanged();
      for (let i=0;i<2;i++) {
        for (const side of [0,1]) b.add(e.newItem('rect',200+500*side,250+200*i,{id:'r'+i+side,w:100,h:100}));
        b.addLink({id:'L'+i,from:'r'+i+'0',to:'r'+i+'1',style:'straight',color:'blue'});
      }
      e.setSelection(['L0','L1']);
    })()`);
    await sleep(240);
    for(const type of ['mousePressed','mouseReleased'])
      await p.cdp('Input.dispatchMouseEvent',{type,x:500,y:300,button:'right',buttons:type==='mousePressed'?2:0,clickCount:1});
    await sleep(220);
    await p.click(await p.row('Параметры'));
    const colors = () => p.ev("['L0','L1'].map(id=>planx.board.getLink(id).color).join()");
    await p.click(await p.at(filter));
    await p.click(await p.at('.params-pop [aria-label="Цвет: red"]'));
    expect(await colors(), 'first only').toBe('red,blue');
    await p.click(await p.at(filter));
    await p.click(await p.at('.params-pop [aria-label="Цвет: green"]'));
    expect(await colors(), 'both lines').toBe('green,green');
  }
};
