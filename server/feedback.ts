import { randomUUID } from 'node:crypto';
import * as Y from 'yjs';
import type { Admin, Principal } from './admin';
import type { Wish } from '../src/labs/wishes';

export const feedName = 'feedback-v1';
export const privateRoom = (name: string) => name === feedName || name === 'wishlist';

// On Render the browser never writes into the shared feed directly. Keep the existing
// document format so an update does not discard old posts, categories or reactions.
export class Feedback {
  private readonly all: Y.Map<Y.Map<unknown>>;
  constructor(private admin: Admin, private doc: Y.Doc) {
    this.all = doc.getMap('wishes');
  }
  stats() {
    let today = 0, unread = 0;
    this.all.forEach(m => {
      if (Number(m.get('at')) > Date.now() - 86400000) today++;
      if (!m.get('read') && !m.get('hid')) unread++;
    });
    return {today,unread};
  }
  handle(u: Principal, data: Record<string, unknown>) {
    const { action, id, category, page, sort } = data;
    if (!this.admin.allow(u.id + ':feed', 120) || !this.admin.allow('feed', 3000)) return 429;
    if (action === 'list') {
      const list: Wish[] = [];
      this.all.forEach((m,id) => {
        const hidden = !!m.get('hid');
        if (u.admin && data.unread && (hidden || m.get('read'))) return;
        const cat = String(m.get('categoryV2') ?? 'general');
        if ((hidden && !u.admin) || (category && category !== cat)) return;
        const likes = m.get('likes') as Y.Map<boolean> | undefined;
        list.push({ id, category: cat, hidden, text: String(m.get('text') ?? ''), by: String(m.get('by') ?? ''),
          at: Number(m.get('at')), likes: likes?.size ?? 0, rx: [{ emoji:'emoji-27', n:likes?.size ?? 0, mine:!!likes?.has(u.id) }] });
      });
      list.sort((a,b) => (sort === 'likes' && b.likes - a.likes) || b.at - a.at);
      const start = Math.min(Math.max(0, Math.floor((list.length - 1) / 40)), Math.max(0, Math.trunc(Number(page) || 0))) * 40;
      return { total: list.length, items: list.slice(start, start + 40) };
    }
    if (action === 'read') {
      if (!u.admin) return 403;
      if (!Array.isArray(data.ids) || data.ids.length > 40 || !data.ids.every(id => typeof id === 'string')) return 400;
      const ids = data.ids;
      this.doc.transact(() => {
        for (const id of ids) this.all.get(id)?.set('read',true);
      });
      return 200;
    }
    if (this.admin.blocked(u, 'feedback') || (!u.admin && this.admin.settings.readOnly)) return 403;
    if (action === 'add') {
      const text = typeof data.text === 'string' ? data.text.trim() : '';
      if (!text || text.length > 1000 || typeof category !== 'string' || !/^[a-z]{1,24}$/.test(category)) return 400;
      if (!this.admin.take(u,'feedback',this.admin.quotas.feedback) || !this.admin.capacity(u,'feedback')) return 429;
      if (this.all.size >= 10000) return 409;
      const post = new Y.Map<unknown>();
      this.doc.transact(() => {
        this.all.set(randomUUID(), post);
        if (u.admin) post.set('read',true);
        post.set('text', text);
        post.set('by', typeof data.name === 'string' ? data.name.trim().slice(0,24) : '');
        post.set('at', Date.now());
        post.set('categoryV2', category);
        post.set('likes', new Y.Map<boolean>());
      });
      if (!u.admin) this.admin.activity.count(u.id,{posts:1});
      return 200;
    }
    if (typeof id !== 'string') return 400;
    const post = this.all.get(id);
    if (!post) return 404;
    if (action === 'like') {
      if (post.get('hid') && !u.admin) return 403;
      if (!this.admin.allow(u.id + ':likes', 60)) { this.admin.excess(u,'feedback','rate'); return 429; }
      const likes = post.get('likes') as Y.Map<boolean> | undefined;
      if (!likes) return 400;
      if (likes.has(u.id)) likes.delete(u.id);
      else likes.set(u.id, true);
    } else if (!u.admin) return 403;
    else if (action === 'delete') this.all.delete(id);
    else if (action === 'hide') post.set('hid', !post.get('hid'));
    else return 400;
    return 200;
  }
}
