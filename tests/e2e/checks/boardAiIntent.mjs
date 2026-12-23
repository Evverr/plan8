import {expect,sleep,until} from '../lib.mjs';

async function twoBackgroundChats(p){
 await p.waitForPanels();
 await p.ev(`(()=>{
 const original=window.fetch;
 window.demoRequests=[];
 window.fetch=(url,options)=>{
   if(url==='/__plan_ai/config') return Promise.resolve(Response.json({id:'demo',label:'Demo'}));
   if(url==='/__plan_ai/session') return Promise.resolve(Response.json({id:'demo',secret:'demo'}));
   if(url==='/__plan_ai/ask') return new Promise(r=>window.demoRequests.push(r));
   return original(url,options);
 };
 window.dispatchEvent(new Event('focus'));
 const e=planx.editor;
 e.cam={x:0,y:0,z:1};e.camChanged();
 e.board.add(e.newItem('rect',420,355,{id:'a',w:160,h:160,text:'Зелёный чай'}));
 })()`);
 await until(()=>p.ev("document.querySelector('.topbar [aria-label=AI]')?.getAttribute('aria-disabled')==='false'"),'stub',5000);
 const click=async sel=>{const c=await p.ev(`(()=>{const el=[...document.querySelectorAll('${sel}')].find(e=>e.getClientRects().length);if(!el)return null;const b=el.getBoundingClientRect();return [b.left+b.width/2,b.top+b.height/2]})()`);if(!c) throw new Error(sel);await p.click(c);};
 const submit=async count=>{
   await sleep(580);await click('.plan-assistant textarea');
   const extra=count===2?' Проверь список перед удалением и сохрани остальные объекты.'.repeat(22):'';
   await p.cdp('Input.insertText',{text:'Задание '+count+extra});
   await click('.plan-assistant .ai-buttons .btn-ai');
   await until(()=>p.ev('demoRequests.length==='+count),'stub submit');
   await click('.plan-assistant .ai-background');
   await sleep(420);
 };
 await p.click(await p.at('.topbar [aria-label=AI]'));
 await submit(1);
 for (const type of ['mousePressed','mouseReleased'])
  await p.cdp('Input.dispatchMouseEvent',{type,x:480,y:400,button:'right',buttons:type==='mousePressed'?2:0,clickCount:1});
 await sleep(350);await p.click(await p.row('Использовать AI'));
 await submit(2);
 return click;
}

async function stubAssistant(p){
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
  await until(()=>p.ev("document.querySelector('.topbar [aria-label=AI]')?.getAttribute('aria-disabled')==='false'"),'AI available',5000);
  await p.click(await p.at('.topbar [aria-label=AI]'));
  await sleep(600);
  return async(text,actions)=>{
    await p.ev('window.reply='+JSON.stringify(actions));
    await p.click(await p.at('.plan-assistant textarea'));
    await p.cdp('Input.insertText',{text});
    await until(()=>p.ev("!!document.querySelector('.ai-buttons .btn-ai:not(:disabled)')"),'active submit');
    await p.click(await p.at('.ai-buttons .btn-ai'));
    await until(()=>p.ev("window.request?.prompt==="+JSON.stringify(text)+"&&!document.querySelector('.ai-buttons.is-working')"),'local response');
    const error=await p.ev("document.querySelector('.plan-assistant .ai-error')?.innerText");
    if(error) throw Error(error);
  };
}

