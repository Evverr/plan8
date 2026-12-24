import { expect, openTab, plain, sleep, until } from '../lib.mjs';

// The component stays off screen; its instance has 40 units of padding around two visible items.
const fixture = (p) => p.ev(`(() => {
  const e = planx.editor, b = planx.board, { x: X, y: Y } = e.toWorld(300, 250);
  b.transact(() => {
    b.add(e.newItem('frame', X - 1500, Y, { id: 'source', comp: true, text: 'Карточка', w: 350, h: 200, members: ['a', 'b'], z: 0 }));
    b.add(e.newItem('rect', X - 1460, Y + 40, { id: 'a', w: 100, h: 80, text: 'Первый', color: 'blue', z: 1 }));
    b.add(e.newItem('rect', X - 1310, Y + 40, { id: 'b', w: 100, h: 80, text: 'Второй', color: 'yellow', z: 2 }));
    b.add(e.newItem('frame', X, Y, { id: 'instance', inst: 'source', w: 350, h: 200, members: [], z: 0 }));
  });
  e.stopEditing(); e.setTool('select'); e.setSelection([]);
  return { x: X, y: Y };
})()`);
const selected = (p) => p.ev(`[...planx.editor.selection].join(',')`);

/** The component icon before an instance's title (contents at at.x + 40, at.y + 40; the icon 18 across
 *  from 2 left of them and 20 above): 'solid' when it's full under its top corner, 'outline' when only
 *  its middle is (the solid one has a hole there), or 'none'. */
const glyph = (p, at) => p.ev(`(() => { const e = planx.editor; e.render(); const ctx = e.canvas.getContext('2d'), k = e.canvas.width / e.canvas.clientWidth;
  const red = (gx, gy) => { const s = e.toScreen({ x: ${at.x} + 38 + gx * 0.75, y: ${at.y} + 20 + gy * 0.75 }), d = ctx.getImageData(Math.round(s.x * k), Math.round(s.y * k), 1, 1).data; return d[0] > 180 && d[1] < 150; };
  return red(12, 7.4) ? 'solid' : red(12, 12) ? 'outline' : 'none'; })()`);

// (Two stickers side by side, their ids.)
const twoStickers = `(() => { const e = planx.editor, b = planx.board; const a = e.newItem('sticky', 100, 100, { w: 160, h: 160, color: 'yellow', text: 'A' }), c = e.newItem('sticky', 300, 100, { w: 160, h: 160, color: 'yellow', text: 'B' }); b.add(a); b.add(c); return [a.id, c.id]; })()`;

