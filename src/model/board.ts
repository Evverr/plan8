import * as Y from 'yjs';
import type { Item, Link, LinkStyle, Side } from './types';
import { OVERRIDES, type SyncOps } from './components';
import { branchColor, branchEdges } from './mind';
import { mindJoints, mindLink, mindLinkChild, mindPath } from './mindLinks';

/** Transaction origin for changes made by this client. Only these are undoable. */
export const LOCAL = { local: true };
/** Transaction origin for instances kept in step with their components: never undone themselves. */
const SYNC = { sync: true };

type YItem = Y.Map<unknown>;
type MindSettings = Pick<Item, 'mw' | 'mrd' | 'mns' | 'mnb' | 'hideMindOutline' | 'hideMindColors'>;

// Snapshot the switches only. Explicit false values override the factory defaults
// even when the corresponding flag was removed from the edited map.
function mindSettings(it: MindSettings): MindSettings {
  return {
    mw: Array.isArray(it.mw) ? it.mw.filter(w => ['right', 'left', 'up', 'down'].includes(w)) : ['right'],
    mrd: !!it.mrd, mns: !!it.mns, mnb: !!it.mnb,
    hideMindOutline: it.hideMindOutline !== false, hideMindColors: it.hideMindColors !== false,
  };
}

const LINK_FIELDS = ['style', 'fromSide', 'toSide', 'color', 'lo', 'dash', 'heads', 'via', 'fromAt', 'toAt', 'lw', 'mind', 'mindStart'] as const;

function linkRecord(link: Link): YItem {
  const m = new Y.Map<unknown>();
  m.set('from', link.from);
  m.set('to', link.to);
  for (const k of LINK_FIELDS) {
    if (link[k] === undefined || ((k === 'fromSide' || k === 'toSide') && !(link.fromSide && link.toSide))) continue;
    m.set(k, link[k]);
  }
  return m;
}

/**
 * The board's data, kept in a Yjs document so it can be shared between people.
 * Each item and link is its own Y.Map, so two people changing different fields
 * of the same sticker (one moves it, the other recolours it) both win.
 */
export class Board {
  readonly doc: Y.Doc;
  readonly items: Y.Map<YItem>;
  readonly links: Y.Map<YItem>;
  readonly meta: Y.Map<unknown>;
  readonly undoManager: Y.UndoManager;

  private itemCache: Item[] | null = null;
  private itemIndex = new Map<string, Item>();
  private linkCache: Link[] | null = null;
  private mindEdges: Map<string, number> | null = null;
  private listeners = new Set<() => void>();
  private version = 0;

  constructor(doc: Y.Doc = new Y.Doc()) {
    this.doc = doc;
    this.items = doc.getMap('items');
    this.links = doc.getMap('links');
    this.meta = doc.getMap('meta');
    this.undoManager = new Y.UndoManager([this.items, this.links, this.meta], {
      trackedOrigins: new Set([LOCAL]),
      captureTimeout: 0,
    });
    const changed = () => {
      this.itemCache = null;
      this.linkCache = null;
      this.mindEdges = null;
      this.version++;
      this.listeners.forEach((fn) => fn());
    };
    this.items.observeDeep(changed);
    this.links.observeDeep(changed);
    this.meta.observe(changed);
  }

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  onLocalInsert(fn: () => void): () => void {
    const inserted = (event: Y.YMapEvent<YItem>) => {
      if (event.transaction.origin !== LOCAL) return;
      for (const change of event.changes.keys.values()) {
        if (change.action === 'add') { fn(); return; }
      }
    };
    this.items.observe(inserted);
    this.links.observe(inserted);
    return () => {
      this.items.unobserve(inserted);
      this.links.unobserve(inserted);
    };
  }

  getVersion = (): number => this.version;

  /** All items, bottom to top. */
  list(): Item[] {
    if (!this.itemCache) {
      const out: Item[] = [];
      this.itemIndex.clear();
      this.items.forEach((m, id) => {
        const it = { ...(m.toJSON() as Omit<Item, 'id'>), id } as Item;
        out.push(it);
        this.itemIndex.set(id, it);
      });
      out.sort((a, b) => a.z - b.z || (a.id < b.id ? -1 : 1));
      this.itemCache = out;
    }
    return this.itemCache;
  }

