import { expect, sleep, until } from '../lib.mjs';

const toggle = '.params-pop [role="switch"]';

export async function openGroupParams(p) {
  await p.waitForPanels();
  await p.ev(`(async () => {
    const {editor:e, board:b} = planx;
    const {setLab} = await import('/src/labs/labs.ts');
    setLab('groups', true);
    setLab('multi', false);
    e.cam = {x:0, y:0, z:1};
    e.setTool('select');
    for (const [id, x] of [['a', 300], ['b', 500]]) b.add(e.newItem('rect', x, 300, {id,w:120,h:90,color:'blue'}));
    e.setSelection(['a','b']);
    e.group();
  })()`);
  await sleep(300);
  for (const type of ['mousePressed', 'mouseReleased']) {
    await p.cdp('Input.dispatchMouseEvent', {type, x:360, y:340, button:'right', buttons:type==='mousePressed'?2:0, clickCount:1});
  }
  await sleep(250);
  await p.click(await p.row('Параметры'));
  await until(() => p.rect(toggle), 'group switch');
}

export const checks = {
  async 'group parameters override the global resize setting only for this group'(p) {
    await openGroupParams(p);
    const status = () => p.ev(`(async () => {
      const box = (await import('/src/labs/multi.ts')).groupBox(planx.editor);
      const global = (await import('/src/labs/labs.ts')).labOn('multi');
      const buttons = document.querySelectorAll('${toggle}');
      return [buttons.length, buttons[0]?.ariaChecked, !!box, global].join();
    })()`);
    expect(await status(), 'one switch, handles visible').toBe('1,true,true,false');
    await p.click(await p.at(toggle));
    expect(await status(), 'hidden locally').toBe('1,false,false,false');
    await p.click(await p.at(toggle));
    expect(await status(), 'enabled again').toBe('1,true,true,false');
    await p.escape();
    await sleep(220);
    await p.drag([623, 345], [783, 345]);
    expect(await p.ev("Math.round(planx.board.get('b').w)"), 'a real side drag resizes both').toBe(180);
    expect(await p.ev("Math.round(planx.board.get('a').h)"), 'height unchanged').toBe(90);
    await p.ev('planx.editor.ungroup()');
    expect(await p.ev("import('/src/labs/multi.ts').then(m => !!m.groupBox(planx.editor))"), 'ordinary selection still off').toBe(false);
  },
};
