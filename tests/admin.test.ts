import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { createServer, IncomingMessage, ServerResponse } from 'node:http';
import { Socket } from 'node:net';
import { WebSocket } from 'ws';
import * as Y from 'yjs';
import * as encoding from 'lib0/encoding';
import * as sync from 'y-protocols/sync';
import { Admin } from '../server/admin';
import { Access } from '../server/access';
import { Feedback } from '../server/feedback';

let dir: string, policy: Admin;
const key = randomBytes(32).toString('hex');
const owner = { id:'a'.repeat(24), admin:true };
const user = { id:'b'.repeat(24), admin:false };
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'plan-access-'));
  policy = new Admin(dir,key);
});
afterEach(() => { vi.useRealTimers(); rmSync(dir,{ recursive:true, force:true }); });

function guest(p: Admin) {
  const req = new IncomingMessage(new Socket());
  req.headers = { origin:'https://app.test',host:'app.test' };
  const res = new ServerResponse(req);
  const u = p.identify(req,res)!;
  const cookie = () => [res.getHeader('Set-Cookie') as string | string[]].flat().map(v => v.split(';')[0]).join('; ');
  req.headers.cookie = cookie();
  return { req, res, u, cookie };
}

it('requires a server secret, binds the admin session to a browser and revokes it', () => {
  const {req,res,u,cookie} = guest(policy);
  expect(new Admin(dir).login(u,key,res)).toBe(403);
  expect(policy.login(u,'incorrect',res)).toBe(403);
  expect(policy.update(u,{setting:'paused',value:true})).toBe(false);
  expect(policy.login(u,key,res)).toBe(200);
  expect(String(res.getHeader('Set-Cookie'))).toContain('HttpOnly; SameSite=Strict');
  expect(String(res.getHeader('Set-Cookie'))).toContain('Secure');
  req.headers.cookie = cookie();
  const admin = new Admin(dir,key).identify(req)!;
  expect(admin.admin).toBe(true);
  expect(new Admin(dir,'z'.repeat(32)).identify(req)?.admin).toBe(false);
  const other = guest(policy);
  other.req.headers.cookie += '; ' + cookie().split('; ')[1];
  expect(policy.identify(other.req)?.admin).toBe(false);
  policy.logout(admin,req,res);
  expect(policy.identify(req)?.admin).toBe(false);
});

it('freezes one operation, escalates repeated events, expires and respects manual overrides', () => {
  vi.useFakeTimers();
  policy.visit(user,'Guest');
  for (const op of ['feedback','create','history'] as const) {
    expect(policy.take(user,op,1)).toBe(true);
    expect(policy.take(user,op,1)).toBe(false);
    expect(policy.blocked(user,op)).toBe(true);
    expect(policy.blocked(user,'sync')).toBe(op === 'history');
  }
  expect(policy.blocked(owner,'sync')).toBe(false);
  vi.advanceTimersByTime(16*60_000);
  expect(policy.blocks(user.id)).toEqual([]);
  const change = {id:user.id,scope:'uploads',freeze:true};
  expect(policy.update(owner, change)).toBe(true);
  const restored = new Admin(dir,key);
  expect(restored.blocked(user,'uploads')).toBe(true);
  expect(restored.update(owner,{...change,freeze:false})).toBe(true);
  expect(restored.blocked(user,'uploads')).toBe(false);
  expect(restored.update(owner,{quota:'board',value:-9})).toBe(false);
  expect(restored.update(owner,{setting:'auto',value:false})).toBe(true);
  expect(restored.take(user,'feedback',0)).toBe(false);
  expect(restored.blocks(user.id)).toEqual([]);
});

it('paginates feedback, rate limits authors and restricts moderation', () => {
  const feed = new Feedback(policy,new Y.Doc());
  const add = {action:'add',category:'general',text:'hello'};
  for (let i=0;i<42;i++) expect(feed.handle(owner,add)).toBe(200);
  for (let i=0;i<5;i++) expect(feed.handle(user,add)).toBe(200);
  expect(feed.handle(user,add)).toBe(429);
  const page = feed.handle(user,{action:'list'}) as {items:{id:string}[];total:number};
  expect(page.total).toBe(47);
  expect(page.items.length).toBe(40);
  const id = page.items[0].id;
  const other = {...user,id:'c'.repeat(24)};
  expect(feed.handle(other,{action:'delete',id})).toBe(403);
  expect(feed.handle(other,{action:'hide',id})).toBe(403);
  expect(feed.handle(owner,{action:'hide',id})).toBe(200);
  expect(feed.handle(other,{action:'list'})).toMatchObject({total:46});
  expect(feed.handle(owner,{action:'delete',id})).toBe(200);
});

