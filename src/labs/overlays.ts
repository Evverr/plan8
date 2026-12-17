import type { Editor } from '../editor/editor';
import type { Item } from '../model/types';
import type { Point } from '../canvas/geometry';
import { boxOf } from '../canvas/geometry';
import { font } from '../canvas/text';
import { drawEmoji, emojiUrl } from '../emoji/emoji';
import { drawIcon } from '../icons/icons';
import { labOn, myId } from './labs';
import { authorName } from './nicknameProfile';
import { zoomFade, zoomFading, zoomSize } from './zoomFade';

/**
 * What the features on trial draw over the board, at screen scale: a lock on locked items, the
 * reactions under items, and the laser pointer's trails (yours and other people's).
 */

/** The wishlist uses these six reactions. On the board they keep their original order. */
export const REACTIONS = ['emoji-27', 'emoji-24', 'emoji-23', 'emoji-25', 'emoji-63', 'emoji-41'];

const dark = () => document.documentElement.dataset.theme === 'dark';

const LOCK_RADIUS = 10;
const LOCK_HIT_RADIUS = 18;
const badges = new WeakMap<Editor, Point & { id: string }>();
const lockFades = new WeakMap<Editor, Map<string, { start: number; show: boolean }>>();

/** Keep outgoing badges drawable, but only the newly revealed one can receive a click. */
function lockOpacity(ed: Editor, active: string | undefined) {
  let fades = lockFades.get(ed);
  if (!fades && !active) return;
  if (!fades) lockFades.set(ed, fades = new Map());
  const now = performance.now(), duration = 160;
  if (active && !fades.has(active)) fades.set(active, { start: now, show: true });
  const opacity = new Map<string, number>();
  for (const [id, fade] of fades) {
    const show = id === active;
    if (show !== fade.show) {
      // Reverse from the current opacity when the user clicks again mid-transition.
      fade.start = now - Math.max(0, duration - (now - fade.start));
      fade.show = show;
    }
    const t = Math.min(1, (now - fade.start) / duration);
    if (!show && t === 1) { fades.delete(id); continue; }
    const a = show ? t : 1 - t;
    opacity.set(id, a * a * (3 - 2 * a));
    if (t < 1) ed.requestRender();
  }
  if (!fades.size) lockFades.delete(ed);
  return opacity;
}

export function lockAt(ed: Editor, p: Point): string | undefined {
  const badge = badges.get(ed);
  if (!badge || ed.revealedLock !== badge.id || !labOn('lock') || !labOn('lockIcon')) return;
  if (Math.hypot(p.x - badge.x, p.y - badge.y) <= LOCK_HIT_RADIUS && ed.board.get(badge.id)?.lock) return badge.id;
}

