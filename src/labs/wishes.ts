import { offlineApp } from '../offline';
import * as Y from 'yjs';
import { IndexeddbPersistence } from 'y-indexeddb';
import { WebsocketProvider } from 'y-websocket';
import { defaultServerUrl } from '../collab/connection';
import { authorName } from './nicknameProfile';
import type { Board } from '../model/board';
import { myId } from './labs';
import { REACTIONS } from './overlays';

/**
 * "Wishlist": what people wish PlanX had, one list for everyone, kept on the sync server as a document
 * of its own (and in this browser, to show at once and work offline). Each wish is its own Y.Map, its
 * reactions (those on the board's items) each a Y.Map by browser id: one of each from each, and two people
 * reacting at once both count. The first, the like, is in `likes` (as the likes of before); the others in
 * `rx`, by emoji. Hidden (`hid`), it's shown faintly.
 */
export interface Wish { category?: string; id: string; text: string; at: number; by: string; likes: number; rx: Array<{ emoji: string; n: number; mine: boolean }>; hidden: boolean }
export type WishSort = 'likes' | 'new';
export interface WishFeed {
  subscribe(fn: () => void): () => void;
  list(sort: WishSort): Wish[];
  add(text: string, category?: string): void;
  react(id: string, emoji: string): void;
  remove(id: string): void;
  hide(id: string): void;
  destroy(): void;
}

// The launch feed has its own room and browser cache. Reusing either one
// would sync pre-release test posts back into an empty installation.
const ROOM = 'feedback-v1';
interface FeedSource { doc: Y.Doc; map: string }

export class Wishes implements WishFeed {
  private readonly doc: Y.Doc;
  private readonly local?: IndexeddbPersistence;
  private readonly remote?: WebsocketProvider;
  private readonly all: Y.Map<Y.Map<unknown>>;
  private readonly ownsDoc: boolean;

  constructor(source?: FeedSource) {
    this.doc = source?.doc ?? new Y.Doc();
    this.ownsDoc = !source;
    this.all = this.doc.getMap<Y.Map<unknown>>(source?.map ?? 'wishes');
    if (!source) {
      // Not "planx-…", where the shelf looks for boards.
      this.local = new IndexeddbPersistence(`${ROOM}-planx`, this.doc);
      if (!offlineApp) this.remote = new WebsocketProvider(defaultServerUrl(), ROOM, this.doc);
    }
  }

  subscribe(fn: () => void): () => void {
    const on = () => fn();
    this.all.observeDeep(on);
    return () => this.all.unobserveDeep(on);
  }

  /** Who put a reaction on a wish (the like: its likes). */
  private who(m: Y.Map<unknown>, emoji: string): Y.Map<boolean> | undefined {
    if (emoji === REACTIONS[0]) return m.get('likes') as Y.Map<boolean> | undefined;
    return (m.get('rx') as Y.Map<Y.Map<boolean>> | undefined)?.get(emoji);
  }

  list(sort: WishSort): Wish[] {
    const me = myId();
    const wishes = [...this.all.entries()].map(([id, m]) => {
      const rx = REACTIONS.map((emoji) => { const w = this.who(m, emoji); return { emoji, n: w?.size ?? 0, mine: !!w?.has(me) }; }).filter((r) => r.n > 0);
      // Earlier feedback, including the original two categories, belongs to General.
      // Read it in place so late offline sync keeps the same IDs, dates and reactions.
      const category = this.ownsDoc
        ? (m.has('categoryV2') ? String(m.get('categoryV2')) : 'general')
        : m.get('category');
      return { id, ...(category ? { category: String(category) } : {}), text: String(m.get('text') ?? ''), at: Number(m.get('at') ?? 0), by: String(m.get('by') ?? ''), likes: rx.find((r) => r.emoji === REACTIONS[0])?.n ?? 0, rx, hidden: !!m.get('hid') };
    });
    return wishes.sort((a, b) => (sort === 'likes' ? b.likes - a.likes || b.at - a.at : b.at - a.at));
  }

  add(text: string, category?: string): void {
    const t = text.trim().slice(0, 1000);
    if (!t) return;
    const m = new Y.Map<unknown>();
    this.doc.transact(() => {
      this.all.set(Math.random().toString(36).slice(2, 12), m);
      m.set('text', t);
      if (category) m.set(this.ownsDoc ? 'categoryV2' : 'category', category);
      m.set('at', Date.now());
      m.set('by', authorName() ?? '');
      m.set('likes', new Y.Map<boolean>());
    });
  }

  /** Puts this browser's reaction on the wish, or takes it back. */
  react(id: string, emoji: string): void {
    const m = this.all.get(id), me = myId();
    if (!m) return;
    this.doc.transact(() => {
      let w = this.who(m, emoji);
      if (!w) {
        w = new Y.Map<boolean>();
        if (emoji === REACTIONS[0]) m.set('likes', w);
        else {
          let rx = m.get('rx') as Y.Map<Y.Map<boolean>> | undefined;
          if (!rx) m.set('rx', (rx = new Y.Map<Y.Map<boolean>>()));
          rx.set(emoji, w);
        }
      }
      if (w.has(me)) w.delete(me); else w.set(me, true);
    });
  }

  /** Gone for everyone. */
  remove(id: string): void {
    this.all.delete(id);
  }

  /** Shown faintly (for everyone), or as before. */
  hide(id: string): void {
    const m = this.all.get(id);
    if (!m) return;
    if (m.get('hid')) m.delete('hid'); else m.set('hid', true);
  }

  destroy(): void {
    this.remote?.destroy();
    if (this.local) void this.local.destroy();
    if (this.ownsDoc) this.doc.destroy();
  }
}

/** A feed with the wishlist's behaviour and appearance, but kept only in this board's document. */
export class DiscussionFeed extends Wishes {
  constructor(board: Board) {
    super({ doc: board.doc, map: 'discussion' });
  }
}
