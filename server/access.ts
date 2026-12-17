import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { WebSocket } from 'ws';
import * as Y from 'yjs';
import * as decoding from 'lib0/decoding';
import { Admin, type Principal } from './admin';
import { Feedback, feedName, privateRoom } from './feedback';
import { MB, endpoint, type Status } from '../src/labs/accessTypes';

type Room = { doc: Y.Doc; conns: Map<WebSocket, Set<number>> };
type Client = { user: Principal; req: IncomingMessage; room: string };
const valid = (name: string) => /^[A-Za-z0-9_-]{1,64}$/.test(name) && !privateRoom(name);

function diskStats(dir: string) {
  let bytes = 0, boards = 0;
  const scan = (root: string) => {
    for (const e of fs.readdirSync(root, { withFileTypes: true })) {
      const file = path.join(root, e.name);
      if (e.isDirectory()) scan(file);
      if (e.isFile()) {
        bytes += fs.statSync(file).size;
        if (root === dir && e.name.endsWith('.bin') && valid(e.name.slice(0,-4))) boards++;
      }
    }
  };
  scan(dir);
  return { bytes, boards };
}

export class Access {
  readonly policy: Admin;
  private readonly clients = new Map<WebSocket, Client>();
  private readonly sizes = new WeakMap<Y.Doc, number>();
  private readonly feed: Feedback;
  private cached?: { bytes: number; boards: number; at: number };
  constructor(private dir: string, private rooms: Map<string, Room>, getRoom: (name: string) => Room,
      private secure = process.env.RENDER === 'true') {
    this.policy = new Admin(dir, process.env.PLAN_ADMIN_KEY, secure);
    this.feed = new Feedback(this.policy, getRoom(feedName).doc);
    this.policy.onChange(() => {
      for (const [ws, c] of this.clients) {
        if (this.policy.blocked(c.user, 'sync') || c.user.admin !== !!this.policy.identify(c.req)?.admin) ws.close(4003);
      }
    });
  }

  private sameOrigin(req: IncomingMessage) {
    return req.headers.origin === (this.secure ? 'https://' : 'http://') + req.headers.host;
  }
  private exists(name: string) {
    return this.rooms.has(name) || fs.existsSync(path.join(this.dir, name + '.bin'));
  }
  private canCreate(u: Principal) {
    return u.admin || (!this.policy.settings.readOnly && !this.policy.blocked(u, 'create'));
  }

