import { expect, sleep } from '../lib.mjs';

export const checks = {
  async 'line scaling affects only the chosen connector and its arrowhead at quarter zoom'(p) {
    await p.waitForPanels();
    await p.ev(`(() => {
      const e = planx.editor, b = planx.board;
      e.cam = { x:0, y:0, z:1 }; e.camChanged();
      for (const y of [220,580]) {
        for (const x of [180,840]) b.add(e.newItem('rect', x,y, {id:x+'-'+y,w:40,h:40}));
        b.addLink({id:String(y),from:'180-'+y,to:'840-'+y,style:'straight',lw:8,color:'#ff0000',endTip:'triangle',tipScale:150});
      }
      e.setSelection(['580']);
    })()`);
    await sleep(320);
    await p.click(await p.at('.bar.panel button[aria-label="Цвет и стрелки линий"]'));
    const toggle = '.palette-pop button[role=switch]';
    const size = () => p.ev(`(() => {
      const e = planx.editor, c = e.canvas, k = c.width / c.clientWidth;
      const old = e.cam;
      e.cam = {x:0,y:0,z:.25}; e.render();
      const red = (x,y) => {
        const [r,g,b] = c.getContext('2d').getImageData(Math.round(k*x),Math.round(k*y),1,1).data;
        return r>g+100 && r>b+100;
      };
      let head=0, line=0, other=0;
      for (let y=114; y<186; y++) {
        if (red(90,y)) line++;
        if (red(90,y-90)) other++;
        for (let x=150; x<210; x++) if (red(x,y)) {head++; break;}
      }
      e.cam = old; e.render();
      return [line,head,other];
    })()`);
    const [width,head,other] = await size();
    await p.click(await p.at(toggle));
    expect(await p.ev("planx.board.getLink('580').scaleWithZoom"), 'on for the selected line').toBe(true);
    const [scaled,tip,unchanged] = await size();
    expect([other,unchanged].join(), 'neighbour stays fixed').toBe('8,8');
    expect([width,scaled].join(), 'stroke in screen pixels').toBe('8,2');
    expect(tip <= head/3 && tip > scaled, 'arrowhead scales too').toBe(true);
    await p.click(await p.at(toggle));
    expect((await size()).join(), 'back to fixed width').toBe([width,head,other].join());
  },

  async 'transverse bars follow the attached sides of a diagonal connector'(p) {
    const samples = await p.ev(`(async () => {
      const e = planx.editor, b = planx.board;
      e.cam = {x:0,y:0,z:1}; e.camChanged();
      b.add(e.newItem('rect', 200, 180, {id:'a',w:100,h:100}));
      b.add(e.newItem('rect', 550, 530, {id:'b',w:100,h:100}));
      b.addLink({id:'ab',from:'a',to:'b',fromSide:'right',toSide:'top',style:'straight',
        color:'#ff0000',lw:4,heads:'both',startTip:'bar',endTip:'bar',tipScale:200});
      e.setSelection([]);
      const c = e.canvas, k = c.width / c.clientWidth;
      const red = (x,y) => {
        const [r,g,b] = c.getContext('2d').getImageData(Math.floor(k*x),Math.floor(k*y),1,1).data;
        return r > g + 90 && r > b + 90;
      };
      e.render();
      // The two ends are inset by 8px plus half the line width along the diagonal.
      const d = 10 / Math.sqrt(2);
      const points = [red(300+d,230+d-10), red(300+d,230+d+10),
        red(600-d-10,530-d), red(600-d+10,530-d)];
      b.update('a', {rot:45});
      b.update('b', {x:650,y:215});
      e.render();
      const x = 250 + 50 / Math.sqrt(2) + 10, y = 230 + 50 / Math.sqrt(2);
      points.push(red(x-7,y+7), red(x+7,y-7));
      return points;
    })()`);
    expect(samples.slice(0,2).every(Boolean), 'vertical on the right edge').toBe(true);
    expect(samples.slice(2,4).every(Boolean), 'horizontal on the top edge').toBe(true);
    expect(samples.slice(4).every(Boolean), 'turns with the container').toBe(true);
  },
  async 'ring and transverse bar keep the line width at every marker scale'(p) {
    const samples = await p.ev(`(async () => {
      const { paintTip } = await import('/src/labs/lineTips.ts');
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 512;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.scale(8, 8);
      const samples = [];
      for (const kind of ['ring', 'bar']) for (const w of [0.5, 2, 8]) for (const scale of [0.5, 1, 2]) {
        ctx.clearRect(0, 0, 64, 64);
        ctx.lineWidth = w;
        paintTip(ctx, kind, scale, { x: 48 - w / 2, y: 32 }, 0, 1, () => {});
        // Measure the two sides of the ring through its centre, or the bar across its middle.
        const pixels = ctx.getImageData(0, 256, 512, 1).data;
        let ink = 0;
        for (let i = 3; i < pixels.length; i += 4) ink += pixels[i] / 255;
        samples.push({ kind, w, scale, width: ink / 8 / (kind === 'ring' ? 2 : 1) });
      }
      return samples;
    })()`);
    for (const { kind, w, scale, width } of samples)
      expect(width, `${kind} at ${scale * 100}%`).toBeNear(w, 0.15);
  },
  async 'preview the actual line color after quick style edits until reselected'(p) {
    await p.ev(`(() => {
      const e = planx.editor, b = planx.board;
      e.cam = {x:0,y:0,z:1}; e.camChanged();
      for (const [id, x, y] of [['a',200,230],['b',860,230],['c',200,370],['d',860,370]])
        b.add(e.newItem('rect', x, y, {id,w:40,h:40}));
      for (const [from,to] of [['a','b'],['c','d']])
        b.addLink({id:from+to,from,to,color:'#ff0000',lw:4,style:'straight'});
      e.setSelection(['ab']);
    })()`);
    const red = y => p.ev(`(() => {
      const c = document.querySelector('.board-canvas'), k = c.width / c.clientWidth;
      const [r,,b] = c.getContext('2d').getImageData(420*k,${y}*k,1,1).data;
      return r > b;
    })()`);
    await sleep(350);
    expect(await red(250), 'picked line highlighted').toBe(false);
    await p.click(await p.at('.bar.panel button[aria-label="Плавная линия"]'));
    expect(await red(250), 'actual color after a direct click').toBe(true);
    await p.ev("planx.editor.setSelection(['ab','cd','a'])");
    await sleep(350);
    expect(await red(250), 'another selection starts highlighted').toBe(false);
    await p.click(await p.at('.bar.panel button[aria-label="Вид линий"]'));
    await p.click(await p.at('.palette-pop button[aria-label="Прямая линия"]'));
    expect(await red(250) && await red(390), 'preview both captured lines').toBe(true);
  },
  async 'edit just the captured lines from a mixed marquee selection'(p) {
    await p.ev(`(() => {
      const e = planx.editor, b = planx.board;
      e.cam = { x: 0, y: 0, z: 1 }; e.camChanged();
      for (const [row, y] of [['a', 230], ['b', 350], ['c', 510]]) {
        for (const x of [220, 830]) b.add(e.newItem('rect', x, y, { id: row+x, w: 50, h: 50 }));
        b.addLink({ id: row, from: row+'220', to: row+'830', style: 'straight' });
      }
    })()`);
    await p.drag([175, 185], [720, 445]);
    await sleep(300);
    const selected = () => p.ev("Array.from(planx.editor.selection).sort().join()");
    expect(await selected(), 'mixed selection').toBe('a,a220,b,b220');
    await p.click(await p.at('.bar.panel button[aria-label="Вид линий"]'));
    await p.click(await p.at('.palette-pop button[aria-label="Параметры линий"]'));
    await p.click(await p.at('.line-tips button[aria-label="Шарик"]'));
    await p.click(await p.at('.palette-pop .menu-row[role=menuitemcheckbox]'));
    expect(await p.ev("['a','b','c'].map(id=>{const l=planx.board.getLink(id);return [l.endTip, l.dash].join(':')}).join()"),
      'only the selected connectors change').toBe('dot:true,dot:true,:');
    const row = '.palette-pop .dash-row';
    expect(await p.ev("Array.from(document.querySelectorAll('.dash-row input'),i=>i.value).join()"), 'dash and gap defaults').toBe('8,6');
    expect(await p.rect(row + ' .number-steps'), 'no chevrons').toBe(null);
    for (const [label, text] of [['Длина штриха','19'], ['Длина промежутка','12']]) {
      await p.click(await p.at(row + ' input[aria-label="' + label + '"]'));
      await p.cdp('Input.insertText', { text });
    }
    await p.click(await p.at(row + ' button'));
    expect(await p.rect(row + ' input'), 'solid hides fields').toBe(null);
    await p.click(await p.at(row + ' button'));
    expect(await p.ev("['a','b','c'].map(id=>{const l=planx.board.getLink(id);return [l.dashLength,l.dashGap].join(':')}).join()"),
      'dash settings survive a toggle on just the selected lines').toBe('19:12,19:12,:');
    expect(await selected(), 'preserves selection').toBe('a,a220,b,b220');
  },
  async 'choose line endings separately and scale both without changing thickness'(p) {
    await p.ev(`(() => {
      const e = planx.editor, b = planx.board;
      e.cam = { x: 0, y: 0, z: 1 }; e.camChanged();
      for (const [id, x] of [['a', 180], ['b', 840]]) b.add(e.newItem('rect', x, 220, { id, w: 40, h: 40 }));
      b.addLink({ id: 'ab', from: 'a', to: 'b', style: 'straight', heads: 'start', lw: 2, color: '#ff0000' });
      e.setSelection(['ab']);
    })()`);
    await sleep(280);
    await p.click(await p.at('.bar.panel button[aria-label="Цвет и стрелки линий"]'));
    const button = label => p.at('.line-tips button[aria-label="' + label + '"]');
    const side = () => p.ev("document.querySelector('.tip-sides [aria-pressed=true]').textContent");
    const field = name => p.ev("planx.board.getLink('ab')." + name);
    const ink = (x, y) => p.ev(`(() => {
      const c = document.querySelector('.board-canvas'), k = c.width / c.clientWidth;
      const [r,,b] = c.getContext('2d').getImageData(${x}*k,${y}*k,1,1).data;
      return r - b > 130;
    })()`);
    for (const [label, kind] of [['Шарик','dot'], ['Поперечная черта','bar'], ['Треугольная стрелка','triangle'], ['Полый шарик','ring']]) {
      await p.click(await button(label));
      expect(await field('endTip'), label).toBe(kind);
      expect(await field('heads'), 'start arrow preserved').toBe('both');
      if (kind === 'dot') expect(await ink(827,240), 'filled centre').toBe(true);
      if (kind === 'triangle') {
        expect(await ink(823,242), 'shorter triangle base').toBe(false);
        expect(await ink(824,242), 'filled triangle').toBe(true);
        // The rounded tip straddles two antialiased rows at y=240.
        expect(await ink(831,239) || await ink(831,240), 'rounded tip reaches the last pixel').toBe(true);
        expect(await ink(832,239) || await ink(832,240), 'tip stays outside the object margin').toBe(false);
      }
    }
    expect(await ink(827,240), 'open centre').toBe(false);
    expect(await ink(831,240), 'outer rim').toBe(true);
    expect(await side(), 'edit the end first').toBe('Конец');
    const left = await p.rect('.tip-sides button:first-child'), right = await p.rect('.tip-sides button:last-child');
    const preview = await p.rect('.tip-preview');
    expect(left.r < preview.l && preview.r < right.l, 'sample between labels').toBe(true);
    expect(right.r, 'end aligns with the last marker').toBeNear((await p.rect('.line-tips .params-text > button:last-of-type')).r);
    expect(await p.ev("getComputedStyle(document.querySelector('.tip-preview')).pointerEvents"), 'sample is decorative').toBe('none');
    await p.click(await p.at('.tip-sides button:first-of-type'));
    expect(await side(), 'edit the start directly').toBe('Начало');
    expect(await field('endTip'), 'switching sides keeps existing marker').toBe('ring');
    await p.click(await button('Шарик'));
    expect(await field('startTip'), 'new start marker').toBe('dot');
    expect(await p.ev("Array.from(document.querySelectorAll('.tip-preview circle'), c => c.getAttribute('fill')).join()"), 'filled start and hollow end').toBe('currentColor,none');
    expect(await ink(231,240), 'filled start').toBe(true);
    expect(await ink(243,242), 'outside the normal start').toBe(false);
    expect(await ink(827,240), 'end still hollow').toBe(false);
    await p.click(await button('Настройки наконечника'));
    expect(await p.ev("document.querySelectorAll('.tip-pop [role=switch]').length"), 'scale only').toBe(0);
    expect(await side(), 'gear keeps the selected side').toBe('Начало');
    const parent = await p.at('.palette-pop'), grip = await p.at('.tip-pop .params-grip');
    await p.drag(grip, [grip[0] - 32, grip[1] - 48]);
    expect((await p.at('.palette-pop')).join(), 'line settings stay in place').toBe(parent.join());
    expect((await p.at('.tip-pop .params-grip'))[1], 'move scale popup').toBeNear(grip[1] - 48);
    const input = '.tip-pop input[type="number"]';
    await p.ev(`document.querySelector('${input}').select()`);
    for (const text of '200') await p.cdp('Input.insertText', { text });
    await sleep(200);
    expect(await field('tipScale'), 'scale').toBe(200);
    expect(await field('lw'), 'same stroke').toBe(2);
    expect(await ink(243,242), 'scaled start').toBe(true);
    expect(await ink(227,240), '8 px before the start').toBe(false);
    expect(await ink(822,240), 'scaled hollow centre').toBe(false);
    expect(await ink(831,240), 'same outer edge').toBe(true);
    expect(await ink(832,240), '8 px of space').toBe(false);
    await p.key('Escape','Escape',27);
    await sleep(210);
    expect(await p.rect('.tip-pop:not(.gone)'), 'close only scale popup').toBe(null);
    await p.click(await p.at('.tip-sides button:last-of-type'));
    await p.click(await button('Открытая стрелка'));
    expect(await field('endTip'), 'back to arrow').toBeFalsy();
    expect(await field('startTip'), 'start unaffected').toBe('dot');
    await p.click(await button('Открытая стрелка'));
    expect(await field('heads'), 'second click removes only end arrow').toBe('start');
    await p.click(await p.at('.tip-sides button:first-of-type'));
    await p.click(await button('Шарик'));
    expect(await field('heads'), 'plain line').toBe('none');
    expect(await p.ev("document.querySelectorAll('.tip-preview g').length"), 'plain sample').toBe(0);
    expect(await p.ev("!!document.querySelector('.line-tips .params-btn[aria-pressed=true]')"), 'no marker selected').toBe(false);
    await p.click(await button('Шарик'));
    expect(await field('heads'), 'restore start only').toBe('start');
    expect(await field('tipScale'), 'keeps the chosen scale').toBe(200);
    await p.click(await p.at('.tip-sides button:last-of-type'));
    await p.click(await button('Полый шарик'));
    expect(await field('heads'), 'both ends before reset').toBe('both');
    await p.click(await p.at('.tip-reset'));
    expect(await field('heads'), 'clear both ends at once').toBe('none');
    expect(await field('startTip'), 'no start marker').toBeFalsy();
    expect(await field('endTip'), 'no end marker').toBeFalsy();
    expect(await field('tipScale'), 'reset preserves scale').toBe(200);
    expect(await field('style'), 'reset preserves routing').toBe('straight');
  },
};
