import { describe, expect, it } from 'vitest';
import { diagramSize } from '../src/labs/embed';
import { frameAppearance, frameFillPatch } from '../src/model/frame';
import { Board } from '../src/model/board';
import { center, linkShape, pathAt, polyPoints } from '../src/canvas/geometry';
import { carried, stacked } from '../src/editor/frames';
import { insetLink, lineGaps, spacedLink } from '../src/labs/lineGaps';
import { canConvertFlowchart, flowchartDraft, replaceFlowchart } from '../src/labs/flowchart';
import { type Item, textInsets } from '../src/model/types';

const source: Item = { id: 'diagram', type: 'rect', x: 20, y: 40, w: 800, h: 200, z: 5, ly: 'layer',
  webObject: { kind: 'mermaid', code: 'flowchart LR\nA{Go?} -->|Yes| B[Done]', preview: 'preview' } };
const box = (id: string, kind: string, x: number, y: number, w: number, h: number, text: string) => ({
  id, kind, text, parts: [{ xy: [x,y, x+w,y, x+w,y+h, x,y+h], paint: 'fill' }],
});
const graph = {
  x: 0, y: 0, w: 400, h: 100,
  nodes: [box('A', 'diamond', 0,0,100,100,'Go?'), box('B', 'square', 300,5,100,40,'Done')],
  edges: [{ from:'A', to:'B', type:'arrow_point', stroke:'normal', text:'Yes', xy:[75,25,290,25], labelAt:[190,25] }],
};