  async http(req: IncomingMessage, res: ServerResponse, pathname: string) {
    const p = this.policy;
    const reply = (answer: number | object) => {
      if (res.writableEnded) return;
      const code = typeof answer === 'number' ? answer : 200;
      res.writeHead(code, { 'Content-Type':'application/json', 'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff' });
      res.end(JSON.stringify(typeof answer === 'number' ? { ok: code === 200 } : answer));
    };
    if (!this.sameOrigin(req) || req.method !== 'POST' || req.headers['content-type'] !== 'application/json') return reply(403);
    if (!this.policy.allow('http', 12000)) return reply(429);
    const route = pathname.slice(endpoint.length);
    let data: Record<string,unknown>;
    try {
      if (Number(req.headers['content-length']) > 8192) return reply(413);
      let body = '';
      req.setEncoding('utf8');
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 8192) return reply(413);
      }
      data = JSON.parse(body);
      if (!data || typeof data !== 'object' || Array.isArray(data)) return reply(400);
    } catch { return reply(400); }
    const known = p.identify(req);
    if (!known && (route !== 'session' || !p.allow('issuance', 300))) return reply(403);
    const u = known ?? p.identify(req, res)!;
    if (!p.allow(u.id + ':http', 240)) return reply(429);
    if (route === 'login') return reply(p.login(u, data.key, res));
    if (route === 'session') {
      p.visit(u, data.name);
      const state: Status = { id:u.id, admin:u.admin, configured:p.configured, settings:p.settings, quotas:p.quotas,
        blocks:u.admin ? [] : p.blocks(u.id) };
      if (!u.admin && p.surges.length) state.settings = { ...p.settings,
        ...Object.fromEntries(p.surges.map(b => [b.scope,false])) };
      if (typeof data.board === 'string' && valid(data.board) && !this.exists(data.board) && !this.canCreate(u)) state.board = 'create';
      return reply(state);
    }
    if (route === 'feedback' && !p.blocked(u,'all')) return reply(this.feed.handle(u,data));
    if (!u.admin) return reply(403);
    if (route === 'logout') { p.logout(u,req,res); return reply(200); }
    if (route === 'change') return reply(p.update(u,data) ? 200 : 400);
    if (route !== 'report') return reply(404);
    if (!this.cached || this.cached.at < Date.now() - 10000) this.cached = { ...diskStats(this.dir), at:Date.now() };
    const active = [...this.rooms.values()].filter(r => r.conns.size).length;
    return reply({ ...p.report(), active, bytes:this.cached.bytes, boards:this.cached.boards, today:this.feed.today() });
  }

  history(req: IncomingMessage, name: string) {
    const u = this.policy.identify(req);
    if (!u || !valid(name) || this.policy.blocked(u, 'history')) return false;
    if (req.method !== 'GET' && !this.sameOrigin(req)) return false;
    if (req.method === 'DELETE') return u.admin;
    if (req.method !== 'GET' && this.policy.settings.readOnly && !u.admin) return false;
    return this.policy.take(u, 'history', 90) &&
      (req.method !== 'POST' || this.policy.allow(u.id + ':snapshots', 10) || this.policy.excess(u,'history','rate'));
  }

  connect(req: IncomingMessage, ws: WebSocket, room: string) {
    const p = this.policy, u = p.identify(req);
    if (!u || !valid(room) || !this.sameOrigin(req) || p.blocked(u,'sync')) return false;
    if (!u.admin && (this.clients.size >= 500 || !p.allow(u.id + ':connections', 90) ||
      [...this.clients.values()].filter(c => c.user.id === u.id).length >= 25)) return p.excess(u,'sync','rate');
    if (!this.exists(room) && (!this.canCreate(u) || !p.take(u,'create',p.quotas.create) ||
      !p.capacity(u,'create'))) return false;
    this.clients.set(ws, { req, user:u, room });
    ws.once('close', () => this.clients.delete(ws));
    return true;
  }

  measure(doc: Y.Doc, size: number) { this.sizes.set(doc, size); }

  // Validate before handing an update to Yjs. Never apply and then undo a denied write.
  accept(ws: WebSocket, doc: Y.Doc, data: ArrayBuffer) {
    const c = this.clients.get(ws), p = this.policy;
    if (!c || ws.readyState !== ws.OPEN) return false;
    const u = c.user;
    if (u.admin && !p.identify(c.req)?.admin) return false;
    if (!p.take(u,'sync', 2400, 10000)) return false;
    const d = decoding.createDecoder(new Uint8Array(data));
    const type = decoding.readVarUint(d);
    if (type === 1) return data.byteLength <= 256 * 1024 || p.excess(u,'sync','size');
    if (type !== 0) return false;
    const kind = decoding.readVarUint(d);
    if (kind === 0) return data.byteLength <= MB && (u.admin ||
      p.allow(u.id + ':handshakes', 120) || p.excess(u,'sync','rate'));
    if (kind !== 1 && kind !== 2) return false;
    const update = decoding.readVarUint8Array(d);
    if (update.length === 2 && !update[0] && !update[1]) return true;
    if (!u.admin && p.settings.readOnly) return false;
    let total = this.sizes.get(doc) ?? Y.encodeStateAsUpdate(doc).length;
    const max = p.quotas.board * MB;
    if (total + update.length > max) total = Y.encodeStateAsUpdate(doc).length;
    if (total + update.length > max) {
      return p.excess(u,'sync','size');
    }
    if (!u.admin && !p.allow(u.id + ':bytes', 128 * MB, 60000, data.byteLength)) return p.excess(u,'sync','rate');
    // File data lives in the item's Y.Map, including a full Word attachment or audio note.
    const disabled = p.blocked(u,'uploads');
    if (disabled || update.length > p.quotas.uploads * MB || Buffer.from(update.buffer,update.byteOffset,update.length).includes('data:')) {
      let attachment = false;
      for (const item of Y.decodeUpdate(update).structs) {
        if (!(item instanceof Y.Item) || item.content instanceof Y.ContentString) continue;
        for (const value of item.content.getContent()) {
          if (typeof value !== 'string' || !(value.startsWith('data:') || item.parentSub === 'src' || item.parentSub === 'doc')) continue;
          if (disabled) return false;
          attachment = true;
          if (value.length > p.quotas.uploads * MB * 4 / 3 + 256) return p.excess(u, 'uploads','size');
        }
      }
      if (attachment && (!p.take(u,'uploads',60) || !p.capacity(u,'uploads',update.length))) return false;
    }
    this.sizes.set(doc, total + update.length);
    return true;
  }
}
