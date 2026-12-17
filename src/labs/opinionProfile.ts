import type * as Y from 'yjs';
import { readText } from '../storage';
import { externalProfile, nicknameOnly } from './profileSource';
import { myId } from './labs';

export const AVATAR_KEY = 'planx-profile-avatar';
export const AVATAR_CHANGE = 'planx:avatar-change';

export interface OpinionProfile {
  participantId: string;
  name: string;
  color: string;
  thumbnail?: string;
}

/** Only advertise the profile on boards with a scale. A thumbnail goes in transient presence,
 * never the full photo, and only while a scale on this board is showing pictures. */
export function observeOpinions(doc: Y.Doc, publish: (profile?: { participantId: string; thumbnail?: string }) => void) {
  const items = doc.getMap<Y.Map<unknown>>('items');
  const scales = new Set<string>(), pictures = new Set<string>();
  let photo: string | null = null, active = false;
  const refresh = () => {
    const src = !nicknameOnly && !externalProfile && pictures.size ? readText(AVATAR_KEY) : null;
    if (photo === src && active === !!scales.size) return;
    photo = src;
    active = !!scales.size;
    if (!active) { publish(); return; }
    const participantId = myId();
    publish({ participantId });
    if (!src) return;
    const img = new Image();
    img.onload = () => {
      if (src !== photo) return;
      const c = document.createElement('canvas');
      c.width = c.height = 48;
      c.getContext('2d')!.drawImage(img, 0, 0, 48, 48);
      publish({ participantId, thumbnail: c.toDataURL('image/webp', .78) });
    };
    img.src = src;
  };
  const update = (id: string) => {
    const it = items.get(id);
    if (it?.get('opinion')) scales.add(id); else scales.delete(id);
    if (scales.has(id) && it?.get('opinionAvatars')) pictures.add(id); else pictures.delete(id);
  };
  const onItems: Parameters<typeof items.observeDeep>[0] = events => {
    const hadPictures = !!pictures.size;
    for (const e of events) {
      if (!e.path.length) e.changes.keys.forEach((_, key) => update(key));
      else if (e.changes.keys.has('opinion') || e.changes.keys.has('opinionAvatars')) update(String(e.path[0]));
    }
    if (!!scales.size !== active || hadPictures !== !!pictures.size) refresh();
  };
  items.forEach((_, id) => update(id));
  refresh();
  items.observeDeep(onItems);
  window.addEventListener(AVATAR_CHANGE, refresh);
  window.addEventListener('storage', refresh);
  return () => {
    photo = null;
    items.unobserveDeep(onItems);
    window.removeEventListener(AVATAR_CHANGE, refresh);
    window.removeEventListener('storage', refresh);
  };
}
