import fs from 'node:fs';
import path from 'node:path';
import * as Y from 'yjs';
import { tools, type Activity, type Counters, type Tool } from '../src/labs/accessTypes';

const minute = 60000;
const day = 1440 * minute;
// One calendar for all browsers, including the admin's other devices (Kaliningrad, UTC+2).
const dayOf = (time: number) => Math.floor((time + 120 * minute) / day);
type Profile = {
  name: string; first: number; last: number; lastAction: number;
  days: Record<number,Counters>; total: Counters;
};
const add = (to: Counters, delta: Counters) => {
  for (const key of Object.keys(delta) as (keyof Counters)[]) to[key] = (to[key] ?? 0) + delta[key]!;
};

// Only totals and seven calendar buckets. No board contents or pointer/keyboard events are stored.
export class ActivityLog {
  private profiles = new Map<string,Profile>();
  private creators = new Map<string,string>();
  private active = new Map<string,number>();
  private file: string;
  private timer?: ReturnType<typeof setTimeout>;
  private pruned = -1;
  constructor(dir: string) {
    this.file = path.join(dir,'plan-access.json.activity');
    if (fs.existsSync(this.file)) {
      const stored = JSON.parse(fs.readFileSync(this.file,'utf8'));
      this.profiles = new Map(stored.profiles);
      this.creators = new Map(stored.creators);
    }
    this.prune();
  }

  private prune() {
    const today = dayOf(Date.now());
    if (today === this.pruned) return;
    this.pruned = today;
    let expired = false;
    for (const [id, p] of this.profiles) {
      if (Date.now() - p.last > 90 * day) {
        expired = true;
        this.profiles.delete(id);
        this.active.delete(id);
        this.schedule();
      } else for (const key of Object.keys(p.days)) {
        if (+key < today - 6) { delete p.days[+key]; this.schedule(); }
      }
    }
    if (expired) for (const [board,id] of this.creators) if (!this.profiles.has(id)) this.creators.delete(board);
  }

  private schedule() {
    this.timer ??= setTimeout(() => {
      try { this.flush(); } catch { console.error('Could not save visitor counters'); }
    }, 15000).unref();
  }
  flush() {
    if (!this.timer) return;
    clearTimeout(this.timer);
    this.timer = undefined;
    fs.writeFileSync(this.file + '.tmp',JSON.stringify({ profiles:[...this.profiles], creators:[...this.creators] }),{mode:0o600});
    fs.renameSync(this.file + '.tmp',this.file);
  }
  has(id:string) { this.prune(); return this.profiles.has(id); }
  created(id:string, board:string) {
    if (!this.has(id) || this.creators.has(board)) return;
    this.count(id,{boards:1});
    if (this.creators.size >= 10000) this.creators.delete(this.creators.keys().next().value!);
    this.creators.set(board,id);
  }
  creator(board:string) {
    const id = this.creators.get(board);
    return id && this.has(id) ? id : undefined;
  }
  name(id:string) { return this.profiles.get(id)?.name; }
  *names() {
    this.prune();
    for (const p of this.profiles.values()) if (p.name) yield p.name;
  }
  rank(id:string, sort:unknown) {
    const profile = this.profiles.get(id);
    if (sort === 'visits' || sort === 'bytes') return profile?.total[sort] ?? 0;
    return profile?.lastAction ?? 0;
  }
  forget(id:string) {
    if (!this.profiles.delete(id)) return;
    for (const [board,creator] of this.creators) if (creator===id) this.creators.delete(board);
    this.active.delete(id);
    this.schedule();
  }
  visit(id: string, name: unknown, working?: boolean) {
    this.prune();
    const now = Date.now();
    let p = this.profiles.get(id);
    const start = !p || now - p.last >= 30 * minute;
    if (!p) {
      if (this.profiles.size >= 5000) return;
      p = { first:now, last:now, lastAction:now, name:'', days:{}, total:{} };
      this.profiles.set(id,p);
    }
    if (typeof name === 'string') p.name = name.trim().slice(0,24);
    p.last = now;
    if (start) this.count(id,{ visits:1 });
    if (working) {
      const prev = this.active.get(id);
      // Duplicate tabs, reconnects and suspended laptops must not multiply active time.
      if (prev && now > prev && now - prev < 25000) {
        const elapsed = Math.min(now-prev, now - (dayOf(now)*day - 120*minute));
        if (elapsed < now-prev) {
          const before = {activeMs: now-prev-elapsed};
          add(p.days[dayOf(prev)] ??= {},before);
          add(p.total,before);
        }
        if (elapsed) this.count(id,{ activeMs:elapsed });
      }
      p.lastAction = now;
      this.active.set(id,now);
    }
    this.schedule();
  }
  count(id:string, delta:Counters) {
    const p = this.profiles.get(id);
    if (!p) return;
    const now = Date.now();
    p.lastAction = now;
    add(p.days[dayOf(now)] ??= {},delta);
    add(p.total,delta);
    this.schedule();
  }
  overview() {
    this.prune();
    const today = dayOf(Date.now());
    let visitorsToday = 0;
    const history = [];
    for (const [id,p] of this.profiles) {
      if (dayOf(p.last) === today) visitorsToday++;
      history.push({id,name:p.name,last:p.last,activity:{},blocks:[]});
    }
    return {history,visitorsToday};
  }
  detail(id:string): Activity | undefined {
    const p = this.profiles.get(id);
    if (!p) return;
    const now = dayOf(Date.now());
    const week: Counters = {};
    for (let i=0;i<7;i++) add(week,p.days[now-i] ?? {});
    return { first:p.first, lastAction:p.lastAction, today:p.days[now] ?? {}, week, total:p.total };
  }
}

