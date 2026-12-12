import { useLayoutEffect } from 'react';

/** Run once per board, after the rails have measured their buttons and settled on an edge. */
export function usePanelEntrance() {
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.panelSetup = '';
    const animations: Animation[] = [];
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        const panels = Array.from(document.querySelectorAll<HTMLElement>('.topbar, .zoom.bar, .tools'));
        const positions = panels.map(panel => ({ panel, box: panel.getBoundingClientRect() }));
        delete root.dataset.panelSetup;
        if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        for (const { panel, box } of positions) {
          if (!box.width || !box.height) continue;
          // Include the shadow. Independent translate preserves the rail's own centring transform.
          const margin = 20;
          const vertical = panel.matches('.tools');
          const x = vertical ? (box.left < innerWidth - box.right ? -box.right - margin : innerWidth - box.left + margin) : 0;
          const y = vertical ? 0 : (box.top < innerHeight - box.bottom ? -box.bottom - margin : innerHeight - box.top + margin);
          animations.push(panel.animate([{ translate: `${x}px ${y}px`, opacity: 0 }, { translate: '0px 0px', opacity: 1 }],
            { delay: 50, duration: 1200, easing: 'cubic-bezier(0.12, 1, 0.2, 1)', fill: 'backwards' }));
        }
      });
    });
    return () => {
      cancelAnimationFrame(frame);
      delete root.dataset.panelSetup;
      for (const animation of animations) animation.cancel();
    };
  }, []);
}
