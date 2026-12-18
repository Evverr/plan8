import { pointInRect, toLocal, type Point, type Rect } from '../canvas/geometry';
import { boardImage } from '../canvas/pictures';
import type { Peer, Scene } from '../canvas/renderer';
import { font } from '../canvas/text';
import type { Editor } from '../editor/editor';
import { interfaceText } from '../i18n/english';
import { STRONG_SWATCHES, STRONG_COLORS, uid, type Item } from '../model/types';
import { nicknameInitial, nicknameOnly } from './nicknameProfile';
import { isLocked, myId } from './labs';
import { OPINION_SIZE, opinionCircleAt, opinionCircles, opinionLayout, opinionPosition, type OpinionPlacement } from './opinionLayout';
import type { OpinionProfile } from './opinionProfile';

export const newOpinion = () => ({ ...OPINION_SIZE, opinion: true, text: '', color: 'none', rad: 12, shadow: false });
export interface OpinionDrag { type: 'opinionDrag'; id: string; circleId: string; at: Point; offset: Point; start: Point }
type Marker = Point & { id: string; r: number; color: string; initials: string; thumbnail?: string };
const colors = STRONG_SWATCHES.filter(([key]) => key !== 'graphite' && key !== 'gray').map(([, hex]) => hex);
const labels = ['Очень плохо', 'Плохо', 'Нормально', 'Хорошо', 'Отлично'];
const labelKeys = ['opinionLabel0', 'opinionLabel1', 'opinionLabel2', 'opinionLabel3', 'opinionLabel4'] as const;
const labelX = [21, 253, 484.5, 704.5, 946];
const VOTE = 'opinion:';
const REFILL_MS = 350;
// A refill is a local animation, independent for each tray slot, never a board change.
const refills = new WeakMap<Editor, Map<string, number>>();
const markerKey = (it: Item, id: string) => VOTE + it.id + ':' + id;

export function opinionRefillFrame(ed: Editor, now: number) {
  const starts = refills.get(ed);
  if (!starts?.size) return;
  const opacity = new Map<string, number>();
  for (const [key, start] of starts) {
    const t = Math.max(0, (now - start) / REFILL_MS);
    if (t >= 1) starts.delete(key);
    else opacity.set(key, t * t * (3 - 2 * t));
  }
  if (opacity.size) ed.requestRender();
  return opacity;
}

function title(it: Item) {
  return it.opinionQuestion || interfaceText('Ваше мнение. Расположите кружок');
}
function label(it: Item, i: number) {
  return it[labelKeys[i]] || interfaceText(labels[i]);
}
export function editOpinion(ed: Editor, it: Item, w: Point) {
  const p = toLocal(it, w), { panel, band } = opinionLayout(it);
  if (!pointInRect(p, panel) || pointInRect(p, band)) return;
  const question = p.y < band.y;
  const i = Math.round(4 * (p.x - it.x) / it.w);
  const text = question ? 'Вопрос' : 'Подпись на шкале';
  window.dispatchEvent(new CustomEvent('planx:confirm', { detail: {
    text, placeholder: text, action: 'Сохранить', input: question ? title(it) : label(it, i),
    maxLength: question ? 100 : 24,
    ok: (value: string) => {
      const now = ed.board.get(it.id);
      if (now?.opinion && !isLocked(now)) ed.board.update(it.id, { [question ? 'opinionQuestion' : labelKeys[i]]: value.trim() || undefined });
    },
  } }));
}

function initials(name: string) {
  if (nicknameOnly) return nicknameInitial(name);
  return name.trim().split(/\s+/).slice(0, 2).map(part => Array.from(part)[0]).join('').toUpperCase() || '?';
}

// Unclaimed circles show the local profile. A drop credits the participant who moved that circle.
export function opinionMarkers(it: Item, me: OpinionProfile, peers: Peer[]): Marker[] {
  const online = new Map<string, Pick<Peer, 'name' | 'thumbnail'>>();
  for (const peer of peers) if (peer.participantId) online.set(peer.participantId, peer);
  online.set(me.participantId, me);
  return opinionCircles(it).map(({ x, y, r, id, swatch, placement }) => {
    const person = placement ? online.get(placement.participantId ?? id.slice(VOTE.length)) : me;
    const color = placement && colors.includes(placement.color) ? placement.color : STRONG_COLORS[swatch];
    return { x, y, r, id, color, thumbnail: person?.thumbnail, initials: person ? initials(person.name) : placement?.initials || '?' };
  });
}

export function opinionHot(_ed: Editor, it: Item, w: Point) {
  const m = opinionCircleAt(it, toLocal(it, w));
  return m ? markerKey(it, m.id) : null;
}
export function pressOpinion(ed: Editor, it: Item, w: Point) {
  const p = toLocal(it, w), m = opinionCircleAt(it, p);
  if (!m) return false;
  refills.get(ed)?.delete(markerKey(it, m.id));
  ed.setSelection([]);
  ed.gesture = { type: 'opinionDrag', id: it.id, circleId: m.id, start: w, at: w, offset: { x: m.x - p.x, y: m.y - p.y } };
  ed.setCursor('grabbing', true);
  return true;
}
function dragPoint(it: Item, g: OpinionDrag, at: Point) {
  const p = toLocal(it, at);
  return { x: p.x + g.offset.x, y: p.y + g.offset.y };
}
export function releaseOpinion(ed: Editor, it: Item, g: OpinionDrag, w: Point) {
  if (Math.hypot(w.x - g.start.x, w.y - g.start.y) * ed.cam.z < 2) return;
  const circles = opinionCircles(it), m = circles.find(c => c.id === g.circleId);
  if (!m) return;
  const position = opinionPosition(it, dragPoint(it, g, w));
  if (position.space === 'tray') {
    if (m.placement) ed.board.update(it.id, { [m.id]: undefined });
    return;
  }
  const placement: OpinionPlacement = {
    ...position,
    participantId: myId(), initials: initials(ed.presence?.me?.name ?? ''),
    color: m.placement?.color ?? STRONG_COLORS[m.swatch],
    order: (circles.at(-1)?.placement?.order ?? 0) + 1,
  };
  // Tray circles are reusable sources. Only the dropped copy is shared.
  if (!m.placement && !(typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches)) {
    const starts = refills.get(ed) ?? new Map<string, number>();
    starts.set(markerKey(it, m.id), performance.now());
    refills.set(ed, starts);
  }
  const key = m.placement ? m.id : VOTE + uid();
  ed.board.update(it.id, { [key]: placement });
}

