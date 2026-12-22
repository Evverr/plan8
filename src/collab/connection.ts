import { refreshAccess } from '../labs/access';
import { nickname, nicknameColor, nicknameOnly, PEER_COLORS, saveNickname, subscribeNickname } from '../labs/nicknameProfile';
import { observeOpinions } from '../labs/opinionProfile';
import { externalProfile, portraitPath, profileSnapshot, subscribeProfile } from '../labs/profileSource';
import { interfaceText } from '../i18n/english';
import { offlineApp } from '../offline';
import * as Y from 'yjs';
import { WebsocketProvider } from 'y-websocket';
import { IndexeddbPersistence } from 'y-indexeddb';
import { STRONG_COLORS } from '../model/types';
import type { Point } from '../canvas/geometry';
import type { Peer } from '../canvas/renderer';
import type { Presence } from '../editor/editor';
import { readJSON, writeJSON } from '../storage';

export type Status = 'connecting' | 'online' | 'offline';

export interface Me { name: string; color: string; photo?: string }

export { PEER_COLORS };
const legacy: Record<string, string> = {
  '#E5484D': 'red', '#F76B15': 'orange', '#2F9E44': 'green', '#1C7ED6': 'blue',
  '#7048E8': 'purple', '#D6409F': 'pink', '#0C8599': 'teal', '#AD7F00': 'yellow',
};
function peerColor(color: string, id = 0): string {
  const hex = color?.toUpperCase();
  return PEER_COLORS.includes(hex) ? hex : STRONG_COLORS[legacy[hex]] ?? PEER_COLORS[id % PEER_COLORS.length];
}


/** Board id from the address (?board=…); null when there is none, and the shelf of boards opens instead. */
export function boardIdFromUrl(): string | null {
  const id = new URLSearchParams(location.search).get('board');
  return id && /^[A-Za-z0-9_-]{1,64}$/.test(id) ? id : null;
}

export function newBoardId(): string {
  return Math.random().toString(36).slice(2, 12);
}

export function loadMe(): Me {
  if (externalProfile) {
    // Only these fields are public. Never put the profile card into awareness.
    const card = profileSnapshot().card;
    const name = card?.name || interfaceText('Пользователь');
    return { name, color: nicknameColor(name), photo: card?.photo };
  }
  if (nicknameOnly) {
    const name = nickname();
    return { name, color: nicknameColor(name) };
  }
  const saved = readJSON<Partial<Me> & { defaultName?: boolean }>('planx-me');
  const customName = !saved?.defaultName && saved?.name;
  const me = {
    name: customName || interfaceText('Пользователь'),
    color: saved?.color ? peerColor(saved.color) : PEER_COLORS[Math.floor(Math.random() * PEER_COLORS.length)],
  };
  if (me.name !== saved?.name || me.color !== saved?.color) {
    writeJSON('planx-me', { ...me, defaultName: !customName });
  }
  return me;
}

/**
 * Connects a board document to the sync server and to this browser's IndexedDB,
 * so the board loads instantly, works offline and catches up when back online.
 */
export class Connection implements Presence {
  readonly doc = new Y.Doc();
  readonly provider: WebsocketProvider;
  readonly local: IndexeddbPersistence;
  me: Me;
  status: Status = 'connecting';
  private listeners = new Set<() => void>();
  private stopOpinions: () => void;
  private stopProfile?: () => void;
  participantVersion = 0;
  thumbnail?: string;
  private peerCache: Peer[] = [];