export const checks={
  async 'right click on the ready AI star acknowledges every reply and keeps both histories'(p){
    const click=await twoBackgroundChats(p);
    const star='.topbar [data-ai-status]';
    const status=()=>p.ev("document.querySelector('.topbar [data-ai-status]').dataset.aiStatus");
    expect(await status()).toBe('busy');
    await p.ev("demoRequests.forEach((reply,i)=>reply(Response.json({message:'Ответ '+i,actions:[]})))");
    await until(async()=>await status()==='ready','both replies ready');
    const [x,y]=await p.at(star);
    for(const type of ['mousePressed','mouseReleased'])
      await p.cdp('Input.dispatchMouseEvent',{type,x,y,button:'right',buttons:type==='mousePressed'?2:0,clickCount:1});
    await until(async()=>await status()==='idle','all replies acknowledged');
    expect(await p.ev("document.querySelector('.topbar [data-ai-status]').getAttribute('aria-expanded')")).toBe('false');
    await click(star);
    await sleep(450);
    const visible=selector=>"Array.from(document.querySelectorAll('"+selector+"')).find(el=>el.getClientRects().length)";
    expect(await p.ev(visible('.ai-history')+".getAttribute('aria-pressed')")).toBe('false');
    await click('.ai-history');
    const answer=()=>p.ev(visible('.ai-log')+'?.innerText');
    await until(async()=> (await answer())?.includes('Ответ 0'),'general history preserved');
    await p.ev("(()=>{const s="+visible('.ai-conversation')+";s.selectedIndex=1;s.dispatchEvent(new Event('change',{bubbles:true}))})()");
    await until(async()=> (await answer())?.includes('Ответ 1'),'object history preserved');
  },
  async 'background AI deletion waits for its own confirmation without reopening the assistant'(p){
 const click=await twoBackgroundChats(p);
 const reply=async i=>p.ev("demoRequests["+i+"](Response.json({message:'OK',actions:[{op:'delete_items',ids:['a']}]}))");
 await reply(0);
 const confirm='dialog.ai-confirm[open]';
 await until(()=>p.ev("!!document.querySelector('dialog.ai-confirm[open]')"),'standalone confirmation');
 await reply(1);
 await sleep(230);
 expect(await p.ev("document.querySelectorAll('dialog.ai-confirm[open]').length"),'one decision at a time').toBe(1);
 expect(await p.ev("!!document.querySelector('.plan-assistant')?.getClientRects().length"),'assistant stays hidden').toBe(false);
 const question=()=>p.ev("document.querySelector('dialog.ai-confirm[open]')?.innerText");
 expect((await question()).includes('Задание 1')&&(await question()).includes('Зелёный чай'),'request and target').toBe(true);
 const small=await p.rect(confirm);
 expect(small.w,'short request stays compact').toBe(320);
 await click(confirm+' .btn:not(.danger)');
 await until(async()=>!!(await question())?.includes('Задание 2'),'second prompt');
 expect(await p.ev("!!planx.board.get('a')"),'cancel kept object').toBe(true);
 const large=await p.rect(confirm);
 expect(large.w,'long request expands to twice the width').toBe(640);
 expect(Math.abs(large.w/large.h-1.5)<0.05,'wide confirmation near 3:2').toBe(true);
 await p.cdp('Emulation.setDeviceMetricsOverride',{width:360,height:320,deviceScaleFactor:1,mobile:false});
 await until(async()=> (await p.rect(confirm)).w===344,'confirmation fits small viewport');
 const narrow=await p.rect(confirm), action=await p.rect(confirm+' .danger');
 expect(narrow.l>=8 && narrow.t>=8 && narrow.b<=312 && action.b<=narrow.b,'actions stay visible').toBe(true);
 expect(await p.ev("(()=>{const b=document.querySelector('.ai-confirm-body');return b.scrollHeight>b.clientHeight})()"),'long text scrolls').toBe(true);
 await p.cdp('Emulation.clearDeviceMetricsOverride');
 await until(async()=> (await p.rect(confirm)).w===640,'wide confirmation restored');
 await click(confirm+' .danger');
 expect(await p.ev("!!planx.board.get('a')"),'only explicit confirmation removed it').toBe(false);
 await p.ev("planx.board.undo()");
 expect(await p.ev("!!planx.board.get('a')"),'one undo').toBe(true);
  },
  async 'star applies only the requested creation and keeps explicit combinations'(p){
    const send=await stubAssistant(p);
    const doc={kind:'document',title:'План',text:'Задача\nЗапуск\n\nСрок\nМарт'};
    const map={kind:'mind',title:'Запуск',nodes:[{text:'Сроки'},{text:'Март',parent:1}]};
    const blocks=(...blocks)=>({op:'add_blocks',blocks});
    const notes={op:'add_items',items:[1,2,3].map(i=>({type:'sticky',text:String(i)}))};
    const types=()=>p.ev("planx.board.list().map(i=>i.hd?'title':i.type).sort().join(',')");
    await send('Создай документ с разделами',[blocks(doc),notes]);
    expect(await types(),'document with its own title only').toBe('page,title');
    await send('Сделай майнд-карту',[blocks(doc,map)]);
    expect(await types(),'three nodes and the original document').toBe('mind,mind,mind,page,title');
    await p.ev('planx.board.undo()');
    expect(await types(),'one undo removes just the map').toBe('page,title');
    await send('Создай документ и майнд-карту',[blocks(doc,map)]);
    expect(await types(),'both requested outputs').toBe('mind,mind,mind,page,page,title,title');
  },
  async 'star applies a native formula and edits it in place without sending a bitmap'(p){
    const send=await stubAssistant(p);
    await send('Поставь формулу дроби',[{op:'add_items',items:[{type:'formula',latex:'\\frac{1}{2}'}]}]);
    const item=await p.ev("planx.board.list().find(it=>it.type==='formula')");
    expect(item?.formula?.latex,'formula notation').toBe('\\frac{1}{2}');
    expect(item?.formula?.mask?.startsWith('data:image/png'),'local rendering').toBe(true);
    await send('Замени на E=mc²',[{op:'set_formula',id:item.id,latex:'E=mc^2'}]);
    expect(await p.ev('window.request.board.items[0].latex'),'notation for follow-up').toBe('\\frac{1}{2}');
    expect(await p.ev("JSON.stringify(window.request).includes('base64')"),'no bitmap').toBe(false);
    expect(await p.ev('planx.board.list().filter(i=>i.type==="formula").length'),'same object').toBe(1);
    expect(await p.ev('planx.board.get('+JSON.stringify(item.id)+').formula.latex'),'changed notation').toBe('E=mc^2');
  },
};
