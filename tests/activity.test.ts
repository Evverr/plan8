import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as Y from 'yjs';
import { ActivityLog, observeTools } from '../server/activity';
import { healthLevel } from '../server/health';
import { Admin } from '../server/admin';

let dir:string;
const owner = {id:'a'.repeat(24),admin:true}, guest = {id:'b'.repeat(24),admin:false};
beforeEach(()=>{
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-17T16:00:00Z'));
  dir = mkdtempSync(join(tmpdir(),'plan-activity-'));
});
afterEach(()=>{ vi.useRealTimers(); rmSync(dir,{recursive:true,force:true}); });

it('counts distinct browsers, one visit in two tabs, active time, calendar days, rolling week and all time',()=>{
  let log = new ActivityLog(dir);
  log.visit('a','Jane',true);
  for (let i=0;i<2;i++) {
    vi.advanceTimersByTime(10000);
    log.visit('a','Jane',true);
    log.visit('a','Jane',true);
  }
  log.visit('b','Jane',false);
  log.count('a',{shape:5});
  expect(log.overview().visitorsToday).toBe(2);
  expect(log.detail('a')?.today).toMatchObject({activeMs:20000,visits:1,shape:5});
  vi.advanceTimersByTime(31*60000);
  log.visit('a','Renamed',false);
  log.created('a','board1');
  log.flush();
  log = new ActivityLog(dir);
  expect(log.creator('board1')).toBe('a');
  expect(log.name('a')).toBe('Renamed');
  expect(log.detail('a')?.total).toMatchObject({visits:2,activeMs:20000,boards:1});
  vi.setSystemTime(new Date('2026-12-17T22:00:00Z'));
  expect(log.overview().visitorsToday).toBe(0);
  log.visit('a','Renamed',true);
  log.count('a',{sticky:3});
  expect(log.detail('a')?.today).toEqual({visits:1,sticky:3});
  expect(log.detail('a')?.week).toMatchObject({shape:5,sticky:3});
  vi.setSystemTime(new Date('2026-12-23T22:00:00Z'));
  expect(log.detail('a')?.week).toEqual({visits:1,sticky:3});
  expect(log.detail('a')?.total).toMatchObject({shape:5,sticky:3});
});

it('splits active time at midnight and expires idle profiles and board attribution',()=>{
  const log = new ActivityLog(dir);
  vi.setSystemTime(new Date('2026-12-17T21:59:55Z'));
  log.visit('a','Jane',true);
  log.created('a','demo');
  log.created('a','demo');
  vi.advanceTimersByTime(10000);
  log.visit('a','Jane',true);
  expect(log.detail('a')?.today.activeMs).toBe(5000);
  expect(log.detail('a')?.total).toMatchObject({activeMs:10000,boards:1});
  vi.setSystemTime(new Date('2027-04-17T21:59:55Z'));
  expect(log.has('a')).toBe(false);
  log.visit('a','Jane',true);
  expect(log.creator('demo')).toBeUndefined();
});

it('counts actual additions once, without persisting text or attachments',()=>{
  const log = new ActivityLog(dir);
  log.visit('guest','Sam');
  const source = new Y.Doc(), target = new Y.Doc();
  observeTools(target,(origin,counts)=>log.count(String(origin),counts));
  const items = source.getMap<Y.Map<unknown>>('items');
  for (const [id,values] of Object.entries({
    one:{type:'mind'}, two:{type:'mind',parent:'one'}, three:{type:'page',text:'private phrase'},
    four:{type:'image',src:'data:image/png;base64,QUJDRA=='}, five:{type:'ellipse'},
    six:{type:'rect',todo:[]},seven:{type:'frame',kb:[]},eight:{type:'sticky'},
  })) items.set(id,new Y.Map<unknown>(Object.entries(values)));
  source.getMap('links').set('line',new Y.Map());
  const send = ()=>Y.applyUpdate(target,Y.encodeStateAsUpdate(source),'guest');
  send(); send();
  items.get('three')!.set('text','changed');
  items.get('four')!.set('x',123);
  send();
  expect(log.detail('guest')?.total).toEqual({visits:1,mind:1,node:1,page:1,shape:1,image:1,
    uploads:1,bytes:4,todo:1,kanban:1,sticky:1,link:1});
  log.flush();
  expect(readFileSync(join(dir,'plan-access.json.activity'),'utf8')).not.toMatch(/private phrase|QUJDRA==|changed/);
});

it('keeps existing browsers when admissions are closed and does not admit rejected visitors on retry',()=>{
  const p = new Admin(dir);
  const newcomer = {...guest,id:'c'.repeat(24)};
  p.visit(guest,'Ana');
  expect(p.update(guest,{setting:'closed',value:true})).toBe(false);
  expect(p.update(owner,{setting:'closed',value:true})).toBe(true);
  const reload = new Admin(dir);
  reload.visit(newcomer,'Ana');
  expect(reload.blocked(newcomer,'all')).toBe(true);
  expect(reload.blocked(newcomer,'sync')).toBe(true);
  expect(reload.blocked(guest,'all')).toBe(false);
  expect(reload.blocked(owner,'all')).toBe(false);
  expect(reload.report().visitorsToday).toBe(1);
  reload.update(owner,{setting:'closed',value:false});
  reload.visit(newcomer,'Ana');
  expect(reload.report().visitorsToday).toBe(2);
});

it('reports recent issues and recovers when the interval expires',()=>{
  expect(healthLevel(10,20,0,false)).toBe('green');
  expect(healthLevel(80,20,0,false)).toBe('yellow');
  expect(healthLevel(0,95,0,false)).toBe('red');
  expect(healthLevel(0,0,0,true)).toBe('red');
  const p = new Admin(dir);
  p.visit(guest,'Ana');
  p.excess(guest,'feedback','rate');
  expect(p.recent).toBe(1);
  vi.advanceTimersByTime(61000);
  expect(p.recent).toBe(0);
  expect(p.activity.detail(guest.id)?.total.violations).toBe(1);
});