  constructor(readonly boardId: string, serverUrl = defaultServerUrl()) {
    this.me = loadMe();
    this.local = new IndexeddbPersistence(`planx-${boardId}`, this.doc);
    this.provider = new WebsocketProvider(serverUrl, boardId, this.doc, { connect: !offlineApp });
    if (offlineApp) this.status = 'offline';
    const aw = this.provider.awareness;
    aw.setLocalState({ user: this.me, cursor: null, selection: [] });
    if (externalProfile || nicknameOnly) this.stopProfile = (externalProfile ? subscribeProfile : subscribeNickname)(() => {
      const me = loadMe();
      if (me.name === this.me.name && me.photo === this.me.photo) return;
      this.me = me;
      this.participantVersion++;
      aw.setLocalStateField('user', me);
    });
    this.stopOpinions = observeOpinions(this.doc, profile => {
      this.thumbnail = profile?.thumbnail;
      aw.setLocalStateField('opinion', profile);
    });
    this.provider.on('status', ({ status }: { status: string }) => {
      this.status = status === 'connected' ? 'online' : status === 'connecting' ? 'connecting' : 'offline';
      this.notify();
    });
    this.provider.on('connection-close', (event: CloseEvent | null) => {
      if (event?.code === 4003) void refreshAccess();
      this.status = 'offline';
      this.notify();
    });
    aw.on('change', ({ added, updated, removed }: { added: number[]; updated: number[]; removed: number[] }) => {
      // A local cursor update still notifies the UI, but leaves the peer snapshot unchanged.
      if (![...added, ...updated, ...removed].some(id => id !== aw.clientID)) {
        this.notify();
        return;
      }
      const previous = this.peerCache;
      this.peerCache = [];
      aw.getStates().forEach((st, id) => {
        if (id === aw.clientID || !st.user) return;
        const color = peerColor(st.user.color, id);
        const at = st.cursor ?? st.lastCursor;
        const reply = typeof st.reply?.text === 'string' && st.reply.text && Number.isFinite(at?.x) && Number.isFinite(at?.y)
          ? { text: st.reply.text.slice(0, 280), fading: !!st.reply.fading, at,
              color: PEER_COLORS.includes(st.reply.color) ? st.reply.color : color } : undefined;
        const name = typeof st.user.name === 'string' ? st.user.name.slice(0, 80) : '';
        const photo = externalProfile ? portraitPath(st.user.photo) : undefined;
        this.peerCache.push({ id, reply, participantId: st.opinion?.participantId,
          thumbnail: nicknameOnly ? undefined : st.opinion?.thumbnail, name, photo, color,
          cursor: st.cursor ?? null, selection: st.selection ?? [] });
      });
      if (externalProfile && this.peerCache.some((peer, i) =>
        peer.id !== previous[i]?.id || peer.name !== previous[i].name || peer.photo !== previous[i].photo))
        this.participantVersion++;
      this.notify();
    });
  }

  private notify(): void {
    this.listeners.forEach((fn) => fn());
  }

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  peers(): Peer[] {
    return this.peerCache;
  }

  localCursor(): Point | null {
    const state = this.provider.awareness.getLocalState();
    return state?.cursor ?? state?.lastCursor ?? null;
  }

  // Like the pointer, a live reply belongs only to this session, never to the board document.
  setReply(reply: { text: string; fading: boolean; color: string } | null): void {
    const aw = this.provider.awareness;
    if (aw.getLocalState() && (reply || aw.getLocalState()?.reply)) aw.setLocalStateField('reply', reply);
  }

  setCursor(p: Point | null): void {
    const aw = this.provider.awareness;
    const state = aw.getLocalState();
    // Leaving the canvas hides the pointer, but its last reply still has a position.
    if (!p && state?.cursor) aw.setLocalState({ ...state, cursor: null, lastCursor: state.cursor });
    else aw.setLocalStateField('cursor', p);
  }

  setSelection(ids: string[]): void {
    this.provider.awareness.setLocalStateField('selection', ids);
  }

  rename(name: string): void {
    if (externalProfile) return;
    if (nicknameOnly) {
      saveNickname(name);
      this.me = loadMe();
    } else {
      this.me = { ...this.me, name: name.trim().slice(0, 24) || this.me.name };
      writeJSON('planx-me', this.me);
    }
    this.provider.awareness.setLocalStateField('user', this.me);
    this.notify();
  }

  destroy(): void {
    this.stopProfile?.();
    this.stopOpinions();
    this.provider.destroy();
    this.local.destroy();
    this.doc.destroy();
  }
}

/** Where the sync server answers ordinary requests (its /ws address made http, without the /ws). */
export const serverHttpUrl = (): string => defaultServerUrl().replace(/^ws/, 'http').replace(/\/ws\/?$/, '');

export function defaultServerUrl(): string {
  const env = import.meta.env.VITE_SYNC_URL as string | undefined;
  if (env) return env;
  return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
}
