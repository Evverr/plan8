import { expect, it } from 'vitest';
import { hitLink, inkPoints, linkShape, linkTrack } from '../src/canvas/geometry';
import { cornerLimit, cornerSizes, roundedRoute } from '../src/labs/lineCorners';
import { cornerHandles } from '../src/labs/lineCornerHandles';
import { Board } from '../src/model/board';
import type { Item, Link } from '../src/model/types';

const loop = [{x:0,y:0},{x:150,y:0},{x:150,y:120},{x:0,y:120}];

it('preserves old bends and rounds a return into a semicircle at any size', () => {
  expect(cornerSizes(loop, {}).radii).toEqual([10,10]);
  const { radii } = cornerSizes(loop, { elbowRadius:'max' });
  expect(radii).toEqual([60,60]);
  const arc = roundedRoute(loop, radii).slice(1,-1);
  for (const p of arc) expect(Math.hypot(p.x-90, p.y-60)).toBeCloseTo(60);
  expect(cornerSizes(loop.map(p => ({x:p.x,y:2*p.y})), { elbowRadius:'max' }).radii).toEqual([120,120]);
  expect(cornerSizes(loop.slice(0,3), { elbowRadius:'max' }).radii).toEqual([120]);
});

it('lets one bend take the remaining space without overlapping the other', () => {
  const { legs, radii } = cornerSizes(loop, { elbowRadius:40, elbowCorners:[null,5] });
  expect(radii).toEqual([40,5]);
  expect(cornerLimit(legs,radii,0,false)).toBe(115);
  expect(cornerLimit(legs,radii,0,true)).toBe(60);
  expect(cornerSizes(loop,{ elbowCorners:[115,5] }).radii).toEqual([115,5]);
  expect(cornerSizes(loop,{ elbowCorners:[260,190] }).radii).toEqual([60,60]);
  expect(roundedRoute(loop,[0,0])).toEqual(loop);
});

it('keeps the controls of a short self-message separate even at fit-to-board zoom', () => {
  const small = [{x:0,y:0},{x:45,y:0},{x:45,y:20},{x:0,y:20}];
  for (const z of [.37,1,2,5]) {
    const [a,b] = cornerHandles(small,{ elbowRadius:'max' }, z);
    expect((b.handle.y-a.handle.y)*z).toBeGreaterThan(14);
  }
  expect(cornerHandles(small.slice(0,2),{},1)).toEqual([]);
});

it('picks the visible circular arc and ignores the old square vertex', () => {
  const b = new Board(), get = (id:string) => b.get(id);
  b.add({id:'lane', x:-2,y:0,w:2,h:120,z:0,type:'rect',contourLinks:true});
  const link: Link = {id:'L',from:'lane',to:'lane',style:'elbow',fromSide:'right',toSide:'right',
    fromAt:0,toAt:1,via:loop.slice(1,-1),elbowRadius:'max'};
  const shape = linkShape(link,get)!;
  const point = linkTrack(link,shape.pts,2)[5];
  expect(hitLink([link],get,point,2)).toBe(link);
  expect(hitLink([link],get,shape.pts[1],2)).toBeNull();
  b.addLink(link);
  b.beginGesture();
  b.updateLink('L',{elbowCorners:[12]});
  b.updateLink('L',{elbowCorners:[0]});
  b.endGesture();
  expect(b.getLink('L')?.elbowCorners).toEqual([0]);
  b.undo();
  expect(b.getLink('L')?.elbowCorners).toBeUndefined();
  expect(b.getLink('L')?.elbowRadius).toBe('max');
});

it('rounds the two turns of a standalone elbow separately without moving either end', () => {
  const line: Item = {id:'i',type:'ink',x:0,y:0,z:0,w:400,h:120,sharp:true,shapeLine:true,
    pts:[0,0,400,120],inkStyle:'elbow',elbowCorners:[0,70]};
  const path = inkPoints(line);
  expect(path[0]).toEqual({x:0,y:0});
  expect(path.at(-1)).toEqual({x:400,y:120});
  expect(path).toContainEqual({x:200,y:0});
  expect(path).not.toContainEqual({x:200,y:120});
});
