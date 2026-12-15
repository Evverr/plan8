import { expect, it } from 'vitest';
import { swatchStyle } from '../src/ui/ColorChoices';

it('adds an inner edge only when all three channels are near white', () => {
  for (const color of ['#fff', '#FFFFFF', '#FAFBFF', 'rgb(250, 255, 254)']) {
    expect(swatchStyle(color).boxShadow).toContain('inset');
  }
  for (const color of ['#f9ffff', '#ffff00', 'transparent', 'rgb(250, 249, 255)']) {
    expect(swatchStyle(color).boxShadow).toBeUndefined();
  }
});
import { CANVAS_PALETTE, ICON_COLORS, type Item } from '../src/model/types';
import { MIND_FILLS, MIND_STROKES, mindColorsVisible, mindOutlineVisible, mindEdgeColor, branchColor, mindFillKey, mindStrokeKey, mindFillPatch, displayedMindFill, paintMindFill, fillOpacity } from '../src/model/mind';
import { STAGE_COLORS, STAGE_TINTS } from '../src/labs/kanban';

const root = { id: 'root', type: 'mind' } as Item;
const get = (id: string) => id === root.id ? root : undefined;

it('pairs light mind fills with strong edges on both levels', () => {
  for (const [key, light, strong] of CANVAS_PALETTE) {
    expect(ICON_COLORS[key]).toBe(strong);
    expect(STAGE_TINTS[key]).toBe(light);
    if (key === 'graphite') continue;
    for (const node of [root, { ...root, id: 'child', parent: root.id }]) {
      const painted = { ...node, ...mindFillPatch(node, key) };
      expect(mindFillKey(painted, get)).toBe(key);
      expect(mindStrokeKey(painted, get)).toBe(key);
      expect(mindEdgeColor(painted, get)).toBe(strong);
      if (key === 'yellow' || key === 'gray' || key === 'teal') expect(branchColor(painted, get)).not.toBe(strong);
      else expect(branchColor(painted, get)).toBe(strong);
      expect(branchColor({ ...painted, sc: '#123456' }, get)).toBe('#123456');
    }
  }
  expect(STAGE_COLORS).toEqual(CANVAS_PALETTE.map(([key]) => key));
});
it('keeps previously saved custom fills and branch colours', () => {
  expect(mindFillKey({...root,color:'#123456'},get)).toBe('#123456');
  const child = {...root,id:'child',parent:root.id,fc:'#abcdef',color:'#654321'};
  expect(mindFillKey(child,get)).toBe('#abcdef');
  expect(branchColor(child,get)).toBe('#654321');
});

it('toggles outlines and fills independently on the whole map', () => {
  const child = {...root,id:'child',parent:root.id,fc:'red',sc:'blue'};
  expect(mindColorsVisible(root)).toBe(false);
  expect(mindOutlineVisible(root,child,get)).toBe(false);
  expect(mindColorsVisible({...root,hideMindColors:false})).toBe(true);
  expect(mindOutlineVisible({...root,hideMindColors:false},child,get)).toBe(false);
  expect(mindOutlineVisible({...root,hideMindOutline:false},child,get)).toBe(true);
  expect(mindColorsVisible({...root,hideMindOutline:false})).toBe(false);
});
it('omits graphite from both mind palettes and automatic colours', () => {
  for (const row of [MIND_FILLS,MIND_STROKES]) {
    expect(row).toHaveLength(9);
    expect(row.map(([key])=>key)).not.toContain('graphite');
  }
  expect(mindFillKey({...root,color:'graphite'},get)).not.toBe('graphite');
  expect(mindStrokeKey({...root,sc:'graphite'},get)).not.toBe('graphite');
});

it('matches automatic cards to the incoming branch at every depth', () => {
  const nodes = new Map<string,Item>();
  const lookup = (id:string) => nodes.get(id);
  for (let depth=0;depth<15;depth++) {
    const node = {...root,id:String(depth),parent:depth ? String(depth-1) : undefined};
    nodes.set(node.id,node);
    const key = mindFillKey(node,lookup);
    expect(['blue','purple','pink','orange','red','green']).toContain(key);
    expect(branchColor(node,lookup)).toBe(CANVAS_PALETTE.find(([k])=>k===key)?.[2]);
  }
  expect(mindFillKey({...root,sc:'green'},get)).toBe('green');
  expect(mindFillKey({...root,sc:'teal'},get)).toBe('blue');
});

it.each([true, false])('keeps manual mind fills independent of branch colours (round %s)', mrd => {
  const map = { ...root, mrd };
  const lookup = (id: string) => id === map.id ? map : undefined;
  const node = { ...root, id: 'child', parent: map.id, fo: 0.63 };
  expect(displayedMindFill(node, lookup)).toBe('#ffffff');
  expect(fillOpacity(map)).toBe(0.95);
  const painted = { ...node, ...paintMindFill(node, '#123456', lookup) };
  expect(displayedMindFill(painted, lookup)).toBe('#123456');
  expect(fillOpacity(painted)).toBe(0.63);
  expect(branchColor(painted, lookup)).toBe(branchColor(node, lookup));
  map.hideMindColors = false;
  expect(displayedMindFill(painted, lookup)).toBe(mindFillKey(node, lookup));
  const recoloured = { ...painted, ...paintMindFill(painted, 'red', lookup) };
  expect(displayedMindFill(recoloured, lookup)).toBe('red');
  expect(branchColor(recoloured, lookup)).toBe(branchColor(node, lookup));
  map.hideMindColors = true;
  expect(displayedMindFill(painted, lookup)).toBe('#123456');
  map.mnb = true;
  expect(displayedMindFill(painted, lookup)).toBe('none');
});