describe('flowchart to native objects', () => {
  it('keeps tall and wide diagrams readable at 100% and small examples large enough', () => {
    for (const [w,h] of [[380,2880],[4000,280]]) {
      const size = diagramSize(w, h);
      const { items } = flowchartDraft({ ...source, ...size }, { ...graph, w, h });
      expect(items[0].fs).toBeCloseTo(14);
    }
    expect(diagramSize(100,50)).toEqual({ w:720, h:360 });
  });

  it('stores editable dimensions and styles in tenths without rounding connector positions', () => {
    const nodes = [...graph.nodes, box('F', 'frame', 0, 0, 400, 100, 'Group'),
      { ...box('R', 'round', 10, 20, 58.763, 30, 'Round'), radius: 7.314 }];
    const edges = [graph.edges[0], { ...graph.edges[0], stroke:'thick', text:'', xy:[73,27,290,27] }];
    for (const scale of [1.000035, 1.037, 0.717, 0.032]) {
      const { items, links } = flowchartDraft({ ...source, w:400 * scale / .94, h:200 },
        { ...graph, nodes, edges, heading:{ text:'Title', x:200, y:12 } });
      for (const { fs, sw, rad, w, h } of items) {
        for (const n of [fs, sw, rad, w, h]) if (n != null) expect(n).toBe(Number(n.toFixed(1)));
        expect(Math.min(w, h, fs!, sw ?? 1)).toBeGreaterThan(0);
      }
      for (const l of links) expect(l.lw).toBe(Number(l.lw!.toFixed(1)));
      expect(links[1].toAt).toBeCloseTo((27 - 5) / 40, 5);
      if (scale === 1.000035) expect(items.at(-1)!.fs).toBe(18);
      if (scale === 1.037) {
        expect(items[0].sw).toBe(2.1);
        expect(links.map(l => l.lw)).toEqual([2.1, 4.1]);
      }
    }
  });

  it('retains per-element colours, transparency and the preparation symbol', () => {
    const nodes = [
      { ...box('S','frame',0,0,400,100,''), fill:'#fdf4ffff', stroke:'#e879f9ff', members:['A'] },
      { ...box('A','hexagon',10,20,210,60,'Build'), fill:'#ffaa3380', stroke:'#125633ff', ink:'#123456ff' },
    ];
    const { items:[frame,figure] } = flowchartDraft(source, { ...graph, nodes, edges:[] });
    expect(frameAppearance(frame,false)).toMatchObject({ fill:'#fdf4ff',stroke:'#e879f9' });
    expect(frameFillPatch(frame,'yellow').frameExactFill).toBeUndefined();
    expect(figure).toMatchObject({ shape:'longHexagon', color:'#ffaa33', fo:128/255, sc:'#125633', tc:'#123456' });
    expect(() => flowchartDraft(source, { ...graph, nodes:[{...nodes[1], fill:'url(#bad)'}], edges:[] })).toThrow();
  });

  it('bends a straight run after a move, without a hook even in a very narrow gap', () => {
    const nodes = [box('A','square',0,0,100,50,'A'), box('B','square',300,0,100,50,'B')];
    const edges = [{ ...graph.edges[0], text:'', xy:[100,25,293,25] }];
    const { items:[a,b], links:[link] } = flowchartDraft(source, { ...graph, nodes, edges });
    const route = () => linkShape(link, id => id === a.id ? a : b)!.pts;
    expect(link.style).toBe('elbow');
    expect(route()).toHaveLength(2);
    b.y += 60;
    for (const gap of [40,6,0.2]) {
      b.x = a.x + a.w + gap;
      const [start,k1,k2,end] = route();
      expect(k1.x).toBeCloseTo(a.x+a.w+gap/2);
      expect(k1.y).toBe(start.y);
      expect(k2.x).toBe(k1.x);
      expect(k2.y).toBe(end.y);
      expect(end.x).toBe(b.x);
    }
    expect(flowchartDraft(source, { ...graph, nodes, edges:[{ ...edges[0], xy:[100,25,293,32] }] }).links[0].style).toBe('straight');
  });

  it('straightens small layout offsets without moving a bend under its label', () => {
    const nodes = [box('A','square',0,0,100,50,'A'), box('B','square',300,25,100,50,'B')];
    for (const [xy, lane, labelAt] of [
      [[100,25,122,25,277,27,282,50,293,50], 279.5, [190,25]],
      [[100,25,128,25,128,44,282.5,44,293,50], 128, [205,44]],
    ] as const) {
      const edges = [{ ...graph.edges[0], xy, labelAt, text:'Нет' }];
      const { items:[a,b,label], links:[link] } = flowchartDraft(source, { ...graph, nodes, edges });
      expect(link.style).toBe('elbow');
      expect(link.via).toHaveLength(2);
      expect(link.via![0].x).toBeCloseTo(a.x + lane * a.w / 100);
      expect(link.via![0].x).toBe(link.via![1].x);
      expect(center(label).y).toBeCloseTo(labelAt[0] < lane ? center(a).y : center(b).y);
      b.y += 75;
      const [p,r,s,q] = linkShape(link, id => id === a.id ? a : b)!.pts;
      expect(p.y).toBe(r.y);
      expect(r.x).toBe(s.x);
      expect(s.y).toBe(q.y);
    }
    const diagonal = { ...graph.edges[0], xy:[100,25,180,25,240,50,293,50] };
    expect(flowchartDraft(source, { ...graph, nodes, edges:[diagonal] }).links[0].style).toBe('straight');
  });

  it('reads each parallelogram slope from the vertices and anchors the line on the sloping side', () => {
    for (const shift of [7.75, 13, -9]) {
      const l = Math.max(shift,0), r = Math.max(-shift,0);
      const shape = box('B',shift < 0 ? 'lean_left' : 'lean_right',200,0,165,31,'Выдать билеты');
      shape.parts[0].xy = [200+l,0,365-r,0,365-l,31,200+r,31];
      const nodes = [box('A','square',0,0,100,31,'A'), shape];
      const edges = [{ ...graph.edges[0], text:'', xy:[100,15.5,195,15.5] }];
      const { items:[a,b], links:[link] } = flowchartDraft(source, { ...graph, nodes, edges });
      expect(b.shape).toBe('parallelogram');
      for (const width of [b.w, b.w * 2]) {
        b.w = width;
        const [tl,tr,br,bl] = polyPoints(b);
        expect((tl.x - bl.x) / b.h).toBeCloseTo(shift/31);
        expect((tr.x - br.x) / b.h).toBeCloseTo(shift/31);
        const end = linkShape(link, id => id === a.id ? a : b)!.pts.at(-1)!;
        expect(end.x).toBeCloseTo((tl.x + bl.x) / 2);
        expect(end.y).toBeCloseTo(center(b).y);
        b.x += 20;
        b.y += 10;
      }
    }
  });

  it('keeps a long diversion square and attached when either endpoint moves', () => {
    const nodes = [box('A','square',0,0,100,50,'A'), box('B','square',300,0,100,50,'B')];
    const edges = [{ ...graph.edges[0], text:'', xy:[100,25,120,25,120,90,280,90,280,25,293,25] }];
    const { items:[a,b], links:[link] } = flowchartDraft(source, { ...graph, nodes, edges });
    expect(link.style).toBe('elbow');
    a.x += 80; a.y += 15; b.y -= 60; b.x -= 55;
    const pts = linkShape(link, id => id === a.id ? a : b)!.pts;
    expect(pts[0].x).toBeCloseTo(a.x+a.w);
    expect(pts.at(-1)!.x).toBeCloseTo(b.x);
    expect(pts).toHaveLength(6);
    for (let i=1; i<pts.length; i++) expect(pts[i].x === pts[i-1].x || pts[i].y === pts[i-1].y).toBe(true);
  });

  it('uses the code of a saved diagram and skips unrelated or protected objects', () => {
    const diagram = (code: string) => canConvertFlowchart({ ...source, webObject: { kind:'mermaid', code, preview:'' } });
    expect(canConvertFlowchart(source)).toBe(true);
    expect(diagram('---\ntitle: Test\n---\n%% notes\ngraph TD\n A-->B')).toBe(true);
    expect(diagram('sequenceDiagram\n A->>B: flowchart')).toBe(true);
    expect(diagram('classDiagram\n class A')).toBe(true);
    expect(diagram('notADiagram\n text')).toBe(false);
    expect(canConvertFlowchart({ ...source, lock:true })).toBe(false);
    expect(canConvertFlowchart({ ...source, host:'copy' })).toBe(false);
    expect(canConvertFlowchart({ ...source, webObject:{ kind:'embed', url:'https://example.org/' } })).toBe(false);
  });

  it('fits the original, follows the diamond slope and keeps its line label attached', () => {
    const { items, links } = flowchartDraft(source, graph);
    const [a, b, tag] = items;
    expect(a.shape).toBe('rhombus');
    expect(a.x).toBeCloseTo(44);
    expect(b.x + b.w).toBeCloseTo(796);
    expect(items.every(i => i.ly === 'layer' && !i.webObject)).toBe(true);
    const link = links[0];
    expect(link).toMatchObject({from:a.id, to:b.id, endTip:'triangle'});
    const route = () => linkShape(link, id => items.find(it => it.id === id))!.pts;
    expect(route()[0].x).toBeCloseTo(a.x + a.w*0.75);
    expect(route()[0].y).toBeCloseTo(route()[1].y);
    expect(tag).toMatchObject({type:'rect', joint:true, text:'Yes', color:'#ffffff', sc:'ink'});
    expect(link.inserts![0].id).toBe(tag.id);
    expect(pathAt(route(), link.inserts![0].t).p.x).toBeCloseTo(tag.x + tag.w/2);
    a.w *= 1.5;
    expect(route()[0].x).toBeCloseTo(a.x + a.w*0.75);
  });

  it('fits bilingual condition boxes on short lines without disabling breaks at crossings', () => {
    const board = new Board();
    const small = { ...source, w: 80, h: 20 };
    board.add(small);
    const labels = ['Да', 'НЕТ', 'yes', 'No', 'Отмена брони'];
    replaceFlowchart(board, small, { ...graph, edges: labels.map(text => ({ ...graph.edges[0], text })) });
    const get = (id: string) => board.get(id);
    const links = board.linkList();
    expect(links).toHaveLength(labels.length);
    for (const l of links) {
      expect(l.scaleWithZoom).toBe(true);
      const { id, t } = l.inserts![0], tag = get(id)!;
      expect(tag).toMatchObject({ type:'rect', joint:true, color:'#ffffff', sc:'ink' });
      expect(tag.w).toBeLessThan(40);
      const pad = textInsets(tag);
      expect(pad.bottom - pad.top).toBeCloseTo(tag.fs! / 14);
      expect(l.lw).toBeGreaterThanOrEqual(1.4);
      expect(l.tipScale).toBeLessThan(100);
      expect(spacedLink(l)).toBe(true);
      const shape = linkShape(l, get)!;
      const visible = insetLink(shape, l, get, 1, 1.7);
      expect(shape.pts.at(-1)!.x - visible.pts.at(-1)!.x).toBeCloseTo(1);
      const hole = lineGaps(board.list(), get, [l], [shape], small, 1, 1.7, null).get(l.id)![0];
      expect(hole.halfLength - tag.w/2).toBeCloseTo(1);
      board.update(l.to, { x: get(l.to)!.x + 5 });
      const next = pathAt(linkShape(board.getLink(l.id)!, get)!.pts, t).p;
      expect(center(get(id)!).x).toBeCloseTo(next.x);
      expect(center(get(id)!).y).toBeCloseTo(next.y);
    }
  });

  it('keeps internal captions with the frame, including after raising older converted frames', () => {
    const group = { ...box('S','frame',0,0,400,100,'Group'), members:['A','B'] };
    const outside = box('C','rect',420,0,100,50,'Next');
    const { items, links } = flowchartDraft(source, { ...graph, nodes:[group,...graph.nodes,outside],
      edges:[graph.edges[0], { ...graph.edges[0], to:'C', text:'Outside', xy:[75,25,415,25] }] });
    const [frame] = items;
    const label = links[0].inserts![0].id, other = links[1].inserts![0].id;
    expect(frame.members).toContain(label);
    expect(frame.members).not.toContain(other);
    const board = new Board();
    try {
      const oldMembers = frame.members!.filter(id => id !== label);
      for (const item of items) board.add(item === frame ? { ...frame, members:oldMembers } : item);
      for (const link of links) board.addLink(link);
      const moving = carried(board, [board.get(frame.id)!], board.list());
      expect(moving.has(label)).toBe(true);
      expect(moving.has(other)).toBe(false);
      const before = center(board.get(label)!);
      let z = board.maxZ();
      board.transact(() => {
        for (const [id, p] of moving) board.update(id, { z:++z, x:p.x+100, y:p.y+50 });
      });
      const order = stacked(board, board.list()).map(it => it.id);
      expect(order.indexOf(label)).toBeGreaterThan(order.indexOf(frame.id));
      expect(center(board.get(label)!).x).toBeCloseTo(before.x+100);
      expect(center(board.get(label)!).y).toBeCloseTo(before.y+50);
      expect(oldMembers).not.toContain(label);
    } finally { board.doc.destroy(); }
  });

  it('pins off-centre ends to the rounded cap and retains a detour around another row', () => {
    const pill = { ...box('A', 'stadium', 0, 0, 100, 40, 'Start'), radius: 20 };
    const { items, links } = flowchartDraft(source, { ...graph, nodes: [
      pill, box('mid','square',150,0,100,40,'Avoid'), box('B','square',300,60,100,40,'End'),
    ], edges: [{ ...graph.edges[0], text:'', xy:[92,4,120,4,120,80,290,80] }] });
    const route = linkShape(links[0], id => items.find(it => it.id === id))!.pts;
    const unit = items[0].w / 100;
    expect(route[0].x).toBeCloseTo(items[0].x + 92 * unit);
    expect(route[0].y).toBeCloseTo(items[0].y + 4 * unit);
    expect(route[1].x).toBeCloseTo(items[0].x + 120 * unit);
    expect(route[2].x).toBeLessThan(items[1].x);
  });

  it('reroutes elbow connectors on resize and keeps loop bends and line ends', () => {
    const link = { ...graph.edges[0], type:'double_arrow_point', stroke:'dotted', text:'' };
    const { items, links } = flowchartDraft(source, { ...graph, edges: [
      { ...link, xy:[100,50,200,50,200,25,300,25] },
      { ...link, to:'A', type:'arrow_open', xy:[30,100,30,120,70,120,70,100] },
    ] });
    expect(links[0]).toMatchObject({ style:'elbow', heads:'both', dash:true, color:'ink' });
    expect(links[0].via).toBeUndefined();
    expect(links[1].via).toHaveLength(2);
    expect(links[1].heads).toBe('none');
    const route = () => linkShape(links[0], key => items.find(it => it.id === key))!.pts;
    const bend = route()[1].x;
    items[0].w += 40;
    expect(route()[1].x).toBeGreaterThan(bend);
  });

  it('replaces in a single step, preserves external connectors and parent frame, then undoes and redoes', () => {
    const board = new Board();
    board.add({type:'frame', id:'frame', x:0, y:0, z:0, w:950, h:400, members:[source.id]});
    board.add(source);
    board.add({type:'ellipse', id:'peer', x:910, y:80, z:10, w:70, h:70});
    board.addLink({id:'outside', from:source.id, to:'peer'});
    const ids = replaceFlowchart(board, source, graph);
    expect(ids).toHaveLength(4);
    expect(board.get(source.id)).toBeUndefined();
    expect(board.get('frame')!.members).toEqual(ids.slice(0,3));
    expect(board.getLink('outside')!.from).toBe(ids[1]);
    expect(board.getLink(ids[3])!.inserts![0].id).toBe(ids[2]);
    board.undo();
    expect(board.get(source.id)?.webObject).toEqual(source.webObject);
    expect(board.get('frame')!.members).toEqual([source.id]);
    expect(board.getLink('outside')!.from).toBe(source.id);
    expect(board.list()).toHaveLength(3);
    board.redo();
    expect(board.linkList()).toHaveLength(2);
    expect(board.get(ids[0])?.shape).toBe('rhombus');
  });

  it('keeps compound contours, captions and subgraph membership together across resizing', () => {
    const doc = box('shape','docs',20,20,50,50,'File');
    doc.parts.push({xy:[25,15,75,15,75,65,25,65], paint:'fill'});
    const frame = { ...box('team','frame',0,0,100,100,'Team'), members:['shape'], tx:65, ty:10 };
    const {items:[group,it,title]} = flowchartDraft(source, { ...graph, nodes:[frame,{...doc,tx:45,ty:45}], edges:[] });
    expect(group.members).toEqual([it.id, title.id]);
    expect(group).toMatchObject({ hideFrameTitle:true, text:'Team' });
    expect(title).toMatchObject({ type:'text', text:'Team', fs:group.fs, autoWidth:true });
    expect(center(title).x).toBeCloseTo(group.x + group.w * 0.65);
    expect(center(title).y).toBeCloseTo(group.y + group.h * 0.1);
    expect(it.vectorParts).toHaveLength(2);
    expect(it.vectorParts![1].xy[2]).toBe(1);
    expect(it.text).toBe('File');
    const pad = textInsets(it);
    expect((it.w + pad.left - pad.right)/2/it.w).toBeCloseTo(25/55);
    it.w *= 2;
    const next = textInsets(it);
    expect((it.w + next.left - next.right)/2/it.w).toBeCloseTo(25/55);
  });

  it('leaves the source intact for unknown references or invalid geometry', () => {
    const b = new Board();
    b.add(source);
    for (const bad of [{...graph, edges:[{...graph.edges[0], to:'missing'}]},
      {...graph,nodes:[graph.nodes[0],graph.nodes[0]]}, {...graph,w:NaN}, {...graph,nodes:[]}]) {
      expect(() => replaceFlowchart(b,source,bad)).toThrow();
      expect(b.list()).toHaveLength(1);
      expect(b.get(source.id)?.webObject).toEqual(source.webObject);
    }
  });
});
