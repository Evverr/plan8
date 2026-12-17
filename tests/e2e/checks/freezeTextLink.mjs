import { expect, sleep, until } from '../lib.mjs';

export const checks = {
  async 'edit link text from the context menu on an instance, a frozen range and a document'(p) {
    await p.waitForPanels();
    const url = 'https://example.org/';
    await p.ev(`(() => {
      const {editor:e,board:b}=planx, url='${url}';
      e.cam={x:0,y:0,z:1}; e.camChanged();
      b.add(e.newItem('text',200,190,{id:'title',text:'Title',fs:24,w:160,h:40,url,tc:'blue'}));
      e.setSelection(['title']); e.makeComponent(); e.stopEditing(); e.finishComponent();
      window.copy=[...e.selection][0]+'~title';
      b.add(e.newItem('text',210,370,{id:'caption',text:'See Plan now',fs:24,w:300,h:40,
        links:[{s:4,e:8,url,frozen:true}]}));
      b.add(e.newItem('page',660,150,{id:'doc',w:450,h:450,text:'Our file here',links:[{s:4,e:8,url}]}));
      window.opened=null; window.open=u=>{window.opened=u;return null;};
      e.setSelection([]);
    })()`);
    await sleep(400);
    const change = async (id, before, replacement) => {
      const [x,y] = await p.ev(`(async()=>{
        const e=planx.editor,it=e.board.get('${id}'), {linkRectAt}=await import('/src/canvas/renderer.ts');
        if(it.url) return [it.x+15,it.y+14];
        for(let y=it.y;y<it.y+it.h;y+=5) for(let x=it.x;x<it.x+it.w;x+=5){
          const r=linkRectAt({x,y},it.id);
          if(r) return [r.x+r.w/2,r.y+r.h/2];
        }
        throw Error('No link in '+it.id);
      })()`);
      for(const type of ['mousePressed','mouseReleased']) await p.cdp('Input.dispatchMouseEvent',
        {type,x,y,button:'right',buttons:type==='mousePressed'?2:0,clickCount:1});
      await sleep(240);
      await p.ev(`[...document.querySelectorAll('.context-menu .menu-row')].find(b=>b.textContent.trim()==='Редактировать текст').click()`);
      await sleep(260);
      expect(await p.ev(`(() => {
        const el=document.activeElement;
        return el instanceof HTMLTextAreaElement?el.value.slice(el.selectionStart,el.selectionEnd):String(getSelection());
      })()`),'selected label').toBe(before);
      for(const text of replacement) await p.cdp('Input.insertText',{text});
      await p.ev('planx.editor.stopEditing(); planx.editor.setSelection([])');
      await sleep(280);
      expect(await p.ev('window.opened'),'no navigation').toBe(null);
    };
    const copy = await p.ev('window.copy');
    await change(copy,'Title','New');
    expect(await p.ev(`planx.board.get('${copy}').text`),'edited copy').toBe('New');
    expect(await p.ev(`planx.board.get('${copy}').url`),'original address').toBe(url);
    expect(await p.ev("planx.board.get('title').text"),'master unchanged').toBe('Title');
    for(const [id,old,next,result] of [['caption','Plan','Planner','See Planner now'],['doc','file','guide','Our guide here']]) {
      await change(id,old,next);
      const it=await p.ev(`planx.board.get('${id}')`);
      expect(it.text,'surrounding text').toBe(result);
      expect(it.links[0].url,'URL retained').toBe(url);
      expect(it.text.slice(it.links[0].s,it.links[0].e),'full label linked').toBe(next);
      expect(!!it.links[0].frozen,'freeze state').toBe(id==='caption');
    }
  },

  async 'link address: editing a linked part in an instance affects just that copy'(p) {
    await p.waitForPanels();
    const original = 'https://example.org/';
    const first = await p.ev(`(() => {
      const {editor:e,board:b}=planx, url='${original}';
      e.cam={x:0,y:0,z:1}; e.camChanged();
      b.add(e.newItem('text',180,250,{id:'caption',w:255,h:42,text:'First    Second',fs:24,
        links:[{s:0,e:5,url,frozen:true},{s:9,e:15,url}]}));
      b.add(e.newItem('text',180,365,{id:'label',w:240,h:42,text:'Whole',fs:24,tc:'blue',url}));
      e.setSelection(['caption','label']); e.makeComponent(); e.stopEditing(); e.finishComponent();
      const first=[...e.selection][0];
      b.add({...b.get(first),id:'copy',members:[],x:545});
      return first;
    })()`);
    await sleep(350);
    const edit = async (part, next, enter) => {
      const id = 'copy~'+part;
      const [x,y] = await p.ev(`(() => {
        const e=planx.editor, t=planx.board.get('${id}');
        e.setSelection(['copy']);
        const s=e.toScreen({x:t.x+14,y:t.y+15});
        return [s.x,s.y];
      })()`);
      await sleep(200);
      for (const type of ['mousePressed','mouseReleased']) {
        await p.cdp('Input.dispatchMouseEvent',{type,x,y,button:'right',buttons:type==='mousePressed'?2:0,clickCount:1});
      }
      await sleep(240);
      expect(await p.ev("[...planx.editor.selection].join()"),'linked child selected').toBe(id);
      await p.ev(`[...document.querySelectorAll('.context-menu .menu-row')].find(b=>b.textContent.trim()==='Параметры').click()`);
      const input = '.params-link-address input';
      await until(()=>p.rect(input),'link address');
      await sleep(230);
      expect(await p.ev(`document.querySelector('${input}').value`),'current address').toBe(original);
      await p.click(await p.at(input));
      await p.ev(`document.querySelector('${input}').select()`);
      await p.cdp('Input.insertText',{text:next});
      if (enter) await p.key('Enter','Enter',13);
      else await p.click(await p.at('.params-link-address button'));
      await sleep(220);
      expect(await p.ev(`document.querySelector('${input}').value`),'saved address').toBe('https://'+next);
      await p.escape(); await sleep(230);
    };
    await edit('caption','docs.example.org',true);
    await edit('label','plan.example.org',false);
    const read = id => p.ev(`planx.board.get('${id}')`);
    const t = await read('copy~caption');
    expect(t.links[0].frozen,'remains frozen').toBe(true);
    expect(t.links[0].url,'changed occurrence').toBe('https://docs.example.org');
    expect(t.links[1].url,'second occurrence').toBe(original);
    expect((await read('copy~label')).url,'whole text').toBe('https://plan.example.org');
    for (const prefix of ['',first+'~']) {
      expect((await read(prefix+'caption')).links[0].url,'original range').toBe(original);
      expect((await read(prefix+'label')).url,'original whole text').toBe(original);
    }
  },

  async 'frozen links retain their ink and lose only the link underline'(p) {
    await p.waitForPanels();
    await p.ev(`(() => {
      const {editor:e,board:b}=planx, url='https://example.com/';
      e.cam={x:0,y:0,z:1}; e.camChanged();
      b.add(e.newItem('text',200,220,{id:'whole',text:'Whole',url,tc:'blue'}));
      b.add(e.newItem('text',200,320,{id:'part',text:'Part linked',links:[{s:0,e:4,url}]}));
      b.add(e.newItem('page',520,160,{id:'doc',text:'Page link',links:[{s:0,e:4,url}],w:430,h:410}));
    })()`);
    for (const dark of [false,true]) {
      await p.ev(`import('/src/labs/theme.ts').then(m=>m.setDarkTheme(${dark}))`);
      await sleep(260);
      for (const frozen of [false,true]) {
        const result = await p.ev(`(() => {
          const {editor:e,board:b}=planx, ctx=e.canvas.getContext('2d');
          b.update('whole',{urlFrozen:${frozen}});
          for(const id of ['part','doc']) b.update(id,{links:[{...b.get(id).links[0],frozen:${frozen}}]});
          const draw=ctx.fillText, rect=ctx.fillRect, inks={}, rules=[];
          ctx.fillText=function(text,...args){
            if(['Whole','Part','Page'].includes(text)) inks[text]=this.fillStyle;
            return draw.call(this,text,...args);
          };
          ctx.fillRect=function(...args){
            if (this.fillStyle==='${dark ? '#59b1ff' : '#007ceb'}' && args[3] <= 3) rules.push(args);
            return rect.apply(this,args);
          };
          try { e.render(); } finally { ctx.fillText=draw; ctx.fillRect=rect; }
          return {inks,lines:rules.length};
        })()`);
        for (const word of ['Whole','Part','Page']) expect(result.inks[word],word).toBe(dark ? '#59b1ff' : '#007ceb');
        expect(result.lines,'link underlines').toBe(frozen ? 0 : 3);
      }
    }
  },

  async 'freezeTextLink: only the clicked link is frozen, remains movable and can be restored'(p) {
    await p.waitForPanels();
    const url = 'https://example.com/';
    await p.ev(`(() => {
      const {editor:e, board:b} = planx, {x,y} = e.toWorld(350,270);
      const url = '${url}';
      b.add(e.newItem('text', x, y, {id:'tx', w:330, h:40, fs:24, text:'First    Second',
        links:[{s:0,e:5,url},{s:9,e:15,url}]}));
      b.add(e.newItem('text', x, y+195, {id:'whole', w:240, h:40, fs:24, text:'Whole', tc:'blue', url}));
      window.opened = null;
      window.open = u => { window.opened = u; return null; };
    })()`);
    await sleep(300);
    const point = (id, dx = 15) => p.ev(`(() => {
      const t = planx.board.get('${id}'), s = planx.editor.toScreen({x:t.x+${dx},y:t.y+15});
      return [s.x,s.y];
    })()`);
    const press = async ([x,y],button,modifiers = 0) => {
      for (const type of ['mousePressed','mouseReleased']) {
        await p.cdp('Input.dispatchMouseEvent',{type,x,y,button,buttons:type === 'mouseReleased' ? 0 : button === 'right' ? 2 : 1,clickCount:1,modifiers});
      }
    };
    const toggle = async (at, frozen) => {
      await press(at,'right');
      await sleep(220);
      await p.ev(`[...document.querySelectorAll('.context-menu .menu-row')].find(b=>b.textContent.trim()==='Параметры').click()`);
      const btn = '.params-pop .card-emoji-toggle';
      await until(()=>p.rect(btn),'freeze switch');
      await sleep(230);
      expect(await p.ev(`document.querySelector('${btn}').getAttribute('aria-checked')`),'state before toggle').toBe(String(frozen));
      await p.click(await p.at(btn));
      await p.escape();
      await sleep(300);
    };
    const first = await point('tx');
    await toggle(first,false);
    expect(await p.ev("planx.board.get('tx').links.map(l=>!!l.frozen).join()"),'independent states').toBe('true,false');
    await p.click(first);
    await sleep(500);
    await press(first,'left',4);
    expect(await p.ev('window.opened'),'no navigation').toBe(null);
    await p.ev("planx.editor.stopEditing(); planx.editor.setSelection([])");
    await sleep(150);
    await p.click(await point('tx',105));
    expect(await p.ev('window.opened'),'other occurrence remains active').toBe(url);
    await p.ev('window.opened = null; planx.editor.setSelection([])');
    await p.drag(first,[first[0]+60,first[1]+30]);
    const moved = await point('tx');
    expect(moved[0]-first[0],'text moved').toBe(60);
    await toggle(moved,true);
    await p.click(moved);
    expect(await p.ev('window.opened'),'link restored').toBe(url);
    await p.ev('window.opened = null; planx.editor.setSelection([])');
    const whole = await point('whole');
    await toggle(whole,false);
    await press(whole,'left',4);
    expect(await p.ev('window.opened'),'whole link frozen').toBe(null);
    await p.ev("planx.editor.stopEditing(); planx.editor.setSelection([])");
    await sleep(250);
    await toggle(whole,true);
    await press(whole,'left',4);
    expect(await p.ev('window.opened'),'whole link restored').toBe(url);
  },
};
