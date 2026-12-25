import { readFileSync } from 'node:fs';
import { expect, sleep, until } from '../lib.mjs';

const skill = new URL('../../../skills/planx-board/references/presentations.md', import.meta.url);
const example = JSON.parse(readFileSync(skill,'utf8').match(/^`(\[.*\])`$/m)[1]);

export const checks = {
  async 'creates a single coffee shop deck, appends slides in the AI dialog and plays them'(p) {
    await p.waitForPanels();
    await p.ev(`(()=>{
      const original=window.fetch;
      window.fetch=(url,options)=>{
        if(url==='/__plan_ai/config') return Promise.resolve(Response.json({id:'demo',label:'Offline stub'}));
        if(url==='/__plan_ai/session') return Promise.resolve(Response.json({id:'demo',secret:'demo'}));
        if(url==='/__plan_ai/ask'){
          window.request=JSON.parse(options.body);
          return Promise.resolve(Response.json({message:'OK',actions:window.reply}));
        }
        return original(url,options);
      };
      window.dispatchEvent(new Event('focus'));
    })()`);
    await until(()=>p.ev("document.querySelector('.topbar [aria-label=AI]')?.getAttribute('aria-disabled')==='false'"),'AI');
    await p.click(await p.at('.topbar [aria-label=AI]'));
    const send=async(prompt,actions)=>{
      await sleep(550);
      await p.ev('window.reply='+JSON.stringify(actions));
      await p.click(await p.at('.plan-assistant textarea'));
      await p.cdp('Input.insertText',{text:prompt});
      await until(()=>p.ev("!!document.querySelector('.ai-buttons .btn-ai:not(:disabled)')"),'submit');
      await p.click(await p.at('.ai-buttons .btn-ai'));
      await until(()=>p.ev("window.request?.prompt==="+JSON.stringify(prompt)+"&&!document.querySelector('.ai-buttons.is-working')"),'reply');
      const error=await p.ev("document.querySelector('.plan-assistant .ai-error')?.innerText");
      if(error) throw new Error(error);
    };
    await send('Сделай презентацию про открытие кофейни',example);
    await p.ev("import('/src/labs/presentation.ts').then(m=>m.toggleSlideStrip(planx.editor,[...planx.editor.selection][0]))");
    const count=()=>p.ev("document.querySelectorAll('.slide-list .slide-preview').length");
    await until(async()=>await count()===6,'six real slides',5000);
    const id=await p.ev('[...planx.editor.selection][0]');
    await send('Добавь три слайда по образцу первых двух, чередуй их',[
      {op:'add_slides',template:{id,slides:[1,2],mode:'cycle'},slides:[
        {title:'Открытие'},{title:'День второй'},{title:'Итоги'}
      ]}
    ]);
    await until(async()=>await count()===9,'three slides from examples',5000);
    expect(await p.ev(`(()=>{
      const b=planx.editor.board,deck=b.get(${JSON.stringify(id)});
      const heading=n=>b.list().filter(i=>i.slideId===deck.slides[n]&&i.type==='text').sort((a,b)=>b.fs-a.fs)[0];
      const from=(a,b)=>['fs','fw','tc','x','y'].every(k=>heading(a)[k]===heading(b)[k]);
      return window.request.board.items.find(i=>i.id===deck.id).slideExamples.length===6 &&
        from(0,6)&&from(1,7)&&from(0,8)&&heading(8).text==='Итоги';
    })()`),'matching typography and positions without reusing text').toBe(true);
    await send('Добавь два слайда',[{op:'add_slides',slides:[
      {title:'Как проходит заказ',items:[{type:'mermaid',code:'flowchart LR\nA[Заказ] --> B[Выдача]'}]},
      {title:'Продажи',blocks:[{kind:'chart',chart:'bar',title:'Пример',rows:[['День','Чашки'],['Пн',22],['Вт',30]],showTable:true}]}
    ]}]);
    await until(async()=>await count()===11,'two more slides',5000);
    expect(await p.ev('[...planx.editor.selection][0]')).toBe(id);
    expect(await p.ev("planx.editor.board.list().filter(i=>i.type==='frame').length")).toBe(1);
    expect(await p.ev("planx.editor.shown().some(i=>i.webObject?.kind==='mermaid'&&i.webObject.preview.startsWith('data:image/png'))")).toBe(true);
    await p.ev("document.querySelector('.slide-title-play').click()");
    await until(()=>p.rect('.slide-stage canvas'),'slide show');
    await p.key('ArrowRight','ArrowRight',39);
    await until(()=>p.ev("planx.editor.shown().some(i=>i.chart?.kind==='bar')"),'chart slide',5000);
    expect(await p.ev("planx.editor.shown().some(i=>i.webObject)")).toBe(false);
  },
};
