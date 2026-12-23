import { expect, sleep } from '../lib.mjs';

const target = p => p.ev('planx.editor.gesture?.target ?? null');

export const checks = {
  async 'outline pins follow the cursor on both ends without reversing the arrow'(p) {
    await p.waitForPanels();
    await p.ev(`(() => {
      const e = planx.editor;
      e.cam = { x: 0, y: 0, z: 1 }; e.camChanged();
      for (const [id,x] of [['a',200], ['b',700]]) {
        e.board.add(e.newItem('polygon', x, 200, { id, shape: 'rhombus', w: 200, h: 200, rad: 0 }));
      }
      e.linkStyle = 'straight'; e.setTool('link');
    })()`);
    const pins = () => p.ev(`(async () => {
      const { linkShape } = await import('/src/canvas/geometry.ts');
      const b = planx.board, l = b.linkList()[0]; if (!l) return 'missing';
      const pts = linkShape(l, k => b.get(k)).pts, xy = p => Math.round(p.x) + ',' + Math.round(p.y);
      return [l.from,l.to,l.heads ?? 'end',xy(pts[0]),xy(pts.at(-1))].join(' ');
    })()`);
    await p.drag([350,250], [749,249]);
    expect(await pins(), 'sloping edges').toBe('a b end 350,250 750,250');
    await p.drag([350,250], [357,257], { steps: 3 });
    expect(await pins(), 'ten pixel move on the same edge').toBe('a b end 357,257 750,250');
    await p.ev("planx.board.updateLink(planx.board.linkList()[0].id, { heads: 'start', startTip: 'ring', endTip: 'bar' })");
    await p.drag([750,250], [750,350]);
    expect(await pins(), 'opposite end stays pinned').toBe('a b start 357,257 750,350');
    await p.drag([750,350], [800,300]);
    expect(await p.ev("typeof planx.board.linkList()[0].toContour"), 'drop inside saves a pin').toBe('object');
    const end = (await pins()).split(' ').at(-1);
    await p.ev("planx.editor.setSelection([])");
    await p.drag([300,300], [300,500]);
    expect((await pins()).split(' ').at(-1), 'moving the source keeps the target pin').toBe(end);
    expect(await p.ev("planx.board.get('a').y"), 'the source moved').toBe(400);
    expect(await p.ev("planx.board.linkList().map(l => l.startTip + ':' + l.endTip).join()"), 'custom tips stay put').toBe('ring:bar');
  },

  async 'a new line and a saved automatic line keep their shape anchors through a drag and undo'(p) {
    await p.waitForPanels();
    await p.ev(`(() => {
      const e = planx.editor;
      e.cam = {x:0, y:0, z:1}; e.camChanged();
      e.board.add(e.newItem('ellipse', 200,200, {id:'a', w:200, h:200}));
      e.board.add(e.newItem('polygon', 700,200, {id:'b', w:200, h:200, shape:'rhombus', rad:0}));
      e.linkStyle = 'straight'; e.setTool('link');
    })()`);
    await p.drag([300,300],[800,300]);
    const ends = () => p.ev(`(async () => {
      const {linkShape} = await import('/src/canvas/geometry.ts');
      const b = planx.board;
      return b.linkList().map(l => linkShape(l, id=>b.get(id)).pts.flatMap(pt=>[Math.round(pt.x),Math.round(pt.y)]).join()).join('|');
    })()`);
    expect(await ends(),'contact at release').toBe('400,300,700,300');
    await p.ev(`planx.editor.setSelection([]); planx.board.addLink({...planx.board.linkList()[0],id:'old',fromContour:'auto',toContour:'auto'})`);
    await p.mouse('mousePressed',800,300);
    await p.mouse('mouseMoved',800,420);
    expect(await ends(),'while dragging').toBe('400,300,700,420|400,300,700,420');
    await p.mouse('mouseReleased',800,420);
    expect(await ends(),'after release').toBe('400,300,700,420|400,300,700,420');
    await p.key('z','KeyZ',90,4);
    expect(await ends(),'one undo').toBe('400,300,700,300|400,300,700,300');
    expect(await p.ev("planx.board.getLink('old').fromContour"),'restore original data on undo').toBe('auto');
    await p.ev("planx.editor.setSelection(['a'])");
    await p.key('ArrowDown','ArrowDown',40,8);
    expect(await ends(),'keyboard move keeps the other end in place').toBe('400,310,700,300|400,310,700,300');
  },

  async 'Option switches a single endpoint to the bounding box even without pointer movement'(p) {
    await p.waitForPanels();
    await p.ev(`(() => {
      const e = planx.editor;
      e.cam = { x: 0, y: 0, z: 1 }; e.camChanged();
      for (const [id,x] of [['a',200], ['b',700]]) {
        e.board.add(e.newItem('polygon', x, 200, { id, shape: 'rhombus', w: 200, h: 200, rad: 0 }));
      }
      e.linkStyle = 'straight'; e.setTool('link');
    })()`);
    const option = down => p.cdp('Input.dispatchKeyEvent', {
      type: down ? 'keyDown' : 'keyUp', key: 'Alt', code: 'AltLeft', windowsVirtualKeyCode: 18, modifiers: down ? 1 : 0,
    });
    await p.mouse('mouseMoved',350,250);
    await p.mouse('mousePressed',350,250);
    await p.mouse('mouseMoved',700,240);
    expect(await target(p), 'empty corner').toBe(null);
    await option(true);
    expect(await target(p), 'box available without moving').toBe('b');
    await option(false);
    expect(await target(p), 'back to outline').toBe(null);
    await option(true);
    await p.mouse('mouseReleased',700,240,1);
    await option(false);
    const state = () => p.ev(`(async () => {
      const { linkShape } = await import('/src/canvas/geometry.ts');
      const b = planx.board, l = b.linkList()[0];
      if (!l) return 'missing';
      const pts = linkShape(l, k => b.get(k)).pts;
      return [l.from,l.to,l.fromContour?.box ?? '-',l.toContour?.box ?? '-',...pts.flatMap(q => [Math.round(q.x),Math.round(q.y)])].join(' ');
    })()`);
    expect(await state(), 'outline to box').toBe('a b - left 350 250 700 240');
    await p.drag([350,250], [400,230], {modifiers:1});
    expect(await state(), 'box at each end').toBe('a b right left 400 230 700 240');
    await p.drag([700,240], [750,250]);
    expect(await state(), 'right end back on its outline').toBe('a b right - 400 230 750 250');
  },

  async 'Command dragging an object keeps its loose connectors attached'(p) {
    await p.waitForPanels();
    await p.ev(`(async () => {
      (await import('/src/labs/labs.ts')).setLab('lineEnd', true);
      const e = planx.editor, b = e.board;
      e.cam = { x: 0, y: 0, z: 1 }; e.camChanged();
      b.add(e.newItem('sticky', 480, 260, { id: 's', w: 140, h: 140 }));
      b.addLink({ id: 'left', from: e.addLineEnd({x:200,y:330}), to: 's', style: 'straight' });
      b.addLink({ id: 'right', from: 's', to: e.addLineEnd({x:900,y:330}), style: 'straight' });
    })()`);
    const state = () => p.ev(`(() => {
      const b = planx.board;
      const end = id => { const it = b.get(id); return it?.pt ? it.x + ',' + it.y : id; };
      return b.linkList().map(l => l.id + ':' + end(l.from) + '>' + end(l.to)).sort().join(' ');
    })()`);
    const lines = 'left:200,330>s right:s>900,330';
    await p.mouse('mousePressed', 550, 330, 4);
    await p.mouse('mouseMoved', 550, 470, 4);
    expect(await state(), 'both lines during the drag').toBe(lines);
    await p.mouse('mouseReleased', 550, 470, 4);
    expect(await p.ev("planx.board.get('s').y"), 'object moved').toBe(400);
    expect(await state(), 'both lines after release').toBe(lines);
    await p.ev(`(() => {
      const e = planx.editor, b = e.board;
      b.add(e.newItem('sticky', 860, 260, {id:'t', w:120, h:120}));
      b.relink('right', { from:'s', to:'t' });
    })()`);
    await p.drag([550,470], [550,330], { modifiers: 4 });
    expect(await state(), 'one loose and one attached line stay separate').toBe('left:200,330>s right:s>t');
  },

  async 'Command keeps a free end under the pointer even over an object'(p) {
    await p.waitForPanels();
    await p.ev(`(async () => {
      (await import('/src/labs/labs.ts')).setLab('lineEnd', true);
      const e = planx.editor;
      e.cam = { x: 0, y: 0, z: 1 }; e.camChanged();
      for (const [id,x] of [['s',200],['t',700]]) {
        e.board.add(e.newItem('sticky', x, 300, { id, w:160, h:160 }));
      }
      e.setTool('link');
    })()`);
    const cmd = down => p.cdp('Input.dispatchKeyEvent', {
      type: down ? 'keyDown' : 'keyUp', key: 'Meta', code: 'MetaLeft', windowsVirtualKeyCode: 91, modifiers: down ? 4 : 0,
    });
    const end = () => p.ev(`(() => {
      const b = planx.board, t = b.get(b.linkList()[0]?.to);
      return t?.pt ? [t.x, t.y].join() : t?.id;
    })()`);
    await p.mouse('mousePressed', 280, 380);
    await p.mouse('mouseMoved', 724, 355);
    expect(await target(p), 'normally snapped').toBe('t');
    await cmd(true);
    expect(await target(p), 'pressing Command clears the preview without moving').toBe(null);
    await cmd(false);
    expect(await target(p), 'releasing Command restores the preview').toBe('t');
    await p.mouse('mouseReleased', 724, 355, 4);
    expect(await end(), 'Command at drop makes a loose point').toBe('724,355');
    await sleep(250);
    await p.mouse('mousePressed', 724, 355);
    await p.mouse('mouseMoved', 800, 410, 4);
    expect(await target(p), 'no snapping while moving the existing endpoint').toBe(null);
    await p.mouse('mouseReleased', 800, 410, 4);
    expect(await end(), 'existing point goes to pointer').toBe('800,410');
    await p.drag([800,410], [735,355]);
    expect(await end(), 'ordinary drag attaches again').toBe('t');
  },

  async 'drag repeatedly from one handle, including to the same object, and move just one line'(p) {
    await p.waitForPanels();
    await p.ev(`(() => {
      const e = planx.editor;
      e.cam = { x: 0, y: 0, z: 1 }; e.camChanged();
      for (const [id, x, y] of [['s',300,300], ['a',800,300], ['b',800,550]]) {
        e.board.add(e.newItem('sticky', x, y, { id, w:160, h:160 }));
      }
      e.setSelection(['s']);
    })()`);
    await sleep(300);
    const handle = [468,380];
    const links = () => p.ev("planx.board.linkList().map(l => l.from + ':' + l.fromSide + '>' + l.to).sort().join()");
    await p.drag(handle, [800,380]);
    const first = await p.ev('planx.board.linkList()[0].id');
    expect(await p.ev('[...planx.editor.selection].join()'), 'ready for the next line').toBe('s');
    await p.drag(handle, [800,630]);
    expect(await links(), 'two targets').toBe('s:right>a,s:right>b');
    await p.ev("import('/src/labs/labs.ts').then(m => m.setLab('edgeControls', false))");
    await p.drag(handle, [800,325]);
    expect(await links(), 'two independent lines to a').toBe('s:right>a,s:right>a,s:right>b');
    expect(await p.ev(`planx.board.getLink('${first}').toAt ?? 0.5`), 'original anchor unchanged').toBe(.5);
    await p.drag([730,380], [800,590]);
    expect(await links(), 'only the original moved').toBe('s:right>a,s:right>b,s:right>b');
    expect(await p.ev(`planx.board.getLink('${first}').to`), 'original retargeted').toBe('b');
    await p.ev("import('/src/labs/labs.ts').then(m => m.setLab('multiLink', false))");
    await p.ev("planx.editor.setSelection(['s'])");
    await p.mouse('mouseMoved', ...handle);
    await p.mouse('mousePressed', ...handle);
    expect(await p.ev('planx.editor.gesture?.type'), 'old endpoint behavior when disabled').toBe('relink');
    await p.mouse('mouseReleased', ...handle);
  },

  async 'a sticker tab starts a connector over a locked background without unlocking it'(p) {
    await p.waitForPanels();
    await p.ev(`(async () => {
      const e = planx.editor, b = planx.board;
      const { setLab } = await import('/src/labs/labs.ts');
      setLab('lock', true);
      setLab('sideTabs', true);
      e.cam = { x: 0, y: 0, z: 1 }; e.camChanged();
      b.add(e.newItem('rect', 200, 180, { id: 'bg', w: 750, h: 400, z: 1, color: 'blue', lock: true }));
      b.add(e.newItem('sticky', 300, 300, { id: 's', w: 160, h: 160, z: 2 }));
      b.add(e.newItem('sticky', 680, 300, { id: 'other', w: 160, h: 160, z: 3 }));
      e.setSelection(['s']);
    })()`);
    await sleep(330);
    await p.mouse('mouseMoved', 468, 380);
    await sleep(200);
    expect(await p.ev('planx.editor.hotTab'), 'expanded right ball').toBe('right');
    await p.mouse('mousePressed', 468, 380);
    expect(await p.ev('planx.editor.gesture?.type'), 'tab takes the press').toBe('tab');
    await p.mouse('mouseMoved', 500, 380);
    expect(await p.ev('planx.editor.gesture?.from'), 'line starts at the sticker').toBe('s');
    expect(await target(p), 'no jump to the background at the source').toBe(null);
    await p.mouse('mouseMoved', 650, 380);
    expect(await target(p), 'approaching the second sticker').toBe('other');
    await p.mouse('mouseReleased', 650, 380);
    expect(await p.ev("planx.board.linkList().map(l => l.from + '>' + l.to).join()"), 'attached').toBe('s>other');
    await p.drag([245,225],[315,245]);
    expect(await p.ev("(()=>{const r=planx.board.get('bg');return [r.lock,r.x,r.y].join()})()"), 'background remains locked').toBe('true,200,180');
  },

  async 'a rectangle and the picture above it split the gap on both new and existing lines'(p) {
    await p.waitForPanels();
    await p.ev(`(() => {
      const e = planx.editor, b = planx.board;
      e.cam = { x: 0, y: 0, z: 1 }; e.camChanged();
      const c = document.createElement('canvas');
      c.getContext('2d').fillRect(0, 0, c.width, c.height);
      b.add(e.newItem('sticky', 130, 300, { id: 'src', w: 120, h: 120 }));
      b.add(e.newItem('image', 510, 300, { id: 'under', w: 120, h: 120, z: 2, src: c.toDataURL() }));
      b.add(e.newItem('rect', 500, 170, { id: 'bg', w: 500, h: 380, z: 3, color: 'green' }));
      b.add(e.newItem('image', 620, 300, { id: 'img', w: 200, h: 120, z: 4, src: c.toDataURL() }));
      e.setTool('link');
    })()`);
    await p.mouse('mousePressed', 190, 360);
    for (const [x, id] of [[520,'bg'],[559,'bg'],[560,'bg'],[561,'img'],[640,'img'],[561,'img']]) {
      await p.mouse('mouseMoved', x, 360);
      expect(await target(p), 'nearest edge at '+x).toBe(id);
    }
    await p.mouse('mouseReleased', 561, 360);
    expect(await p.ev('planx.board.linkList()[0]?.to'), 'attached to picture').toBe('img');
    const tip = await p.ev(`(async () => {
      const b = planx.board, { linkShape } = await import('/src/canvas/geometry.ts');
      const end = linkShape(b.linkList()[0], id => b.get(id)).pts.at(-1);
      return [end.x,end.y];
    })()`);
    await p.drag(tip, [559,360]);
    expect(await p.ev('planx.board.linkList()[0]?.to'), 'reattached to background').toBe('bg');
  },
};