const pictures = new Map<string, HTMLImageElement>();
function picture(src?: string) {
  if (!src || src.length > 20000 || !/^data:image\/(webp|png|jpeg);base64,/.test(src)) return;
  let img = pictures.get(src);
  if (!img) {
    img = boardImage(src);
    if (!img) return;
    if (pictures.size >= 128) pictures.delete(pictures.keys().next().value!);
    pictures.set(src, img);
  }
  return img.complete && img.naturalWidth ? img : undefined;
}

function drawMarker(ctx: CanvasRenderingContext2D, m: Marker, avatars: boolean, z: number, opacity = 1, color = m.color) {
  const { x, y, r } = m;
  ctx.save();
  if (opacity < 1) ctx.globalAlpha *= opacity;
  ctx.fillStyle = '#fff';
  ctx.shadowColor = 'rgba(0,0,0,.16)';
  ctx.shadowOffsetY = z * r * 2 / 15;
  ctx.shadowBlur = z * r * 3 / 15;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.beginPath();
  ctx.arc(x, y, .8 * r, 0, Math.PI * 2);
  ctx.clip();
  const img = avatars && picture(m.thumbnail);
  if (img) ctx.drawImage(img, x - .8 * r, y - .8 * r, 1.6 * r, 1.6 * r);
  else {
    ctx.fillStyle = color;
    ctx.fill();
    if (avatars) {
      ctx.fillStyle = m.color === STRONG_COLORS.purple ? '#fff' : '#222';
      ctx.textAlign = 'center';
      ctx.font = font(r * .72, 600);
      ctx.fillText(m.initials, x, y, 1.4 * r);
    }
  }
  ctx.restore();
}

export function drawOpinion(ctx: CanvasRenderingContext2D, it: Item, s: Scene) {
  const { band, tray, panel, k } = opinionLayout(it), z = s.cam.z * s.dpr;
  const rounded = (box: Rect, radius: number) => {
    ctx.beginPath();
    ctx.roundRect(box.x, box.y, box.w, box.h, radius * k);
    ctx.fill();
  };
  ctx.save();
  ctx.fillStyle = s.theme.dark ? s.theme.surface : '#fff';
  ctx.shadowColor = 'rgba(0,0,0,.05)';
  ctx.shadowOffsetY = z * k;
  ctx.shadowBlur = z * k * 2;
  rounded(panel, 12);
  rounded(tray, 12);
  ctx.shadowColor = 'transparent';
  const cy = band.y + band.h / 2, dy = band.w * .0296;
  const gradient = ctx.createLinearGradient(band.x, cy - dy, band.x + band.w, cy + dy);
  gradient.addColorStop(.01137, '#ee5720');
  gradient.addColorStop(.1252, '#f2a54f');
  gradient.addColorStop(.32159, '#ffd560');
  gradient.addColorStop(.55285, '#cdf99c');
  gradient.addColorStop(.75122, '#86ece3');
  gradient.addColorStop(.9959, '#66acf7');
  ctx.fillStyle = gradient;
  rounded(band, 10);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.font = font(19 * k);
  ctx.fillStyle = s.theme.dark ? s.theme.ink : '#222';
  ctx.fillText(title(it), it.x + it.w / 2, it.y + 27.5 * k, band.w);
  ctx.font = font(11 * k);
  ctx.fillStyle = s.theme.dark ? 'rgba(255,255,255,.5)' : 'rgba(0,0,0,.5)';
  labelX.forEach((x, i) => {
    ctx.textAlign = !i ? 'left' : i === 4 ? 'right' : 'center';
    ctx.fillText(label(it, i), it.x + it.w * x / OPINION_SIZE.w, panel.y + panel.h - 22.5 * k, it.w * (!i || i === 4 ? .125 : .19));
  });
  const me = { name: '', color: colors[0], ...s.opinionMe, participantId: myId() };
  const markers = opinionMarkers(it, me, s.peers);
  const drag = s.opinionDrag?.id === it.id ? s.opinionDrag : undefined;
  const active = markers.find(m => drag ? m.id === drag.circleId : s.hotPlus === markerKey(it, m.id));
  const draw = (m: Marker) => drawMarker(ctx, m, !!it.opinionAvatars, z, s.opinionRefills?.get(markerKey(it, m.id)), s.theme.previewColor?.('opinion', m.color));
  for (const m of markers) if (m !== active) draw(m);
  if (active) {
    if (drag) {
      Object.assign(active, dragPoint(it, drag, drag.at), { thumbnail: me.thumbnail, initials: initials(me.name) });
    }
    active.r *= 1.1;
    draw(active);
  }
  ctx.restore();
}
