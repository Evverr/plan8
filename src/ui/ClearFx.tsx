import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import picture from './clear/plan.webp';
import { layerRoot } from '../labs/sideViewport';

/** How long the picture comes in, stays and flies off, in ms (matched by the keyframes in the styles). */
const COME = 600, STAY = 300, GO = 1000;

/** Warm the browser cache after the board mounts. A failed preload can retry on clear. */
export function preloadClearFx() {
  const img = new Image();
  img.fetchPriority = 'low';
  img.src = picture;
  void img.decode?.().catch(() => {});
  // Keep the resource referenced while this board is open.
  return () => img.removeAttribute('src');
}

/**
 * The picture over the board once it's been cleared: it comes in growing from small, stays a
 * moment, then fades away growing faster and faster, as if flying at you. It lets clicks through
 * the whole time. Start both the CSS animation and its timer only when the image is ready.
 */
export function ClearFx({ onDone }: { onDone: () => void }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(onDone, COME + STAY + GO);
    return () => clearTimeout(t);
  }, [ready, onDone]);
  return createPortal(
    <div hidden={!ready} className={ready ? 'clear-fx' : undefined} aria-hidden="true" style={{ '--come': `${COME}ms`, '--stay': `${STAY}ms`, '--go': `${GO}ms` } as React.CSSProperties}>
      <img className={ready ? 'clear-fx-pic' : undefined} src={picture} alt="" draggable={false}
        onError={onDone} onLoad={async e => {
          const img = e.currentTarget;
          await img.decode?.().catch(() => {});
          if (img.isConnected) setReady(true);
        }} />
    </div>,
    layerRoot(),
  );
}
