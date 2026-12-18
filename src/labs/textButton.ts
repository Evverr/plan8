import { layerRoot } from './sideViewport';
/**
 * "Кнопка T": on the selection panel of something with text, a T that turns the panel into the text
 * panel (its font and text), till the next press on the board. It stays the one panel where it is:
 * what's on it fades out, then it takes the other's width, then what's on that fades in.
 */

// Match the outgoing fade and the shell transition in labs.css.
const WIDEN = 200, IN = 180, SHIFT = 50;
let busy = false;

/** The selection panel as it's seen: the one over what's picked («Панель над элементом», src/labs) when it's
 *  out, the one at the bottom then not (it may still be there, not to be morphed from or to). */
export const SELECTION_PANEL = '.bar.panel.panel-over:not(.gone):not(.leaving)';
export function selectionPanel(): HTMLElement | null {
  return document.querySelector<HTMLElement>(SELECTION_PANEL) ?? document.querySelector<HTMLElement>('.bar.panel:not(.gone):not(.leaving)');
}

/**
 * The panel `from` (a selector) turning into the one that `swap` brings ('tfmt' the text panel,
 * 'panel' the selection panel), standing where it stands. While it goes on, a body like theirs
 * (.panel-shell) stands in for both, and they show only what's on them (see labs.css).
 */
export function morphPanel(from: string, to: 'tfmt' | 'panel', swap: () => void): void {
  const a = from === '.bar.panel' ? selectionPanel() : document.querySelector<HTMLElement>(`${from}:not(.gone):not(.leaving)`);
  if (!a || busy) { swap(); return; }
  busy = true;
  grow(a, a.getBoundingClientRect(), to, swap);
}

/**
 * The same, once one panel's already given way to the other (by what's typed in starting or ending, say):
 * from where the one stood (`r`), the other coming in unseen as it comes, then its buttons fading in. So
 * the text panel and the selection panel turn into one another rather than one going and the other coming.
 */
export function morphFrom(r: DOMRect | null, to: 'tfmt' | 'panel'): void {
  if (!r || busy) return;
  busy = true;
  // (Unseen at once, before it's drawn: see labs.css.)
  document.documentElement.dataset.morphIn = to;
  grow(null, r, to, () => {});
}

function grow(a: HTMLElement | null, r: DOMRect, to: 'tfmt' | 'panel', swap: () => void): void {
  const root = document.documentElement;
  const shell = document.createElement('div');
  shell.className = 'panel-shell';
  // (Its shadow too: the main panels at the window's edges have one of their own.)
  Object.assign(shell.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, boxShadow: a ? getComputedStyle(a).boxShadow : 'var(--panel-shadow)' });
  layerRoot().append(shell);
  // What's on it fades out, and stays out whatever it does as it goes (its own going away, its ghost).
  if (a) { a.dataset.morph = ''; a.dataset.morphOut = ''; }
  const done = () => { shell.remove(); delete root.dataset.morphIn; busy = false; };
  setTimeout(() => {
    // The other comes in unseen (see labs.css), and the body takes its width.
    root.dataset.morphIn = to;
    swap();
    let tries = 0;
    const find = () => {
      const seek = () => (to === 'tfmt' ? document.querySelector<HTMLElement>('.tfmt:not(.gone):not(.leaving)') : selectionPanel());
      const first = seek();
      if (!first) { if (++tries < 10) requestAnimationFrame(find); else done(); return; }
      let b: HTMLElement = first;
      shell.style.boxShadow = getComputedStyle(b).boxShadow;
      b.dataset.morph = '';
      b.dataset.morphed = '';
      // The body follows where it stands and its size each frame as it finds them (a panel measures what
      // fits it, and may again as the other one goes), gliding there as the controls fade in.
      let last = '', since = performance.now(), shown = 0;
      const t0 = since;
      const follow = () => {
        // (The one it's turning into taken away as it goes, another put in its place (a cell of a table
        // picked after another, say): that one followed; none, it's done. Never to where a panel no longer
        // on the page stands, the screen's top left corner: the body flew there.)
        if (!b.isConnected) {
          const next = seek();
          if (!next) { done(); return; }
          b = next;
          b.dataset.morph = '';
          b.dataset.morphed = '';
          shown = 0;
        }
        const q = b.getBoundingClientRect();
        if (q.width < 1) {
          if (performance.now() - t0 > 1000) finish();
          else requestAnimationFrame(follow);
          return;
        }
        const now = `${Math.round(q.left)}|${Math.round(q.top)}|${Math.round(q.width)}|${Math.round(q.height)}`, t = performance.now();
        if (now !== last) {
          last = now;
          since = t;
          Object.assign(shell.style, { left: `${q.left}px`, top: `${q.top}px`, width: `${q.width}px`, height: `${q.height}px` });
        }
        const late = t - t0 > 1000;
        // Fade controls in during expansion, with a soft edge inside the moving shell.
        // Let the fade recede into the padding as the shell reaches full width.
        const body = shell.getBoundingClientRect();
        const inset = [body.top - q.top, q.right - body.right, q.bottom - body.bottom, body.left - q.left].map(d => Math.max(0, d));
        b.style.clipPath = inset.some(Boolean) ? `inset(${inset.map(d => d + 'px').join(' ')})` : '';
        const [, right, , left] = inset;
        const feather = Math.min(48, body.width / 3, (WIDEN + 30 - (t - since)) * 0.6);
        b.style.maskImage = q.width > r.width && feather > 0
          ? `linear-gradient(to right, transparent ${left}px, black ${left + feather}px, black ${q.width - right - feather}px, transparent ${q.width - right}px)`
          : '';
        // On double click the previous panel fades out for 80 ms, including SHIFT.
        if (!shown && t - t0 >= 30) { shown = t; reveal(); }
        if (shown && ((t - since >= WIDEN && t - shown >= IN + 10) || late)) { finish(); return; }
        requestAnimationFrame(follow);
      };
      const finish = () => {
        b.style.clipPath = '';
        b.style.maskImage = '';
        b.style.transition = '';
        b.style.opacity = '';
        delete b.dataset.morph;
        // (The body goes as the panel's own is back, the same frame: both there at once, their 89% glass
        // over one another, would flash lighter on a dark board.)
        done();
      };
      const reveal = () => {
        // What's on it fades in; then it's itself again. (Its own coming in, a slide up, never played: off
        // for good on it, as it'd start again once it's no longer held back; its going away still plays,
        // see labs.css.)
        b.style.opacity = '0';
        delete root.dataset.morphIn;
        void b.offsetWidth;
        b.style.transition = `opacity ${IN}ms ease-in-out`;
        b.style.opacity = '1';
      };
      follow();
    };
    requestAnimationFrame(find);
  }, SHIFT);
}