  get(id: string): Item | undefined {
    this.list();
    return this.itemIndex.get(id);
  }

  linkList(): Link[] {
    if (!this.linkCache) {
      const out: Link[] = [];
      this.links.forEach((m, id) => {
        const child = m.get('mind') as string | undefined, owner = child ? this.get(child) : undefined;
        if (child && (owner?.type !== 'mind' || !owner.parent || this.get(owner.parent)?.type !== 'mind')) return;
        const from = owner && m.get('mindStart') ? owner.parent! : m.get('from') as string, to = m.get('to') as string;
        if (!this.items.has(from) || !this.items.has(to)) return;
        const look: Partial<Link> = {};
        for (const k of LINK_FIELDS) {
          if (m.has(k) && ((k !== 'fromSide' && k !== 'toSide') || (m.has('fromSide') && m.has('toSide')))) (look as Record<string, unknown>)[k] = m.get(k);
        }
        if (owner && !look.color) look.color = branchColor(owner, (key) => this.get(key));
        out.push({ id, from, to, ...look });
      });
      const branches = new Map<string, Link[]>();
      for (const l of out) if (l.mind) {
        const branch = branches.get(l.mind) ?? [];
        branch.push(l);
        branches.set(l.mind, branch);
      }
      const active = new Map([...branches].map(([child, parts]) => [child, mindPath(parts, child)]));
      this.linkCache = out.filter((l) => !l.mind || active.get(l.mind)?.has(l.id));
    }
    return this.linkCache;
  }

  getLink(id: string): Link | undefined {
    const links = this.linkList(), stored = links.find((l) => l.id === id);
    if (stored) return this.withMindEdge(stored);
    const child = mindLinkChild(id);
    const node = child ? this.get(child) : undefined, parent = node?.parent ? this.get(node.parent) : undefined;
    if (node?.type !== 'mind' || parent?.type !== 'mind' || links.some((l) => l.mind === node.id)) return undefined;
    return this.withMindEdge(mindLink(node, parent, (key) => this.get(key)));
  }

  private withMindEdge(link: Link): Link {
    if (!link.mind || !link.mindStart || link.to !== link.mind || link.style || link.via?.length) return link;
    this.mindEdges ??= branchEdges(this.list(), (id) => this.get(id));
    return { ...link, mindEdge: this.mindEdges.get(link.to) };
  }

  /** Restoring the default branch leaves its topics and any inserted objects on the board. */
  resetMindLink(child: string): void {
    const parts = this.linkList().filter((l) => l.mind === child), joints = mindJoints(parts, new Set([child]));
    this.transact(() => {
      this.links.forEach((m, id) => { if (m.get('mind') === child) this.links.delete(id); });
      for (const id of joints) {
        if (!this.linkList().some((l) => l.mind !== child && (l.from === id || l.to === id))) this.update(id, { joint: undefined, lineLabel: undefined });
      }
    });
  }

  private editableLink(id: string): YItem | undefined {
    const stored = this.links.get(id);
    if (stored) return stored;
    const automatic = this.getLink(id);
    if (!automatic?.mindVirtual) return undefined;
    const record = linkRecord({ ...automatic, color: this.get(automatic.to)?.mindLineHex });
    this.links.set(id, record);
    return record;
  }

  get title(): string {
    return (this.meta.get('title') as string) ?? '';
  }

  mindDefaults(): MindSettings {
    const saved = this.meta.get('mindDefaults') as MindSettings | undefined;
    return saved ? mindSettings(saved) : {};
  }

  configureMind(id: string, patch: MindSettings): void {
    const root = this.get(id);
    if (root?.type !== 'mind' || root.parent) return;
    this.transact(() => {
      this.update(id, patch);
      this.meta.set('mindDefaults', mindSettings({ ...root, ...patch }));
    });
  }

  setTitle(title: string): void {
    this.transact(() => this.meta.set('title', title));
  }

  transact(fn: () => void): void {
    this.lastLocal = Date.now();
    this.doc.transact(fn, LOCAL);
  }

  /** When this client last changed the board (see sync). */
  private lastLocal = 0;