/** The revealed lock stays at the visible top right, in screen pixels. */
function drawLock(ctx: CanvasRenderingContext2D, ed: Editor, it: Item, width: number, height: number, opacity: number, active: boolean) {
  const b = boxOf(it), p = ed.toScreen({ x: b.x + b.w, y: b.y });
  const inset = LOCK_RADIUS + 2;
  const x = Math.max(inset, Math.min(width - inset, Math.round(p.x) + 2));
  const y = Math.max(inset, Math.min(height - inset, Math.round(p.y) - 2));
  if (active) badges.set(ed, { id: it.id, x, y });
  ctx.save();
  ctx.globalAlpha = opacity * (ed.selection.has(it.id) ? 1 : 0.8);
  ctx.shadowColor = 'rgba(0, 0, 0, .18)';
  ctx.shadowBlur = 4;
  ctx.shadowOffsetY = 1;
  ctx.fillStyle = dark() ? '#2A2F38' : '#fff';
  ctx.beginPath();
  ctx.arc(x, y, LOCK_RADIUS, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowColor = 'transparent';
  // Our padlock (lock-l-solid: square, no keyhole), 16 across in the middle.
  ctx.globalAlpha = opacity * (ed.hotLock === it.id ? 1 : 0.5);
  drawIcon(ctx, 'lock-l-solid', x - 8, y - 8, 16, dark() ? '#4DA3FF' : '#0080FF');
  ctx.restore();
  ctx.globalAlpha = 1;
}

/** Where each reaction under an item was drawn last, on the canvas, to be clicked. */
export interface Pill { x: number; y: number; w: number; h: number; id: string; emoji: string }
let pills: Pill[] = [];

/** The reaction under a point on the canvas, if any. */
export const pillAt = (p: Point): Pill | undefined => pills.find((r) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h);

/** Under the item's lower left corner, a row of pills (under its selection frame): an emoji and how many put it, on white 80% opaque
 *  (yours alike). */
function drawReactions(ctx: CanvasRenderingContext2D, ed: Editor, it: Item, k: number) {
  const b = boxOf(it), p = ed.toScreen({ x: b.x, y: b.y + b.h });
  if (b.w * ed.cam.z < 24) return;
  // k times their size, from the item's corner.
  const x0 = Math.round(p.x), y0 = Math.round(p.y);
  ctx.save();
  ctx.translate(x0, y0);
  ctx.scale(k, k);
  let x = 0;
  // (1 off its edge.)
  const y = 1, h = 24;
  ctx.font = font(12, 500);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  const extra = Object.keys(it.rx ?? {}).filter(id => !REACTIONS.includes(id) && emojiUrl(id));
  for (const emoji of [...REACTIONS, ...extra]) {
    const who = it.rx?.[emoji];
    if (!who?.length) continue;
    const text = String(who.length), w = 8 + 16 + 5 + Math.ceil(ctx.measureText(text).width) + 9;
    ctx.shadowColor = 'rgba(0, 0, 0, .12)';
    ctx.shadowBlur = 3;
    ctx.shadowOffsetY = 1;
    ctx.fillStyle = dark() ? 'rgba(42, 47, 56, .8)' : 'rgba(255, 255, 255, .8)';
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, h / 2);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    drawEmoji(ctx, emoji, x + 8, y + 4, 16);
    ctx.fillStyle = dark() ? '#D5D9E0' : '#454545';
    ctx.fillText(text, x + 8 + 16 + 5, y + h / 2 + 0.5);
    pills.push({ x: x0 + x * k, y: y0 + y * k, w: w * k, h: h * k, id: it.id, emoji });
    x += w + 4;
  }
  ctx.restore();
}

/** Puts this browser's reaction on the items, or takes it off if it's on all of them already. */
export function toggleReaction(ed: Editor, ids: string[], emoji: string): void {
  const me = myId(), items = ids.map((id) => ed.board.get(id)).filter((i): i is Item => !!i);
  const allMine = items.every((it) => it.rx?.[emoji]?.includes(me));
  ed.board.transact(() => {
    // (Who put it, by name, for its hint: kept on the board, see reactionNames.)
    const name = authorName(), people = (ed.board.meta.get('people') as Record<string, string> | undefined) ?? {};
    if (!allMine && name && people[me] !== name) ed.board.meta.set('people', { ...people, [me]: name });
    for (const it of items) {
      const rx = { ...(it.rx ?? {}) }, who = (rx[emoji] ?? []).filter((w) => w !== me);
      if (!allMine) who.push(me);
      if (who.length) rx[emoji] = who; else delete rx[emoji];
      ed.board.update(it.id, { rx: Object.keys(rx).length ? rx : undefined });
    }
  });
}

/** Those who put a reaction, by name (kept on the board as they put it; from before, «участник»): a few,
 *  and how many more. */
export function reactionNames(ed: Editor, pill: Pill): string {
  const who = ed.board.get(pill.id)?.rx?.[pill.emoji] ?? [], people = (ed.board.meta.get('people') as Record<string, string> | undefined) ?? {};
  const names = who.map((id) => (id === myId() ? 'вы' : people[id] ?? 'участник'));
  return names.length > 5 ? `${names.slice(0, 5).join(', ')} и ещё ${names.length - 5}` : names.join(', ');
}

/* ---------- the laser pointer ---------- */

/** How long a laser trail takes to fade, in ms. */
export const LASER_FADE = 1000;
/** A trail: points on the board, each with when it was drawn (performance.now()). */
export interface TrailPoint { x: number; y: number; t: number }
export const laser = {
  mine: [] as TrailPoint[],
  /** Other people's, by their client id, with their colour. */
  theirs: new Map<number, { color: string; pts: TrailPoint[] }>(),
};

