import { useLayoutEffect, useRef } from 'react';
import { arrivingRails } from '../../layout';

const RAILS = '.topbar, .zoom.bar, .tools, .tools-more, .draw-panel';

function slideRails(hide: boolean, opening: boolean, running: Animation[]) {
  // Restart from the visible frame on a quick second click, without reversing the easing.
  const previous = new Map<Element, Keyframe>();
  for (const animation of running) {
    const panel = (animation.effect as KeyframeEffect).target;
    if (!panel) continue;
    const style = getComputedStyle(panel);
    previous.set(panel, { translate: style.translate, opacity: style.opacity });
  }
  for (const animation of running) animation.cancel();
  const panels = Array.from(document.querySelectorAll<HTMLElement>(RAILS));
  const positions = panels.map(panel => ({ panel, box: panel.getBoundingClientRect() }));
  const animations: Animation[] = [];
  for (const { panel, box } of positions) {
    if (!box.width || !box.height) continue;
    // Include the shadow. Independent translate preserves the rail's own centring transform.
    const margin = 20;
    const vertical = !panel.matches('.topbar, .zoom.bar');
    const x = vertical ? (box.left < innerWidth - box.right ? -box.right - margin : innerWidth - box.left + margin) : 0;
    const y = vertical ? 0 : (box.top < innerHeight - box.bottom ? -box.bottom - margin : innerHeight - box.top + margin);
    const outside = { translate: `${x}px ${y}px`, opacity: 0 };
    const inside = { translate: '0px 0px', opacity: 1 };
    const from = previous.get(panel) ?? (hide ? inside : outside);
    const animation = panel.animate([from, hide ? outside : inside], {
      delay: opening ? 50 : 0, duration: opening ? 1200 : 350,
      easing: opening ? 'cubic-bezier(0.12, 1, 0.2, 1)' : 'cubic-bezier(0.18, 0.8, 0.25, 1)', fill: 'both',
    });
    if (opening) {
      arrivingRails.set(panel, box);
      const clear = () => { if (arrivingRails.get(panel) === box) arrivingRails.delete(panel); };
      void animation.finished.then(clear, clear);
    }
    animations.push(animation);
  }
  return animations;
}

/** Board opening and the cat use the same edge-based motion. Keep the rails measurable
 * until they leave, and let them repack invisibly in the current viewport before returning. */
export function usePanelEntrance(bare: boolean) {
  const running = useRef<Animation[]>([]);
  useLayoutEffect(() => () => {
    for (const animation of running.current) animation.cancel();
    running.current = [];
    delete document.documentElement.dataset.ui;
  }, []);

  useLayoutEffect(() => {
    const root = document.documentElement;
    let frame = 0, stale = false;
    const finish = () => {
      if (stale) return;
      if (bare) root.dataset.ui = 'bare';
      delete root.dataset.panelExit;
      for (const animation of running.current) animation.cancel();
      running.current = [];
    };
    const play = () => {
      const opening = !bare && !wasHidden && !running.current.length;
      running.current = slideRails(bare, opening, running.current);
      delete root.dataset.panelSetup;
      void Promise.allSettled(running.current.map(a => a.finished)).then(finish);
    };

    const wasHidden = root.dataset.ui === 'bare';
    delete root.dataset.ui;
    if (bare) root.dataset.panelExit = '';
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      finish();
    } else if (bare || running.current.length) {
      play();
    } else {
      root.dataset.panelSetup = '';
      if (wasHidden) {
        window.dispatchEvent(new Event('planx:side-panels'));
        frame = requestAnimationFrame(play);
      } else {
        frame = requestAnimationFrame(() => { frame = requestAnimationFrame(play); });
      }
    }
    return () => {
      stale = true;
      cancelAnimationFrame(frame);
      delete root.dataset.panelSetup;
      delete root.dataset.panelExit;
    };
  }, [bare]);
}
