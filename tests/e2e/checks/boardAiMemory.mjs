import {expect,sleep,until} from '../lib.mjs';

async function stub(p){
  await p.waitForPanels();
  await p.ev(`(()=>{
    const original=window.fetch;
    window.fetch=(url,options)=>{
      if(url==='/__plan_ai/config') return Promise.resolve(Response.json({id:'demo',label:'Offline stub'}));
      if(url==='/__plan_ai/session') return Promise.resolve(Response.json({id:'demo',secret:'demo'}));
      if(url==='/__plan_ai/ask'){
        window.request=JSON.parse(options.body);
        return Promise.resolve(Response.json({message:'Ответ сохранён',actions:[],summary:'Новая сводка'}));
      }
      return original(url,options);
    };
    window.dispatchEvent(new Event('focus'));
    const e=planx.editor;
    e.cam={x:0,y:0,z:1};e.camChanged();
  })()`);
  await until(()=>p.ev("document.querySelector('.topbar [aria-label=AI]')?.getAttribute('aria-disabled')==='false'"),'AI stub',5000);
}
async function open(p,x){
  for(const type of ['mousePressed','mouseReleased'])
    await p.cdp('Input.dispatchMouseEvent',{type,x,y:400,button:'right',buttons:type==='mousePressed'?2:0,clickCount:1});
  await sleep(350);
  await p.click(await p.row('Использовать AI'));
  await until(()=>p.ev("!!document.querySelector('.ai-log .ai-user')"),'object history',5000);
  await sleep(450);
  expect(await p.ev(`!!document.querySelector('.plan-assistant :is(.ai-archive, input[type=search], [aria-label="Сохранить доску с этим чатом"])')`),
    'no personal archive tools in the browser').toBe(false);
}
export const checks={
  async 'object memory survives reload and follows a mind branch without changing the action target'(p){
    await stub(p);
    await p.ev(`(async()=>{
      const e=planx.editor;
      e.board.add(e.newItem('mind',400,360,{id:'root',w:180,h:80,text:'Центр'}));
      e.board.add(e.newItem('mind',730,360,{id:'child',parent:'root',w:180,h:80,text:'Тема'}));
      const db=await import('/src/labs/chatArchive.ts');
      const key=db.objectKey(new URL(location.href).searchParams.get('board'),JSON.parse(localStorage['planx-me']).name,'demo',['child']);
      localStorage[key]=JSON.stringify(Array.from({length:30},(_,i)=>[
        {role:'user',text:i?'Вопрос '+i:'Логистика'},
        {role:'assistant',text:i?'Ответ '+i:'Поезд'}
      ]).flat());
    })()`);
    await open(p,810);
    await p.click(await p.at('.plan-assistant textarea'));
    await p.cdp('Input.insertText',{text:'Напомни про логистику'});
    await p.click(await p.at('.ai-buttons .btn-ai'));
    await until(()=>p.ev("window.request && document.querySelector('.ai-log')?.innerText.includes('Ответ сохранён')"),'first answer');
    expect(await p.ev('request.memory.excerpts[0].assistant'),'retrieved an old exchange').toBe('Поезд');
    expect(await p.ev("request.board.items.filter(x=>x.selected).map(x=>x.id).join()"),'scope stays on branch').toBe('child');
    await until(()=>p.ev("!!document.querySelector('.ai-older')"),'older page');
    await p.ev("document.querySelector('.ai-older').click()");
    await until(()=>p.ev("document.querySelectorAll('.ai-user').length===31"),'all 62 messages available');
    await p.reload();
    await stub(p);
    await open(p,490);
    await p.ev("document.querySelector('.ai-older').click()");
    await until(()=>p.ev("document.querySelector('.ai-log').innerText.includes('Логистика')"),'old messages still available after reload');
    await p.click(await p.at('.plan-assistant textarea'));
    await p.cdp('Input.insertText',{text:'Продолжим'});
    await p.click(await p.at('.ai-buttons .btn-ai'));
    await until(()=>p.ev("window.request?.memory.summary==='Новая сводка'"),'root has the updated summary');
    await p.ev("import('/src/labs/labs.ts').then(m=>m.setLab('objectMemory',false))");
    await p.click(await p.at('.plan-assistant textarea'));
    await p.cdp('Input.insertText',{text:'Есть память?'});
    await p.click(await p.at('.ai-buttons .btn-ai'));
    await until(()=>p.ev("window.request?.prompt==='Есть память?' && !document.querySelector('.ai-buttons.is-working')"),'memory off');
    expect(await p.ev("'memory' in request"),'no summary or excerpts while disabled').toBe(false);
    await p.click(await p.at('.ai-buttons .btn:first-child'));
    await until(()=>p.ev("!!document.querySelector('.ai-cleared')"),'chat cleared');
    expect(await p.ev(`(async()=>{
      const db=await import('/src/labs/chatArchive.ts');
      const key=db.objectKey(new URL(location.href).searchParams.get('board'),JSON.parse(localStorage['planx-me']).name,'demo',['root']);
      const chat=await db.readArchive(key);
      return chat.messages.length===0 && chat.summary==='';
    })()`),'no archived turns or summary after clear').toBe(true);
  },
  async 'private chat attachment stays local during import, simultaneous appends and branch deletion'(p){
    const result=await p.ev(`(async()=>{
      const db=await import('/src/labs/chatArchive.ts');
      const files=await import('/src/collab/boardFile.ts');
      const e=planx.editor;
      e.board.add(e.newItem('rect',400,360,{id:'a'}));
      const chat={provider:'demo',ids:['a'],summary:'Private',messages:[{role:'user',text:'one'},{role:'assistant',text:'two'}]};
      const file=new File([files.encodeBoardFile(e.board.doc,undefined,chat)],'Saved.plnt');
      const restore=window.confirm;
      try{
        const data=[];
        for(const yes of [true,false]){
          window.confirm=()=>yes;
          let id;
          const issue=await files.openBoardFile(file,null,key=>id=key);
          if(issue) throw Error(issue);
          const key=db.objectKey(id,JSON.parse(localStorage['planx-me']).name,'demo',['a']);
          data.push((await db.readArchive(key)).messages.length);
          if(yes){
            await Promise.all([db.appendArchive(key,chat),db.appendArchive(key,chat)]);
            await db.purgeArchive(id,new Set(['b']));
            data.push((await db.readArchive(key)).messages.length);
            await db.purgeArchive(id,new Set(['a']));
            data.push((await db.readArchive(key)).messages.length);
          }
        }
        return data.join(',');
      } finally {window.confirm=restore;}
    })()`);
    expect(result,'restore, parallel append, remove, decline').toBe('2,6,0,0');
  },
};
