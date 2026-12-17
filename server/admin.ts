import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { defaults, limits, operations, type Scope, type Visitor, type Block, type Dashboard,
  type Operation, type Settings, type Quotas } from '../src/labs/accessTypes';

const minute = 60_000;
const token = () => randomBytes(32).toString('hex');
const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const equal = (a: string, b: string) => timingSafeEqual(Buffer.from(digest(a)), Buffer.from(digest(b)));
const day = 86400_000;
export type Principal = { id: string; admin: boolean };
type Bucket = { n: number; end: number };
type State = {
  surges?: Block[]; settings: Settings; quotas: Quotas; events: Dashboard['events'];
  frozen: Record<string, { name: string; blocks: Block[] }>;
  sessions: { proof: string; expires: number }[];
};

// Single Render instance. The secret is never stored in the browser or in the state file.
export class Admin {
  readonly file: string;
  readonly configured: boolean;
  private state: State;
  private readonly seed: string;
  private readonly visitors = new Map<string, Visitor>();
  private readonly counts = new Map<string, Bucket>();
  private denied = 0;
  private changed: () => void = () => {};
  constructor(dir: string, private key = '', private secure = true) {
    this.file = path.join(dir, 'plan-access.json');
    this.configured = key.trim().length >= 32;
    const file = path.join(dir, 'plan-visitor.key');
    if (!fs.existsSync(file)) fs.writeFileSync(file, token(), { mode: 0o600, flag: 'wx' });
    this.seed = fs.readFileSync(file, 'utf8');
    this.state = fs.existsSync(this.file) ? JSON.parse(fs.readFileSync(this.file, 'utf8')) : {
      settings: { ...defaults }, quotas: { feedback: 5, create: 10, uploads: 20, board: 50 },
      events: [], frozen: {}, sessions: [],
    };
  }

  get settings() { return this.state.settings; }
  get quotas() { return this.state.quotas; }
  onChange(fn: () => void) { this.changed = fn; }

  private save() {
    fs.writeFileSync(this.file + '.tmp', JSON.stringify(this.state), { mode: 0o600 });
    fs.renameSync(this.file + '.tmp', this.file);
    this.changed();
  }

  private cookie(name: string) { return (this.secure ? '__Host-' : '') + 'plan-' + name; }
  private set(res: ServerResponse, name: string, value: string, age: number) {
    res.appendHeader('Set-Cookie', this.cookie(name) + '=' + value + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' +
      age + (this.secure ? '; Secure' : ''));
  }
  private read(req: IncomingMessage, name: string) {
    const prefix = this.cookie(name) + '=';
    const value = req.headers.cookie?.split(';').map(c => c.trim()).find(c => c.startsWith(prefix))?.slice(prefix.length);
    return value && /^[a-f0-9]{64}$/.test(value) ? value : '';
  }
  private proof(id: string, session: string) { return digest(this.key + ':' + id + ':' + session); }
  private sign(raw: string) {
    return raw + createHmac('sha256', this.seed).update(raw).digest('hex').slice(0, 32);
  }
  identify(req: IncomingMessage, res?: ServerResponse): Principal | null {
    let raw = this.read(req, 'visitor');
    if (!raw || !equal(raw, this.sign(raw.slice(0, 32)))) {
      if (!res) return null;
      raw = this.sign(token().slice(0, 32));
      this.set(res, 'visitor', raw, 365 * 86400);
    }
    const id = digest(raw).slice(0, 24);
    const session = this.read(req, 'admin');
    const admin = !!session && this.configured && this.state.sessions.some(s =>
      s.expires > Date.now() && s.proof === this.proof(id, session));
    return { id, admin };
  }

  login(user: Principal, value: unknown, res: ServerResponse) {
    if (!this.allow('login:' + user.id, 8, 5 * minute) || !this.allow('login', 90, minute)) return 429;
    if (!this.configured || typeof value !== 'string' || !equal(value, this.key)) return 403;
    const session = token();
    this.state.sessions = this.state.sessions.filter(s => s.expires > Date.now()).slice(-7);
    this.state.sessions.push({ proof: this.proof(user.id, session), expires: Date.now() + 30 * day });
    this.set(res, 'admin', session, 30 * 86400);
    this.visitors.delete(user.id);
    this.save();
    return 200;
  }

  logout(user: Principal, req: IncomingMessage, res: ServerResponse) {
    const proof = this.proof(user.id, this.read(req, 'admin'));
    this.state.sessions = this.state.sessions.filter(s => s.proof !== proof);
    this.set(res, 'admin', '', 0);
    this.save();
  }

  private prune() {
    const now = Date.now();
    for (const [k, b] of this.counts) if (b.end <= now) this.counts.delete(k);
    for (const [id, v] of this.visitors) if (v.last < now - 30 * minute) this.visitors.delete(id);
    for (const id of Object.keys(this.state.frozen)) this.blocks(id);
  }

  visit(user: Principal, name?: unknown) {
    if (user.admin) return;
    let v = this.visitors.get(user.id);
    if (!v) {
      if (this.visitors.size >= 1500) this.prune();
      if (this.visitors.size >= 1500) return;
      v = { id: user.id, name: '', last: 0, activity: {}, blocks: [] };
      this.visitors.set(user.id, v);
    }
    v.last = Date.now();
    if (typeof name === 'string') v.name = name.trim().slice(0, 24);
  }

  allow(key: string, limit: number, duration = minute, amount = 1) {
    let b = this.counts.get(key);
    if (!b || b.end <= Date.now()) {
      if (this.counts.size >= 16000) this.prune();
      if (this.counts.size >= 16000) return false;
      b = { n: 0, end: Date.now() + duration };
      this.counts.set(key, b);
    }
    b.n += amount;
    return b.n <= limit;
  }

