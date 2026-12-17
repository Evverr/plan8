import { expect, sleep } from '../lib.mjs';

export const checks = {
  async 'dark panel colours follow the panel theme without dimming a light canvas'(p) {
    await p.waitForPanels();
    for (const [dark, panels] of [[false, false], [true, false], [false, true]]) {
      const { glass, shadow, pixel } = await p.ev(`(async () => {
        (await import('/src/labs/theme.ts')).setDarkTheme(${dark});
        (await import('/src/labs/darkPanels.ts')).setDarkPanels(${panels});
        (await import('/src/labs/glass.ts')).setGlass(true);
        const tool = document.querySelector('.tools:not(.labs-rail)');
        const style = getComputedStyle(tool);
        const img = document.createElement('canvas');
        img.width = img.height = 1;
        const ctx = img.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0,0,1,1);
        const art = (await import('/src/canvas/dimArtwork.ts')).dimArtwork(img);
        return {
          glass:style.getPropertyValue('--glass-density').trim(), shadow:style.boxShadow,
          pixel:art.getContext('2d').getImageData(0,0,1,1).data[0],
        };
      })()`);
      const label = dark ? 'dark' : panels ? 'mixed' : 'light';
      expect(glass, label + ' glass density').toBe(dark || panels ? '77%' : '89%');
      expect(shadow.includes(dark || panels ? '0.16)' : '0.18)'), label + ' shadow').toBe(true);
      expect(pixel, '84% brightness of artwork for dark canvas').toBeNear(214, 1);
    }
  },

  async 'link colours follow the canvas theme in text, documents and the editor'(p) {
    await p.waitForPanels();
    await p.ev(`(() => {
      const { editor: e, board: b } = planx;
      e.cam = { x:0, y:0, z:1 }; e.camChanged();
      const url = 'https://example.org/', links = [{ s:0, e:4, url }];
      b.add(e.newItem('text', 200, 210, {id:'whole', text:'Whole', url, tc:'blue'}));
      b.add(e.newItem('text', 200, 285, {id:'part', text:'Part of text', links}));
      b.add(e.newItem('page', 500, 150, {id:'doc', w:480, h:430, text:'Page link', links}));
      e.setSelection([]);
    })()`);
    for (const [dark, panels] of [[false,false], [true,false], [false,true]]) {
      await p.ev(`(async () => {
        (await import('/src/labs/theme.ts')).setDarkTheme(${dark});
        (await import('/src/labs/darkPanels.ts')).setDarkPanels(${panels});
      })()`);
      await sleep(300);
      const inks = await p.ev(`(() => {
        const e = planx.editor, ctx = e.canvas.getContext('2d'), fill = ctx.fillText, result = {};
        ctx.fillText = function (text, ...args) {
          if (['Whole','Part','Page'].includes(text)) result[text] = this.fillStyle;
          return fill.call(this, text, ...args);
        };
        try { e.render(); } finally { ctx.fillText = fill; }
        return result;
      })()`);
      for (const key of ['Whole','Part','Page']) expect(inks[key], key).toBe(dark ? '#59b1ff' : '#007ceb');
      await p.ev("planx.editor.startEditing('doc', null, 'end')");
      await sleep(220);
      expect(await p.ev("getComputedStyle(document.querySelector('.rich-edit [data-link]')).color"), 'document editor')
        .toBe(dark ? 'rgb(89, 177, 255)' : 'rgb(0, 124, 235)');
      await p.ev('planx.editor.stopEditing(); planx.editor.setSelection([])');
      await sleep(200);
    }
  },

  async 'board colours: stickers, shapes and cards share one tone independently of the panels'(p) {
    await p.waitForPanels();
    await p.ev(`(() => {
      const { editor: e, board: b } = planx;
      e.cam = { x:0, y:0, z:1 }; e.camChanged();
      const add = (type, x, y, props) => b.add(e.newItem(type, x, y, { w:140, h:140, color:'blue', sc:'none', text:'', ...props }));
      add('frame', 145, 165, { w:910, h:455, text:'План', sc:'blue' });
      add('sticky', 185, 215, { color:'#fff2b0', text:'Идея' });
      add('sticky', 375, 215, { pad:true, w:188, h:212, color:'#fff2b0' });
      add('rect', 610, 215, { sc:'blue', sw:8, so:1, text:'Макет' });
      add('ellipse', 810, 215, {});
      add('polygon', 185, 425, { shape:'rhombus' });
      e.addCard({x:780,y:485});
      e.setSelection([]);
    })()`);
    await sleep(350);
    const original = await p.ev('JSON.stringify(planx.board.list())');
    for (const [dark, panels] of [[false,false], [true,false], [false,true]]) {
      const tones = await p.ev(`(async () => {
        (await import('/src/labs/theme.ts')).setDarkTheme(${dark});
        (await import('/src/labs/darkPanels.ts')).setDarkPanels(${panels});
        return (await import('/src/model/boardColors.ts')).boardTones(${dark});
      })()`);
      await sleep(300);
      const rgb = await p.ev(`(() => {
        const e = planx.editor, canvas = e.canvas, ctx = canvas.getContext('2d');
        e.render();
        const d = canvas.width / canvas.clientWidth;
        const at = (x,y) => Array.from(ctx.getImageData(Math.floor(d*x), Math.floor(d*y), 1, 1).data).slice(0,3).join();
        return {
          note:at(201,231), pad:at(415,279), rect:at(680,285), ellipse:at(880,285),
          polygon:at(255,495), card:at(780,550), edge:at(610,265), frame:at(165,200),
        };
      })()`);
      const label = dark ? 'dark' : panels ? 'dark panels' : 'light';
      const scaled = (channels, factor) => channels.map(c => Math.round(c * factor)).join();
      for (const name of ['note','pad']) expect(rgb[name], label+' '+name).toBe(scaled([255,242,176], tones.objects));
      for (const name of ['rect','ellipse','polygon','card']) expect(rgb[name], label+' '+name).toBe(scaled([198,228,254], tones.objects));
      expect(rgb.edge, label+' outline').toBe(scaled([85,172,251], tones.accents));
      expect(rgb.frame, label+' frame').toBe(dark ? '24,28,33' : '248,252,255');
      expect(await p.ev('JSON.stringify(planx.board.list())') === original, 'theme switch preserves saved colours').toBe(true);
    }
  },
};
