import { expect, it } from 'vitest';
import mermaid from 'mermaid';
import { mermaidTemplates } from '../src/labs/mermaidTemplates';
import { canConvertFlowchart, flowchartDraft, replaceFlowchart } from '../src/labs/flowchart';
import { mermaidChartDraft } from '../src/labs/mermaidCharts';
import { slideGroups } from '../src/labs/presentation';
import { Board } from '../src/model/board';
import type { Item } from '../src/model/types';

const source: Item = { id:'source',type:'rect',x:0,y:0,w:600,h:300,z:0 };
it('offers localized, distinct templates and a matching conversion menu for every sample', async () => {
  for (const lang of ['ru','en'] as const) {
    const templates = mermaidTemplates(lang);
    expect(templates.filter(t => t.large)).toHaveLength(10);
    expect(new Set(templates.map(t => t.id)).size).toBe(templates.length);
    expect(templates.slice(0,10).map(t => t.id)).toEqual(['flow','class','git','er','sequence','gantt','state','pie','journey','c4']);
    for (const {id,code,label} of templates) {
      expect(code).not.toMatch(/[«»]/);
      if (lang === 'en') expect(code+label).not.toMatch(/[а-яё]/i);
      expect(canConvertFlowchart({...source,webObject:{kind:'mermaid',code,preview:''}}),id).toBe(true);
      const {svg} = await mermaid.render('sample',code);
      expect(svg,id).toContain('viewBox');
    }
  }
},20000);

const line = {id:'line',kind:'stroke',text:'',stroke:'#aa2211ff',parts:[{xy:[10,4,10,95],paint:'line'}]};
const layout = {x:0,y:0,w:200,h:100,edges:[],nodes:[line]};
it('keeps vertical strokes editable and rejects invalid drawing properties', () => {
  const item = flowchartDraft(source,layout).items[0];
  expect(item.type).toBe('ink');
  expect(item.pts?.[0]).toBe(item.pts?.[2]);
  expect(item.w).toBeGreaterThan(0);
  for (const bad of [{angle:NaN},{bold:'yes'},{dashed:1},{stroke:'none'},{stroke:'url(test)'}]) {
    expect(() => flowchartDraft(source,{...layout,nodes:[{...line,...bad}]})).toThrow();
  }
});
it('rejects cyclic, missing and cross-type mind parents before modifying a board', () => {
  const a = {id:'a',kind:'topic',text:'A',parts:[{xy:[4,4,40,40],paint:'fill'}]};
  const b = {...a,id:'b',parent:'a'};
  for (const nodes of [[b,a],[a,{...b,parent:'b'}],[a,{...b,parent:'missing'}],[a,line]]) {
    expect(() => flowchartDraft(source,{...layout,nodes})).toThrow();
  }
});

const chartData = {title:'Sales',labels:['A','B'],series:[{name:'Target',kind:'bar',values:[10,20]}]};
it('keeps converted chart data and drawing elements on their original slide through undo', () => {
  for (const data of [layout, { ...layout, chartData }]) {
    const board = new Board();
    try {
      const diagram: Item = { ...source, slideId: 'second', webObject: { kind:'mermaid', code:'xychart', preview:'' } };
      board.add({ ...source, id:'deck', type:'frame', slides:['first','second'], members:[diagram.id] });
      board.add(diagram);
      board.undoManager.stopCapturing();
      replaceFlowchart(board, diagram, data);
      const deck = board.get('deck')!;
      const groups = slideGroups(board, deck);
      expect(groups.get('first')!.size).toBe(0);
      expect(groups.get('second')).toEqual(new Set(deck.members));
      expect(deck.members!.map(id => board.get(id)?.type)).toEqual('chartData' in data ? ['table','chart','text'] : ['ink']);
      board.undo();
      expect(board.get('deck')?.members).toEqual([diagram.id]);
      expect(board.get(diagram.id)?.slideId).toBe('second');
    } finally { board.doc.destroy(); }
  }
});
it('keeps each series bound to its own column for mixed XY plots', () => {
  const mixed = {...chartData,series:[...chartData.series,{name:'Actual',kind:'line',values:[10.5,18]}]};
  const {items,links} = mermaidChartDraft({...source,ly:'sales',gp:['group']},mixed)!;
  const [table,bar,line] = items;
  expect(table.cells).toEqual(['Категория','Target','Actual','A','10','10.5','B','20','18']);
  expect(bar.chart).toMatchObject({kind:'bar',source:table.id,followColumns:false,series:[{index:1,values:[10,20]}]});
  expect(line.chart).toMatchObject({kind:'line',source:table.id,followColumns:false,series:[{index:2,values:[10.5,18]}]});
  expect(links.map(l => [l.from,l.to])).toEqual([[table.id,bar.id],[table.id,line.id]]);
  expect(items.every(it => it.gp?.[0]==='group' && it.ly==='sales')).toBe(true);
});
it('falls back to the vector layout when Plan cannot represent the data', () => {
  const row = chartData.series[0];
  for (const series of [[],[{...row,values:[NaN,1]}],[{...row,values:[1]}],Array(9).fill(row),
    [{...row,kind:'radar'}],[{...row,kind:'pie',values:[-1,3]}],[{...row,kind:'unknown'}]]) {
    expect(mermaidChartDraft(source,{...chartData,series})).toBeUndefined();
  }
  expect(mermaidChartDraft({...source,rot:0.25},chartData)).toBeUndefined();
});
