import { expect, sleep } from '../lib.mjs';

export const checks = {
  async 'curved arrow leaves equal clearances on both sides of a slanted crossing'(p) {
    await p.cdp('Emulation.setDeviceMetricsOverride', { width: 1198, height: 800, deviceScaleFactor: 2, mobile: false });
    await sleep(160);
    await p.ev(`(() => {
      const e = planx.editor, b = planx.board;
      e.cam = { x: 0, y: 0, z: 1 }; e.camChanged();
      for (const [id, x, y] of [['a',220,450], ['b',780,350], ['c',220,310], ['d',780,490]])
        b.add(e.newItem('rect', x-20, y-20, { id, w: 40, h: 40 }));
      const style = { fromSide: 'right', toSide: 'left', lw: 8 };
      b.addLink({ ...style, id: 'old', from: 'a', to: 'b', color: '#ff0000' });
      b.addLink({ ...style, id: 'new', from: 'c', to: 'd', color: '#0000ff' });
      e.setSelection([]);
    })()`);
    await sleep(220);
    // Measure between the actual painted edges, independently of the routing code.
    const gaps = await p.ev(`(() => {
      const c = document.querySelector('.board-canvas'), k = c.width / c.clientWidth, r = 20 * k;
      const data = c.getContext('2d').getImageData(500*k-r, 400*k-r, 2*r, 2*r).data;
      const blue = [], red = [[], []];
      for (let y = -r; y < r; y++) for (let x = -r; x < r; x++) {
        const i = 4 * ((y+r)*2*r + x+r), ink = data[i] - data[i+2];
        if (ink < -127) blue.push([x,y]);
        if (ink > 127) red[x < 0 ? 0 : 1].push([x,y]);
      }
      return red.map(side => {
        let min = Infinity;
        for (const [x,y] of side) for (const [u,v] of blue) min = Math.min(min, (x-u)**2 + (y-v)**2);
        return Math.sqrt(min) / k;
      });
    })()`);
    for (const gap of gaps) expect(gap, 'both clearances ' + gaps.join(', ')).toBeNear(3, 0.35);
    expect(gaps[0], 'same on both sides').toBeNear(gaps[1], 0.25);
  },

  async 'thick crossing has parallel cuts and 8 px end margins at 100% zoom'(p) {
    await p.ev(`(() => {
      const e = planx.editor, b = planx.board;
      e.cam = { x: 0, y: 0, z: 1 }; e.camChanged();
      for (const [id, x, y] of [['a',280,376], ['b',720,376], ['c',430,200], ['d',430,580]])
        b.add(e.newItem('rect', x-20, y-20, { id, w: 40, h: 40, color: 'gray', sc: 'none' }));
      b.addLink({ id: 'h', from: 'a', to: 'b', style: 'straight', color: '#ff0000', lw: 8, heads: 'none' });
      b.addLink({ id: 'v', from: 'c', to: 'd', style: 'straight', color: '#0000ff', lw: 8, heads: 'none' });
      e.setSelection([]);
    })()`);
    const pixels = async () => {
      await sleep(180);
      return p.ev(`(() => {
        const c = document.querySelector('.board-canvas'), ctx = c.getContext('2d');
        const sample = (xs, y) => xs.map(x => {
          const [r,,b] = ctx.getImageData(x,y,1,1).data;
          return r-b > 140 ? 'R' : b-r > 140 ? 'B' : '.';
        }).join('');
        return { cuts: Array.from({ length: 8 }, (_, i) => sample([422,423,425,426,433,434,436,437], 372 + i)),
          diagonal: Array.from({ length: 8 }, (_, i) => sample([-11,-9,-7,-4,4,7,9,11].map(dx => 426 + i + dx), 372 + i)),
          ends: sample([307,308,691,692], 376), smallMargin: sample([301,302,697,698], 376) };
      })()`);
    };
    const initial = await pixels();
    for (const row of initial.cuts) expect(row, 'flat cut across all 8 rows').toBe('R..BB..R');
    expect(initial.ends, 'round caps').toBe('.RR.');
    await p.ev("planx.board.updateLink('h', { heads:'both' })");
    expect((await pixels()).ends, 'both arrowheads').toBe('.RR.');
    await p.ev("planx.board.updateLink('h', { noGaps:true })");
    const full = await pixels();
    expect(full.smallMargin, '2 px at each object with crossings off').toBe('.RR.');
    expect(full.cuts[1], 'no gap when off').toBe('RRRBBRRR');
    // Move the blue line onto x = y + 54. Each row of red should end one pixel further right.
    await p.ev("planx.board.updateLink('h', { noGaps:undefined }); planx.board.update('c', { x:234 }); planx.board.update('d', { x:614 })");
    for (const row of (await pixels()).diagonal) expect(row, 'parallel cuts at 45 degrees').toBe('R..BB..R');
  },

  async 'older connector breaks at a crossing until either line opts out'(p) {
    await p.ev(`import('/src/ui/panels/panelState.ts').then(({ panelRuntime }) => {
      const old = panelRuntime.capture();
      old.settings.lineGaps = false;
      panelRuntime.apply(old);
    })`);
    expect(await p.ev("import('/src/ui/panels/panelState.ts').then(m => 'lineGaps' in m.panelRuntime.capture().settings)"), 'no global switch').toBe(false);
    await p.ev(`(() => {
      const e = planx.editor, b = planx.board;
      e.cam = { x: 0, y: 0, z: 1 }; e.camChanged();
      for (const [id, x, y] of [['a',210,376], ['b',810,376], ['c',414,178], ['d',414,646]])
        b.add(e.newItem('rect', x-10, y-10, { id, w: 20, h: 20 }));
      b.addLink({ id: 'old', from: 'a', to: 'b', style: 'straight', color: '#ff0000', lw: 2, heads: 'none' });
      b.addLink({ id: 'new', from: 'c', to: 'd', style: 'straight', color: '#0000ff', lw: 2, heads: 'none' });
      e.setSelection([]);
    })()`);
    const sample = async () => {
      await sleep(150);
      return p.ev(`(() => {
        const c = document.querySelector('.board-canvas'), r = c.getBoundingClientRect();
        return [-6, -3, 0, 2, 5].map(dx => {
          const [red,,blue] = c.getContext('2d').getImageData((414+dx)*c.width/r.width, 376*c.height/r.height, 1, 1).data;
          return red-blue > 150 ? 'R' : blue-red > 150 ? 'B' : '.';
        }).join('');
      })()`);
    };
    expect(await sample(), 'clear on both sides of blue').toBe('R.B.R');
    await p.ev('planx.editor.cam = { x: -414, y: -376, z: 2 }; planx.editor.camChanged()');
    expect(await sample(), 'same screen gap at 200%').toBe('R.B.R');
    await p.ev('planx.editor.cam = { x: 207, y: 188, z: 0.5 }; planx.editor.camChanged()');
    expect(await sample(), 'half-sized clearance at 50%').toBe('R.B.R');
    const edge = await p.ev(`(() => {
      const [r,,b] = document.querySelector('.board-canvas').getContext('2d').getImageData(411,376,1,1).data;
      return r - b;
    })()`);
    expect(edge, '1.5 px of air beside the 2 px stroke').toBeNear(128, 30);
    await p.ev('planx.editor.cam = { x: 372.6, y: 338.4, z: 0.1 }; planx.editor.camChanged()');
    expect(await sample(), 'almost invisible clearance at 10%').toBe('RRBRR');
    await p.ev("planx.editor.cam = { x: 0, y: 0, z: 1 }; planx.editor.camChanged(); planx.editor.setSelection(['new'])");
    await sleep(270);
    await p.click(await p.at('.bar.panel button[aria-label="Цвет и стрелки линий"]'));
    const toggle = () => p.ev(`(() => {
      const el = [...document.querySelectorAll('.params-list .menu-row')].find(b => b.textContent === 'Разрывы на пересечениях');
      const r = el.getBoundingClientRect();
      return [r.x + r.width / 2, r.y + r.height / 2];
    })()`);
    await p.click(await toggle());
    expect(await p.ev("planx.board.getLink('new').noGaps"), 'switch saved').toBe(true);
    expect(await sample(), 'continuous red').toBe('RRBRR');
    await p.click(await toggle());
    expect(await sample(), 'gap restored').toBe('R.B.R');
    await p.ev("planx.board.updateLink('old', { noGaps: true })");
    expect(await sample(), 'old line opts out too').toBe('RRBRR');
  },
};