/** A trail as one tapering stroke: thick and bright at its head, thinning to nothing as it fades,
 *  with a glow round it and a white core. */
function drawTrail(ctx: CanvasRenderingContext2D, ed: Editor, pts: TrailPoint[], color: string, now: number): boolean {
  const live = pts.filter((p) => now - p.t < LASER_FADE);
  if (!live.length) return false;
  const sp = live.map((p) => ed.toScreen(p)), k = live.map((p) => 1 - (now - p.t) / LASER_FADE);
  const outline = (scale: number) => {
    const left: Point[] = [], right: Point[] = [];
    for (let i = 0; i < sp.length; i++) {
      const a = sp[Math.max(0, i - 1)], b = sp[Math.min(sp.length - 1, i + 1)];
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, r = (1 + 4 * k[i]) * scale;
      left.push({ x: sp[i].x - (dy / d) * r, y: sp[i].y + (dx / d) * r });
      right.push({ x: sp[i].x + (dy / d) * r, y: sp[i].y - (dx / d) * r });
    }
    ctx.beginPath();
    [...left, ...right.reverse()].forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
    ctx.fill();
    // A round end at the head.
    const head = sp[sp.length - 1];
    ctx.beginPath();
    ctx.arc(head.x, head.y, (1 + 4 * k[k.length - 1]) * scale, 0, Math.PI * 2);
    ctx.fill();
  };
  ctx.globalAlpha = Math.min(1, k[k.length - 1] * 2);
  ctx.shadowColor = color;
  ctx.shadowBlur = 12;
  ctx.fillStyle = color;
  outline(1);
  ctx.shadowColor = 'transparent';
  ctx.fillStyle = 'rgba(255, 255, 255, .7)';
  outline(0.3);
  ctx.globalAlpha = 1;
  return true;
}

export const LASER_COLOR = '#FF3B30';

/** Locks and reactions on items: drawn under the selection frames (see Editor.underlays). */
export function drawMarks(ctx: CanvasRenderingContext2D, ed: Editor): void {
  pills = [];
  badges.delete(ed);
  const lock = ed.revealedLock && labOn('lock') && labOn('lockIcon') && ed.board.get(ed.revealedLock)?.lock ? ed.revealedLock : undefined;
  const locks = lockOpacity(ed, lock);
  const reactions = labOn('reactions');
  if (locks?.size || reactions) {
    const view = ed.viewRect();
    for (const it of ed.shown()) {
      const opacity = locks?.get(it.id);
      if (opacity === undefined && !(reactions && it.rx)) continue;
      const b = boxOf(it);
      if (b.x > view.x + view.w || b.y > view.y + view.h + 40 / ed.cam.z || b.x + b.w < view.x - 40 / ed.cam.z || b.y + b.h < view.y) continue;
      // (Picked or not: they aren't what's done to it.)
      const rx = reactions && it.rx ? zoomFade('reactions', ed.cam.z) : 0;
      if (rx) { ctx.globalAlpha = rx; drawReactions(ctx, ed, it, zoomSize('reactions', ed.cam.z)); ctx.globalAlpha = 1; }
      if (opacity !== undefined && b.x + b.w >= view.x && b.y <= view.y + view.h) {
        drawLock(ctx, ed, it, Math.round(view.w * ed.cam.z), Math.round(view.h * ed.cam.z), opacity, it.id === lock);
      }
    }
  }
}

/** Everything else above; returns whether anything's still fading (and wants another frame). */
export function drawLabs(ctx: CanvasRenderingContext2D, ed: Editor): boolean {
  let moving = false;
  const now = performance.now();
  if (labOn('laser')) {
    for (const [id, t] of laser.theirs) {
      if (drawTrail(ctx, ed, t.pts, t.color, now)) moving = true;
      else laser.theirs.delete(id);
    }
    if (drawTrail(ctx, ed, laser.mine, LASER_COLOR, now)) moving = true;
    else laser.mine = [];
  }
  return moving || zoomFading();
}
