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
  async 'live table chart: labels from a horizontal row of months'(p) {
    await table(p, true);
    expect(await p.ev('document.querySelector(".table-chart select").value'), 'header labels selected').toBe('-1');
    await p.click(await p.at('.table-chart .labs-seg button:last-child'));
    expect(await p.ev('document.querySelectorAll(".chart-columns :checked").length'), 'all months selected').toBe(3);
    await p.click(await p.at('.table-chart .primary'));
    const { labels, series } = await p.ev(chart + '.chart');
    expect(labels.join(), 'labels').toBe('Январь,Февраль,Март');
    expect(series[0].values.join(), 'values').toBe('10,20,30');
    await p.ev('planx.board.update("sales",{cells:["Январь","Февраль","Март","40","20","30"]})');
    expect(await p.ev(chart + '.chart.series[0].values[0]'), 'first value updates').toBe(40);
  },

  async 'live table chart: preview, change series, edit, freeze on delete and relink on undo'(p) {
    await table(p);
    expect(await p.ev(chart + '?.id ?? null'), 'no object during preview').toBe(null);
    const types = '.table-chart .labs-seg button';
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
    await p.click(await p.at('.table-chart .labs-seg button:last-child'));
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
