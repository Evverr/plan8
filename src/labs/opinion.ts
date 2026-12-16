import { pointInRect, toLocal, type Point, type Rect } from '../canvas/geometry';
import { boardImage } from '../canvas/pictures';
import type { Peer, Scene } from '../canvas/renderer';
import { font } from '../canvas/text';
import type { Editor } from '../editor/editor';
import { interfaceText } from '../i18n/english';
import { STRONG_SWATCHES, STRONG_COLORS, type Item } from '../model/types';
import { isLocked, myId } from './labs';
import { OPINION_SIZE, opinionLayout, opinionPoint, opinionPosition, traySlot } from './opinionLayout';
import type { OpinionProfile } from './opinionProfile';

export const newOpinion = () => ({ ...OPINION_SIZE, opinion: true, text: '', color: 'none', rad: 12, shadow: false });
export interface OpinionDrag { type: 'opinionDrag'; id: string; at: Point; offset: Point; start: Point }
type Vote = Point & { color: string; initials: string };
type Marker = Point & { id: string; r: number; color: string; initials: string; thumbnail?: string };
const colors = STRONG_SWATCHES.filter(([key]) => key !== 'graphite' && key !== 'gray').map(([, hex]) => hex);
const labels = ['Очень плохо', 'Плохо', 'Нормально', 'Хорошо', 'Отлично'];
const labelKeys = ['opinionLabel0', 'opinionLabel1', 'opinionLabel2', 'opinionLabel3', 'opinionLabel4'] as const;
const labelX = [21, 253, 484.5, 704.5, 946];
const VOTE = 'opinion:';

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
  return name.trim().split(/\s+/).slice(0, 2).map(part => Array.from(part)[0]).join('').toUpperCase() || '?';
}

/** Votes outlive the connection. Only participants still here and without a vote appear in the tray. */
export function opinionMarkers(it: Item, me: OpinionProfile, peers: Peer[]) {
  const { band, tray, k } = opinionLayout(it), r = k * 15;
  const online = new Map<string, Pick<Peer, 'color' | 'name' | 'thumbnail'>>();
  for (const peer of peers) if (peer.participantId) online.set(peer.participantId, peer);
  online.set(me.participantId, me);
  const markers: Marker[] = [];
  const used = new Set<string>();
  for (const [key, value] of Object.entries(it)) {
    if (!key.startsWith(VOTE)) continue;
    const vote = value as Vote;
    if (!vote || !(vote.x >= 0 && vote.x <= 1 && vote.y >= 0 && vote.y <= 1)) continue;
    const id = key.slice(VOTE.length), person = online.get(id);
    const color = colors.includes(vote.color) ? vote.color : colors[0];
    markers.push({ ...opinionPoint(band, r, vote), r, id, color, thumbnail: person?.thumbnail,
      initials: person ? initials(person.name) : vote.initials || '?' });
    online.delete(id);
    used.add(color);
  }
  const waiting = [...online.keys()].sort();
  waiting.forEach((id, i) => {
    const person = online.get(id)!;
    const color = colors.includes(person.color) && !used.has(person.color) ? person.color
      : colors.find(c => !used.has(c)) ?? colors[i % colors.length];
    used.add(color);
    markers.push({ ...traySlot(tray, i, waiting.length), id, color, initials: initials(person.name), thumbnail: person.thumbnail });
  });
  return markers;
}

function ownCircle(ed: Editor, it: Item) {
  const participantId = myId();
  return opinionMarkers(it, { name: '', color: colors[0], ...ed.presence?.me, participantId }, ed.presence?.peers() ?? [])
    .find(m => m.id === participantId)!;
}
function contains(m: Marker, p: Point) {
  return Math.hypot(m.x - p.x, m.y - p.y) <= m.r;
}
export function opinionHot(ed: Editor, it: Item, w: Point) {
  return contains(ownCircle(ed, it), toLocal(it, w)) ? VOTE + it.id : null;
}
export function pressOpinion(ed: Editor, it: Item, w: Point) {
  const p = toLocal(it, w), m = ownCircle(ed, it);
  if (!contains(m, p)) return false;
  ed.setSelection([]);
  ed.gesture = { type: 'opinionDrag', id: it.id, start: w, at: w, offset: { x: m.x - p.x, y: m.y - p.y } };
  ed.setCursor('grabbing', true);
  return true;
}
function dragPoint(it: Item, g: OpinionDrag, at: Point) {
  const p = toLocal(it, at);
  return { x: p.x + g.offset.x, y: p.y + g.offset.y };
}
export function releaseOpinion(ed: Editor, it: Item, g: OpinionDrag, w: Point) {
  if (Math.hypot(w.x - g.start.x, w.y - g.start.y) * ed.cam.z < 2) return;
  const p = dragPoint(it, g, w), { band, tray, k } = opinionLayout(it);
  const { color, initials, id } = ownCircle(ed, it);
  if (!pointInRect(p, band) && !pointInRect(p, tray)) return;
  const vote = pointInRect(p, tray) ? undefined : { ...opinionPosition(band, 15 * k, p), color, initials };
  ed.board.update(it.id, { [VOTE + id]: vote });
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

function drawMarker(ctx: CanvasRenderingContext2D, m: Marker, avatars: boolean, z: number) {
  const { x, y, r } = m;
  ctx.save();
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
    ctx.fillStyle = m.color;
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
  const participantId = myId();
  const markers = opinionMarkers(it, { name: '', color: colors[0], ...s.opinionMe, participantId }, s.peers);
  const own = markers.find(m => m.id === participantId)!;
  for (const m of markers) if (m !== own) drawMarker(ctx, m, !!it.opinionAvatars, z);
  const drag = s.opinionDrag;
  if (drag?.id === it.id) Object.assign(own, dragPoint(it, drag, drag.at), { r: k * 15 });
  else if (s.hotPlus === VOTE + it.id) own.r *= 1.1;
  drawMarker(ctx, own, !!it.opinionAvatars, z);
  ctx.restore();
}