  /** The top of what's on the board, new things going over it: not counting opened tasks, lifted 500
   *  over it to stay over what comes after (see setView in model/task.ts). */
  maxZ(): number {
    const l = this.list();
    for (let i = l.length - 1; i >= 0; i--) if (!(l[i].type === 'task' && l[i].tv)) return l[i].z;
    return 0;
  }

  minZ(): number {
    const l = this.list();
    return l.length ? l[0].z : 0;
  }

  add(item: Item): void {
    this.transact(() => {
      // Its usual name told apart from the others of its kind already here (a copy's too): the next number.
      const kind = (t: unknown, tl: unknown, doodle: unknown) => `${t}|${!!tl}|${!!doodle}`, own = kind(item.type, item.tl, item.doodle);
      let taken = false, top = 0;
      this.items.forEach((o) => {
        if (kind(o.get('type'), o.get('tl'), o.get('doodle')) !== own) return;
        const n = (o.get('nm') as number | undefined) ?? 0;
        taken ||= n === (item.nm ?? 0);
        top = Math.max(top, n);
      });
      if (taken) item = { ...item, nm: top + 1 };
      const m = new Y.Map<unknown>();
      for (const [k, v] of Object.entries(item)) if (k !== 'id' && v !== undefined) m.set(k, v);
      this.items.set(item.id, m);
    });
  }

  /** Changes made for good, as updateForGood's: not steps to undo. */
  forGood(fn: () => void): void {
    this.doc.transact(fn, SYNC);
  }

  updateForGood(id: string, patch: Partial<Item>): void {
    const m = this.items.get(id);
    if (!m) return;
    this.doc.transact(() => {
      for (const [k, v] of Object.entries(patch)) {
        if (k === 'id') continue;
        if (v === undefined) m.delete(k);
        else if (m.get(k) !== v) m.set(k, v);
      }
    }, SYNC);
  }

  update(id: string, patch: Partial<Item>): void {
    const m = this.items.get(id);
    if (!m) return;
    // A direct colour change restores the usual link between node and branch.
    if (m.has('mindBranchInk') && !('mindBranchInk' in patch) && ('sc' in patch || 'fc' in patch || 'color' in patch))
      patch = { ...patch, mindBranchInk: undefined };
    this.transact(() => {
      for (const [k, v] of Object.entries(patch)) {
        if (k === 'id') continue;
        if (v === undefined) m.delete(k);
        else if (m.get(k) !== v) m.set(k, v);
      }
      // A copy in an instance keeps what's changed on it (see model/components.ts).
      if (m.get('host')) {
        const was = (m.get('ovr') as string[] | undefined) ?? [], now = [...new Set([...was, ...Object.keys(patch).filter((k) => OVERRIDES.has(k))])];
        if (now.length > was.length) m.set('ovr', now);
      }
    });
  }

  /**
   * Brings instances in step with their components (see model/components.ts). After a change made here a
   * moment ago, as part of its undo step (so undoing it brings back what that took from the instances,
   * their copies as they were); after anyone else's, or an undo, outside the undo history.
   */
  sync(ops: SyncOps): void {
    const um = this.undoManager as unknown as { lastChange: number };
    const along = um.lastChange > 0 && Date.now() - this.lastLocal < 250;
    const was = this.undoManager.captureTimeout;
    if (along) this.undoManager.captureTimeout = Number.MAX_SAFE_INTEGER;
    this.doc.transact(() => {
      for (const it of ops.add) {
        const m = new Y.Map<unknown>();
        for (const [k, v] of Object.entries(it)) if (k !== 'id' && v !== undefined) m.set(k, v);
        this.items.set(it.id, m);
      }
      ops.change.forEach((p, id) => {
        const m = this.items.get(id);
        if (m) for (const [k, v] of Object.entries(p)) if (k !== 'id') { if (v === undefined) m.delete(k); else m.set(k, v); }
      });
      ops.remove.forEach((id) => this.items.delete(id));
      for (const l of ops.addLinks) {
        const { id, from, to, fromSide, toSide, style } = l;
        this.links.set(id, linkRecord(l.mind ? l : { id, from, to, fromSide, toSide, style }));
      }
      ops.removeLinks.forEach((id) => this.links.delete(id));
    }, along ? LOCAL : SYNC);
    this.undoManager.captureTimeout = was;
  }

