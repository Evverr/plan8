// How the panels look: their three sizes, square corners where stuck, the hints.
import { expect, sleep } from '../lib.mjs';

const pickSize = async (p, size) => {
  await p.menu('Интерфейс', 'Размер панелей', { Маленькие: 'Маленький', Средние: 'Средний', Большие: 'Большой' }[size]);
  await sleep(300);
};

export const checks = {
  async 'shape shadow: translucent fills stay clear on the board and in transparent PNGs'(p) {
    await p.waitForPanels();
    const results = await p.ev(`(async () => {
      const {renderPicture} = await import('/src/labs/exportPng.ts');
      const e = planx.editor, b = e.board, c = e.canvas, k = c.width / c.clientWidth;
      e.cam = { x:0, y:0, z:1 }; e.camChanged();
      const sample = (canvas, x, y) => [...canvas.getContext('2d').getImageData(x,y,1,1).data];
      const cases = [
        { type:'rect', rad:30, fo:.09 },
        { type:'ellipse', fo:.5 },
        { type:'polygon', shape:'rhombus', fo:.5 },
        { type:'polygon', shape:'cylinder', fo:.5 },
        { type:'polygon', fo:.5, vectorParts:[
          { paint:'fill', xy:[0,0,.8,0,.8,1,0,1] },
          { paint:'fill', xy:[.55,.2,1,.2,1,.8,.55,.8] },
        ] },
      ];
      return cases.map(({type,...props}, i) => {
        const id = 'translucent'+i;
        b.add(e.newItem(type, 300,240,{id,w:160,h:100,color:'#2299ff',sc:'none',...props,
          shadow:false,shadowColor:'#ff0000',shadowOpacity:.8,shadowBlur:0,shadowX:50,shadowY:0}));
        e.render();
        const inside = () => [380,400,446].flatMap(x => sample(c, x*k, 290*k));
        const clear = inside();
        b.update(id, {shadow:true});
        e.render();
        // Canvas readback can switch the compositor, rounding a colour channel by one.
        const delta = Math.max(...inside().map((value,j) => Math.abs(value-clear[j])));
        const png = renderPicture(e, {what:'all',bg:'none',scale:2});
        const pixel = (x,y=50) => sample(png, (32+x)*2, (32+y)*2);
        const centre = pixel(80), outside = pixel(170);
        const corner = type === 'ellipse' ? pixel(142,9) : type === 'rect' ? pixel(157,8) : outside;
        b.remove([id]);
        return { delta, alpha:centre[3], expected:Math.round(props.fo*255),
          red:[outside,corner].every(([r,,b,a]) => r>b && a>0) };
      });
    })()`);
    for (const [i, r] of results.entries()) {
      expect(r.delta, 'no darkening inside shape '+i).toBeNear(0, 1);
      expect(r.alpha, 'original fill alpha '+i).toBeNear(r.expected, 1);
      expect(r.red, 'exterior still casts a shadow '+i).toBe(true);
    }
  },

  async 'at eight percent tiny text and backgroundless mind nodes keep their lines'(p) {
    await p.waitForPanels();
    await p.ev(`(() => {
      const e = planx.editor;
      e.cam = { x: 400, y: 300, z: .08 }; e.camChanged();
      e.board.add(e.newItem('text', 0, 0, { w: 700, h: 100, fs: 24, text: 'A longer line of text on the board' + String.fromCharCode(10) + 'Short' }));
      e.board.add(e.newItem('mind', 0, 300, { w: 300, h: 48, fs: 16, text: 'Backgroundless topic', mnb: true, mns: true }));
    })()`);
    await sleep(300);
    const pixels = async () => p.ev(`(() => {
      const c = planx.editor.canvas, d = c.width / c.clientWidth, ctx = c.getContext('2d');
      return [[300, 3], [303, 3], [324, 4]].map(([y, h]) => Array.from(
        ctx.getImageData(400*d, y*d, 56*d, h*d).data.filter((_, i) => i % 4 === 0)));
    })()`);
    const bars = await pixels();
    await p.ev(`import('/src/labs/labs.ts').then(m => { m.setLab('textOverview', false); planx.editor.requestRender(); })`);
    await sleep(180);
    const blank = await pixels();
    const [long, short, topic] = bars.map((row,i) => row.filter((v,j) => Math.abs(v - blank[i][j]) > 10).length);
    expect(short, 'short line').toBeAtLeast(3);
    expect(long, 'longer line').toBeAtLeast(2 * short);
    expect(topic, 'mind node without fill').toBeAtLeast(6);
  },

  async 'three panel sizes, every size in whole pixels'(p) {
    for (const [size, h] of [['Средние', 46], ['Маленькие', 42], ['Большие', 52]]) {
      await pickSize(p, size);
      expect((await p.rect('.topbar')).h, `${size}: top bar`).toBe(h);
      expect((await p.rect('.bar.zoom')).h, `${size}: zoom bar`).toBe(h);
      const off = await p.ev(`(() => { const b = document.querySelector('.bar.zoom .ib'), i = b.querySelector('.pi'); const rb = b.getBoundingClientRect(), ri = i.getBoundingClientRect();
        return [rb.width % 1, rb.height % 1, (ri.left - rb.left) - (rb.right - ri.right), (ri.top - rb.top) - (rb.bottom - ri.bottom)]; })()`);
      expect(off.every((v) => v === 0), `${size}: whole-pixel buttons with centred icons`).toBeTruthy();
    }
  },

  async 'text colour under A follows editable text in both palettes even with empty shapes selected'(p) {
    await p.waitForPanels();
    await p.ev(`(() => {
      const e = planx.editor;
      e.cam = { x: 0, y: 0, z: 1 }; e.camChanged();
      for (const [id, x, text] of [['a', 380, 'Текст'], ['b', 640, '']])
        e.board.add(e.newItem('rect', x, 395, { id, w: 180, h: 100, text }));
      e.setSelection(['a', 'b']);
    })()`);
    await sleep(350);
    const tap = async q => { await p.click(await p.at(q)); await sleep(250); };
    const bar = q => p.ev(`getComputedStyle(document.querySelector('${q} [aria-label="Цвет текста"] .font-swatch')).backgroundColor`);
    await tap('.bar.panel [aria-label="Цвет"]');
    await tap('.palette-pop [aria-label="Цвет текста"]');
    await tap('.palette-pop [aria-label="Цвет текста purple"]');
    expect(await bar('.palette-pop'), 'empty shape does not mask the ink').toBe('rgb(126, 92, 249)');
    expect(await p.ev("planx.board.get('b').tc"), 'no formatting applied to empty shape').toBe(undefined);
    await tap('.bar.panel [aria-label="Текст и шрифт"]');
    expect(await bar('.tfmt'), 'same ink on T').toBe('rgb(126, 92, 249)');
    await tap('.tfmt [aria-label="Цвет текста"]');
    await tap('.tf-menu [aria-label="Цвет текста: red"]');
    expect(await bar('.tfmt'), 'new ink while picker stays open').toBe('rgb(224, 87, 46)');
  },

  async 'extra toolbars and palettes follow the panel size without reloading'(p) {
    await p.waitForPanels();
    await p.ev(`(() => {
      const e = planx.editor;
      e.cam = { x: 0, y: 0, z: 1 }; e.camChanged();
      for (const [id,x] of [['a', 460], ['b', 760]]) e.board.add(e.newItem('rect', x, 458, { id, w: 100, h: 80, text: id }));
      e.board.addLink({ id: 'ab', from: 'a', to: 'b' });
    })()`);
    const tap = async q => { await p.click(await p.at(q)); await sleep(240); };
    const palette = '.palette-pop:not(.gone)';
    const checkInsets = async selector => {
      const [left, right, scale] = await p.ev(`(() => {
        const s = getComputedStyle(document.querySelector(${JSON.stringify(selector)}));
        return [s.paddingLeft, s.paddingRight, s.getPropertyValue('--k')].map(parseFloat);
      })()`);
      expect(left, selector + ' scaled inset').toBe(Math.round(18 * scale));
      expect(right, selector + ' symmetric insets').toBe(left);
    };
    for (const [size, swatch, icon, extra] of [['m', 24, 22, 22], ['s', 20, 20, 19], ['l', 26, 24, 24]]) {
      await p.ev(`import('/src/ui/panels/size.ts').then(m => m.setPanelSize('${size}'))`);
      await p.ev("planx.editor.setSelection(['a', 'b', 'ab'])");
      await sleep(350);
      const h = (await p.rect('.bar.panel')).h;
      await tap('.bar.panel [aria-label="Цвет"]');
      expect((await p.rect(palette)).h, size + ' two-row palette height').toBe(h + extra);
      expect(await p.ev(`document.querySelectorAll('${palette} .ink-palette-row').length`), size + ' two shape rows').toBe(2);
      expect((await p.rect(palette + ' .sw')).w, size + ' colour swatch').toBe(swatch);
      const diameter = size === 'l' ? 18 : 16;
      const fill = await p.rect(palette + ' .paint-fill');
      expect(fill.w, size + ' fill indicator width').toBe(diameter);
      expect(fill.h, size + ' fill indicator height').toBe(diameter);
      expect(await p.ev(`[...document.querySelectorAll('${palette} .sw')].every(el =>
        el.clientWidth === ${diameter} && el.clientHeight === ${diameter})`), size + ' visible colour circles').toBe(true);
      expect(await p.ev(`(() => {
        const [top, bottom] = document.querySelectorAll('${palette} .ink-palette-row');
        const mid = (top.getBoundingClientRect().bottom + bottom.getBoundingClientRect().top) / 2;
        return [top, bottom].every((row, i) => [...row.querySelectorAll('.sw')].every(button => {
          const r = button.getBoundingClientRect();
          return document.elementFromPoint(r.left + r.width / 2, mid + (i ? 1 : -1)) === button;
        }));
      })()`), size + ' each colour owns its half of the gap between rows').toBe(true);
      const indicator = q => p.ev(`(() => {
        const s = getComputedStyle(document.querySelector('${q} .font-swatch'));
        return [s.width, s.height, s.backgroundColor].join();
      })()`);
      if (size === 'm') {
        await tap(palette + ' [aria-label="Контрастная заливка blue"]');
        expect(await p.ev("planx.board.get('a').color"), 'contrast fill').toBe('#55ACFB');
        expect(await p.ev(`document.querySelector('${palette} .sw.on').ariaLabel`), 'strong swatch selected').toBe('Контрастная заливка blue');
        await tap(palette + ' [aria-label="Цвет red"]');
        expect(await p.ev("planx.board.get('a').color"), 'light fill').toBe('red');
        await tap(palette + ' [aria-label="Обводка"]');
        await tap(palette + ' [aria-label="Цвет обводки (светлый) green"]');
        expect(await p.ev("planx.board.get('a').sc"), 'light stroke').toBe('#D6F5D7');
        await tap(palette + ' [aria-label="Цвет текста"]');
        await tap(palette + ' [aria-label="Цвет текста purple"]');
        expect(await p.ev("planx.board.get('a').tc"), 'strong text').toBe('purple');
      }
      const paintBar = await indicator(palette + ' .paint-target');
      await tap('.bar.panel [aria-label="Вид линий"]');
      expect((await p.rect(palette)).h, size + ' line toolbar height').toBe(h);
      expect((await p.rect(palette + ' .pi')).w, size + ' line icon').toBe((await p.rect('.bar.panel .pi')).w);
      await tap(palette + ' [aria-label="Параметры линий"]');
      await checkInsets(palette);
      expect((await p.rect(palette + ' .params-btn .pi')).w, size + ' line style').toBe(icon);
      expect((await p.rect(palette + ' .sw')).w, size + ' line colour').toBe(swatch);
      await p.ev("planx.editor.setSelection(['a'])");
      await sleep(350);
      await tap('.bar.panel [aria-label="Текст и шрифт"]');
      await tap('.tfmt [aria-label="Цвет текста"]');
      expect(await indicator('.tfmt [aria-label="Цвет текста"]'), size + ' matching underline').toBe(paintBar);
      expect((await p.rect('.tf-menu.params-menu .sw')).w, size + ' text colour').toBe(swatch);
      const padding = () => p.ev(`(() => {
        const s = getComputedStyle(document.querySelector('.tf-menu.params-menu:not(.gone)'));
        return parseFloat(s.paddingBottom) - parseFloat(s.paddingTop);
      })()`);
      expect(await padding(), 'text colour bottom padding').toBe(6);
      await checkInsets('.tf-menu.params-menu:not(.gone)');
      await tap('.tfmt [aria-label="Выделение цветом"]');
      expect(await padding(), 'highlight bottom padding').toBe(6);
      await checkInsets('.tf-menu.params-menu:not(.gone)');
      await p.ev('planx.editor.setSelection([])');
      await sleep(240);
    }
  },

  async 'secondary tool rails match the left rail at every panel size'(p) {
    await p.open(1200, 1050);
    // Show the standalone lines rail instead of the combined links tool.
    await p.ev("import('/src/labs/labs.ts').then(m => m.setLab('linkTool', false))");
    await p.waitForPanels();
    for (const size of ['Маленькие', 'Средние', 'Большие']) {
      await pickSize(p, size);
      const { w: width, r: edge, b: bottom } = await p.rect('.tools:not(.labs-rail)');
      await p.click(await p.at('.tools [data-key="objects"]'));
      await sleep(240);
      const menu = await p.rect('.objects-menu');
      expect(menu.b, size + ' objects bottom').toBeNear(bottom);
      const gap = menu.l - edge;
      expect(gap, size + ' objects gap').toBe(9);
      for (const key of ['sticky', 'oval', 'draw', 'lines']) {
        await p.click(await p.at(`.tools [data-key="${key}"]`));
        await sleep(230);
        const panel = '.draw-panel:not(.gone)';
        const box = await p.rect(panel);
        expect(box.w, size + ' ' + key).toBe(width);
        expect(box.l - edge, size + ' ' + key + ' gap').toBe(gap);
        const padding = await p.ev(`getComputedStyle(document.querySelector('${panel}')).paddingBlock`);
        expect(padding, size + ' ' + key + ' padding').toBe({ Маленькие: '13px', Средние: '15px', Большие: '17px' }[size]);
        const fits = await p.ev(`(() => {
          const rail = document.querySelector('${panel}');
          const buttons = [...rail.querySelectorAll('.fb, .ink-preset')];
          return buttons.length > 0 && buttons.every(b => getComputedStyle(b, '::after').width === '${width}px')
            && rail.scrollWidth === rail.clientWidth;
        })()`);
        expect(fits, size + ' ' + key + ' hit areas').toBe(true);
      }
    }
  },

  async 'the rail\'s "more" column is as big as the rail at every size'(p) {
    await p.open(700, 420);
    for (const size of ['Маленькие', 'Средние', 'Большие']) {
      await pickSize(p, size);
      await p.click(await p.at('.tools > button[aria-label="Ещё"]'));
      await sleep(240);
      const edge = (await p.rect('.tools:not(.labs-rail)')).r;
      expect((await p.rect('.tools-more:not(.labs-more)')).l - edge, size + ' more gap').toBe(9);
      const [rail, more] = await p.ev(`[document.querySelector('.tools > [data-key] .pi'), document.querySelector('.tools-more [data-more-key] .pi')].map((e) => Math.round(e.getBoundingClientRect().width))`);
      expect(more, `${size}: its icons as the rail's`).toBe(rail);
      await p.click(await p.at('.tools > button[aria-label="Ещё"]'));
    }
  },

  async 'stuck to the edges, the panels have square corners on that side at every size'(p) {
    await pickSize(p, 'Средние');
    await p.escape();
    // The default layout is already docked.
    await sleep(500);
    const r = await p.ev(`['.topbar', '.bar.zoom', '.tools'].map((q) => getComputedStyle(document.querySelector(q)).borderRadius)`);
    expect(r[0].startsWith('0px 0px'), 'top bar square at the top').toBeTruthy();
    expect(r[1].endsWith('0px 0px'), 'zoom bar square at the bottom').toBeTruthy();
    expect(r[2].startsWith('0px') && r[2].endsWith('0px'), 'rail square at the left').toBeTruthy();
  },

  async 'object panel hints prefer above even in the upper half of the board'(p) {
    await p.waitForPanels();
    await p.ev(`import('/src/labs/labs.ts').then(({setLab}) => {
      setLab('panelOver', true);
      setLab('instantTips', true);
      const e = planx.editor;
      e.cam = { x: 0, y: 0, z: 1 };
      e.camChanged();
      planx.board.add(e.newItem('sticky', 500, 300, { id: 's', text: 'Текст' }));
      e.setSelection(['s']);
    })`);
    await sleep(450);
    const text = '.panel-over button[aria-label="Текст и шрифт"]';
    for (const button of [text, '.tfmt button[aria-label="Жирный"]']) {
      const pos = await p.at(button);
      expect(pos[1] < 400, 'button is in the upper half').toBe(true);
      await p.mouse('mouseMoved', ...pos);
      await sleep(250);
      const tip = await p.rect('.tip.above');
      expect(!!tip && tip.b < pos[1], 'hint above ' + button).toBe(true);
      if (button === text) { await p.click(pos); await sleep(600); }
    }
  },

  async 'the hints of a row stand level'(p) {
    await p.waitForPanels();
    const tops = [];
    for (const q of ['.bar.zoom .avatar.me', '.bar.zoom .zpct', '.bar.zoom [aria-label="Отдалить"]']) {
      await p.mouse('mouseMoved', ...(await p.at(q)));
      await sleep(1200);
      tops.push((await p.rect('.tip'))?.t);
      await p.mouse('mouseMoved', 600, 400);
      await sleep(1300);
    }
    expect(tops.every((t) => t !== undefined && t === tops[0]), `hint tops ${tops}`).toBeTruthy();
  },

  async 'no hints while a top bar menu is open, nor while dragging'(p) {
    await p.waitForPanels();
    await p.click(await p.at('.topbar button[aria-label="Меню"]'));
    await p.mouse('mouseMoved', ...(await p.at('.bar.zoom [aria-label="Приблизить"]')));
    await sleep(1300);
    expect(await p.rect('.topbar .board-menu'), 'the menu is still open').toBeTruthy();
    expect(!!(await p.rect('.tip')), 'no hint with the menu open').toBeFalsy();
    await p.escape();
    const a = await p.at('.tools [data-key="sticky"]'), b = await p.at('.tools [data-key="text"]');
    await p.mouse('mouseMoved', ...a);
    await p.mouse('mousePressed', ...a);
    await sleep(300);
    await p.mouse('mouseMoved', b[0], b[1] - 2);
    await sleep(1300);
    expect(!!(await p.rect('.tip')), 'no hint while dragging').toBeFalsy();
    await p.mouse('mouseReleased', b[0], b[1] - 2);
  },
};