function tool(m:Y.Map<unknown>): Tool | undefined {
  const type = m.get('type');
  if (m.get('doodle')) return 'doodle';
  if (m.get('calendar')) return 'calendar';
  if (m.get('tl')) return 'timeline';
  if (m.get('kb')) return 'kanban';
  if (m.get('todo')) return 'todo';
  if (m.has('code')) return 'code';
  if (m.get('obj') || m.get('objectLayout')) return 'object';
  if (type === 'mind' && m.get('parent')) return 'node';
  if (type === 'rect' || type === 'ellipse' || type === 'polygon') return 'shape';
  return tools.find(t => t === type);
}

function attachmentBytes(value:unknown) {
  if (typeof value !== 'string' || !value.startsWith('data:')) return 0;
  const i = value.indexOf(',');
  if (i < 0) return 0;
  if (!value.substring(0,i).endsWith(';base64')) return Buffer.byteLength(value.slice(i+1));
  return Math.max(0, Math.floor((value.length-i-1)*3/4) - (value.endsWith('==') ? 2 : value.endsWith('=') ? 1 : 0));
}

// Observe only applied changes. Duplicate packets, rejected updates and the initial Yjs sync
// do not create tools. The caller supplies the authenticated socket, never a client-provided ID.
export function observeTools(doc:Y.Doc, record:(origin:unknown, delta:Counters)=>void) {
  const items = doc.getMap<Y.Map<unknown>>('items');
  items.observeDeep((events,tx) => {
    const delta:Counters = {};
    const files = new Set<Y.Map<unknown>>();
    for (const event of events) {
      if (event.target === items) {
        for (const [key,change] of event.changes.keys) {
          const m = items.get(key);
          if (!(m instanceof Y.Map) || change.action !== 'add') continue;
          const t = tool(m);
          if (t) delta[t] = (delta[t] ?? 0)+1;
          files.add(m);
        }
      } else if (event.target instanceof Y.Map && event.target.parent === items &&
          (event.changes.keys.has('src') || event.changes.keys.has('doc'))) files.add(event.target);
    }
    for (const m of files) {
      const bytes = attachmentBytes(m.get('doc')) || attachmentBytes(m.get('src'));
      if (bytes) { delta.uploads = (delta.uploads ?? 0)+1; delta.bytes = (delta.bytes ?? 0)+bytes; }
    }
    if (Object.keys(delta).length) record(tx.origin,delta);
  });
  doc.getMap('links').observe((event,tx) => {
    let link = 0;
    for (const change of event.changes.keys.values()) if (change.action === 'add') link++;
    if (link) record(tx.origin,{link});
  });
}
