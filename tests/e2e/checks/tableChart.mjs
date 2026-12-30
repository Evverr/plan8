import { expect, sleep, until } from '../lib.mjs';

const chart = 'planx.board.list().find(i => i.type === "chart")';

async function context(p, x, y) {
  for (const type of ['mousePressed', 'mouseReleased']) {
    await p.cdp('Input.dispatchMouseEvent', { type, x, y, button: 'right', buttons: type === 'mousePressed' ? 2 : 0, clickCount: 1 });
  }
  await sleep(200);
}

async function table(p, horizontal = false) {
  await p.waitForPanels();
  await p.ev(`(() => {
    const e = planx.editor;
    e.cam = { x:0, y:0, z:1 }; e.camChanged();
    const cells = ${horizontal} ? ['Январь','Февраль','Март','10','20','30']
      : ['Квартал','Продажи','Расходы','I квартал','120','70','II квартал','160','65','III квартал','110','80','IV квартал','210','94'];
    const rows = Array(cells.length / 3).fill(44);
    e.board.add(e.newItem('table', 120, 220, { id:'sales', cols:[120,125,125], rows, w:370,h:rows.length*44, cells }));
  })()`);
  await context(p, 176, 284);
  await p.click(await p.row('Конвертация в график'));
  await until(() => p.rect('.table-chart canvas'), 'chart preview');
}

