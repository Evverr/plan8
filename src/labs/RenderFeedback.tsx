import type { Wish, WishFeed, WishSort } from './wishes';
import { nickname } from './nicknameProfile';
import { api, refreshAccess, tr } from './access';

export class RenderFeedback implements WishFeed {
  private listeners = new Set<() => void>();
  private timer?: number;
  private generation = 0;
  private current: Wish[] = [];
  private query = { unread:false, sort:'likes' as WishSort, category:'general', page:0 };
  total = 0;
  error = '';
  subscribe(fn: () => void) {
    this.listeners.add(fn);
    this.timer = window.setInterval(() => { if (!document.hidden) void this.load(); },15000);
    return () => { this.listeners.delete(fn); clearInterval(this.timer); };
  }
  destroy() { clearInterval(this.timer); this.listeners.clear(); this.generation++; }
  private notify() { this.listeners.forEach(fn => fn()); }
  setPage(sort: WishSort, category:string, page:number, unread = false) {
    this.query = { sort, category, page, unread };
    void this.load();
  }
  list() { return this.current; }
  private async load() {
    const n = ++this.generation;
    try {
      const { items,total } = await api<{items:Wish[];total:number}>('feedback', { action:'list', ...this.query });
      if (this.generation !== n) return;
      this.error = '';
      this.current = items;
      this.total = total;
    } catch { this.error = tr('Не удалось загрузить отзывы.', 'Could not load feedback.'); }
    this.notify();
  }
  private async write(action: string, fields: object) {
    this.error = '';
    try {
      await api('feedback', {action,...fields});
      await this.load();
      return true;
    } catch {
      this.error = tr('Не удалось сохранить изменение. Попробуйте позже.', 'Could not save the change. Please try later.');
      this.notify();
      void refreshAccess();
      return false;
    }
  }
  add(text:string,category = 'general') { return this.write('add',{ text,category,name:nickname() }); }
  markRead() { return this.write('read',{ ids:this.current.map(w=>w.id) }); }
  react(id:string) { void this.write('like',{id}); }
  hide(id:string) { void this.write('hide',{id}); }
  remove(id:string) { void this.write('delete',{id}); }
}