  blocks(id: string) {
    const record = this.state.frozen[id];
    if (!record) return [];
    const active = record.blocks.filter(b => !b.until || b.until > Date.now());
    if (!active.length) delete this.state.frozen[id];
    return active;
  }

  get surges() {
    return (this.state.surges ?? []).filter(b => b.until > Date.now());
  }

  // Multiple browsers may each be below their limit while the service as a whole is overloaded.
  capacity(u: Principal, op: 'create' | 'feedback' | 'uploads', amount = 1) {
    if (u.admin) return true;
    if (this.blocked(u, op)) return false;
    const max = { create: 500, feedback: 300, uploads: 512 * 1024 * 1024 };
    if (this.allow('total:' + op, max[op], minute, amount)) return true;
    this.denied++;
    if (this.settings.auto) {
      this.state.surges = [...this.surges, { scope: op, until: Date.now() + minute, reason: 'surge' }];
      this.record('', '', op, 'surge');
    }
    return false;
  }

  blocked(u: Principal, scope: Scope) {
    if (u.admin) return false;
    return this.settings.paused || this.surges.some(b => b.scope === scope) || this.blocks(u.id).some(b => b.scope === 'all' || b.scope === scope) ||
      (scope === 'create' || scope === 'feedback' || scope === 'uploads') && !this.settings[scope];
  }

  // Count operations, not mouse motion or the number of objects in a selection.
  take(u: Principal, op: Operation, limit: number, duration = minute, units = 1) {
    if (u.admin) return true;
    if (this.blocked(u, op)) return false;
    this.visit(u);
    const key = u.id + ':' + op;
    const ok = this.allow(key, limit, duration, units);
    return ok || this.excess(u, op, 'rate');
  }

  excess(u: Principal, op: Operation, reason: 'rate' | 'size') {
    this.denied++;
    if (!this.visitors.has(u.id) || u.admin || !this.settings.auto || this.blocked(u, op)) return false;
    if (this.allow(u.id + ':strikes', 2, 15 * minute)) this.freeze(u.id, op, reason, Date.now() + minute);
    else this.freeze(u.id, 'all', 'repeat', Date.now() + 15 * minute);
    return false;
  }

  private freeze(id: string, scope: Scope, reason: Block['reason'] | 'resume', until = 0) {
    const name = this.visitors.get(id)?.name || this.state.frozen[id]?.name || '';
    const blocks = this.blocks(id).filter(b => b.scope !== scope && !(scope === 'all' && reason === 'resume'));
    if (reason !== 'resume') blocks.push({ scope, until, reason });
    else {
      const extra = { sync:['bytes','connections','handshakes'], history:['snapshots'], feedback:['likes'], uploads:[], create:[], all:[] };
      for (const action of [scope, 'strikes', ...extra[scope]]) this.counts.delete(id + ':' + action);
      if (scope === 'all') {
        for (const key of this.counts.keys()) if (key.startsWith(id + ':')) this.counts.delete(key);
      }
    }
    if (blocks.length) this.state.frozen[id] = { name, blocks };
    else delete this.state.frozen[id];
    this.record(id, name, scope, reason);
  }

  private record(id: string, name: string, scope: Scope, reason: Block['reason'] | 'resume') {
    this.state.events.unshift({ at: Date.now(), name, id, scope, reason });
    this.state.events.length = Math.min(100, this.state.events.length);
    this.save();
  }

  update(user: Principal, data: Record<string, unknown>) {
    if (!user.admin) return false;
    const { id, scope, freeze, setting, value, quota } = data;
    if (data.resume === true && (scope === 'create' || scope === 'feedback' || scope === 'uploads') &&
        this.surges.some(b => b.scope === scope)) {
      this.state.surges = this.surges.filter(b => b.scope !== scope);
      this.counts.delete('total:' + scope);
      this.record('', '', scope, 'resume');
      return true;
    }
    if (typeof setting === 'string' && Object.hasOwn(defaults, setting) && typeof value === 'boolean') {
      this.settings[setting as keyof Settings] = value;
    } else if (typeof quota === 'string' && Object.hasOwn(limits, quota) && typeof value === 'number' && Number.isInteger(value)) {
      const k = quota as keyof Quotas, [, min, max] = limits[k];
      if (value < min || value > max) return false;
      this.quotas[k] = value;
    } else if (typeof id === 'string' && /^[a-f0-9]{24}$/.test(id) && id !== user.id &&
        (this.visitors.has(id) || this.state.frozen[id]) && typeof freeze === 'boolean' &&
        (scope === 'all' || operations.some(op => scope === op))) {
      this.freeze(id, scope as Scope, freeze ? 'manual' : 'resume');
      return true;
    } else return false;
    this.save();
    return true;
  }

  report() {
    this.prune();
    const visitors = new Map(this.visitors);
    for (const [id, record] of Object.entries(this.state.frozen)) {
      if (!visitors.has(id)) visitors.set(id, { id, name: record.name, activity: {}, blocks: [], last: 0 });
    }
    const list = [...visitors.values()].map(v => {
      const activity: Visitor['activity'] = {};
      for (const op of operations) {
        const b = this.counts.get(v.id + ':' + op);
        if (b) activity[op] = b.n;
      }
      return { ...v, activity, blocks: this.blocks(v.id) };
    });
    return { surges:this.surges, visitors: list.sort((a,b) => b.blocks.length - a.blocks.length || b.last - a.last),
      online: list.filter(v => v.last > Date.now() - 45_000).length, settings: this.settings, quotas: this.quotas,
      events: this.state.events, denied: this.denied };
  }
}
