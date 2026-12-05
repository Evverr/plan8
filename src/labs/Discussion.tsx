import { useEffect, useMemo, useSyncExternalStore } from 'react';
import type { Board } from '../model/board';
import { WishlistPage } from './WishlistPage';
import { DiscussionFeed } from './wishes';
import { railPopupPlacement, type RailAnchor } from '../ui/panels/railPopup';

/** The discussion opens beside its button and stores its feed in this board. */
let open = false;
let anchor: RailAnchor | null = null;
const listeners = new Set<() => void>();
export const discussionOpen = (): boolean => open;
export function setDiscussionOpen(on: boolean, nextAnchor?: RailAnchor): void {
  open = on;
  anchor = on ? nextAnchor ?? anchor : null;
  listeners.forEach((fn) => fn());
}
export const useDiscussionOpen = (): boolean =>
  useSyncExternalStore((fn) => { listeners.add(fn); return () => { listeners.delete(fn); }; }, () => open);
const useDiscussionAnchor = (): RailAnchor | null =>
  useSyncExternalStore((fn) => { listeners.add(fn); return () => { listeners.delete(fn); }; }, () => anchor);

export function Discussion({ board }: { board: Board }) {
  const on = useDiscussionOpen();
  const railAnchor = useDiscussionAnchor();
  const feed = useMemo(() => new DiscussionFeed(board), [board]);
  useEffect(() => () => feed.destroy(), [feed]);
  useEffect(() => {
    if (!on) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && !(e.target as Element)?.closest?.('.discussion textarea')) setDiscussionOpen(false); };
    const outside = (e: PointerEvent) => {
      if ((e.target as Element)?.closest?.('.discussion, [data-key="discussion"], [data-more-key="discussion"]')) return;
      setDiscussionOpen(false);
    };
    window.addEventListener('pointerdown', outside, true);
    window.addEventListener('keydown', esc);
    return () => {
      window.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('keydown', esc);
    };
  }, [on]);
  if (!on) return null;
  const placement = railAnchor ? railPopupPlacement(railAnchor, innerWidth) : null;
  return (
    <aside className="discussion" aria-label="Обсуждение" data-rail-side={placement?.side}
      style={placement ? { left: placement.left, right: placement.right } : undefined}>
      <div className="discussion-head">
        <h2>Обсуждение</h2>
        <button className="discussion-close" title="Закрыть" aria-label="Закрыть" onClick={() => setDiscussionOpen(false)}>×</button>
      </div>
      <div className="discussion-body"><WishlistPage feed={feed} mode="discussion" /></div>
    </aside>
  );
}
