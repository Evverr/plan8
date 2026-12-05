import { PanelHeading } from '../ui/PanelHeading';
import { useEffect, useMemo } from 'react';
import type { Board } from '../model/board';
import { WishlistPage } from './WishlistPage';
import { DiscussionFeed } from './wishes';
import type { RailPopupPlacement } from '../ui/panels/railPopup';

/** The discussion opens beside its button and stores its feed in this board. */
export function Discussion({ board, placement, onClose }: {
  board: Board;
  placement: RailPopupPlacement | null;
  onClose: () => void;
}) {
  const feed = useMemo(() => new DiscussionFeed(board), [board]);
  useEffect(() => () => feed.destroy(), [feed]);
  return (
    <aside className="discussion" aria-label="Обсуждение" data-rail-side={placement?.side}
      style={placement ? { left: placement.left, right: placement.right } : undefined}>
      <PanelHeading title="Обсуждение" onClose={onClose} />
      <div className="discussion-body"><WishlistPage feed={feed} mode="discussion" /></div>
    </aside>
  );
}