it('checks live board writes, history, origin and reserved rooms on the server', () => {
  const a = new Access(dir,new Map(),()=>({doc:new Y.Doc(), conns:new Map()}),true);
  const p = a.policy;
  const {req,u} = guest(p);
  p.visit(u,'Jane');
  const ws = { readyState:1, OPEN:1, close:vi.fn(), once:vi.fn() } as unknown as WebSocket;
  expect(a.connect(req,ws,'feedback-v1')).toBe(false);
  req.headers.origin = 'https://unrelated.test';
  expect(a.connect(req,ws,'example')).toBe(false);
  req.headers.origin = 'https://app.test';
  expect(a.connect(req,ws,'example')).toBe(true);
  const board = new Y.Doc();
  const frame = (field:string, value:string) => {
    const doc = new Y.Doc();
    doc.getMap('items').set(field,value);
    const e = encoding.createEncoder();
    encoding.writeVarUint(e,0);
    sync.writeUpdate(e,Y.encodeStateAsUpdate(doc));
    return encoding.toUint8Array(e).slice().buffer;
  };
  const edit = frame('text','hello');
  expect(a.accept(ws,board,edit)).toBe(true);
  p.update(owner,{setting:'uploads',value:false});
  expect(a.accept(ws,board,frame('src','data:image/png;base64,AAA'))).toBe(false);
  expect(a.accept(ws,board,edit)).toBe(true);
  req.method = 'DELETE';
  expect(a.history(req,'example')).toBe(false);
  p.update(owner,{setting:'readOnly',value:true});
  expect(a.accept(ws,board,edit)).toBe(false);
  p.update(owner,{setting:'paused',value:true});
  expect(ws.close).toHaveBeenCalled();
  expect(a.connect(req,ws,'example')).toBe(false);
  expect(a.history(req,'example')).toBe(false);
});

it('keeps two guest browsers separate, revokes writes immediately and resumes without a reload', async () => {
  const secret = randomBytes(32).toString('hex');
  vi.stubEnv('PLAN_ADMIN_KEY',secret);
  const a = new Access(dir,new Map(),()=>({doc:new Y.Doc(),conns:new Map()}),false);
  vi.unstubAllEnvs();
  const server = createServer((req,res) => void a.http(req,res,req.url!));
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const addr = server.address();
  if (!addr || typeof addr === 'string') throw new Error('No server address');
  const origin = 'http://127.0.0.1:' + addr.port;
  const browser = () => {
    const jar = new Map<string,string>();
    return async (method:string,data:object = {}, foreign = false) => {
      const r = await fetch(origin + '/__plan_access/' + method, {
        method:'POST', body:JSON.stringify(data), headers:{
          origin:foreign ? 'https://other.test' : origin, 'content-type':'application/json',
          cookie:[...jar.values()].join('; '),
        },
      });
      for (const header of r.headers.getSetCookie()) jar.set(header.split('=')[0],header.split(';')[0]);
      return { status:r.status, data:await r.json() };
    };
  };
  try {
    const control = browser(), visitor = browser(), colleague = browser();
    await control('session');
    const {data:{id}} = await visitor('session',{name:'Jane'});
    await colleague('session',{name:'Jane'});
    expect((await visitor('report')).status).toBe(403);
    expect((await control('login',{key:secret})).status).toBe(200);
    expect((await control('report')).data.online).toBe(2);
    const action = {id,scope:'feedback',freeze:true};
    expect((await control('change',action,true)).status).toBe(403);
    expect((await control('change',action)).status).toBe(200);
    expect((await visitor('session')).data.blocks[0].scope).toBe('feedback');
    const msg = {action:'add',text:'First post',category:'general'};
    expect((await visitor('feedback',msg)).status).toBe(403);
    expect((await colleague('feedback',msg)).status).toBe(200);
    expect((await control('change',{...action,freeze:false})).status).toBe(200);
    expect((await visitor('feedback',msg)).status).toBe(200);
    expect((await control('change',{setting:'paused',value:true})).status).toBe(200);
    expect((await visitor('feedback',msg)).status).toBe(403);
    expect((await control('change',{setting:'paused',value:false})).status).toBe(200);
    expect((await control('logout')).status).toBe(200);
    expect((await control('report')).status).toBe(403);
  } finally { server.close(); }
});

it('suspends only the overloaded activity across sessions without blaming an individual visitor', () => {
  vi.useFakeTimers();
  const other = { ...user, id:'c'.repeat(24) };
  expect(policy.capacity(user,'feedback',300)).toBe(true);
  expect(policy.capacity(other,'feedback')).toBe(false);
  expect(policy.blocked(user,'feedback')).toBe(true);
  expect(policy.blocked(owner,'feedback')).toBe(false);
  expect(policy.blocked(other,'sync')).toBe(false);
  expect(policy.blocks(other.id)).toEqual([]);
  expect(policy.report().surges).toMatchObject([{scope:'feedback',reason:'surge'}]);
  expect(policy.update(user,{scope:'feedback',resume:true})).toBe(false);
  expect(policy.update(owner,{scope:'feedback',resume:true})).toBe(true);
  expect(policy.capacity(other,'feedback')).toBe(true);
  expect(policy.capacity(user,'create',501)).toBe(false);
  vi.advanceTimersByTime(61000);
  expect(policy.blocked(user,'create')).toBe(false);
});
