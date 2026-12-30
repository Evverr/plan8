import * as Y from 'yjs';
import { trackDocMarks, type DocMark } from './docMarks';
import { resolveChart, type TableChart } from '../labs/tableChart';
import { linkShape, linkTrack, pathAt } from '../canvas/geometry';
import type { Item, Link, LinkStyle, Side } from './types';
import { OVERRIDES, type SyncOps } from './components';
import { branchColor, branchEdges } from './mind';
import { mindJoints, mindLink, mindLinkChild, mindPath } from './mindLinks';
import { identifyOldSequences, includeFlowchartLabels, positionLineInsert } from './flowchartLabels';

/** Transaction origin for changes made by this client. Only these are undoable. */
export const LOCAL = { local: true };
/** Transaction origin for instances kept in step with their components: never undone themselves. */
const SYNC = { sync: true };
const FIELD_EDIT = Symbol('field edit');

type YItem = Y.Map<unknown>;
type MindSettings = Pick<Item, 'mw' | 'mrd' | 'mns' | 'mnb' | 'hideMindColors'>;

// Snapshot the switches only. Explicit false values override the factory defaults
// even when the corresponding flag was removed from the edited map.
function mindSettings(it: MindSettings): MindSettings {
  return {
    mw: Array.isArray(it.mw) ? it.mw.filter(w => ['right', 'left', 'up', 'down'].includes(w)) : ['right'],
    mrd: !!it.mrd, mns: !!it.mns, mnb: !!it.mnb,
    hideMindColors: it.hideMindColors !== false,
  };
}

