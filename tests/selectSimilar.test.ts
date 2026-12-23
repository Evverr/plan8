import { describe, expect, it } from 'vitest';
import { similarLinkIds, similarShapeIds } from '../src/labs/selectSimilar';
import { FILLS, STROKE_COLORS, type Item, type Link } from '../src/model/types';

const badge: Item = { id:'1', type:'ellipse', x:10, y:20, w:24, h:24, z:0, color:'#1f2240', sc:'none',
  text:'1', gp:['left'], sequence:{ paper:'paper', role:'number' } };
const triangle: Item = { id:'t', type:'polygon', shape:'triangle', x:100, y:40, w:200, h:100, z:1, color:'green', sc:'blue' };

describe('Select similar lines', () => {
  const link: Link = { id:'l', from:'a', to:'b', color:'blue', style:'elbow', endTip:'triangle', dash:true };
  const matches = (sample: Link, variants: Partial<Link>[]) => similarLinkIds(sample, [
    sample, ...variants.map((patch, i) => ({ ...sample, ...patch, id:String(i) })),
  ], () => undefined);

  it('ignores routing points, length and direction, including a reversed pair of tips', () => {
    expect(matches(link, [
      { from:'d', to:'c', via:[{x:999,y:400}], heads:'start', startTip:'triangle', endTip:'bar' },
      { color:STROKE_COLORS.blue.toLowerCase(), lw:1.7, lo:1, dashLength:8, dashGap:6, tipScale:100 },
      { startTip:'dot' }, { heads:'both' }, { heads:'none' }, { endTip:'dot' }, { tipScale:120 },
    ])).toEqual(['l','0','1','2']);
    expect(matches({ ...link, heads:'both', startTip:'ring' }, [
      { startTip:'triangle', endTip:'ring' }, { endTip:'ring' }, { startTip:'dot' },
    ])).toEqual(['l','0']);
  });

  it('requires the same route type, colour, opacity, width and active dash pattern', () => {
    expect(matches(link, [
      { style:'straight' }, { style:'arc' }, { style:undefined }, { lw:2 }, { color:'green' }, { lo:.6 },
      { dash:false }, { dashGap:9 }, { dashLength:2 },
    ])).toEqual(['l']);
    expect(matches({ ...link, color:undefined, heads:'none', dash:false }, [
      { color:'gray', dashGap:9, dashLength:2, tipScale:170, startTip:'bar' }, { heads:undefined },
    ])).toEqual(['l','0']);
  });

  it('selects matching unlocked mind branches and excludes locked ones', () => {
    const branch: Link = { ...link, mind:'node', mindVirtual:true, heads:'none' };
    const locked = { ...branch, id:'locked', mind:'lock' };
    const get = (id: string) => id === 'lock' ? { ...badge, lock:true } : undefined;
    const lines = [branch, { ...branch, id:'next', mind:'other' }, locked];
    expect(similarLinkIds(branch,lines,get)).toEqual(['l','next']);
    expect(similarLinkIds(locked,lines,get)).toEqual([]);
  });

  it('compares standalone lines by effective width, ignoring their bounding boxes and rotations', () => {
    const line: Item = { id:'s', type:'ink', sharp:true, shapeLine:true, x:0, y:0, z:0, w:120, h:5, iw:120,
      color:'red', sw:2, inkHeads:'end', endTip:'ring', inkDash:true, dashGap:7 };
    const changes: Partial<Item>[] = [
      { w:600, iw:300, sw:1, rot:90, inkHeads:'start', startTip:'ring', color:STROKE_COLORS.red },
      { w:600 }, { inkStyle:'elbow' }, { ph:[1,1,2,2] }, { bends:[.4] }, { inkDash:false }, { dashGap:9 },
      { endTip:'dot' }, { inkHeads:undefined }, { shapeLine:'arrow' }, { sharp:false, shapeLine:undefined }, { lock:true },
    ];
    expect(similarShapeIds(line,[line, ...changes.map((patch,i) => ({ ...line, ...patch, id:String(i) }))])).toEqual(['s','0']);
  });
});

describe('Select similar', () => {
  it('selects just the numbers across groups and diagrams regardless of text, position or rotation', () => {
    const other = { ...badge, id:'2', text:'23', x:5000, rot:90, gp:['right'], sequence:{ ...badge.sequence!, paper:'other' } };
    expect(similarShapeIds(badge, [other, badge, { ...badge, id:'lane', type:'rect' },
      { ...badge, id:'3', color:'#1F2240', sequence:undefined, gp:undefined, so:0, sc:'red' }])).toEqual(['1','2','3']);
  });

  it('compares each dimension with the sample, without chaining matches', () => {
    expect(similarShapeIds(triangle, [triangle, { ...triangle, id:'a', w:194, h:103 },
      { ...triangle, id:'b', w:206, h:97 }, { ...triangle, id:'c', h:96.99 },
      { ...triangle, id:'d', w:207 }, { ...triangle, id:'e', shape:'star' },
      { ...triangle, id:'f', corners:4 }])).toEqual(['t','a','b']);
  });

  it('matches resolved paints and stroke properties, ignoring dormant settings', () => {
    const patches: Partial<Item>[] = [
      { color:FILLS.green, sc:STROKE_COLORS.blue, fo:1, so:1, sw:2, dashGap:20 },
      { color:'pink' }, { sc:'red' }, { sc:'none' }, { sw:3 }, { inkDash:true }, { so:.8 }, { fo:.2 },
    ];
    expect(similarShapeIds(triangle, [triangle, ...patches.map((patch,i) => ({ ...triangle, id:String(i), ...patch }))])).toEqual(['t','0']);
  });

  it('excludes hidden, locked and embedded parts, including descendants of locked frames', () => {
    const frame: Item = { ...triangle, type:'frame', id:'frame', members:['sub'], lock:true };
    const shown: Item[] = [badge, frame, { ...frame, id:'sub', members:['nested'], lock:false },
      { ...badge, id:'nested' }, { ...badge, id:'hidden', hid:true }, { ...badge, id:'locked', lock:true },
      { ...badge, id:'instance', host:'other' }, { ...badge, id:'tied', tie:'other' }];
    expect(similarShapeIds(badge, shown)).toEqual(['1']);
    expect(similarShapeIds(shown[3], shown)).toEqual([]);
  });

  it('does not confuse unrelated paths in the same size box', () => {
    const path = { ...triangle, shape:undefined, vx:[0,0, 1,0, 1,1] };
    expect(similarShapeIds(path, [path, { ...path, id:'copy', vx:[...path.vx] },
      { ...path, id:'other', vx:[0,0, 0,1, 1,1] }])).toEqual(['t','copy']);
  });
});
