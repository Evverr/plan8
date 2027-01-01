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
  return async(text,actions,expected=text)=>{
    await p.ev('window.reply='+JSON.stringify(actions));
    await p.click(await p.at('.plan-assistant textarea'));
    await p.cdp('Input.insertText',{text});
    await until(()=>p.ev("!!document.querySelector('.ai-buttons .btn-ai:not(:disabled)')"),'active submit');
    await p.click(await p.at('.ai-buttons .btn-ai'));
    await until(()=>p.ev("window.request?.prompt==="+JSON.stringify(expected)+"&&!document.querySelector('.ai-buttons.is-working')"),'local response');
    const error=await p.ev("document.querySelector('.plan-assistant .ai-error')?.innerText");
    if(error) throw Error(error);
  };
}

export const checks={
  async 'shows the current selection below the board conversation and keeps its history'(p){
    const send=await stubAssistant(p);
    const caption=()=>p.ev("document.querySelector('.plan-assistant .ai-selection-caption')?.textContent||''");
    expect(await caption()).toBe('Видимая область');
    const items=Array.from({length:30},(_,i)=>({type:'sticky',text:String(i+1)}));
    await send('Создай 30 стикеров',[{op:'add_items',items}]);
    expect(await caption()).toBe('Выделено 30 стикеров');
    await p.click(await p.at('.plan-assistant .ai-history'));
    await until(()=>p.ev("!!document.querySelector('.plan-assistant.with-history .ai-context-label')"),'expanded chat');
    const heading=()=>p.ev("document.querySelector('.plan-assistant .ai-context-label').textContent.trim()");
    expect(await heading()).toBe('Создай 30 стикеров');
    expect(await caption()).toBe('Выделено 30 стикеров');
    await p.ev('planx.editor.setSelection([...planx.editor.selection].slice(0,2))');
    await until(async()=>await caption()==='Выделено 2 стикера','new selection');
    await p.ev('planx.editor.setSelection([])');
    await until(async()=>await caption()==='Видимая область','cleared selection');
    expect(await heading()).toBe('Создай 30 стикеров');
    expect(await p.ev("document.querySelector('.ai-log').textContent.includes('Создай 30 стикеров')")).toBe(true);
  },
  async 'reopens the last chat, finds a result, and keeps only its surviving objects selected'(p){
    const send=await stubAssistant(p);
    const click=async selector=>p.click(await p.at(selector));
    const heading=()=>p.ev("document.querySelector('.plan-assistant button.ai-context-label')?.textContent");
    await send('Три сорта кофе',[{op:'add_items',items:['А','Б','В'].map(text=>({type:'sticky',text}))}]);
    await click('.ai-history');
    await sleep(450);
    await click('.ai-threads [aria-label="Переименовать диалог"]');
    await p.cdp('Input.insertText',{text:'Открытие кофейни'});
    await click('.ai-threads [type=submit]');
    await until(async()=>await heading()==='Открытие кофейни','manual title');
    await click('.ai-threads > button:first-child');
    await until(async()=>await heading()==='Новый диалог','fresh conversation');
    await send('Список дел',[]);
    expect(await p.ev('request.history.length')).toBe(0);
    await click('.ai-threads [aria-label="Удалить диалог"]');
    await click('.ai-threads .ai-delete-thread');
    await until(async()=>await heading()==='Открытие кофейни','return to first chat');
    await click('.plan-assistant [aria-label="Закрыть"]');
    await sleep(650);
    await p.ev(`(()=>{
      const e=planx.editor;
      e.board.remove([[...e.selection][0]]);
      e.setSelection([]);
      e.cam={x:20000,y:0,z:1};e.camChanged();
    })()`);
    await click('.topbar [aria-label=AI]');
    await sleep(550);
    expect(await heading()).toBe('Открытие кофейни');
    await click('.ai-history');
    await sleep(450);
    await click('.ai-threads [aria-label="Поиск по переписке"]');
    await p.cdp('Input.insertText',{text:'СОРТА'});
    expect(await p.ev("document.querySelectorAll('.ai-show-result').length")).toBe(1);
    await click('.ai-show-result');
    await until(()=>p.ev('planx.editor.selection.size===2&&planx.editor.cam.x<10000'),'two surviving objects');
    await click('.ai-selection-caption');
    await click('.ai-scope-picker .tf-item:last-child');
    await until(()=>p.ev("!!Array.from(document.querySelectorAll('.plan-assistant')).find(el=>el.getClientRects().length&&!el.querySelector('.ai-thread-tools'))"),'separate object chat');
    await sleep(500);
    const active=()=>p.ev("Array.from(document.querySelectorAll('.ai-context-label')).find(el=>el.getClientRects().length)?.textContent");
    expect(await active()).toBe('2 объекта');
    await p.ev("Array.from(document.querySelectorAll('.plan-assistant .modal-close')).find(el=>el.getClientRects().length).click()");
    await sleep(680);
    await p.ev('planx.editor.setSelection([])');
    await click('.topbar [aria-label=AI]');
    await until(async()=>await active()==='2 объекта','star returns to object chat independently of selection');
  },
  async 'pins the target before using another presentation as a read-only reference'(p){
    await p.waitForPanels();
    await p.ev(`(()=>{
      const e=planx.editor,b=e.board;
      for(const [name,x,tc] of [['target',300,'#222222'],['example',2800,'#447788']]){
        const id='title-'+name;
        b.add({id:name,type:'frame',x,y:200,w:340,h:200,z:1,text:name,slides:[name+'-slide'],members:[id]});
        b.add({id,type:'text',slideId:name+'-slide',x:x+20,y:240,w:290,h:70,z:2,text:name,tc,fs:26});
      }
      e.setSelection(['target']);
    })()`);
    const send=await stubAssistant(p);
    const click=async selector=>p.click(await p.at(selector));
    await click('.ai-selection-caption');
    await click('.ai-scope-picker .tf-item:first-child');
    await p.ev("planx.editor.setSelection(['example'])");
    await until(()=>p.ev("!!document.querySelector('.ai-selection-offer')"),'choose a role');
    await click('.ai-selection-offer button:first-of-type');
    await until(()=>p.ev("!!document.querySelector('.ai-reference')"),'explicit sample');
    await send('Сравни оформление',[]);
    expect(await p.ev("request.board.reference==='near:1'&&request.board.nearby[0].text==='example'&&!request.board.items.some(i=>i.id.includes('example'))")).toBe(true);
    await sleep(400);
    await click('.plan-assistant textarea');
    await p.cdp('Input.insertText',{text:'Перенеси стиль'});
    await click('.ai-buttons .btn-ai');
    await until(()=>p.ev("planx.board.get('title-target').tc==='#447788'"),'pinned presentation updated');
    expect(await p.ev("planx.board.get('title-target').text")).toBe('target');
    expect(await p.ev("planx.board.get('title-example').text")).toBe('example');
    expect(await p.ev("request.prompt")).toBe('Сравни оформление');
  },
  async 'uses a named presentation offscreen without a second selection or a model request'(p){
    await p.waitForPanels();
    await p.ev(`(()=>{
      const e=planx.editor,b=e.board;
      e.cam={x:0,y:0,z:1};e.camChanged();
      for(const [name,x,tc,label] of [['target',300,'#222222','Доклад'],['other',700,'#442211','Презентация'],['sample',2800,'#447788','Презентация2']]){
        const id='title-'+name;
        b.add({id:name,type:'frame',x,y:200,w:340,h:200,z:1,text:label,slides:[name+'-slide'],members:[id]});
        b.add({id,type:'text',slideId:name+'-slide',x:x+20,y:240,w:290,h:70,z:2,text:name,tc,fs:26});
      }
      e.setSelection(['target']);
    })()`);
    await stubAssistant(p);
    await p.click(await p.at('.plan-assistant textarea'));
    await p.cdp('Input.insertText',{text:'Возьми стиль у Презентация2'});
    await p.click(await p.at('.ai-buttons .btn-ai'));
    await until(()=>p.ev("planx.board.get('title-target').tc==='#447788'"),'exact named source',3000);
    expect(await p.ev("!!window.request"),'no provider request').toBe(false);
    expect(await p.ev("[...planx.editor.selection].join()")).toBe('target');
    expect(await p.ev("planx.board.get('title-target').text")).toBe('target');
    expect(await p.ev("planx.board.get('title-other').tc")).toBe('#442211');
    expect(await p.ev("planx.board.get('title-sample').text")).toBe('sample');
  },
  async 'clarifies a nearby example in the same selection and takes a fresh snapshot'(p){
    await p.waitForPanels();
    await p.ev(`(()=>{
      const e=planx.editor,b=e.board;
      const {x,y}=e.toWorld(340,280);
      for(const [id,dx,color] of [['left',-130,'red'],['target',0,'green'],['right',130,'blue']])
        b.add({id,type:'rect',x:x+dx,y,w:100,h:70,z:1,color});
      e.setSelection(['target']);
    })()`);
    const send=await stubAssistant(p);
    const command=[{op:'apply',action:'style',ids:['$selection'],source:'near:1'}];
    const prompt='Оформи как у соседней фигуры';
    await send(prompt,command);
    expect(await p.ev("planx.board.get('target').color")).toBe('green');
    await send('справа',command,prompt+'\nсправа');
    expect(await p.ev("window.request.board.nearby.length")).toBe(1);
    expect(await p.ev("planx.board.get('target').color")).toBe('blue');
  },
  async 'reads nearby examples without making them editable in the AI dialog'(p){
    await p.waitForPanels();
    await p.ev(`(()=>{
      const e=planx.editor,b=e.board;
      const {x,y}=e.toWorld(340,280);
      for(const [name,dx,tc,text] of [['sample',0,'#447788','Пример'],['target',330,'#222222','Кофейня']]){
        const id='title-'+name;
        b.add({id:name,type:'frame',x:x+dx,y,w:300,h:170,z:1,text:name,slides:[name+'-slide'],members:[id]});
        b.add({id,type:'text',slideId:name+'-slide',x:x+dx+24,y:y+32,w:230,h:65,z:2,text,tc,fs:22});
      }
      e.setSelection(['target']);
    })()`);
    const send=await stubAssistant(p);
    await send('Переоформи эту презентацию по образцу слева',[
      {op:'restyle_slides',id:'target',template:{id:'near:1'}}
    ]);
    expect(await p.ev(`(()=>{
      const s=window.request.board,b=planx.editor.board;
      return s.nearby.length===1&&s.nearby[0].ref==='near:1'&&s.nearby[0].side==='left'&&
        !s.items.some(i=>i.id==='sample'||i.id==='title-sample')&&
        b.get('title-target').tc==='#447788'&&b.get('title-target').text==='Кофейня'&&
        b.get('title-sample').text==='Пример'&&b.get('target').slides.length===1;
    })()`),'transfer on the existing slide').toBe(true);
  },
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
    const answer=()=>p.ev(visible('.ai-log')+'?.innerText');
    await until(async()=> (await answer())?.includes('Ответ 1'),'most recent object chat reopened');
    await click('button.ai-context-label');
    await click('.ai-context-menu .tf-item:not(.on)');
    await sleep(450);
    await click('.ai-history');
    await until(async()=> (await answer())?.includes('Ответ 0'),'general history preserved');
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