export const checks = {
  async 'component links: first click opens a link without picking the parent or copy, dragging still moves it'(p) {
    await p.waitForPanels();
    const parent = await p.ev(`(() => {
      const { editor: e, board: b } = planx;
      e.cam = { x: 0, y: 0, z: 1 }; e.camChanged();
      b.add(e.newItem('text', 180, 250, { id: 'caption', w: 260, h: 42, fs: 24, text: 'First    Second',
        links: [{s: 0, e: 5, url: 'https://example.org/first'}, {s: 9, e: 15, url: 'https://example.org/second', frozen: true}] }));
      b.add(e.newItem('text', 180, 365, { id: 'label', w: 185, h: 42, text: 'Whole', fs: 24, tc: 'blue', url: 'https://example.org/whole' }));
      e.setSelection(['caption', 'label']); e.makeComponent(); e.stopEditing(); e.finishComponent();
      const parent = [...e.selection][0];
      b.add({...b.get(parent), id: 'copy', members: [], x: 580});
      e.setSelection([]);
      window.opened = [];
      window.open = url => window.opened.push(url);
      return parent;
    })()`);
    await until(() => p.ev("!!planx.board.get('copy~caption') && !!planx.board.get('copy~label')"), 'instance ready');
    await p.waitForPanels();
    const point = (id, dx = 16) => p.ev(`(() => {
      const it = planx.board.get('${id}'), s = planx.editor.toScreen({ x: it.x + ${dx}, y: it.y + 15 });
      return [s.x, s.y];
    })()`);
    const selection = () => p.ev('[...planx.editor.selection].join()');
    const opened = () => p.ev('window.opened.splice(0).join()');
    for (const id of [parent, 'copy']) {
      const first = await point(id + '~caption'), whole = await point(id + '~label');
      await p.mouse('mouseMoved', ...first);
      await until(() => p.ev("planx.editor.canvas.style.cursor === 'pointer'"), 'link cursor', 2000);
      await p.click(first);
      expect(await opened(), 'range opens once').toBe('https://example.org/first');
      expect(await selection(), 'no selection on link click').toBe('');
      await p.click(whole);
      expect(await opened(), 'whole linked text opens once').toBe('https://example.org/whole');
      expect(await selection(), 'still no selection').toBe('');
      const frozen = await point(id + '~caption', 116);
      await p.mouse('mouseMoved', ...frozen);
      await until(() => p.ev("planx.editor.canvas.style.cursor !== 'pointer'"), 'frozen link has no link cursor', 2000);
      await p.click(frozen);
      expect(await opened(), 'frozen link stays inactive').toBe('');
      expect(await selection(), 'normal selection on frozen link').toBe(id);
      await p.click(first);
      expect(await opened(), 'link also works when already selected').toBe('https://example.org/first');
      expect(await selection(), 'does not enter the component').toBe(id);
      await p.ev('planx.editor.setSelection([])');
    }
    const from = await point('copy~caption'), before = await p.ev("planx.board.get('copy').x");
    await p.drag(from, [from[0] + 65, from[1] + 35]);
    expect(await opened(), 'no navigation on drag').toBe('');
    expect(await p.ev("planx.board.get('copy').x") - before, 'copy moved').toBe(65);
    await p.ev(`planx.editor.editComponentAt('${parent}')`);
    await sleep(300);
    const beforeClick = await selection();
    await p.click(await point('label'));
    expect(await opened(), 'link in the open component').toBe('https://example.org/whole');
    expect(await selection(), 'no child selected on click').toBe(beforeClick);
    await p.click(await point('caption', 72));
    expect(await opened(), 'plain text between links does not navigate').toBe('');
    expect(await selection(), 'plain text still selects the child').toBe('caption');
  },

  async 'free instance text follows the draft outline and finishes tight, manual widths stay put'(p) {
    await p.waitForPanels();
    await p.ev(`(() => {
      const { editor:e, board:b } = planx;
      e.cam = { x:0, y:0, z:1 }; e.camChanged();
      b.transact(() => {
        b.add(e.newItem('frame', -1200, 220, { id:'source', comp:true, w:520, h:350, members:['free','manual','region'] }));
        for (const [i,id] of ['free','manual','region'].entries()) {
          b.add(e.newItem('text', -1060, 280+i*100, { id, text:'Текст', fs:20, w:130, h:30, ta:'center',
            ...(i===0 ? {autoWidth:true} : i===2 ? {tb:true} : {}) }));
        }
        b.add(e.newItem('frame', 250, 220, { id:'copy', inst:'source', w:520, h:350, members:[] }));
      });
    })()`);
    await until(() => p.ev("!!planx.board.get('copy~free')"), 'instance ready');
    const edit = async (id, text) => {
      await p.ev(`planx.editor.startEditing('copy~${id}')`);
      await until(() => p.rect('textarea.text-edit'), 'editing '+id);
      await p.cdp('Input.insertText', { text });
      await until(() => p.ev(`document.querySelector('textarea.text-edit')?.value === ${JSON.stringify(text)}`), 'draft');
      const r = await p.rect('textarea.text-edit');
      if (id === 'free') {
        expect(Math.abs((r.l+r.r)/2-455) < 1, 'draft stays centred').toBe(true);
        const outline = await p.ev(`(() => {
          const e = planx.editor, c = e.canvas, k = c.width / c.clientWidth;
          e.render();
          const pixels = c.getContext('2d').getImageData(Math.round(${r.r}*k),Math.round(288*k),Math.ceil(7*k),Math.ceil(8*k)).data;
          for(let i=0;i<pixels.length;i+=4) if(pixels[i+2]-pixels[i]>55) return true;
          return false;
        })()`);
        expect(outline, 'canvas outline follows the editor while typing').toBe(true);
      } else expect(r.w, id+' draft width').toBe(130);
      await p.escape();
      await until(() => p.ev(`planx.board.get('copy~${id}').text === ${JSON.stringify(text)}`), 'committed');
      return p.ev(`planx.board.get('copy~${id}')`);
    };
    for (const value of ['Длинное название компонента', 'Я']) {
      const label = await edit('free', value);
      const width = await p.ev(`import('/src/canvas/text.ts').then(m => m.textContentSize(planx.board.get('copy~free')).w)`);
      expect(label.w, 'same width as ordinary text').toBe(width);
      expect(label.x+label.w/2, 'same centre').toBe(455);
    }
    for (const id of ['manual','region']) expect((await edit(id,'Я')).w, id+' committed width').toBe(130);
    expect(await p.ev("planx.board.get('free').text"), 'original untouched').toBe('Текст');
  },

  async 'peer selection follows the visible card, component, instance and ordinary frame'(p) {
    await p.ev('planx.editor.cam = {x:0,y:0,z:1}; planx.editor.camChanged()');
    await fixture(p);
    await p.ev('planx.editor.addCard({ x: 660, y: 540 })');
    await until(() => p.ev('!!planx.editor.cardParts(planx.editor.selectedItems()[0])'), 'card parts');
    const { id, boxes } = await p.ev(`(() => {
      const { editor: e, board: b } = planx;
      const card = e.selectedItems()[0], shape = e.cardParts(card).shape;
      e.setSelection([]);
      const frame = e.newItem('frame', 820, 150, { id: 'plain', w: 190, h: 140 });
      b.add(frame);
      const a = b.get('a'), inst = b.get('instance');
      return { id: card.id, boxes: [[shape.x, shape.y, shape.w, shape.h],
        [a.x, a.y, 250, 80], [inst.x + 40, inst.y + 40, 250, 80], [frame.x, frame.y, frame.w, frame.h]] };
    })()`);
    const other = await openTab(await p.ev('location.href'));
    try {
      await until(() => other.ev(`!!window.planx?.board.get('${id}')`), 'card in the other tab');
      await other.ev(`planx.editor.setSelection(['${id}', 'source', 'instance', 'plain'])`);
      await until(() => p.ev(`planx.editor.presence.peers().some(p => p.selection.includes('${id}'))`), 'peer selection');
      for (const z of [1, 1.5]) {
        const outlines = await p.ev(`(() => {
          const e = planx.editor, ctx = e.canvas.getContext('2d'), rect = ctx.roundRect, result = [];
          e.cam = { x: 600 - 660 * ${z}, y: 450 - 540 * ${z}, z: ${z} };
          e.camChanged();
          ctx.roundRect = function(x, y, w, h, ...rest) {
            if (this.getLineDash().length) result.push([x, y, w, h]);
            rect.call(this, x, y, w, h, ...rest);
          };
          try { e.render(); } finally { ctx.roundRect = rect; }
          return result;
        })()`);
        const gap = 3 / z;
        expect(outlines.length, 'one outline per object').toBe(boxes.length);
        for (const [x,y,w,h] of boxes) {
          const target = [x-gap, y-gap, w+2*gap, h+2*gap];
          expect(outlines.some(r => r.every((n,i) => Math.abs(n - target[i]) < .01)),
            'outline ' + target + ' at zoom ' + z + ', got ' + JSON.stringify(outlines)).toBe(true);
        }
      }
    } finally { await other.close(); }
  },

  async 'component sync: repeated geometry changes yield to input and the next edit still propagates'(p) {
    await fixture(p);
    await p.waitForPanels();
    const writes = await p.ev(`(async () => {
      const {board:b}=planx;
      const sync=b.sync.bind(b);
      let count=0;
      // Simulate a conflicting constraint that undoes the last adjustment.
      // Stop the simulation even in builds with the old runaway loop.
      b.sync=ops=>{
        sync(ops);
        if (++count<16) b.update('a',{x:b.get('a').x+1});
      };
      try {
        b.update('a',{x:b.get('a').x+1});
        await new Promise(r=>setTimeout(r,0));
        return count;
      } finally { b.sync=sync; }
    })()`);
    expect(writes>0 && writes<=3,'bounded sync work').toBe(true);
    await p.ev("planx.board.update('a',{color:'green'})");
    expect(await p.ev("planx.board.get('instance~a').color"),'next real edit still syncs').toBe('green');
  },

  async 'component drag boundary: moving from the child into the parent is one undo step'(p) {
    await fixture(p);
    await p.ev("import('/src/labs/theme.ts').then(m=>m.setDarkTheme(true))");
    await p.ev(`(() => {
      const {board:b,editor:e}=planx;
      const i=b.get('instance');
      b.update('source',{stowed:true,first:'instance'});
      b.add(e.newItem('rect',i.x+430,i.y+40,{id:'right',w:80,h:80}));
      b.add(e.newItem('frame',i.x-20,i.y-20,{id:'outer',comp:true,w:600,h:240,members:['instance','right'],z:-1}));
      e.editComponentAt('instance');
    })()`);
    await p.waitForPanels();
    const owners = () => p.ev("planx.board.list().filter(i=>i.comp && i.members.includes('b')).map(i=>i.id).join()");
    expect(await owners(),'initial owner').toBe('source');
    await p.drag([540,330],[665,330],{modifiers:2});
    expect(await owners(),'left the child, stayed inside the parent').toBe('outer');
    await p.ev('planx.board.undo()');
    expect(await owners(),'undo restores the child membership').toBe('source');
    expect(await p.ev("planx.editor.toScreen(planx.board.get('b')).x"),'undo restores position').toBe(490);
    await p.ev('planx.board.redo()');
    expect(await owners(),'redo restores the new membership').toBe('outer');
  },

  async 'component drag boundary: stretch with an added item or hold Command to take it out'(p) {
    await fixture(p);
    await p.ev(`(() => {
      const {board:b,editor:e}=planx;
      b.update('source',{stowed:true,first:'instance'});
      e.editComponentAt('instance');
      const pt=e.toWorld(700,315);
      b.add(e.newItem('rect',pt.x,pt.y,{id:'extra',w:30,h:30,z:3}));
    })()`);
    await p.waitForPanels();
    const inside = () => p.ev("planx.board.get('source').members.includes('extra')");
    await p.drag([715,330],[465,330]);
    expect(await inside(),'dropped into the open parent').toBe(true);
    await p.mouse('mouseMoved',465,330);
    await p.mouse('mousePressed',465,330);
    await p.mouse('mouseMoved',465,510);
    await sleep(120);
    const outline = () => p.ev(`(() => {
      const e=planx.editor, ctx=e.canvas.getContext('2d'), old=ctx.roundRect, frames=[];
      ctx.roundRect=function(x,y,w,h,...args) {
        const p=e.toScreen({x,y});
        if(Math.abs(p.x-337)<1 && Math.abs(p.y-287)<1) frames.push([w*e.cam.z,h*e.cam.z].join());
        old.call(this,x,y,w,h,...args);
      };
      try { e.render(); } finally { ctx.roundRect=old; }
      return frames.join();
    })()`);
    expect(await outline(),'outline grows as the item crosses the edge').toBe('256,241');
    await p.mouse('mouseReleased',465,510);
    await sleep(180);
    expect(await inside(),'still a member after release').toBe(true);
    expect(await outline(),'the new edge stays in place').toBe('256,241');
    expect(await p.ev("!!planx.board.get('instance~extra')"),'copy keeps the child').toBe(true);
    await p.ev('planx.board.undo()');
    await p.waitForPanels();
    await p.mouse('mouseMoved',465,330);
    await p.mouse('mousePressed',465,330);
    await p.mouse('mouseMoved',465,510,4);
    expect(await outline(),'Command freezes the original outline').toBe('256,86');
    await p.ev("window.dispatchEvent(new KeyboardEvent('keyup',{key:'Meta',code:'MetaLeft'}))");
    await p.mouse('mouseMoved',465,510);
    expect(await outline(),'releasing Command resumes growth').toBe('256,241');
    // Below the visible edge (370), still inside the old backing frame (450).
    await p.mouse('mouseMoved',465,400,4);
    await p.mouse('mouseReleased',465,400,4);
    await sleep(180);
    expect(await inside(),'out of the visible parent').toBe(false);
    expect(await p.ev("!!planx.board.get('instance~extra')"),'copy also drops the child').toBe(false);
    expect(await p.ev("planx.editor.shown().some(i=>i.id==='extra')"),'extracted item remains on canvas').toBe(true);
    await p.ev('planx.editor.finishComponent()');
    expect(await p.ev("planx.editor.shown().some(i=>i.id==='extra')"),'independent after closing parent').toBe(true);
  },

  async 'component drag boundary: grow a manually sized component without losing its margins'(p) {
    await fixture(p);
    await p.ev(`(() => {
      const {board:b,editor:e}=planx;
      b.update('source',{stowed:true,first:'instance',air:true});
      e.editComponentAt('instance');
    })()`);
    await p.waitForPanels();
    await p.drag([540,330],[730,330]);
    const state = () => p.ev("(()=>{const s=planx.board.get('source');return [s.w,s.h,s.members.includes('b')].join()})()");
    expect(await state(),'only the right edge grows').toBe('480,200,true');
    await p.ev('planx.board.undo()');
    expect(await state(),'one undo restores the original box').toBe('350,200,true');
  },

  async 'component drag boundary: the shared resize corner belongs only to the selection'(p) {
    await fixture(p);
    const handles = await p.ev(`(() => {
      const {board:b,editor:e}=planx;
      b.update('source',{stowed:true,first:'instance'});
      e.editComponentAt('instance');
      const ctx=e.canvas.getContext('2d'), old=ctx.roundRect;
      const count=id=>{
        e.setSelection([id]);
        let n=0;
        ctx.roundRect=function(x,y,w,h,...args) {
          const pt=e.toScreen({x:x+w/2,y:y+h/2});
          if(w===h && Math.abs(w*e.cam.z-12)<.01 && Math.hypot(pt.x-593,pt.y-373)<1) n++;
          old.call(this,x,y,w,h,...args);
        };
        try { e.render(); } finally { ctx.roundRect=old; }
        return n;
      };
      return ['b','source','b'].map(count).join();
    })()`);
    expect(handles,'no extra handle during selection change').toBe('1,1,1');
    await p.waitForPanels();
    await p.drag([593,373],[633,413]);
    expect(await p.ev("planx.board.get('b').w"),'resized the selected child').toBe(140);
    expect(await p.ev("!!planx.board.get('source').air"),'did not resize the parent').toBe(false);
  },

  async 'two component levels: one fixed anchor for the entire inner instance'(p) {
    await fixture(p);
    await p.ev(`(() => {
      const {editor:e,board:b}=planx, i=b.get('instance');
      b.update('source',{stowed:true,first:'instance'});
      b.add(e.newItem('rect', i.x+400, i.y+160, {id:'tail',w:100,h:50}));
      b.add(e.newItem('frame',i.x-40,i.y-50,{id:'parent',comp:true,w:600,h:340,members:['instance','tail'],z:-1}));
      e.setSelection(['parent']);
    })()`);
    await p.waitForPanels();
    await p.click([390,330]);
    await p.waitForPanels();
    expect(await selected(p),'select inner instance').toBe('instance');
    await p.click(await p.at('.panel button[aria-label="Привязки"]'));
    const state = () => p.ev(`['.constraint-grid','.constraint-sizes'].map(q=>[...document.querySelectorAll(q+' button')].findIndex(b=>b.ariaPressed==='true')).join()`);
    expect(await state(),'fixed by default, nearest corner').toBe('0,1');
    await p.click(await p.at('.constraint-sizes button:first-child'));
    expect(await state(),'explicit automatic sizing').toBe('-1,0');
    await p.click(await p.at('.constraint-grid button:last-child'));
    expect(await state(),'bottom right, fixed').toBe('8,1');
    await p.escape();
    await p.ev("planx.editor.finishComponent()");
    const id = await selected(p);
    await p.ev(`planx.board.update('${id}',{grow:{w:150,h:90}})`);
    await sleep(350);
    const rect = id => p.ev(`(() => { const e=planx.editor,i=planx.board.get('${id}'),p=e.toScreen(i); return [p.x,p.y,i.w,i.h].join(); })()`);
    expect(await rect(id+'~instance~a'),'left part moved').toBe('490,380,100,80');
    expect(await rect(id+'~instance~b'),'right part moved equally').toBe('640,380,100,80');
    await p.ev(`planx.editor.editComponentAt('${id}')`);
    await sleep(250);
    expect(await rect('instance~a'),'reopening keeps position').toBe('490,380,100,80');
    expect(await p.ev("planx.board.get('instance').constraints.point"),'slot keeps anchor').toBe(8);
    await p.ev("planx.editor.editComponentAt('instance')");
    await p.waitForPanels();
    await p.click(await p.at('.panel button[aria-label="Привязки"]'));
    expect(await p.rect('.panel:not(.gone) [data-key="duplicate"]'), 'master commands stay hidden').toBe(null);
    expect(await state(),'opened child uses its instance slot').toBe('8,1');
    await p.click(await p.at('.constraint-sizes button:last-child'));
    expect(await state(),'scale with container').toBe('8,2');
  },

  async 'two component levels: dragging in, rejecting self and third levels, and editing through another copy'(p) {
    await p.ev(`(() => {
      const {board:b,editor:e} = planx;
      e.cam={x:0,y:0,z:1}; e.camChanged();
      const add = (id,x,extra) => b.add(e.newItem('frame',x,280,{id,w:150,h:130,members:[],...extra}));
      add('box',500,{comp:true,air:true,w:500,h:300,members:['side']});
      b.add(e.newItem('rect',850,320,{id:'side',w:70,h:70}));
      add('leaf',-600,{comp:true,stowed:true,first:'inner',members:['text']});
      b.add(e.newItem('rect',-580,300,{id:'text',w:100,h:80,text:'Hello'}));
      add('inner',180,{inst:'leaf'});
      add('second',1100,{inst:'leaf'});
      e.setSelection(['box']);
    })()`);
    await p.waitForPanels();
    await p.drag([250,340],[620,410]);
    const inside = () => p.ev("planx.board.get('box').members.includes('inner')");
    expect(await inside(), 'a real drag adds the instance').toBe(true);
    await p.ev("planx.editor.addInstance('box')");
    const host = await selected(p);
    await sleep(300);
    await p.ev(`planx.board.update('${host}~inner~text',{color:'pink'});planx.editor.editComponentAt('second')`);
    await sleep(450);
    expect(await p.ev("planx.editor.shown().some(i=>i.id==='leaf')"), 'opens the parent containing the main instance').toBe(true);
    expect(await p.ev("planx.editor.compHere"), 'editing the inner component').toBe('leaf');
    const result = await p.ev(`(() => {
      const {board:b,editor:e} = planx, leaf=b.get('leaf');
      for (const id of ['self','third']) {
        const source=id==='self'?'leaf':'other';
        if(id==='third') b.add(e.newItem('frame',-1200,0,{id:source,comp:true,stowed:true,w:40,h:40,members:[]}));
        b.add(e.newItem('frame',leaf.x+20,leaf.y+20,{id,inst:source,w:40,h:40,members:[]}));
        e.settle([id]);
      }
      const nested = b.get('leaf').members;
      const invalid = b.get('box').members.includes('self') || nested.includes('self') || nested.includes('third');
      b.remove(['self','third','other']);
      return invalid;
    })()`);
    expect(result, 'cannot insert itself or a third level').toBe(false);
    await p.ev("planx.board.update('text',{text:'New'});planx.editor.finishComponent();planx.editor.finishComponent()");
    await sleep(300);
    expect(await p.ev(`planx.board.get('${host}~inner~text')?.color`), 'local edit survives reopening').toBe('pink');
    expect(await p.ev(`planx.board.get('${host}~inner~text')?.text`), 'source changes still arrive').toBe('New');
  },

  async 'two component levels: create inside, finish, reopen and update nested copies'(p) {
    await fixture(p);
    await p.ev(`(() => {
      const {board:b,editor:e} = planx;
      b.update('source',{stowed:true,first:'instance'});
      e.editComponentAt('instance');
      e.setSelection(['a']);
    })()`);
    await sleep(400);
    await p.itemMenu('Сделать компонентом');
    await p.ev("planx.editor.stopEditing()");
    const child = await selected(p);
    expect(await p.ev("planx.editor.compHere"), 'new child gets edit focus').toBe(child);
    expect(await p.ev("planx.board.get('source').members.includes('"+child+"')"), 'child linked to outer source').toBe(true);
    await p.ev("planx.editor.setSelection(['a'])");
    expect(await p.ev('planx.editor.canMakeComponent()'), 'no third level in menu').toBe(false);
    await p.key('k','KeyK',75,10);
    expect(await p.ev('planx.board.list().filter(i=>i.comp).length'), 'shortcut also blocked').toBe(2);
    await p.ev('planx.editor.finishComponent()');
    const inner = await selected(p);
    expect(await p.ev('planx.editor.compHere'), 'return to parent').toBe('source');
    expect(await p.ev("planx.board.get('source').members.includes('"+inner+"')"), 'inner instance remains a member').toBe(true);
    await p.ev("planx.editor.finishComponent()");
    await sleep(250);
    expect(await selected(p), 'outer instance selected').toBe('instance');
    expect(await p.ev('planx.editor.canMakeComponent()'), 'no third level around both').toBe(false);
    const label = 'instance~'+inner+'~a';
    expect(await p.ev("planx.board.get('"+label+"')?.text"), 'nested content visible').toBe('Первый');
    expect(await p.ev(`import('/src/labs/ContextMenu.tsx').then(m => m.paramItems(planx.editor).some(it => it.nestedFrame))`),
      'no frame controls for the invisible wrapper').toBe(false);
    await p.ev(`planx.editor.editComponentAt('instance');planx.editor.editComponentAt('${inner}');planx.board.update('a',{text:'Updated'})`);
    await sleep(200);
    expect(await p.ev("planx.editor.compHere"), 'inner editor selected').toBe(child);
    await p.waitForPanels();
    // Start on the canvas, below the toolbar for the inner component.
    await p.drag([250,275],[405,330]);
    expect(await selected(p), 'marquee through both wrappers selects the child content').toBe('a');
    await p.click([540,330]);
    expect(await selected(p), 'click on a sibling keeps it selected').toBe('b');
    expect(await p.ev('planx.editor.compHere'), 'only the inner component closes').toBe('source');
    expect(await p.ev(`planx.board.get('${child}').stowed`), 'child closed').toBe(true);
    await p.ev("planx.editor.finishComponent()");
    await sleep(300);
    expect(await p.ev("planx.board.get('"+label+"')?.text"), 'updated through both levels').toBe('Updated');
    expect(await p.ev("planx.board.list().filter(i=>i.inst).length"), 'no extra instances').toBe(2);
  },

  async 'two component levels: colour on the solid diamond reaches nested copies, local edits stay local'(p) {
    await fixture(p);
    await p.ev(`(() => {
      const {board:b,editor:e}=planx, first=b.get('instance');
      b.update('source', {stowed:true, first:'instance'});
      b.add({...first, id:'inner', x:700, members:[]});
      b.add({...first, id:'inner2', x:700, y:first.y+210, members:[]});
      b.add(e.newItem('frame',700,first.y,{id:'outer',comp:true,stowed:true,w:350,h:410,members:['inner','inner2'],first:'main'}));
      for (const [id,x] of [['main',700],['copy',1100]]) b.add(e.newItem('frame',x,first.y,{id,inst:'outer',w:350,h:410,members:[]}));
      e.syncNow();
      b.update('copy~inner2~a',{color:'green'});
      b.update('instance~a',{color:'orange',text:'Local'});
    })()`);
    const colors = () => p.ev(`['a','instance~a','inner~a','inner2~a','main~inner~a','main~inner2~a','copy~inner~a','copy~inner2~a'].map(id=>planx.board.get(id)?.color).join()`);
    await p.click([390,330]);
    for (const type of ['mousePressed','mouseReleased']) await p.mouse(type,390,330,4);
    expect(await selected(p), 'direct pick inside the main component').toBe('instance~a');
    await p.click(await p.at('.bar.panel [aria-label="Цвет"]'));
    await p.click(await p.at('.palette-pop [aria-label="Контрастная заливка pink"]'));
    expect(await colors(), 'both branches and both outer copies').toBe([...Array(7).fill('#E85FBE'),'green'].join());
    expect(await p.ev("planx.board.get('instance~a').ovr.join()"), 'only the old colour override clears').toBe('text');
    await p.ev("planx.board.undo()");
    expect(await colors(), 'undo restores the previous local colour').toBe('blue,orange,blue,blue,blue,blue,blue,green');
    await p.ev("planx.editor.editComponentAt('instance')");
    await until(async () => await selected(p) === 'source', 'the source opens directly');
    expect(!!await p.rect('.confirm'), 'local overrides do not show a warning').toBe(false);
    await p.click([390,330]);
    expect(await selected(p), 'the actual source is open').toBe('a');
    await p.click(await p.at('.bar.panel [aria-label="Цвет"]'));
    await p.click(await p.at('.palette-pop [aria-label="Цвет red"]'));
    await p.ev('planx.editor.finishComponent()');
    expect(await colors(), 'source edit also replaces the old main colour').toBe([...Array(7).fill('red'),'green'].join());
    await p.ev("planx.editor.setSelection(['copy~inner~a']); planx.editor.setColor('blue')");
    expect(await colors(), 'an ordinary instance stays independent').toBe('red,red,red,red,red,red,blue,green');
    await p.ev("planx.editor.setSelection(['main~inner~a']); planx.editor.setColor('yellow')");
    expect(await colors(), 'the outer component changes just its own branch').toBe('red,red,yellow,red,yellow,red,blue,green');
  },

  async 'two component levels: wrap an instance and keep a linked copy elsewhere'(p) {
    const ids = await p.ev(`(() => {
      const {editor:e,board:b} = planx;
      e.cam={x:0,y:0,z:1};e.camChanged();
      b.add(e.newItem('sticky',200,200,{id:'part',text:'A'}));
      e.setSelection(['part']);e.makeComponent();e.stopEditing();
      const original=e.compHere;
      e.finishComponent();
      const first=[...e.selection][0];
      b.add({...b.get(first),id:'another',members:[],x:700});
      b.add(e.newItem('rect',950,200,{id:'side'}));
      e.setSelection(['another','side']);
      return {original,first};
    })()`);
    await sleep(200);
    expect(await p.ev('planx.editor.makeComponent()'), 'wrap a live copy').toBe(true);
    await p.ev('planx.editor.stopEditing();planx.editor.finishComponent()');
    const outer = await selected(p);
    await sleep(300);
    expect(await p.ev("planx.board.get('"+outer+"~another~part')?.text"), 'inner label copied').toBe('A');
    await p.ev(`planx.editor.editComponentAt('${ids.first}');planx.editor.setSelection(['part'])`);
    expect(await p.ev('planx.editor.makeComponent()'), 'also block third level through a distant copy').toBe(false);
    await p.ev("planx.board.update('part',{text:'B'});planx.editor.finishComponent()");
    await sleep(300);
    expect(await p.ev("planx.board.get('"+outer+"~another~part')?.text"), 'inner changes propagate').toBe('B');
  },

  async 'card edge controls: the entire hovered circle stays visible over the card fill'(p) {
    await p.waitForPanels();
    await p.ev(`(() => {
      const e = planx.editor;
      e.cam = { x: 0, y: 0, z: 1 }; e.camChanged();
      e.addCard({ x: 600, y: 400 });
    })()`);
    await sleep(350);
    const box = await p.ev(`(async () => {
      const { editor: e, board: b } = planx;
      const { instanceBounds } = await import('/src/canvas/geometry.ts');
      const { x, y, w, h } = instanceBounds(e.selectedItems()[0], b.list());
      return { x, y, w, h };
    })()`);
    for (const dark of [false, true]) {
      await p.ev(`import('/src/labs/theme.ts').then(m => m.setDarkTheme(${dark}))`);
      await sleep(300);
      for (const [side, dx, dy] of [['right',1,0],['bottom',0,1],['left',-1,0],['top',0,-1]]) {
        const x = box.x + box.w / 2 + dx * (box.w / 2 + 3);
        const y = box.y + box.h / 2 + dy * (box.h / 2 + 3);
        await p.mouse('mouseMoved', x + dx * 3, y + dy * 3);
        await sleep(180);
        expect(await p.ev('planx.editor.hotTab'), 'hover on ' + side).toBe(side);
        // Sample both halves clear of the white plus, including the half inside the card.
        const halves = await p.ev(`(() => {
          const c = planx.editor.canvas, ctx = c.getContext('2d'), k = c.width / c.clientWidth;
          return [-9, 9].map(d => {
            const [r,,b] = ctx.getImageData(Math.floor((${x}+d*${dx})*k), Math.floor((${y}+d*${dy})*k), 1, 1).data;
            return b - r;
          });
        })()`);
        for (const contrast of halves) expect(contrast > 80, side + ' full circle, dark=' + dark + ', contrast=' + halves).toBe(true);
      }
    }
  },

  async 'Shift resizes an instance in its current visible proportions from corners and sides'(p) {
    const origin = await fixture(p);
    await p.ev(`(() => {
      const e = planx.editor;
      e.cam = { x: 300 - ${origin.x}, y: 250 - ${origin.y}, z: 1 }; e.camChanged();
      planx.board.update('a', { constraints: {point: 0, size: 'fixed'} });
      e.setSelection(['instance']);
    })()`);
    const bounds = () => p.ev(`(async () => {
      const {instanceBounds} = await import('/src/canvas/geometry.ts');
      const b = planx.board;
      return instanceBounds(b.get('instance'), b.list());
    })()`);
    await p.drag([593,373], [643,393]);
    const base = await bounds();
    expect(base.w, 'free width').toBeNear(300);
    expect(base.h, 'free height').toBeNear(100);
    await p.drag([643,393], [703,400], { modifiers: 8 });
    const larger = await bounds();
    expect(larger.w, 'wider').toBeNear(360);
    expect(larger.h, 'current aspect ratio').toBeNear(120);
    await p.drag([703,287], [613,296], { modifiers: 8 });
    const smaller = await bounds();
    expect(smaller.w, 'smaller from top right').toBeNear(270);
    expect(smaller.h, 'smaller height').toBeNear(90);
    expect(smaller.y + smaller.h, 'opposite corner stays still').toBeNear(larger.y + larger.h);
    await p.drag([405,410], [405,430], { modifiers: 8 });
    const taller = await bounds();
    expect(taller.h, 'stretch bottom edge').toBeNear(110);
    expect(taller.w, 'width follows height').toBeNear(330);
  },

  async 'manual constraints keep all four balls and resize handle on the visible instance frame'(p) {
    const origin = await fixture(p);
    await p.ev(`(() => { const b = planx.board;
      b.update('a', {constraints: {point: 0, size: 'fixed'}});
      b.update('source', {stowed: true, first: 'instance'});
      planx.editor.setSelection(['instance']);
    })()`);
    for (const z of [1, .75]) {
      await p.ev(`(async () => {
        const e = planx.editor;
        (await import('/src/labs/theme.ts')).setDarkTheme(${z !== 1});
        e.cam = {x: 340 - (${origin.x} + 40) * ${z}, y: 290 - (${origin.y} + 40) * ${z}, z: ${z}};
        e.camChanged();
      })()`);
      await sleep(350);
      const drawn = await p.ev(`(() => {
        const e = planx.editor, ctx = e.canvas.getContext('2d'), arc = ctx.arc, rect = ctx.roundRect;
        const balls = [], handles = [], screen = (x, y) => {
          const p = e.toScreen({x, y}); return [p.x, p.y];
        };
        ctx.arc = function(x, y, r, ...rest) {
          if (Math.abs(r * Math.sqrt(e.cam.z) - 7.5) < .01) balls.push(screen(x, y));
          arc.call(this, x, y, r, ...rest);
        };
        ctx.roundRect = function(x, y, w, h, ...rest) {
          if (Math.abs(w * e.cam.z - 12) < .01 && w === h) handles.push(screen(x + w/2, y + h/2));
          rect.call(this, x, y, w, h, ...rest);
        };
        try { e.render(); } finally { ctx.arc = arc; ctx.roundRect = rect; }
        return { balls, handles };
      })()`);
      const right = 340 + 250 * z, bottom = 290 + 80 * z;
      const near = (points, x, y) => points.some(([a,b]) => Math.hypot(a-x,b-y) < 2);
      for (const [x,y] of [[340,290+40*z],[right,290+40*z],[340+125*z,290],[340+125*z,bottom]]) {
        expect(near(drawn.balls, x, y), 'ball near ' + [x,y] + ' in ' + JSON.stringify(drawn.balls)).toBe(true);
      }
      expect(near(drawn.handles, right+3, bottom+3), 'handle on the visible corner').toBe(true);
    }
    await p.drag([531, 353], [606, 398]);
    expect(await p.ev("planx.board.get('instance').grow?.w"), 'visible handle resizes').toBe(100);
  },

  async 'fixed screen controls: component confirmation tick keeps its diameter and hit area'(p) {
    await fixture(p);
    await p.ev("planx.editor.editComponentAt('instance')");
    for (const z of [1, .5, .25, 2]) {
      await p.ev(`(async () => {
        const e = planx.editor, a = planx.board.get('a');
        (await import('/src/labs/theme.ts')).setDarkTheme(${z < 1});
        e.setSelection(['a']);
        e.cam = {x: 300 - a.x * ${z}, y: 300 - a.y * ${z}, z: ${z}};
        e.camChanged();
      })()`);
      await sleep(220);
      const diameter = await p.ev(`(() => {
        const e = planx.editor, ctx = e.canvas.getContext('2d'), arc = ctx.arc;
        let d = 0;
        ctx.arc = function(x, y, r, ...args) {
          const at = e.toScreen({x, y});
          if (Math.abs(at.x - (320 + 250 * e.cam.z)) < .1 && Math.abs(at.y - 310) < .1) d = 2 * r * e.cam.z;
          arc.call(this, x, y, r, ...args);
        };
        try { e.render(); } finally { ctx.arc = arc; }
        return d;
      })()`);
      expect(diameter, 'tick diameter at ' + z).toBeNear(20, .1);
      await p.mouse('mouseMoved', 328 + 250 * z, 310);
      await sleep(120);
      expect(await p.ev('planx.editor.hotPlus'), 'tick edge at ' + z).toBe('tick:source');
    }
    await p.click([828, 310]);
    expect(await selected(p), 'completed').toBe('instance');
  },

  async '"Правка главного компонента": editing the original or a linked copy opens no warning'(p) {
    await fixture(p);
    const note = async () => plain(await p.ev(`document.querySelector('.confirm p')?.textContent ?? null`));
    await p.ev(`(() => { const e = planx.editor, c = planx.board.get('source'); e.cam = { x: 600 - c.x - 175, y: 300 - c.y - 100, z: 1 }; e.camChanged(); e.setSelection(['source']); })()`);
    await sleep(200);
    // Moved: nothing changes in its instances, no note.
    await p.ev(`planx.board.transact(() => { for (const id of ['source', 'a', 'b']) planx.board.update(id, { x: planx.board.get(id).x + 30 }); })`);
    await sleep(200);
    expect(await note(), 'moved: no note').toBe(null);
    // Something in it changed (its colour, by the panel's colours).
    await p.ev(`planx.editor.setSelection(['a'])`);
    await sleep(100);
    await p.ev(`planx.board.update('a', { color: 'green' })`);
    await sleep(300);
    expect(await note(), 'editing the original opens no warning').toBe(null);
    expect(await p.ev(`planx.board.list().find((i) => i.host === 'instance' && i.id.endsWith('~a'))?.color`), 'its instance changed with it').toBe('green');
    await p.ev(`planx.board.update('a', { color: 'pink' })`);
    await sleep(300);
    expect(await note(), 'changed again, still picked: no note again').toBe(null);
    // Brought out to be changed in its instance's place: no note.
    await p.ev(`planx.editor.setSelection([]); planx.editor.editComponentAt('instance')`);
    await sleep(500);
    await p.ev(`planx.editor.setSelection(['a']); planx.board.update('a', { color: 'blue' })`);
    await sleep(300);
    expect(await note(), 'brought out to be changed: no note').toBe(null);
  },

  async 'a group made a component: no group then, a component round it; F with a group picked: nothing'(p) {
    await p.ev(`(async () => (await import('/src/labs/labs.ts')).setLab('groups', true))()`);
    await p.ev(`(async () => (await import('/src/labs/labs.ts')).setLab('frameAround', true))()`);
    const [a, c] = await p.ev(twoStickers);
    await p.ev(`(() => { const e = planx.editor; e.setSelection(['${a}', '${c}']); e.group(); e.setSelection(['${a}']); })()`);
    expect(await p.ev(`planx.editor.selection.size`), 'group picked whole').toBe(2);
    await p.key('f', 'KeyF', 70); await sleep(200);
    expect(await p.ev(`JSON.stringify([planx.board.list().filter((i) => i.type === 'frame').length, planx.editor.tool])`), 'F on a group: nothing').toBe(JSON.stringify([0, 'select']));
    await p.ev(`planx.editor.makeComponent()`); await sleep(200);
    const g = await p.ev(`(() => { const b = planx.board, f = b.list().find((i) => i.comp); return { n: b.list().filter((i) => i.type === 'frame').length, members: f && [...f.members].sort(), gp: [b.get('${a}').gp ?? null, b.get('${c}').gp ?? null], hosts: [b.get('${a}').host ?? null] }; })()`);
    expect(JSON.stringify(g), 'group -> component').toBe(JSON.stringify({ n: 1, members: [a, c].sort(), gp: [null, null], hosts: [null] }));
  },
  async 'a frame made a component: no frame then, a component round what it held (one undo step)'(p) {
    const [a, c] = await p.ev(twoStickers);
    await p.ev(`(() => { const e = planx.editor; e.setSelection(['${a}', '${c}']); e.frameSelection(); planx.editor.stopEditing?.(); })()`);
    await sleep(200);
    const f = await p.ev(`planx.board.list().find((i) => i.type === 'frame').id`);
    await p.ev(`(() => { planx.editor.setSelection(['${f}']); planx.editor.makeComponent(); })()`); await sleep(200);
    const r = await p.ev(`(() => { const b = planx.board, fr = b.list().filter((i) => i.type === 'frame'); return { n: fr.length, old: !!b.get('${f}'), comp: fr.map((x) => [!!x.comp, x.members.length]) }; })()`);
    expect(JSON.stringify(r), 'frame -> component').toBe(JSON.stringify({ n: 1, old: false, comp: [[true, 2]] }));
    await p.ev(`planx.board.undo()`); await sleep(200);
    expect(await p.ev(`JSON.stringify(planx.board.list().filter((i) => i.type === 'frame').map((x) => [!!x.comp, x.id === '${f}']))`), 'one undo: the frame back').toBe(JSON.stringify([[false, true]]));
  },
  async 'an instance of a component made of a group moved: what\'s in it moved along as it is'(p) {
    await p.ev(`(async () => (await import('/src/labs/labs.ts')).setLab('groups', true))()`);
    const [a, c] = await p.ev(twoStickers);
    await p.ev(`(() => { const e = planx.editor; e.cam = { x: 0, y: 0, z: 1 }; e.camChanged(); e.setSelection(['${a}', '${c}']); e.group(); e.setSelection(['${a}']); e.makeComponent(); e.stopEditing(); })()`);
    await sleep(200);
    const comp = await p.ev(`planx.board.list().find((i) => i.comp).id`);
    await p.ev(`(() => { planx.editor.addObject('${comp}', { x: 500, y: 500 }); })()`);
    await sleep(300);
    const rel = () => p.ev(`(() => { const b = planx.board, i = b.list().find((x) => x.inst), kids = b.list().filter((x) => x.host === i.id).sort((m, n) => m.x - n.x); return JSON.stringify(kids.map((k) => [Math.round(k.x - i.x), Math.round(k.y - i.y), k.gp ?? null])); })()`);
    const before = await rel();
    const inst = await p.ev(`(() => { const i = planx.board.list().find((x) => x.inst); const s = planx.editor.toScreen({ x: i.x + 10, y: i.y + 10 }); return [s.x, s.y]; })()`);
    await p.drag(inst, [inst[0] + 150, inst[1] + 90], { steps: 10 });
    await sleep(300);
    expect(before + ' -> ' + await rel(), 'same').toBe(before + ' -> ' + before);
  },

  async 'with an instance picked, the panel\'s action menu brings its component out to be changed'(p) {
    await fixture(p);
    await p.ev(`planx.editor.setSelection(['instance'])`);
    await sleep(300);
    await p.itemMenu('Перейти к компоненту');
    await sleep(200);
    expect(await selected(p), 'the component out and picked').toBe('source');
    expect(await p.ev(`planx.board.list().filter((i) => i.comp).length`), 'no component made of it').toBe(1);
  },

  async 'instance toolbar and both menus distinguish the original from copies'(p) {
    const { x, y } = await fixture(p);
    await p.ev(`(() => {
      const b = planx.board;
      b.add({ ...b.get('instance'), id: 'copy', x: ${x + 420} });
      b.update('source', { stowed: true, first: 'instance' });
    })()`);
    await p.waitForPanels();
    const check = async (offset, label) => {
      const pos = await p.ev(`planx.editor.toScreen({x:${x + offset + 90}, y:${y + 80}})`);
      for (const type of ['mousePressed', 'mouseReleased']) {
        await p.cdp('Input.dispatchMouseEvent', { type, x: pos.x, y: pos.y, button: 'right', buttons: type === 'mousePressed' ? 2 : 0, clickCount: 1 });
      }
      await sleep(300);
      const labels = () => p.ev(`[...document.querySelectorAll('.context-menu .menu-row')].map(el => el.textContent.trim())`);
      expect((await labels()).includes(label), 'right click: ' + label).toBe(true);
      await p.escape();
      await sleep(250);
      expect(!!await p.rect(`.panel button[aria-label="${label}"]`), 'toolbar: ' + label).toBe(true);
      await p.click(await p.at('.panel .item-menu'));
      expect((await labels()).includes(label), 'ellipsis: ' + label).toBe(true);
      await p.escape();
      await sleep(250);
    };
    await check(0, 'Редактировать компонент');
    await p.ev("import('/src/labs/darkPanels.ts').then(m => m.setDarkPanels(true))");
    await check(420, 'Перейти к компоненту');
    await p.ev("import('/src/labs/theme.ts').then(m => m.setDarkTheme(true))");
    await p.ev("import('/src/i18n/english.ts').then(m => m.setLocale('en'))");
    await check(0, 'Edit the component');
    await check(420, 'Go to component');
  },

  async 'component navigation: a visible parent is centred, Escape and a click outside finish local edits'(p) {
    const { x, y } = await fixture(p);
    await p.ev(`(() => {
      const {editor:e,board:b}=planx;
      b.add({...b.get('instance'), id:'original', x:${x + 400}, y:${y + 100}});
      b.update('source',{stowed:true,first:'original'});
      e.setSelection(['instance']);
    })()`);
    await p.waitForPanels();
    await p.click(await p.at('.panel button[aria-label="Перейти к компоненту"]'));
    await sleep(500);
    const centered = () => p.ev(`(() => {
      const e=planx.editor,a=planx.board.get('a'),c=e.toScreen({x:a.x+125,y:a.y+40});
      return Math.abs(c.x-e.width/2)<1 && Math.abs(c.y-e.height/2)<1 && e.cam.z*250<=e.width/2;
    })()`);
    expect(await centered(), 'visible contents centred without filling the canvas').toBe(true);
    await p.ev("planx.editor.setSelection(['a']);planx.board.update('a',{text:'Сохранилось'})");
    await p.escape();
    expect(await p.ev("planx.board.get('source').stowed"), 'Escape finished').toBe(true);
    expect(await selected(p), 'returns to original').toBe('original');
    expect(await p.ev("planx.board.get('instance~a').text"), 'edited text propagated').toBe('Сохранилось');
    await p.ev("planx.editor.editComponentAt('original');planx.editor.setSelection([])");
    await sleep(250);
    const gap = await p.ev(`(() => {
      const a=planx.board.get('a'), c=planx.editor.toScreen({x:a.x+70,y:a.y+109});
      return [c.x,c.y];
    })()`);
    await p.click(gap);
    expect(await p.ev("planx.board.get('source').stowed"), 'a click in the old padding finishes').toBe(true);
    await p.ev("planx.editor.editComponentAt('original');planx.editor.startEditing('a')");
    await until(() => p.rect('.text-edit'), 'typing in component');
    await p.cdp('Input.insertText', { text: 'Готово' });
    await p.escape();
    expect(await p.ev("planx.board.get('source').stowed && planx.board.get('a').text.includes('Готово')"), 'Escape commits text and finishes').toBe(true);
  },

  async 'instance toolbar opens its offscreen parent in edit mode and ignores independent objects'(p) {
    await fixture(p);
    await p.ev(`(() => {
      const {editor:e,board:b} = planx;
      b.add({...b.get('instance'),id:'original',x:-2500});
      b.update('source', {stowed:true, first:'original'});
      e.setSelection(['instance']);
    })()`);
    await p.waitForPanels();
    const componentButton = label => `.panel button[aria-label="${label}"][title="${label}"]`;
    await p.click(await p.at(componentButton('Перейти к компоненту')));
    await sleep(500);
    expect(await selected(p), 'parent selected').toBe('source');
    expect(await p.ev("planx.editor.compHere"), 'editing the parent').toBe('source');
    expect(await p.ev("planx.board.get('source').standsIn"), 'in place of the original').toBe('original');
    expect(await p.ev(`(() => {
      const e=planx.editor, pos=e.toScreen(planx.board.get('a'));
      return pos.x>0 && pos.x<e.width && pos.y>0 && pos.y<e.height;
    })()`), 'parent brought into view').toBe(true);
    await p.ev("planx.editor.finishComponent()");
    await sleep(350);
    expect(!!await p.rect(componentButton('Редактировать компонент')), 'edit the original here').toBe(true);
    await p.ev("import('/src/labs/theme.ts').then(m => m.setDarkTheme(true))");
    await p.ev("import('/src/i18n/english.ts').then(m => m.setLocale('en'))");
    await p.ev("planx.editor.setSelection(['instance'])");
    await sleep(450);
    expect(!!await p.rect(componentButton('Go to component')), 'navigate from a copy').toBe(true);
    await p.ev("planx.editor.setSelection(['original'])");
    await sleep(450);
    await p.click(await p.at(componentButton('Edit the component')));
    expect(await selected(p), 'same action on the main instance').toBe('source');
    await p.ev("planx.editor.finishComponent(); planx.editor.addCard()");
    await sleep(450);
    expect(!!await p.rect([componentButton('Go to component'), componentButton('Edit the component')].join(',')), 'no parent on a card').toBe(false);
    expect(await p.ev("planx.board.list().filter(i=>i.inst==='source').length"), 'no extra copies').toBe(2);
  },

  async 'reset changes belongs to the selected instance only, with no warning on its parent'(p) {
    const { x, y } = await fixture(p);
    await p.ev(`(() => {
      const b = planx.board;
      b.add({ ...b.get('instance'), id: 'copy', x: ${x + 420} });
      b.update('source', { stowed: true, first: 'instance' });
    })()`);
    await p.waitForPanels();
    const openMenu = async () => {
      const pos = await p.ev(`planx.editor.toScreen({x:${x + 510}, y:${y + 80}})`);
      for (const type of ['mousePressed', 'mouseReleased'])
        await p.cdp('Input.dispatchMouseEvent', { type, ...pos, button: 'right', buttons: type === 'mousePressed' ? 2 : 0, clickCount: 1 });
      await sleep(300);
    };
    const reset = (label = 'Сбросить изменения') => p.ev(`(() => {
      const r = [...document.querySelectorAll('.context-menu .menu-row')].find(b => b.textContent.trim() === '${label}')?.getBoundingClientRect();
      return r ? [r.x + r.width / 2, r.y + r.height / 2] : null;
    })()`);
    const closeMenu = async () => { await p.escape(); await sleep(250); };
    await p.ev("planx.board.update('instance~a', {color:'pink'})");
    await openMenu();
    expect(await selected(p), 'picked the second copy').toBe('copy');
    expect(await reset(), 'unchanged copy').toBe(null);
    await closeMenu();
    await p.ev("planx.board.update('copy~a', {color:'green'}); planx.board.update('copy~b', {text:'Мой текст'})");
    await openMenu();
    expect(!!await reset(), 'right click').toBe(true);
    await closeMenu();
    await p.click(await p.at('.panel .item-menu'));
    await sleep(300);
    await p.click(await reset());
    await sleep(250);
    const state = () => p.ev(`(() => {
      const b = planx.board;
      return [b.get('a').color, b.get('instance~a').color, b.get('copy~a').color, b.get('copy~b').text].join();
    })()`);
    expect(await state(), 'only this copy reset').toBe('blue,pink,blue,Второй');
    await openMenu();
    expect(await reset(), 'removed after reset').toBe(null);
    await closeMenu();
    await p.ev('planx.board.undo()');
    await sleep(300);
    expect(await state(), 'undo the whole reset').toBe('blue,pink,green,Мой текст');
    await p.ev("import('/src/i18n/english.ts').then(m => m.setLocale('en'))");
    await openMenu();
    expect(!!await reset('Reset changes'), 'English menu').toBe(true);
    await closeMenu();
    await p.ev("planx.editor.editComponentAt('copy')");
    await sleep(250);
    expect(await selected(p), 'parent opens').toBe('source');
    expect(!!await p.rect('.confirm'), 'no warning for the changed first instance').toBe(false);
  },

  async 'a component is changed at its first instance, whichever instance asks; its first gone, the oldest left takes its place'(p) {
    await p.ev(`(() => { const e = planx.editor, b = planx.board; e.cam = { x: 0, y: 0, z: 1 }; e.camChanged();
      b.add(e.newItem('sticky', 300, 300, { id: 's', w: 100, h: 100 })); e.setSelection(['s']); e.makeComponent(); e.stopEditing();
      const c = b.list().find((i) => i.comp); e.addInstance(c.id); })()`);
    await sleep(200);
    const comp = await p.ev(`planx.board.list().find((i) => i.comp).id`), a = await p.ev(`planx.board.list().find((i) => i.inst === '${comp}').id`);
    expect(await p.ev(`planx.board.get('${comp}').first`), 'the one it turned into is its first').toBe(a);
    await p.ev(`planx.editor.setSelection(['${a}']); planx.editor.duplicate(); planx.editor.duplicate();`);
    await sleep(200);
    const others = await p.ev(`planx.board.list().filter((i) => i.inst === '${comp}' && i.id !== '${a}').sort((m, n) => m.born - n.born).map((i) => i.id)`);
    await p.ev(`planx.editor.editComponentAt('${others[1]}')`);
    await sleep(200);
    expect(await p.ev(`planx.board.get('${comp}').standsIn`), 'changed in the first one\'s place').toBe(a);
    await p.ev(`planx.editor.addInstance('${comp}')`);
    await p.ev(`planx.editor.setSelection(['${a}']); planx.editor.deleteSelection();`);
    await sleep(100);
    expect(await p.ev(`(async () => { const m = await import('/src/model/components.ts'); return m.firstInstance(planx.board.get('${comp}'), planx.board.list())?.id; })()`), 'the oldest left takes its place').toBe(others[0]);
  },

  async 'a first click picks the instance, the next picks its child even after a pause'(p) {
    await fixture(p);
    await p.click([390, 330]);
    expect(await selected(p), 'first click picks the group').toBe('instance');
    await sleep(450);
    await p.click([390, 330]);
    expect(await selected(p), 'second single click picks the child').toBe('instance~a');
    expect(await p.ev('planx.editor.editingId'), 'selection alone does not start typing').toBe(null);
    await p.click([540, 330]);
    expect(await selected(p), 'another child in the same instance').toBe('instance~b');
    await p.click([900, 600]);
    await p.click([390, 330]);
    expect(await selected(p), 'leaving resets selection to the group').toBe('instance');
  },

  async 'instance siblings toggle with Shift and a different instance is picked whole'(p) {
    const { y } = await fixture(p);
    await p.ev(`planx.board.add({...planx.board.get('instance'), id:'other', y:${y + 210}, members:[]})`);
    await p.click([390, 330]);
    await p.click([390, 330]);
    const toggle = async x => {
      for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await p.mouse(type, x, 330, 8);
    };
    await toggle(540);
    expect(await selected(p), 'Shift adds the child').toBe('instance~a,instance~b');
    await toggle(390);
    expect(await selected(p), 'Shift removes one child').toBe('instance~b');
    await p.click([390, 540]);
    expect(await selected(p), 'another instance starts at the frame').toBe('other');
  },

  async 'instance siblings stay accessible after an inner group or a closed parent selection'(p) {
    await fixture(p);
    await p.ev(`import('/src/labs/labs.ts').then(m => m.setLab('groups', true))`);
    await p.ev(`(() => {
      const b = planx.board;
      b.transact(() => {
        b.add({...b.get('a'), id:'c', x:b.get('a').x+300});
        b.update('source', {w:480, members:['a','b','c']});
        b.update('instance', {w:480});
        for (const id of ['a', 'b']) b.update(id, {gp:['nested']});
      });
    })()`);
    await until(() => p.ev("!!planx.board.get('instance~b')?.gp?.length"), 'instance group materialized');
    await p.ev("planx.editor.setSelection(['instance~a'])");
    expect(await selected(p), 'inner group').toBe('instance~a,instance~b');
    await p.click([690, 330]);
    expect(await selected(p), 'neighbor of group').toBe('instance~c');
    await p.ev(`planx.board.update('source', {stowed:true, first:'instance'})`);
    await p.click([390, 330]);
    expect(await selected(p), 'still inside the closed parent').toBe('instance~a,instance~b');
    for (const type of ['mousePressed', 'mouseReleased']) await p.mouse(type, 390, 330, 8);
    expect(await selected(p), 'Shift removes just that grouped child').toBe('instance~b');
  },

  async 'component constraints: a copy still picks its child on a double click'(p) {
    await fixture(p);
    await p.ev(`(() => {
      const b = planx.board;
      b.add({...b.get('instance'), id: 'main', x: -2000});
      b.update('source', {stowed:true, first:'main'});
    })()`);
    await p.click([390, 330]);
    await p.click([390, 330]);
    expect(await selected(p), 'child selected').toBe('instance~a');
    expect(await p.ev("planx.board.get('source').stowed"), 'source stays closed').toBe(true);
    expect(await p.ev('planx.editor.editingId'), 'no accidental text editing').toBe(null);
  },

  async 'component drag boundary: empty space moves the edited component and its contents together'(p) {
    await fixture(p);
    await p.ev(`(() => {
      const {board:b,editor:e} = planx;
      b.update('source', {stowed:true, first:'instance'});
      e.editComponentAt('instance');
      e.setSelection(['a']);
    })()`);
    await p.waitForPanels();
    const positions = () => p.ev(`['source','a','b'].map(id => {
      const {x,y} = planx.board.get(id);
      return [x,y];
    })`);
    const before = await positions();
    await p.drag([465, 310], [545, 370]);
    const after = await positions();
    expect(JSON.stringify(after), 'gap carries both children').toBe(JSON.stringify(before.map(([x,y]) => [x+80,y+60])));
    expect(await p.ev('planx.editor.compHere'), 'editing continues').toBe('source');
    await p.cdp('Emulation.setTouchEmulationEnabled', {enabled:true, maxTouchPoints:5});
    try {
      await p.cdp('Input.dispatchTouchEvent', {type:'touchStart', touchPoints:[{x:545,y:370}]});
      await p.cdp('Input.dispatchTouchEvent', {type:'touchMove', touchPoints:[{x:465,y:310}]});
      await p.cdp('Input.dispatchTouchEvent', {type:'touchEnd', touchPoints:[]});
      expect(JSON.stringify(await positions()), 'a quick finger drag also moves the component').toBe(JSON.stringify(before));
    } finally {
      await p.cdp('Emulation.setTouchEmulationEnabled', {enabled:false});
    }
    await p.drag([380, 330], [400, 330]);
    const moved = await positions();
    expect(moved[1][0] - before[1][0], 'drag a child directly').toBe(20);
    expect(moved[2][0], 'sibling stays put').toBe(before[2][0]);
  },

  async 'marquee inside the edited component picks its children for shared constraints'(p) {
    await fixture(p);
    await p.ev(`(() => {
      const {board:b,editor:e} = planx;
      b.update('source', {stowed:true, first:'instance'});
      e.editComponentAt('instance');
      b.add(e.newItem('rect', e.toWorld(720,330).x, e.toWorld(720,330).y, {id:'outside',w:60,h:50}));
    })()`);
    await p.waitForPanels();
    const picked = () => p.ev('[...planx.editor.selection].sort().join()');
    // The two rectangles occupy x=340…440 and x=490…590, y=290…370.
    const origin = await p.ev("planx.board.get('source').x");
    await p.drag([465,310], [390,350], {modifiers:8});
    expect(await picked(), 'start in the empty gap and catch only the left item').toBe('a');
    expect(await p.ev("planx.board.get('source').x"), 'the parent stays put').toBe(origin);
    await p.drag([465,315], [545,355], {modifiers:8});
    expect(await picked(), 'Shift adds the right item').toBe('a,b');
    await sleep(400);
    expect(!!await p.rect('.panel button[aria-label="Привязки"]'), 'shared constraints available').toBe(true);
    await p.drag([465,315], [545,355], {modifiers:8});
    expect(await picked(), 'Shift removes only the captured child').toBe('a');
    await p.ev('planx.editor.setSelection([])');
    await p.drag([465,315], [820,420], {modifiers:8});
    expect(await picked(), 'a box started inside stays within the component').toBe('b');
    await p.drag([240,200], [560,350]);
    expect(await picked(), 'can also start on the canvas and cross both children').toBe('a,b');
    expect(await p.ev('planx.editor.compHere'), 'still editing').toBe('source');
    await p.cdp('Emulation.setTouchEmulationEnabled', { enabled:true, maxTouchPoints:5 });
    try {
      await p.cdp('Input.dispatchTouchEvent', { type:'touchStart', touchPoints:[{x:465,y:330}] });
      await sleep(620);
      await p.cdp('Input.dispatchTouchEvent', { type:'touchMove', touchPoints:[{x:395,y:355}] });
      await p.cdp('Input.dispatchTouchEvent', { type:'touchEnd', touchPoints:[] });
      expect(await picked(), 'a long press in the gap selects the left child').toBe('a');
    } finally {
      await p.cdp('Emulation.setTouchEmulationEnabled', { enabled:false });
    }
    await p.ev('planx.editor.finishComponent()');
    await sleep(250);
    await p.drag([240,200], [400,335]);
    expect(await picked(), 'closed parent is a single object').toBe('instance');
  },

  async 'component constraints: a group counts only its originals and keeps a separate pin'(p) {
    await fixture(p);
    await p.ev(`(() => {
      const {board:b,editor:e}=planx;
      b.update('source',{stowed:true,first:'instance'});
      b.add({...b.get('instance'), id:'other', x:900, members:[]});
      e.editComponentAt('instance');
      b.update('a',{gp:['pair'],constraints:{point:0,size:'fixed'}});
      b.update('b',{gp:['pair'],constraints:{point:8,size:'scale'}});
      e.syncNow();
      e.setSelection([]);
    })()`);
    await p.waitForPanels();
    await p.click([390,330]);
    await p.waitForPanels();
    expect(await p.ev("[...planx.editor.selection].sort().join()"),'source group only').toBe('a,b');
    expect(await p.ev("document.querySelector('.group-count span')?.textContent?.trim().startsWith('2')"),'group count').toBe(true);
    await p.click(await p.at('.panel button[aria-label="Привязки"]'));
    await p.click(await p.at('.constraint-grid button:last-child'));
    await p.escape();
    expect(await p.ev("planx.board.get('source').groupPins.pair.point"),'shared pin').toBe(8);
    await p.ev("planx.board.update('other',{grow:{w:100,h:60}})");
    const loc = () => p.ev(`['a','b'].map(id=>{const i=planx.board.get('other~'+id);return [i.x-planx.board.get('other').x,i.w]}).flat().join()`);
    expect(await loc(),'same size and spacing, anchored right').toBe('140,100,290,100');
    await p.ev('planx.editor.ungroup()');
    expect(await loc(),'individual pins restored').toBe('40,100,250,140');
    expect(await p.ev("!!planx.board.get('source').groupPins"),'removed stale pin').toBe(false);
  },

  async 'component constraints: edit the selected children together without copying unrelated settings'(p) {
    await fixture(p);
    await p.ev(`(() => {
      const {board:b, editor:e} = planx;
      b.update('source', {stowed:true, first:'instance'});
      e.editComponentAt('instance');
      b.update('a', {constraints:{point:0,size:'fixed'}});
      b.update('b', {constraints:{point:8,size:'scale'}});
      e.setSelection(['a','b']);
    })()`);
    await p.waitForPanels();
    await sleep(350);
    await p.click(await p.at('.panel button[aria-label="Привязки"]'));
    const rules = () => p.ev(`['a','b'].map(id => { const r=planx.board.get(id).constraints; return r ? r.point+'-'+r.size : 'auto'; }).join()`);
    const pressed = () => p.ev(`document.querySelectorAll('.constraint-pop [aria-pressed="true"]').length`);
    expect(await pressed(), 'no misleading value when both settings differ').toBe(0);
    await p.click(await p.at('.constraint-grid button:nth-child(5)'));
    expect(await rules(), 'center both, preserve individual size rules').toBe('4-fixed,4-scale');
    expect(await pressed(), 'only the anchor agrees').toBe(1);
    await p.ev('planx.board.undo()');
    await sleep(200);
    expect(await rules(), 'one undo restores the two original rules').toBe('0-fixed,8-scale');
    await p.ev("import('/src/labs/theme.ts').then(m => m.setDarkTheme(true))");
    await p.ev("import('/src/i18n/english.ts').then(m => m.setLocale('en'))");
    await sleep(250);
    await p.click(await p.at('.constraint-sizes button:last-child'));
    expect(await rules(), 'scale both, keep each anchor').toBe('0-scale,8-scale');
    await p.click(await p.at('.constraint-sizes button:first-child'));
    expect(await rules(), 'reset both').toBe('auto,auto');
    expect(await pressed(), 'only automatic').toBe(1);
    await p.click(await p.at('.constraint-grid button:last-child'));
    await p.click(await p.at('.constraint-sizes button:last-child'));
    expect(await rules(), 'one rule on both children').toBe('8-scale,8-scale');
    await p.key('Escape', 'Escape', 27);
    expect(await selected(p), 'selection intact').toBe('a,b');
    await p.ev('planx.editor.finishComponent()');
    await sleep(250);
    await p.drag([593, 373], [693, 433]);
    await sleep(200);
    expect(await p.ev("['a','b'].map(id => {const it=planx.board.get('instance~'+id);return [it.w,it.h].join('x')}).join()"),
      'both children resize in the instance').toBe('140x140,140x140');
  },

  async 'component constraints: diamond edits source and manual anchors resize its instances'(p) {
    await fixture(p);
    await p.ev("planx.board.update('source', {stowed:true, first:'instance'})");
    await p.click([390, 330]);
    await p.click([347, 279]);
    expect(await selected(p), 'explicit diamond opens the source').toBe('source');
    expect(await p.ev('planx.editor.editingId'), 'no accidental text editing').toBe(null);
    await p.click([390, 330]);
    await p.waitForPanels();
    await p.click(await p.at('.panel button[aria-label="Привязки"]'));
    await sleep(250);
    expect(await p.ev("document.querySelectorAll('.constraint-grid button').length"), 'all anchors').toBe(9);
    expect(await p.ev("document.querySelectorAll('.constraint-grid button[aria-label]:not([title]):not([data-tip])').length"), 'accessible anchors without tooltips').toBe(9);
    await p.click(await p.at('.constraint-grid button:last-child'));
    expect(await p.ev("planx.board.get('a').constraints.point"), 'bottom right').toBe(8);
    await p.ev("import('/src/labs/theme.ts').then(m => m.setDarkTheme(true))");
    await p.ev("import('/src/i18n/english.ts').then(m => m.setLocale('en'))");
    await sleep(250);
    expect(await p.ev("document.querySelector('.constraint-sizes button:last-child').textContent"), 'translated').toBe('Scale with container');
    await p.click(await p.at('.constraint-sizes button:last-child'));
    expect(await p.ev("planx.board.get('a').constraints.size"), 'scales on both axes').toBe('scale');
    await p.key('Escape', 'Escape', 27);
    await sleep(250);
    expect(!!await p.rect('.constraint-pop:not(.gone)'), 'Esc closes the popup').toBe(false);
    expect(await selected(p), 'stays selected').toBe('a');
    await p.ev("planx.editor.finishComponent()");
    await sleep(250);
    await p.drag([593, 373], [693, 433]);
    await sleep(200);
    expect(await p.ev("[planx.board.get('instance~a').w,planx.board.get('instance~a').h].join()"), 'scales by the actual container ratios').toBe('140,140');
  },

  async 'component constraints: double click selects children in a copy without opening the parent'(p) {
    await fixture(p);
    await p.ev(`(() => {
      const b = planx.board;
      b.add({...b.get('instance'), id: 'main', x: -2000});
      b.update('source', {stowed:true, first:'main'});
    })()`);
    await p.click([465, 330]);
    await p.click([465, 330]);
    expect(await selected(p), 'empty space keeps the instance').toBe('instance');
    await p.ev("planx.board.update('b', {type:'text', text:'Text'})");
    await sleep(450);
    await p.click([508, 302]);
    await p.click([508, 302]);
    expect(await selected(p), 'text in a selected instance').toBe('instance~b');
    expect(await p.ev('planx.editor.editingId'), 'properties without typing').toBe(null);
    await p.click([900, 600]);
    await p.click([390, 330]);
    await p.click([390, 330]);
    expect(await selected(p), 'shape in a copy').toBe('instance~a');
    expect(await p.ev("planx.board.get('source').stowed"), 'no jump to source').toBe(true);
  },

  async 'component click count: two individual clicks keep the parent closed'(p) {
    await fixture(p);
    await p.ev("planx.board.update('source', {stowed:true, first:'instance'})");
    // p.click sends clickCount 1 each time, even 250 ms apart.
    await p.click([390, 330]);
    await p.click([390, 330]);
    expect(await selected(p), 'two separate clicks select only the parent').toBe('instance');
    await sleep(450);
    await p.click([540, 330]);
    expect(await selected(p), 'later single click on another part').toBe('instance');
    expect(await p.ev("planx.board.get('source').stowed"), 'editing stays closed').toBe(true);
  },

  async 'component click count: two separate taps stay closed and a quick double tap opens the parent'(p) {
    await fixture(p);
    await p.ev("planx.board.update('source', {stowed:true, first:'instance'})");
    await p.cdp('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    const tap = async () => {
      await p.cdp('Input.dispatchTouchEvent', { type:'touchStart', touchPoints:[{x:390, y:330}] });
      await p.cdp('Input.dispatchTouchEvent', { type:'touchEnd', touchPoints:[] });
    };
    await tap();
    await sleep(420);
    await tap();
    expect(await selected(p), 'two separate taps').toBe('instance');
    await sleep(420);
    await tap();
    await sleep(90);
    await tap();
    expect(await selected(p), 'quick double tap').toBe('source');
  },

  async 'component toolbar: never collapse the source or instance as a frame'(p) {
    await fixture(p);
    await p.ev(`(() => {
      const {board:b,editor:e} = planx;
      b.update('source', {stowed:true, first:'instance'});
      e.editComponentAt('instance');
    })()`);
    await p.waitForPanels();
    const noFold = async id => {
      await sleep(350);
      expect(await selected(p), 'selected').toBe(id);
      expect(!!await p.rect('.bar.panel:not(.gone) [data-key="duplicate"]'), 'toolbar only outside editing').toBe(id !== 'source');
      expect(await p.rect('.bar.panel:not(.gone) [data-key="fold"]'), 'no fold action').toBe(null);
      expect(await p.ev(`(() => {
        planx.editor.setFolded('${id}',true);
        return !!planx.board.get('${id}').fold;
      })()`), 'cannot collapse through another command').toBe(false);
    };
    await noFold('source');
    await p.click([390,330]);
    await sleep(500);
    expect(await selected(p), 'nested shape').toBe('a');
    expect(!!await p.rect('.bar.panel:not(.gone) [aria-label="Привязки"]'), 'child toolbar').toBe(true);
    await p.click([465,330]);
    await p.click([465,330]);
    expect(await p.ev("!!planx.board.get('source').fold"), 'double click keeps editing').toBe(false);
    await p.ev(`(() => {
      const {board:b,editor:e} = planx;
      const {w,h}=b.get('source');
      b.update('source',{fold:{w,h},w:120,h:72});
      e.setFolded('source',false);
    })()`);
    expect(await p.ev("planx.board.get('source').w"), 'legacy folded component recovers its size').toBe(350);
    await p.ev('planx.editor.finishComponent()');
    await noFold('instance');
  },

  async 'component constraints: double click anywhere on the solid diamond parent edits the original'(p) {
    await fixture(p);
    await p.ev(`(() => {
      const b = planx.board;
      b.update('b', { type: 'text', text: 'Text' });
      b.add({...b.get('instance'), id: 'copy', x: 1600});
      b.update('source', {stowed:true, first:'instance'});
    })()`);
    for (const [part, x, y] of [['shape', 390, 330], ['gap', 465, 330], ['text', 508, 302]]) {
      await p.ev(`import('/src/labs/darkPanels.ts').then(m=>m.setDarkPanels(${part==='gap'}))`);
      await p.ev(`import('/src/labs/theme.ts').then(m=>m.setDarkTheme(${part==='text'}))`);
      await p.ev(`planx.editor.setSelection(${part === 'text' ? "['instance']" : '[]'})`);
      await sleep(450);
      await p.mouse('mouseMoved', x, y);
      for (const clickCount of [1, 2]) {
        for (const type of ['mousePressed', 'mouseReleased']) {
          await p.cdp('Input.dispatchMouseEvent', {type, x, y, button:'left', buttons:type === 'mousePressed' ? 1 : 0, clickCount});
        }
      }
      expect(await selected(p), part + ' opens the parent').toBe('source');
      await sleep(400);
      expect(await p.rect('.bar.panel:not(.gone) [data-key="duplicate"]'), part + ' hides master toolbar').toBe(null);
      expect(await p.ev('planx.editor.componentInEdit()?.standsIn'), 'edits the original in place').toBe('instance');
      expect(await p.ev('planx.editor.editingId'), 'no text input').toBe(null);
      await p.ev('planx.editor.finishComponent()');
    }
  },

  async 'the red title (after a diamond) shows only while the instance (or something in it) is picked, hugging the contents, with no red frame'(p) {
    const at = await fixture(p);
    for (const selection of [[], ['instance'], ['instance~a']]) {
      const drawing = await p.ev(`(() => {
        const e = planx.editor, ctx = e.canvas.getContext('2d'), text = [], strokes = [];
        const fillText = ctx.fillText, stroke = ctx.stroke;
        e.setSelection(${JSON.stringify(selection)});
        ctx.fillText = function(t, x, y, ...rest) { if (this.fillStyle.toLowerCase() === '#e5484d') text.push({ t, x, y }); return fillText.call(this, t, x, y, ...rest); };
        ctx.stroke = function(...args) { if (this.strokeStyle.toLowerCase() === '#e5484d') strokes.push(true); return stroke.apply(this, args); };
        try { e.render(); } finally { ctx.fillText = fillText; ctx.stroke = stroke; }
        return { text, strokes: strokes.length };
      })()`);
      if (!selection.length) {
        expect(drawing.text.length, 'no title while nothing is picked').toBe(0);
        continue;
      }
      expect(drawing.text.map((t) => t.t).join(' '), 'the title while picked').toBe('Карточка');
      expect(await glyph(p, at), 'after the component icon, solid: its component\'s first instance').toBe('solid');
      expect(drawing.text[0].x, 'title after the icon, flush with the contents on the left').toBe(at.x + 61);
      expect(drawing.text[0].y, 'title 3 above the contents').toBe(at.y + 37);
      expect(drawing.strokes, 'no red instance frame').toBe(0);
    }
    await p.ev('planx.editor.setSelection([])');
    await p.click([390, 280]);
    expect(await selected(p), 'where its title shows picks the group').toBe('instance');
  },

  async 'the diamond before the title goes to the component, from the instance or a child in it'(p) {
    for (const presses of [1, 2]) {
      await p.ev('planx.editor.cam = { x: 0, y: 0, z: 1 }');
      const at = await fixture(p);
      for (let i = 0; i < presses; i++) await p.click([390, 330]);
      expect(await selected(p), 'picked first').toBe(presses === 1 ? 'instance' : 'instance~a');
      // Under the pointer, a little off it, it's solid.
      await p.mouse('mouseMoved', 337, 266);
      await sleep(100);
      expect(await glyph(p, at), 'solid under the pointer').toBe('solid');
      await p.click([347, 280]);
      await sleep(700);
      expect(await selected(p), 'the diamond picks the component').toBe('source');
      const seen = await p.ev(`(() => { const c = planx.board.get('source'), s = planx.editor.toScreen({ x: c.x + c.w / 2, y: c.y + c.h / 2 }); return s.x > 0 && s.x < innerWidth && s.y > 0 && s.y < innerHeight; })()`);
      expect(seen, 'the component came into view').toBe(true);
    }
  },

  async 'alt-dragging a picked instance copies the whole instance, not a child of it, with what was changed in it'(p) {
    await fixture(p);
    await p.ev(`planx.board.update('instance~a', { color: 'green' })`);
    await p.click([390, 330]);
    await p.drag([390, 330], [390, 530], { modifiers: 1 });
    const state = await p.ev(`(() => {
      const items = planx.board.list(), insts = items.filter((i) => i.inst === 'source');
      const made = insts.find((i) => i.id !== 'instance');
      return { insts: insts.length, copies: insts.map((i) => items.filter((c) => c.host === i.id).length), sel: [...planx.editor.selection], color: planx.board.get(made.id + '~a')?.color };
    })()`);
    expect(state.insts, 'two instances now').toBe(2);
    expect(state.copies.join(','), 'each holds both items').toBe('2,2');
    expect(state.sel.length === 1 && state.sel[0] !== 'instance' && !state.sel[0].includes('~'), 'the new instance is picked').toBe(true);
    expect(state.color, 'the copy keeps its changed colour').toBe('green');
  },

  async 'dragging a child picked in an instance moves the whole instance, keeping the child picked'(p) {
    await fixture(p);
    await p.click([390, 330]);
    await p.click([390, 330]);
    expect(await selected(p), 'the child picked').toBe('instance~a');
    const before = await p.ev(`['instance', 'instance~a', 'instance~b'].map((id) => planx.board.get(id).x)`);
    await p.drag([390, 330], [450, 330]);
    const after = await p.ev(`['instance', 'instance~a', 'instance~b'].map((id) => planx.board.get(id).x)`);
    for (let i = 0; i < 3; i++) expect(after[i] - before[i], 'all moved along').toBeNear(60);
    expect(await selected(p), 'the child still picked').toBe('instance~a');
  },

  async 'a picked instance is stretched by its corner, its contents about half as wide growing in step'(p) {
    const at = await fixture(p);
    await p.click([390, 330]);
    // The contents run from (340, 290) to (590, 370) on screen; the handle is just past that corner.
    await p.drag([593, 373], [693, 433]);
    const r = await p.ev(`['instance~a', 'instance~b', 'a'].map((id) => { const i = planx.board.get(id); return [i.x, i.y, i.w, i.h]; })`);
    // Both as tall as the contents: they stretch down with it. Each two fifths as wide: wider in step (250 to 350).
    expect(r[0].join(), 'the left one stays at the left, taller, wider in step').toBe([at.x + 40, at.y + 40, 140, 140].join());
    expect(r[1][0] - (at.x + 190), 'the right one goes right in step').toBeNear(60);
    expect(r[1][3], 'and taller too').toBe(140);
    expect(r[2].join(), 'the component unchanged').toBe([at.x - 1460, at.y + 40, 100, 80].join());
    expect(await p.ev(`JSON.stringify(planx.board.get('instance').grow)`), 'how much it grew').toBe('{"w":100,"h":60}');
    await p.key('z', 'KeyZ', 90, 4);
    await sleep(200);
    expect(await p.ev(`planx.board.get('instance~b').x`), 'undone in one step').toBe(at.x + 190);
  },

  async 'a picked instance stretches across by its right side only, down by its bottom only'(p) {
    await fixture(p);
    await p.click([390, 330]);
    // The contents run from (340, 290) to (590, 370) on screen (by the right side, clear of its half circle).
    await p.mouse('mouseMoved', 591, 300);
    await sleep(100);
    expect(await p.ev('planx.editor.canvas.style.cursor'), 'across').toBe('ew-resize');
    await p.drag([591, 300], [651, 340]);
    expect(await p.ev(`JSON.stringify(planx.board.get('instance').grow)`), 'wider only').toBe('{"w":60,"h":0}');
    await p.mouse('mouseMoved', 400, 371);
    await sleep(100);
    expect(await p.ev('planx.editor.canvas.style.cursor'), 'down').toBe('ns-resize');
    await p.drag([400, 371], [450, 401]);
    expect(await p.ev(`JSON.stringify(planx.board.get('instance').grow)`), 'taller only').toBe('{"w":60,"h":30}');
  },

  async 'the diamond brings the component out in the instance\'s place, its tick turns it back; the last instance deleted takes the component, once said yes'(p) {
    await fixture(p);
    const st = () => p.ev(`(() => { const b = planx.board, c = b.get('source'), i = b.get('instance'), shown = planx.editor.shown().map((x) => x.id);
      return { cx: c?.x, cy: c?.y, ix: i?.x, iy: i?.y, comp: !!c && shown.includes('source'), inst: !!i && shown.includes('instance'), sel: [...planx.editor.selection].join() }; })()`);
    const at = await st();
    // Stretched as an instance: the component comes out at that size.
    await p.ev(`planx.board.update('instance', { grow: { w: 100, h: 0 } })`);
    await sleep(200);
    const bWidth = await p.ev(`planx.board.get('instance~b').x - planx.board.get('instance~a').x`);
    await p.ev(`planx.editor.editComponentAt('instance')`);
    expect(await p.ev(`planx.board.get('b').x - planx.board.get('a').x`), 'laid out as the instance had it').toBe(bWidth);
    expect(await p.ev(`planx.board.get('instance').grow ?? null`), 'the instance no longer stretched beyond it').toBe(null);
    let now = await st();
    expect(`${now.cx},${now.cy} ${now.comp} ${now.inst} ${now.sel}`, 'the component out where the instance stood, the instance away').toBe(`${at.ix},${at.iy} true false source`);
    await p.ev(`planx.board.update('a', { color: 'pink' })`);
    await p.ev(`planx.editor.addInstance('source')`);
    await sleep(200);
    now = await st();
    expect(`${now.ix},${now.iy} ${now.comp} ${now.inst} ${now.sel}`, 'its tick: the instance back in the same place').toBe(`${at.ix},${at.iy} false true instance`);
    expect(await p.ev(`planx.board.get('instance~a').color`), 'with the change made').toBe('pink');
    await p.ev(`planx.editor.setSelection(['instance']); planx.editor.deleteSelection()`);
    await sleep(100);
    expect(plain(await p.ev(`document.querySelector('.confirm p')?.textContent`)), 'asked first').toBe('Это последняя копия компонента, и удалив её, мы удаляем компонент.');
    const gaps = () => p.ev(`(async () => {
      const { instanceBounds } = await import('/src/canvas/geometry.ts');
      const e = planx.editor, b = planx.board, box = instanceBounds(b.get('instance'), b.list()), pos = e.toScreen(box);
      const r = document.querySelector('.confirm').getBoundingClientRect();
      return [r.left - pos.x - box.w * e.cam.z, pos.x - r.right, r.top >= 7 && r.bottom <= innerHeight - 7];
    })()`);
    await sleep(300);
    expect((await gaps())[0], 'next to the visible copy, not its source').toBeNear(8);
    await p.ev(`(async () => {
      (await import('/src/labs/theme.ts')).setDarkTheme(true);
      const e = planx.editor, i = planx.board.get('instance');
      e.cam = {x:innerWidth - 210 - i.x * .5, y:innerHeight - 80 - i.y * .5, z:.5}; e.camChanged();
    })()`);
    await sleep(350);
    const [, gap, fits] = await gaps();
    expect(gap, 'to the left at the right edge after zoom').toBeNear(8);
    expect(fits, 'dialog stays on screen').toBe(true);
    await p.click(await p.at('.confirm .btn.primary'));
    expect(await p.ev(`['instance', 'source', 'a', 'b'].map((id) => !!planx.board.get(id)).join()`), 'the instance and the component gone').toBe('false,false,false,false');
  },

  async 'dragging on the first press still moves the whole instance and keeps its source unchanged'(p) {
    await fixture(p);
    const before = await p.ev(`['instance', 'instance~a', 'instance~b', 'a'].map((id) => { const i = planx.board.get(id); return { id, x: i.x, y: i.y }; })`);
    await p.drag([390, 330], [450, 370]);
    const after = await p.ev(`['instance', 'instance~a', 'instance~b', 'a'].map((id) => { const i = planx.board.get(id); return { id, x: i.x, y: i.y }; })`);
    for (let i = 0; i < 4; i++) {
      expect(after[i].x - before[i].x, `${after[i].id} horizontal movement`).toBeNear(i < 3 ? 60 : 0);
      expect(after[i].y - before[i].y, `${after[i].id} vertical movement`).toBeNear(i < 3 ? 40 : 0);
    }
  },

  async 'a click off the component being changed finishes it; a drag or a press on it doesn\'t, nor is someone else\'s finished'(p) {
    await p.ev(`(() => { const e = planx.editor, b = planx.board; e.cam = { x: 0, y: 0, z: 1 }; e.camChanged();
      b.add(e.newItem('sticky', 300, 300, { id: 's', w: 100, h: 100 })); b.add(e.newItem('sticky', 800, 500, { id: 'o', w: 100, h: 100 }));
      e.setSelection(['s']); e.makeComponent(); e.stopEditing(); e.setSelection([]); e.compHere = null; })()`);
    await sleep(200);
    const out = () => p.ev(`!planx.board.list().find((i) => i.comp).stowed`);
    // Not worked in here: it may be someone else's.
    await p.escape();
    expect(await out(), 'Escape leaves another editor alone').toBe(true);
    await p.click([1000, 150]);
    expect(await out(), 'not touched here: left as it is').toBe(true);
    await p.click([350, 350]);
    await p.click([350, 350]);
    await sleep(100);
    expect(await out(), 'a press on it: still being changed').toBe(true);
    await p.ev(`planx.editor.stopEditing()`);
    // Something dragged, here or into it, leaves it being changed.
    await p.drag([850, 550], [850, 600]);
    expect(await out(), 'a drag off it: still being changed').toBe(true);
    await p.click([1000, 150]);
    expect(await out(), 'a click off it: done').toBe(false);
    expect(await p.ev(`planx.board.list().filter((i) => i.inst && !i.stowed).length + ' ' + planx.editor.selection.size`), 'an instance in its place, nothing picked').toBe('1 0');
    // A click on something else picks that.
    await p.ev(`(() => { const e = planx.editor, c = planx.board.list().find((i) => i.inst); e.editComponentAt(c.id); })()`);
    await sleep(100);
    expect(await out(), 'out again').toBe(true);
    await p.click([850, 600]);
    expect(await out(), 'a click on another item: done').toBe(false);
    expect(await p.ev(`[...planx.editor.selection].join()`), 'and that one picked').toBe('o');
  },

  async 'something let go over where a put-away component stands stays in sight, not taken into it'(p) {
    await p.ev(`(() => { const e = planx.editor, b = planx.board; e.cam = { x: 0, y: 0, z: 1 }; e.camChanged();
      b.add(e.newItem('sticky', 300, 300, { id: 's', w: 100, h: 100 })); b.add(e.newItem('mind', 800, 500, { id: 'm', w: 120, h: 48 }));
      e.setSelection(['s']); e.makeComponent(); e.stopEditing();
      const c = b.list().find((i) => i.comp); e.addInstance(c.id);
      const i = b.list().find((i) => i.inst); b.update(i.id, { x: 700, y: 100 }); e.setSelection([]); })()`);
    await sleep(200);
    await p.drag([860, 524], [350, 350]);
    expect(await p.ev(`Math.round(planx.board.get('m').x + 60)`), 'let go there').toBe(350);
    expect(await p.ev(`planx.editor.hidden().has('m')`), 'still in sight').toBe(false);
    expect(await p.ev(`planx.board.list().filter((f) => f.members?.includes('m')).length`), 'in nothing').toBe(0);
    expect(await p.ev(`planx.board.list().find((i) => i.comp).members.join()`), 'the component holds what it did').toBe('s');
  },

  async 'the title of a picked instance stays visible when a turned child extends into view from offscreen'(p) {
    const titleY = await p.ev(`(async () => {
      const e = planx.editor, b = planx.board;
      e.cam = { x: 0, y: 0, z: 1 }; e.needsFit = false;
      b.transact(() => {
        b.add(e.newItem('frame', -1200, 900, { id: 'source', comp: true, text: 'Повернутый', w: 600, h: 80, members: ['a'], z: 0 }));
        b.add(e.newItem('rect', -1160, 900, { id: 'a', w: 500, h: 30, rot: 90, color: 'blue', z: 1 }));
        b.add(e.newItem('frame', 200, 900, { id: 'instance', inst: 'source', w: 600, h: 80, members: [], z: 0 }));
      });
      await new Promise(requestAnimationFrame);
      e.setSelection(['instance']);
      const ctx = e.canvas.getContext('2d'), fillText = ctx.fillText; let y = null;
      ctx.fillText = function(t, x, atY, ...rest) { if (String(t).startsWith('Пов')) y = atY; return fillText.call(this, t, x, atY, ...rest); };
      try { e.render(); } finally { ctx.fillText = fillText; }
      return y;
    })()`);
    expect(titleY, 'title above the visible rotated child').toBeNear(663);
  },

  async 'an instance stretched, Cmd+D three times: its copies in a row, level'(p) {
    await p.ev(`(() => { const e = planx.editor, b = planx.board; const r = e.newItem('rect', 0, 0, { w: 180, h: 110 }); b.add(r); const s = e.newItem('rect', 66, 9, { w: 48, h: 92 }); b.add(s); const m = e.newItem('emoji', 143, 5, { w: 27, h: 27, text: '🙂' }); b.add(m); e.setSelection([r.id, s.id, m.id]); e.makeComponent(); e.finishComponent(); const i = b.list().find((x) => x.inst); b.update(i.id, { grow: { w: 224, h: 106 } }); e.setSelection([i.id]); })()`);
    await sleep(300);
    for (let k = 0; k < 3; k++) { await p.ev('planx.editor.duplicate()'); await sleep(200); }
    const ys = await p.ev(`[...new Set(planx.board.list().filter((i) => i.inst).map((i) => i.y))].join()`);
    expect(ys, 'all at one height').toBe('-20');
  },

  async 'a picked instance framed by its contents, its half circles there: a line drawn from its right one'(p) {
    const inst = await p.ev(`(() => { const e = planx.editor, b = planx.board; const s = e.newItem('sticky', 0, 0, { w: 160, h: 160 }); b.add(s); e.setSelection([s.id]); e.makeComponent(); e.finishComponent(); const r = e.newItem('rect', 400, 30, { w: 120, h: 100 }); b.add(r); e.cam = { x: 400, y: 320, z: 1 }; e.camChanged(); return b.list().find((x) => x.inst).id; })()`);
    await sleep(300);
    await p.escape();
    await p.ev(`planx.editor.setSelection(['${inst}'])`);
    await sleep(400);
    // Its contents at (400, 320) to (560, 480) on the screen: its right half circle just past their right side.
    await p.drag([574, 400], [850, 400]);
    await sleep(300);
    expect(await p.ev(`JSON.stringify(planx.board.linkList().map((l) => [l.from === '${inst}', l.fromSide]))`), 'a line from it').toBe('[[true,"right"]]');
  },

  async 'a box round a component picks its children during editing and keeps other instances whole'(p) {
    await p.ev(`(() => { const e = planx.editor, b = planx.board; const s = e.newItem('sticky', 0, 0, { w: 160, h: 160 }); b.add(s); e.setSelection([s.id]); e.makeComponent(); e.finishComponent(); const i = b.list().find((x) => x.inst); e.setSelection([i.id]); e.duplicate(); e.duplicate(); e.editComponentAt(i.id); e.cam = { x: 300, y: 300, z: 0.7 }; e.camChanged(); })()`);
    await sleep(300);
    await p.ev('planx.editor.setSelection([])');
    await sleep(200);
    await p.drag([150, 150], [1100, 650]);
    await sleep(300);
    expect(await p.ev(`[...planx.editor.selection].map((id) => { const i = planx.board.get(id); return i.comp ? 'C' : i.inst ? 'I' : 'in'; }).sort().join()`), 'only the edited component opens to the selection').toBe('I,I,in');
    // The whole edited component and the next instance's left edge only.
    await p.ev(`planx.editor.setSelection([])`);
    await p.drag([150, 150], [470, 650]);
    await sleep(300);
    expect(await p.ev(`[...planx.editor.selection].map((id) => { const i = planx.board.get(id); return i.comp ? 'C' : i.inst ? 'I' : 'in'; }).sort().join()`), 'the child and the whole neighbouring instance').toBe('I,in');
    await p.ev(`planx.editor.setSelection([])`);
    await p.drag([150, 150], [350, 650]);
    await sleep(300);
    expect(await p.ev(`[...planx.editor.selection].map((id) => { const i = planx.board.get(id); return i.comp ? 'C' : i.inst ? 'I' : 'in'; }).sort().join()`), 'the left half of the edited component selects its child').toBe('in');
    // A component open in another session is still a single item here.
    await p.ev('planx.editor.setSelection([]); planx.editor.compHere = null');
    await p.drag([150, 150], [350, 650]);
    expect(await p.ev("planx.editor.selectedItems().map(i => !!i.comp).join()"), 'inactive component stays whole').toBe('true');
  },

  async 'a component being changed stretched by its top: room of its own, its instances too, what they hold in place; «Ограничить по содержимому» hugs again'(p) {
    const ids = await p.ev(`(() => { const e = planx.editor, b = planx.board; const s = e.newItem('sticky', 0, 0, { w: 160, h: 160 }); b.add(s); e.setSelection([s.id]); e.makeComponent(); e.finishComponent(); const i = b.list().find((x) => x.inst); e.setSelection([i.id]); e.duplicate(); const j = b.list().find((x) => x.inst && x.id !== i.id); e.editComponentAt(i.id); e.cam = { x: 400, y: 300, z: 1 }; e.camChanged(); return { c: b.list().find((x) => x.comp).id, j: j.id }; })()`);
    await sleep(300);
    await p.ev('planx.editor.setSelection([])');
    await p.ev(`planx.editor.setSelection(['${ids.c}'])`);
    await sleep(300);
    const sticky = await p.ev(`JSON.stringify(planx.board.list().filter((i) => i.host === '${ids.j}').map((i) => [i.x, i.y]))`);
    // What it holds from (400, 300) to (560, 460) on the screen: its top side (clear of the middle) up 40.
    await p.drag([430, 297], [430, 257]);
    await sleep(300);
    const c = await p.ev(`(() => { const c = planx.board.get('${ids.c}'); return [c.x, c.y, c.w, c.h, !!c.air]; })()`);
    expect(c.join(), 'room on top of its own').toBe([0, -40, 160, 200, true].join());
    expect(await p.ev(`(() => { const i = planx.board.get('${ids.j}'); return [i.h, !!i.air].join(); })()`), 'the other instance as tall').toBe('200,true');
    expect(await p.ev(`JSON.stringify(planx.board.list().filter((i) => i.host === '${ids.j}').map((i) => [i.x, i.y]))`), 'what it holds in place').toBe(sticky);
    const openMenu = async () => {
      for (const type of ['mousePressed','mouseReleased']) {
        await p.cdp('Input.dispatchMouseEvent', {type, x:430, y:277, button:'right', buttons:type === 'mousePressed' ? 2 : 0, clickCount:1});
      }
      await sleep(260);
    };
    await openMenu();
    await p.click(await p.row('Ограничить по содержимому'));
    await sleep(300);
    expect(await p.ev(`(() => { const c = planx.board.get('${ids.c}'); return [c.x, c.y, c.w, c.h, !!c.air].join(); })()`), 'hugging again').toBe([0, 0, 160, 160, false].join());
    await p.ev(`planx.editor.setSelection(['${ids.c}'])`);
    expect(await p.rect('.bar.panel:not(.gone) [data-key="duplicate"]'), 'no toolbar after fit').toBe(null);
  },
};