  /** Removes items and links by id, plus any link left without an end. */
  remove(ids: Iterable<string>): void {
    const gone = new Set(ids);
    this.transact(() => {
      gone.forEach((id) => {
        this.items.delete(id);
        this.links.delete(id);
      });
      this.links.forEach((m, id) => {
        const child = m.get('mind') as string | undefined;
        const from = child && m.get('mindStart') ? this.items.get(child)?.get('parent') : m.get('from');
        if ((child && gone.has(child)) || gone.has(from as string) || gone.has(m.get('to') as string)) this.links.delete(id);
      });
    });
  }

  addLink(link: Link): void {
    if (link.mindVirtual) return;
    this.transact(() => this.links.set(link.id, linkRecord(link)));
  }

  /** Leads a link to another item, by the side it now meets it at (none for a straight one). */
  retarget(id: string, to: string, toSide: Side | undefined): void {
    const m = this.links.get(id);
    if (!m) return;
    this.transact(() => {
      m.set('to', to);
      if (toSide && m.get('fromSide')) m.set('toSide', toSide);
    });
  }

  /** Leads a link's ends anew: from and to which items, by which sides and where along them (an
   *  undefined field goes). */
  relink(id: string, ends: Pick<Link, 'from' | 'to' | 'fromSide' | 'toSide' | 'fromAt' | 'toAt'>): void {
    const m = this.links.get(id);
    if (!m) return;
    this.transact(() => {
      for (const [k, v] of Object.entries(ends)) { if (v === undefined) m.delete(k); else m.set(k, v); }
    });
  }

  /** Changes the route of a link, or of every segment of its mind-map branch. Changing a
   *  segment's style clears its manual bends. Unset means a smooth curve. */
  setLinkStyle(id: string, style: LinkStyle | undefined): void {
    const link = this.getLink(id);
    if (!link) return;
    const targets = link.mind && !link.mindVirtual ? this.linkList().filter((part) => part.mind === link.mind) : [link];
    this.transact(() => {
      for (const target of targets) {
        if (target.style === style) continue;
        const m = this.editableLink(target.id);
        if (!m || (m.get('style') ?? null) === (style ?? null)) continue;
        if (style) m.set('style', style); else m.delete('style');
        m.delete('via');
      }
    });
  }

  /** Changes how a link looks: its colour, opacity, dashes, arrowheads (an undefined field goes back
   *  to the usual). */
  updateLink(id: string, patch: Pick<Link, 'color' | 'lo' | 'dash' | 'heads' | 'via' | 'fromSide' | 'toSide' | 'lw'>): void {
    this.transact(() => {
      const m = this.editableLink(id);
      if (!m) return;
      for (const [k, v] of Object.entries(patch)) { if (v === undefined) m.delete(k); else m.set(k, v); }
    });
  }

  hasLink(from: string, to: string): boolean {
    return this.linkList().some((l) => l.from === from && l.to === to);
  }

  /** Replaces the whole board, used for "clear" and seeding. */
  replaceAll(items: Item[], links: Link[], title?: string): void {
    this.transact(() => {
      this.items.clear();
      this.links.clear();
      items.forEach((it) => this.add(it));
      links.forEach((l) => this.addLink(l));
      if (title !== undefined) this.meta.set('title', title);
    });
  }

  /** Merges every change until endGesture() into one undo step (a drag, a resize). Gestures can
   *  nest (a colour picked while a picker is dragged): the outermost one makes the step. */
  beginGesture(): void {
    if (this.gestures++ > 0) return;
    this.undoManager.stopCapturing();
    this.undoManager.captureTimeout = Number.MAX_SAFE_INTEGER;
  }

  endGesture(): void {
    if (this.gestures > 1) { this.gestures--; return; }
    this.gestures = 0;
    this.undoManager.captureTimeout = 0;
    this.undoManager.stopCapturing();
  }

  private gestures = 0;

  undo(): void {
    this.undoManager.undo();
  }

  redo(): void {
    this.undoManager.redo();
  }
}