const LINK_FIELDS = ['style', 'fromSide', 'toSide', 'color', 'lo', 'dash', 'dashLength', 'dashGap', 'elbowRadius', 'elbowCorners', 'heads', 'startTip', 'endTip', 'tipScale', 'scaleWithZoom', 'inserts', 'via', 'fromAt', 'toAt', 'fromContour', 'toContour', 'lw', 'mind', 'mindStart', 'born', 'noGaps', 'endGap'] as const;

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
  private sharedItems?: Item[];
  private lastCharts = new WeakMap<TableChart, TableChart>();
  private lastLineTime = 0;
  private itemIndex = new Map<string, Item>();
  private linkCache: Link[] | null = null;
  private mindEdges: Map<string, number> | null = null;
  private listeners = new Set<() => void>();
  private version = 0;
  private dataVersion = 0;
  private presentation?: { item: (it: Item) => void; title: (text: string) => string; omit?: (it: Item) => boolean };

  /** A local view of the snapshot. Changing it must not write into the shared document. */
  setPresentation(view: Board['presentation']): void {
    if (view === this.presentation) return;
    this.presentation = view;
    this.invalidate();
  }

  private invalidate = () => {
    this.itemCache = null;
    this.sharedItems = undefined;
    this.linkCache = null;
    this.mindEdges = null;
    this.version++;
    this.listeners.forEach((fn) => fn());
  };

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
      this.dataVersion++;
      this.invalidate();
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
  getDataVersion = (): number => this.dataVersion;

  /** All items, bottom to top. */
  list(): Item[] {
    if (!this.itemCache) {
      const out: Item[] = [];
      this.itemIndex.clear();
      this.items.forEach((m, id) => {
        const it = { ...(m.toJSON() as Omit<Item, 'id'>), id } as Item;
        // Early lists had a fixed blue stripe and stored sc: 'none' for the outer box.
        if (it.todo && it.sw == null && it.sc === 'none') it.sc = '#73d3ff';
        out.push(it);
        this.itemIndex.set(id, it);
      });
      out.sort((a, b) => a.z - b.z || (a.id < b.id ? -1 : 1));
      this.itemCache = out;
      // Resolve attached items in the read snapshot. Moving an endpoint or a bend needs no extra
      // document writes or undo entries. Resolve attached endpoints before dependent routes.
      if (out.some(it => it.joint)) {
        const owners = new Map<string, Link>();
        for (const l of this.linkList()) for (const a of l.inserts ?? []) owners.set(a.id, l);
        const done = new Set<string>();
        const place = (link?: Link) => {
          if (!link || done.has(link.id)) return;
          done.add(link.id);
          place(owners.get(link.from));
          place(owners.get(link.to));
          const shape = linkShape(this.withMindEdge(link), id => this.itemIndex.get(id));
          if (!shape) return;
          const track = linkTrack(link, shape.pts);
          for (const { id, t } of link.inserts ?? []) {
            const it = this.itemIndex.get(id);
            if (!it?.joint) continue;
            const { p } = pathAt(track, t);
            positionLineInsert(it, p, link.from === link.to);
          }
        };
        owners.forEach(place);
        // Earlier Mermaid conversions omitted captions from frame membership.
        // Resolve those in the snapshot only, without writing on load or on undo.
        if (owners.size) {
          includeFlowchartLabels(this.itemIndex, this.linkList());
          identifyOldSequences(out, this.linkList());
        }
      }
      // Resolve linked charts on read. Table edits (including remote edits and undo)
      // don't write another item or overwrite a collaborator's choice of series.
      const view = this.presentation;
      if (view || out.some(it => it.chart?.source)) {
        this.sharedItems = out;
        this.itemCache = out.map(item => {
          const chart = item.chart;
          if (!view && !chart?.source) return item;
          const projected = { ...item };
          const table = chart?.source && this.itemIndex.get(chart.source);
          if (table && chart) {
            const current = resolveChart(table, chart);
            if (current) this.lastCharts.set(chart, current);
            projected.chart = current ?? { ...(this.lastCharts.get(chart) ?? chart), unavailable: true };
          }
          view?.item(projected);
          this.itemIndex.set(item.id, projected);
          return projected;
        });
        const omit = view?.omit;
        if (omit) this.itemCache = this.itemCache.filter(item => {
          if (!omit(item)) return true;
          this.itemIndex.delete(item.id);
          return false;
        });
      }
    }
    return this.itemCache;
  }

  /** Component sync writes to Yjs. Always measure the stored content, even when
   * different tabs display different translations of the same instance. */
  itemsForSync(): Item[] {
    const items = this.list();
    return this.sharedItems ?? items;
  }

  get(id: string): Item | undefined {
    this.list();
    return this.itemIndex.get(id);
  }

  linkList(): Link[] {
    if (!this.itemCache) this.list();
    if (!this.linkCache) {
      const out: Link[] = [];
      const legacyScale = this.legacyLineScale;
      this.links.forEach((m, id) => {
        const child = m.get('mind') as string | undefined, owner = child ? this.get(child) : undefined;
        if (child && (owner?.type !== 'mind' || !owner.parent || this.get(owner.parent)?.type !== 'mind')) return;
        const from = owner && m.get('mindStart') ? owner.parent! : m.get('from') as string, to = m.get('to') as string;
        if (!this.items.has(from) || !this.items.has(to)) return;
        const look: Partial<Link> = {};
        for (const k of LINK_FIELDS) {
          if (m.has(k) && ((k !== 'fromSide' && k !== 'toSide') || (m.has('fromSide') && m.has('toSide')))) (look as Record<string, unknown>)[k] = m.get(k);
        }
        if (legacyScale && look.scaleWithZoom === undefined) look.scaleWithZoom = true;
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

  private detachInsert(id: string): void {
    const it = this.get(id);
    if (it) this.update(id, { x: it.x, y: it.y, joint: undefined, lineLabel: undefined, aboveLine: undefined });
  }

  /** Restoring the default branch leaves its topics and any inserted objects on the board. */
  resetMindLink(child: string): void {
    const parts = this.linkList().filter((l) => l.mind === child), joints = mindJoints(parts, new Set([child]));
    this.transact(() => {
      this.links.forEach((m, id) => { if (m.get('mind') === child) this.links.delete(id); });
      for (const id of joints) {
        if (!this.linkList().some((l) => l.mind !== child && (l.from === id || l.to === id))) this.detachInsert(id);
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
    const raw = (this.meta.get('title') as string) ?? '';
    return this.presentation?.title(raw) ?? raw;
  }

  /** Older boards stored one flag. Preserve existing strokes without changing the default for new ones. */
  private get legacyLineScale(): boolean { return this.meta.get('scaleLines') === true; }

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

  /** A focused input can disappear without React delivering blur. Merge only consecutive
   * writes from this focus, never leave capture open between DOM events. */
  editField(session: symbol, change: () => void): void {
    const um = this.undoManager, previous = um.undoStack.at(-1);
    const timeout = um.captureTimeout;
    um.captureTimeout = previous?.meta.get(FIELD_EDIT) === session ? Number.MAX_SAFE_INTEGER : 0;
    try {
      this.transact(change);
      const step = um.undoStack.at(-1);
      if (step && step !== previous) step.meta.set(FIELD_EDIT, session);
    } finally {
      um.captureTimeout = timeout;
    }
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

  // Several lines can be pasted together in the same millisecond.
  private lineTime(): number {
    this.lastLineTime = Math.max(Date.now(), this.lastLineTime + 1);
    return this.lastLineTime;
  }

  add(item: Item): void {
    this.addNumbered(item.csvCreatedAt ? item : { ...item, csvCreatedAt: new Date().toISOString() });
  }

  private addNumbered(item: Item): void {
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
      if (item.type === 'ink' && item.sharp && item.born == null) item = { ...item, born: this.lineTime() };
      this.insertItem(item);
    });
  }

  private insertItem(item: Item): void {
    const m = new Y.Map<unknown>();
    for (const [k, v] of Object.entries(item)) if (k !== 'id' && v !== undefined) m.set(k, v);
    this.items.set(item.id, m);
  }

  /** Fresh imports have no name numbers. Allocate them once per kind, without scanning the board for every row. */
  addImported(items: Item[]): void {
    if (!items.length) return;
    const next = new Map<string, number>();
    for (const it of this.list()) {
      if (it.tl || it.doodle) continue;
      next.set(it.type, Math.max(next.get(it.type) ?? 0, (it.nm ?? 0) + 1));
    }
    this.transact(() => {
      for (const it of items) {
        const nm = next.get(it.type) ?? 0;
        this.insertItem(nm ? { ...it, nm } : it);
        next.set(it.type, nm + 1);
      }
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
    if ('gp' in patch && !('groupResize' in patch)) {
      // A newly formed group gets handles independently of the selection
      // preference. Retain nested choices and discard only removed levels.
      const previous = (m.get('gp') as string[] | undefined) ?? [];
      const choices = m.get('groupResize') as Item['groupResize'];
      const entries = (patch.gp ?? []).flatMap(g => {
        const on = previous.includes(g) ? choices?.[g] : true;
        return typeof on === 'boolean' ? [[g, on] as const] : [];
      });
      patch = { ...patch, groupResize: entries.length ? Object.fromEntries(entries) : undefined };
    }
    if ('text' in patch && !('docMarks' in patch) && m.get('type') === 'page' && m.has('docMarks')) {
      const marks = m.get('docMarks') as DocMark[];
      const moved = trackDocMarks(marks, (m.get('text') as string) ?? '', patch.text ?? '');
      if (moved !== marks) patch = { ...patch, docMarks: moved };
    }
    if ('sc' in patch && m.has('todo') && !m.has('sw')) patch = { sw: 2, ...patch };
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
  sync(batch: SyncOps | SyncOps[]): void {
    const um = this.undoManager as unknown as { lastChange: number };
    const along = um.lastChange > 0 && Date.now() - this.lastLocal < 250;
    const was = this.undoManager.captureTimeout;
    if (along) this.undoManager.captureTimeout = Number.MAX_SAFE_INTEGER;
    const apply = (ops: SyncOps) => {
      for (const it of ops.add) {
        const m = new Y.Map<unknown>();
        for (const [k, v] of Object.entries(it)) if (k !== 'id' && v !== undefined) m.set(k, v);
        this.items.set(it.id, m);
      }
      ops.change.forEach((p, id) => {
        const m = this.items.get(id);
        if (m) for (const [k, v] of Object.entries(p)) if (k !== 'id' && m.get(k) !== v) {
          if (v === undefined) m.delete(k); else m.set(k, v);
        }
      });
      ops.remove.forEach((id) => this.items.delete(id));
      for (const l of ops.addLinks) {
        const { id, from, to, fromSide, toSide, fromAt, toAt, fromContour, toContour, style, born, noGaps, endGap, heads, startTip, endTip, tipScale, scaleWithZoom, inserts } = l;
        this.links.set(id, linkRecord(l.mind ? l : { id, from, to, fromSide, toSide, fromAt, toAt, fromContour, toContour, style, born, noGaps, endGap, heads, startTip, endTip, tipScale, scaleWithZoom, inserts }));
      }
      ops.removeLinks.forEach((id) => this.links.delete(id));
    };
    try {
      this.doc.transact(() => {
        if (Array.isArray(batch)) batch.forEach(apply);
        else apply(batch);
      }, along ? LOCAL : SYNC);
    } finally { this.undoManager.captureTimeout = was; }
  }

  /** Removes items and links by id, plus any link left without an end. */
  remove(ids: Iterable<string>): void {
    const gone = new Set(ids);
    this.transact(() => {
      // Freeze the last plotted values in the same undo step as deleting their table.
      if ([...gone].some(id => this.items.get(id)?.get('type') === 'table')) {
        for (const it of this.list()) {
          if (!it.chart?.source || !gone.has(it.chart.source) || gone.has(it.id)) continue;
          const snapshot = { ...it.chart };
          delete snapshot.source;
          delete snapshot.unavailable;
          this.items.get(it.id)?.set('chart', snapshot);
        }
      }
      for (const l of this.linkList()) {
        if (!l.inserts?.length) continue;
        const remaining = l.inserts.filter(a => !gone.has(a.id));
        if (gone.has(l.id) || gone.has(l.from) || gone.has(l.to) || (l.mind && gone.has(l.mind))) {
          for (const a of remaining) this.detachInsert(a.id);
        } else if (remaining.length !== l.inserts.length) {
          this.updateLink(l.id, { inserts: remaining.length ? remaining : undefined });
        }
      }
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
    if (!link.mind && link.born == null) link = { ...link, born: this.lineTime() };
    if (this.legacyLineScale && link.scaleWithZoom === undefined) link = { ...link, scaleWithZoom: false };
    this.transact(() => this.links.set(link.id, linkRecord(link)));
  }

  /** Leads a link to another item, by the side it now meets it at (none for a straight one). */
  retarget(id: string, to: string, toSide: Side | undefined): void {
    const m = this.links.get(id);
    if (!m) return;
    this.transact(() => {
      if (m.get('to') !== to) m.delete('toContour');
      m.set('to', to);
      if (toSide && m.get('fromSide')) m.set('toSide', toSide);
    });
  }

  /** Leads a link's ends anew: from and to which items, by which sides and where along them (an
   *  undefined field goes). */
  relink(id: string, ends: Pick<Link, 'from' | 'to' | 'fromSide' | 'toSide' | 'fromAt' | 'toAt' | 'fromContour' | 'toContour'>): void {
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
  updateLink(id: string, patch: Pick<Link, 'color' | 'lo' | 'dash' | 'dashLength' | 'dashGap' | 'elbowRadius' | 'elbowCorners' | 'heads' | 'startTip' | 'endTip' | 'tipScale' | 'scaleWithZoom' | 'inserts' | 'via' | 'fromSide' | 'toSide' | 'fromContour' | 'toContour' | 'lw' | 'noGaps'>): void {
    this.transact(() => {
      const m = this.editableLink(id);
      if (!m) return;
      for (const [k, v] of Object.entries(patch)) {
        if (v === undefined || (k === 'scaleWithZoom' && !v && !this.legacyLineScale)) m.delete(k);
        else m.set(k, v);
      }
    });
  }

  hasLink(from: string, to: string): boolean {
    return this.linkList().some((l) => l.from === from && l.to === to);
  }

  /** Replaces the whole board, used for "clear" and seeding. */
  replaceAll(items: Item[], links: Link[], title?: string): void {
    // A history restore replaces even the objects an interrupted gesture was editing.
    this.finishGestures();
    this.transact(() => {
      this.items.clear();
      this.links.clear();
      // Opening a saved board must not give older items today's date.
      items.forEach((it) => this.addNumbered(it));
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
    this.finishGestures();
  }

  private finishGestures(): void {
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