export const checks = {
  async 'chart type in Settings changes in place and preserves the live series'(p) {
    await table(p);
    await p.click(await p.at('.table-chart .primary'));
    await sleep(250);
    const item = await p.ev(chart);
    const buttons = '.params-pop .chart-kind [role="menuitemradio"]';
    const open = async () => {
      await context(p, item.x + 100, item.y + 150);
      await p.click(await p.row('Параметры'));
      await until(() => p.rect(buttons), 'chart type buttons');
      await sleep(200);
    };
    const choose = async kind => {
      await p.click(await p.at(buttons + '[value="' + kind + '"]'));
      expect(await p.ev(chart + '.chart.kind'), 'new type').toBe(kind);
      expect(await p.ev(chart + '.id'), 'same chart').toBe(item.id);
      expect(await p.ev(`[...document.querySelectorAll('.chart-kind [aria-checked="true"]')].map(b=>b.value).join()`), 'only one type checked').toBe(kind);
      expect(await p.ev(`[...document.querySelectorAll('.chart-kind .pi')].filter(el=>getComputedStyle(el).visibility==='visible').map(el=>el.closest('button').value).join()`), 'checkmark follows type').toBe(kind);
    };
    await open();
    expect(await p.ev('document.querySelector(".chart-kind .on").textContent'), 'selected type').toBe('Столбчатый');
    await choose('pie');
    await choose('funnel');
    await p.ev(`(() => {const b=planx.board,cells=[...b.get('sales').cells]; cells[5]='85'; b.update('sales',{cells})})()`);
    await choose('line');
    expect(await p.ev(chart + '.chart.series[1].values[0]'), 'second series stays live').toBe(85);
    await choose('radar');
    expect(await p.ev(chart + '.chart.series.length'), 'both series on the radar').toBe(2);
    await choose('bar');
    await p.ev(`(() => {const b=planx.board,cells=[...b.get('sales').cells]; cells[4]='-10'; b.update('sales',{cells})})()`);
    await until(() => p.ev(`document.querySelector('.chart-kind [value="pie"]').disabled`), 'invalid pie disabled');
    expect(await p.ev(`document.querySelector('.chart-kind [value="radar"]').disabled`), 'negative radar disabled').toBe(true);
    expect(await p.ev(`document.querySelector('.chart-kind [value="funnel"]').disabled`), 'negative funnel disabled').toBe(true);
    await p.escape();
    await sleep(210);
    await p.ev('planx.board.remove(["sales"])');
    await open();
    await choose('line');
    expect(await p.ev(chart + '.chart.source ?? null'), 'detached chart stays detached').toBe(null);
    await p.ev('planx.board.undo()');
    expect(await p.ev(chart + '.chart.kind'), 'undo only the type').toBe('bar');
  },

  async 'Objects places an editable chart and a connected table by click or drag in one undo step'(p) {
    await p.waitForPanels();
    for (const [kind, label] of [['bar','Столбчатый'], ['line','Линейный'], ['radar','Лепестковый'], ['funnel','Воронка'], ['pie','Pie chart']]) {
      const en = kind === 'pie';
      if (en) await p.ev("import('/src/i18n/english.ts').then(m=>m.setLocale('en'))");
      await p.click(await p.at('.tools [data-key="objects"]'));
      await p.mouse('mouseMoved', ...await p.row(en ? 'Charts' : 'Графики'));
      await until(() => p.rect('.objects-charts'), 'chart submenu');
      await sleep(240);
      const row = await p.row(label);
      if (kind === 'line') await p.drag(row, [643,417]);
      else await p.click(row);
      await until(() => p.ev(chart), 'chart on board');
      const source = await p.ev("planx.board.list().find(i=>i.type==='table')");
      const graph = await p.ev(chart);
      const links = await p.ev('planx.board.linkList()');
      expect(await p.ev('planx.board.list().length'), 'only chart and table').toBe(2);
      expect(graph.chart.source, 'live source').toBe(source.id);
      expect(graph.chart.kind, 'kind').toBe(kind);
      expect(source.cells[1], 'localized numbers column').toBe(kind === 'radar' ? 'Ряд 1' : kind === 'funnel' ? 'Клиенты' : en ? 'Orders' : 'Заказы');
      if (kind === 'radar') expect(graph.chart.series.length, 'two example polygons').toBe(2);
      expect(links.length, 'one line').toBe(1);
      expect([links[0].from,links[0].to].join(), 'connected ends').toBe([source.id,graph.id].join());
      expect(links[0].style, 'elbow connector').toBe('elbow');
      expect(source.y + source.h / 2, 'aligned centres').toBe(graph.y + graph.h / 2);
      expect(links[0].fromAt ?? .5, 'table side midpoint').toBe(.5);
      expect(links[0].toAt ?? .5, 'chart side midpoint').toBe(.5);
      if (kind === 'line') {
        const centre = await p.ev(`planx.editor.toScreen({x:${(source.x+graph.x+graph.w)/2},y:${graph.y+graph.h/2}})`);
        expect(centre.x, 'drop x').toBeNear(643, 1);
        expect(centre.y, 'drop y').toBeNear(417, 1);
      }
      await p.ev(`(() => { const t = planx.board.get('${source.id}'), cells = t.cells.slice();
        cells[t.cols.length+1]='900'; planx.board.update(t.id, {cells}); })()`);
      expect(await p.ev(chart+'.chart.series[0].values[0]'), 'edit from table').toBe(900);
      await p.ev('planx.board.undo(); planx.board.undo()');
      expect(await p.ev('planx.board.list().length + planx.board.linkList().length'), 'single undo for the pair').toBe(0);
    }
  },

  async 'live table chart: labels from a horizontal row of months'(p) {
    await table(p, true);
    expect(await p.ev('document.querySelector(".table-chart select").value'), 'header labels selected').toBe('-1');
    await p.click(await p.at('.table-chart .labs-seg button[value="pie"]'));
    expect(await p.ev('document.querySelectorAll(".chart-columns :checked").length'), 'all months selected').toBe(3);
    await p.click(await p.at('.table-chart .primary'));
    const { labels, series } = await p.ev(chart + '.chart');
    expect(labels.join(), 'labels').toBe('Январь,Февраль,Март');
    expect(series[0].values.join(), 'values').toBe('10,20,30');
    await p.ev('planx.board.update("sales",{cells:["Январь","Февраль","Март","40","20","30"]})');
    expect(await p.ev(chart + '.chart.series[0].values[0]'), 'first value updates').toBe(40);
  },

  async 'radar previews several series and stays linked after editing the table'(p) {
    await table(p);
    await p.click(await p.at('.table-chart .labs-seg button[value="radar"]'));
    expect(await p.ev('document.querySelectorAll(".chart-columns :checked").length'), 'both series selected').toBe(2);
    await p.click(await p.at('.table-chart .primary'));
    await sleep(250);
    await p.ev(`import('/src/labs/tableMove.ts').then(({withInserted}) => {
      const b = planx.board, t = b.get('sales'), next = withInserted(t, 'col', 3);
      ['34','43','34','43','43'].forEach((s,i) => next.cells[4*i+3]=s);
      b.update(t.id, next);
    })`);
    expect(await p.ev(chart + '.chart.series[2]?.name'), 'new numeric column joins automatically').toBe('34');
    const item = await p.ev(chart);
    await context(p, item.x + 100, item.y + 150);
    await p.click(await p.row('Изменить график'));
    await until(() => p.rect('.table-chart canvas'), 'updated preview');
    expect(await p.ev('document.querySelectorAll(".chart-columns :checked").length'), 'new column selected').toBe(3);
    await p.ev(`(() => {const b=planx.board,cells=[...b.get('sales').cells]; cells[5]=''; b.update('sales',{cells})})()`);
    await until(() => p.rect('.chart-preview [role="status"]'), 'explain blank value');
    expect(await p.ev('document.querySelector(".table-chart .primary").disabled'), 'incomplete data').toBe(true);
    await p.click(await p.at('.chart-columns label:first-child'));
    await p.click(await p.at('.chart-columns label:last-child'));
    await until(() => p.rect('.chart-preview canvas'), 'single series preview');
    await p.click(await p.at('.table-chart .primary'));
    expect(await p.ev(chart + '.chart.kind'), 'radar edited').toBe('radar');
    expect(await p.ev(chart + '.chart.series.length'), 'one series').toBe(1);
    await p.ev(`(() => {const b=planx.board,cells=[...b.get('sales').cells]; cells[5]='120'; cells[6]='75'; b.update('sales',{cells})})()`);
    expect(await p.ev(chart + '.chart.series.length'), 'manual subset preserved').toBe(1);
    expect(await p.ev(chart + '.chart.series[0].values[0]'), 'live value').toBe(75);
  },

  async 'live table chart: preview, change series, edit, freeze on delete and relink on undo'(p) {
    await table(p);
    expect(await p.ev(chart + '?.id ?? null'), 'no object during preview').toBe(null);
    const types = '.table-chart .labs-seg button';
    await p.click(await p.at(types + '[value="funnel"]'));
    expect(await p.ev('document.querySelectorAll(".chart-columns :checked").length'), 'funnel uses one series').toBe(1);
    await p.click(await p.at(types + ':nth-child(3)'));
    await p.click(await p.at('.chart-columns label:nth-child(2)'));
    expect(await p.ev('document.querySelectorAll(".chart-columns :checked").length'), 'pie has one series').toBe(1);
    await p.click(await p.at('.table-chart .primary'));
    await sleep(230);
    const item = await p.ev(chart);
    expect(item.chart.kind, 'pie created').toBe('pie');
    expect(item.chart.series[0].name, 'chosen column').toBe('Расходы');
    expect(item.x > 490, 'placed on the right').toBe(true);
    expect(await p.ev('planx.board.get("sales").cells[5]'), 'table stays intact').toBe('70');
    await context(p, item.x + 100, item.y + 150);
    await p.click(await p.row('Изменить график'));
    await p.click(await p.at(types + ':nth-child(2)'));
    await p.click(await p.at('.chart-columns label:first-child'));
    await p.click(await p.at('.table-chart .primary'));
    expect(await p.ev(chart + '.chart.kind'), 'line chart').toBe('line');
    expect(await p.ev(chart + '.chart.series.length'), 'both series').toBe(2);
    await p.ev(`(() => { const b=planx.board, cells=[...b.get('sales').cells]; cells[4]='157,5'; b.update('sales',{cells}) })()`);
    const current = () => p.ev(chart + '.chart.series[0].values[0]');
    expect(await current(), 'live value').toBe(157.5);
    await p.ev('planx.board.remove(["sales"])');
    expect(await current(), 'last value after removal').toBe(157.5);
    expect(await p.ev(chart + '.chart.source ?? null'), 'detached').toBe(null);
    await p.ev('planx.board.undo()');
    expect(await p.ev(chart + '.chart.source'), 'linked again').toBe('sales');
    await p.ev('planx.board.undo()');
    expect(await current(), 'restored value after undo').toBe(120);
  },

  async 'live table chart: cancellation, invalid pie and an empty table'(p) {
    await table(p);
    await p.ev(`(() => {const b=planx.board,cells=[...b.get('sales').cells]; cells[4]='-1'; b.update('sales',{cells})})()`);
    await p.click(await p.at('.table-chart .labs-seg button[value="pie"]'));
    expect(await p.ev('document.querySelector(".table-chart .primary").disabled'), 'negative pie rejected').toBe(true);
    await p.escape();
    await sleep(180);
    expect(await p.rect('.table-chart'), 'closed on escape').toBe(null);
    expect(await p.ev(chart + '?.id ?? null'), 'cancelled').toBe(null);
    await p.ev('planx.board.update("sales",{cells:[]})');
    await context(p, 176, 284);
    expect(await p.ev('document.body.innerText.includes("Конвертация в график")'), 'empty table has no conversion').toBe(false);
  },
};
