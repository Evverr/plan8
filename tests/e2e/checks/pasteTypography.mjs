import {expect, sleep, until} from '../lib.mjs';

const paste = (p, shift = false, toCanvas = false) => p.ev(`(() => {
  const el = ${toCanvas ? 'window' : "document.querySelector('.text-edit')"};
  el.dispatchEvent(new KeyboardEvent('keydown', {code:'KeyV', key:'v', metaKey:true, shiftKey:${shift}, bubbles:true}));
  el.dispatchEvent(new ClipboardEvent('paste', {clipboardData:window.clip, bubbles:true, cancelable:true}));
})()`);

export const checks = {
  async 'mixed paste keeps each font on its own span, and the preference can disable it'(p) {
    await p.waitForPanels();
    await p.ev(`(()=>{
      window.clip = new DataTransfer();
      clip.setData('text/plain','Один два');
      clip.setData('text/html','<span style="font:20px Nunito">Один </span><span style="font:32px Unbounded">два</span>');
    })()`);
    await paste(p,false,true);
    const runs = () => p.ev("JSON.stringify(planx.editor.selectedItems()[0].rs??[])");
    expect(await runs()).toBe(JSON.stringify([{s:0,e:5,ff:'nunito',fs:20},{s:5,e:8,ff:'unbounded',fs:32}]));
    await p.ev("import('/src/labs/labs.ts').then(m=>m.setLab('pasteTypography',false))");
    await paste(p,false,true);
    expect(await runs()).toBe('[]');
    expect(await p.ev("planx.editor.selectedItems()[0].fs")).toBe(16);
    await p.ev("import('/src/labs/labs.ts').then(m=>m.setLab('pasteTypography',true))");
  },

  async 'plain and styled paste on the canvas, including one copied Plan text object'(p) {
    await p.waitForPanels();
    await p.ev(`(()=>{
      window.clip = new DataTransfer();
      clip.setData('text/plain','Привет');
      clip.setData('text/html','<p style="font-family:Nunito"><span style="font-size:18pt">Привет</span></p>');
    })()`);
    const face = () => p.ev("(()=>{const t=planx.editor.selectedItems()[0];return [t.text,t.ff??'inter',t.fs].join()})()");
    await paste(p,false,true);
    expect(await face(),'HTML').toBe('Привет,nunito,24');
    await paste(p,true,true);
    expect(await face(),'plain').toBe('Привет,inter,16');
    await p.ev(`clip.setData('text/plain','planx-copy:'+JSON.stringify({items:[planx.board.list().find(i=>i.ff==='nunito')],links:[]}))`);
    await paste(p,true,true);
    expect(await face(),'plain Plan text').toBe('Привет,inter,16');
    await paste(p,false,true);
    expect(await face(),'clipboard unchanged').toBe('Привет,nunito,24');
  },

  async 'font and size survive copy from ordinary text, local paste, reopening and Shift paste'(p) {
    await p.waitForPanels();
    await p.ev(`(()=>{
      const e=planx.editor, b=planx.board;
      for (const [id,y,text,ff,fs] of [['src',240,'Пример','unbounded',24],['dst',410,'До после','onest',16]]) {
        b.add(e.newItem('text',330,y,{id,text,ff,fs,autoWidth:true}));
      }
      e.setSelection(['src']); e.startEditing('src',null,'all');
    })()`);
    await until(()=>p.rect('textarea.text-edit'),'source');
    await p.ev(`(()=>{
      const el=document.querySelector('textarea.text-edit');el.select();
      window.clip=new DataTransfer();
      el.dispatchEvent(new ClipboardEvent('copy',{clipboardData:clip,bubbles:true,cancelable:true}));
    })()`);
    expect(await p.ev("clip.getData('text/plain')")).toBe('Пример');
    await p.escape();
    const edit=async()=> {
      await p.ev("planx.editor.setSelection(['dst']);planx.editor.startEditing('dst',null,'end')");
      await until(()=>p.rect('.text-edit'),'destination');
      await sleep(200);
    };
    await edit();
    await p.ev("document.querySelector('textarea.text-edit').setSelectionRange(3,3)");
    await paste(p);
    await until(()=>p.rect('.text-edit span'),'local style');
    const check = async()=>{
      expect(await p.ev("document.querySelector('.text-edit').textContent")).toBe('До Примерпосле');
      expect(await p.ev("document.querySelector('.text-edit span').style.fontSize")).toBe('24px');
      expect(await p.ev("document.querySelector('.text-edit span').style.fontFamily.startsWith('Unbounded')")).toBe(true);
    };
    await check();
    await p.escape();
    await edit();
    await check();
    await p.ev("getSelection().selectAllChildren(document.querySelector('.text-edit'))");
    await paste(p,true);
    await sleep(200);
    await p.escape();
    expect(await p.ev("(()=>{const t=planx.board.get('dst');return [t.text,t.ff,t.fs,t.rs?.length??0].join()})()")).toBe('Пример,onest,16,0');
    expect(await p.ev("planx.board.list().length")).toBe(2);
  },
};
