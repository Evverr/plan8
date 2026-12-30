import { expect, sleep, until } from '../lib.mjs';

export const checks = {
  async 'individual bend controls, Command style and undo keep the connector route'(p) {
    await p.waitForPanels();
    await p.ev(`(() => {
      const e = planx.editor, b = e.board;
      e.cam = {x:0,y:0,z:1}; e.camChanged();
      b.add(e.newItem('rect',200,180,{id:'a',w:100,h:80}));
      b.add(e.newItem('rect',800,460,{id:'b',w:100,h:80}));
      b.addLink({id:'link',from:'a',to:'b',fromSide:'right',toSide:'left',style:'elbow'});
      e.setSelection(['link']);
    })()`);
    await sleep(270);
    const current = () => p.ev("planx.board.getLink('link')");
    await p.drag([540,230],[480,290]);
    let l = await current();
    expect(l.elbowCorners?.join(),'first corner only').toBe('70');
    expect(!!l.via || l.from!=='a' || l.to!=='b','does not change routing').toBe(false);
    await p.drag([560,490],[550,500]);
    expect((await current()).elbowCorners?.join(),'sharp second corner').toBe('70,0');
    await p.drag([480,290],[370,400],{modifiers:4});
    l = await current();
    expect(l.elbowRadius,'maximum common rounding').toBe('max');
    expect(l.elbowCorners,'no individual overrides').toBe(undefined);
    await p.ev('planx.board.undo()');
    expect((await current()).elbowCorners?.join(),'a single undo restores both individual corners').toBe('70,0');
    await p.mouse('mouseMoved',480,290);
    await p.mouse('mousePressed',480,290);
    await p.mouse('mouseMoved',500,270);
    expect((await current()).elbowCorners?.join(),'initially local').toBe('50,0');
    const command = down => p.cdp('Input.dispatchKeyEvent', {
      type:down ? 'keyDown' : 'keyUp', key:'Meta', code:'MetaLeft', modifiers:down ? 4 : 0
    });
    await command(true);
    expect((await current()).elbowRadius,'Command applies the current radius without another move').toBe(50);
    expect((await current()).elbowCorners,'no local overrides while held').toBe(undefined);
    await p.mouse('mouseMoved',490,280,4);
    await command(false);
    expect((await current()).elbowCorners?.join(),'release restores the other bend').toBe('60,0');
    expect((await current()).elbowRadius,'release restores the original style').toBe(undefined);
    await command(true);
    await p.mouse('mouseReleased',490,280,4);
    await command(false);
    expect((await current()).elbowRadius,'drop with Command keeps common radius').toBe(60);
    await p.ev('planx.board.undo()');
    expect((await current()).elbowCorners?.join(),'modifier changes share one undo').toBe('70,0');
    const grabbing = () => p.ev("planx.editor.canvas.style.cursor === 'grab'");
    await p.mouse('mouseMoved',480,290);
    await until(grabbing, 'enabled corner control');
    await p.ev("import('/src/labs/labs.ts').then(m=>m.setLab('lineCorners', false))");
    await p.mouse('mouseMoved',480,290);
    await until(async () => !(await grabbing()), 'disabled corner control');
  },

  async 'the shape tool elbow has two independent controls and keeps its endpoints'(p) {
    await p.waitForPanels();
    await p.ev(`(() => {
      const e=planx.editor;
      e.cam={x:0,y:0,z:1}; e.camChanged();
      e.board.add(e.newItem('ink',250,200,{id:'shape',w:600,h:300,iw:600,sharp:true,
        shapeLine:true,pts:[0,0,600,300],inkStyle:'elbow'}));
      e.setSelection(['shape']);
    })()`);
    await sleep(250);
    await p.drag([560,490],[610,440]);
    const it = await p.ev("planx.board.get('shape')");
    expect(JSON.stringify(it.elbowCorners),'second corner only').toBe('[null,60]');
    expect(it.pts.join(),'same ends').toBe('0,0,600,300');
    await p.drag([540,210],[510,240],{modifiers:2});
    expect(await p.ev("planx.board.get('shape').elbowRadius"),'Ctrl changes both bends').toBe(40);
    await p.mouse('mouseMoved',510,240);
    await p.mouse('mousePressed',510,240);
    await p.mouse('mouseMoved',490,260);
    await p.mouse('mouseMoved',480,270,2);
    expect(await p.ev("planx.board.get('shape').elbowRadius"),'Ctrl during drag changes both bends').toBe(70);
    await p.mouse('mouseMoved',475,275);
    await p.mouse('mouseReleased',475,275);
    const restored = await p.ev("planx.board.get('shape')");
    expect(restored.elbowRadius,'previous common radius').toBe(40);
    expect(restored.elbowCorners?.join(),'only the dragged corner changes').toBe('75');
  },
};
