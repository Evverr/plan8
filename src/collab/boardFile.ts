import { offlineApp, saveOnAndroid } from '../offline';
import { access, restricted, tr as accessText } from '../labs/access';
import { MB } from '../labs/accessTypes';
import * as Y from 'yjs';
import { IndexeddbPersistence } from 'y-indexeddb';
import type { Editor } from '../editor/editor';
import { Board } from '../model/board';
import { appendArchive, objectKey, validChat, type PortableChat } from '../labs/chatArchive';
import { newBoardId, loadMe } from './connection';
import { boardUrl, updateEntry } from '../shelf/boards';
import { fileName, saveFile } from '../files';
import { navigate } from '../route';

/**
 * The board saved in a file of its own (.plnt) and such a file opened as a new board: "Сохранить как…"
 * and "Загрузить доску" in the board's menu.
 *
 * The file: "PLANPLNT" (8 bytes), the format's version (1 byte), flags (1 byte, bit 0 for an optional private chat trailer), the length
 * of what follows (4 bytes, little-endian), and that: the board's Yjs document as one update
 * (Y.encodeStateAsUpdate), everything on it as it is, its name too. A newer version can add flags or
 * fields after the length; a reader takes only versions it knows.
 */
export const MAGIC = 'PLANPLNT', VERSION = 1, HEAD = 14;

/** Keep dots inside the name, removing only the final Plan extension. */
export const boardFileTitle = (name: string) => name.trim().replace(/\.plnt$/i, '').trim();

/** Only portable fields may cross the file boundary in either direction. */
function portable({provider,ids,messages,summary}:PortableChat):PortableChat {
  return {provider,ids,summary,messages:messages.map(({role,text,failed,at})=>({role,text,failed,at}))};
}

export function encodeBoardFile(doc: Y.Doc, title?: string, chat?: PortableChat): Uint8Array {
  let body = Y.encodeStateAsUpdate(doc);
  // A new file name must not affect the live board until the write succeeds.
  if (title && title !== doc.getMap('meta').get('title')) {
    const snapshot = new Y.Doc();
    try {
      Y.applyUpdate(snapshot, body);
      new Board(snapshot).setTitle(title);
      body = Y.encodeStateAsUpdate(snapshot);
    } finally { snapshot.destroy(); }
  }
  // Never put chat data in a Yjs update, even temporarily. Older readers ignore the trailer.
  const extra = chat ? new TextEncoder().encode(JSON.stringify(portable(chat))) : null;
  const out = new Uint8Array(HEAD + body.length + (extra?.length ?? 0)), view = new DataView(out.buffer);
  out.set(new TextEncoder().encode(MAGIC), 0);
  out[8] = VERSION;
  out[9] = extra ? 1 : 0;
  if (extra) out.set(extra, HEAD + body.length);
  view.setUint32(10, body.length, true);
  out.set(body, HEAD);
  return out;
}

/** What's in a .plnt file: the board's document as an update; why not, when it isn't one. */
export function decodeBoardFile(bytes: Uint8Array): { update: Uint8Array; chat?: PortableChat } | { error: string } {
  if (bytes.length < HEAD || new TextDecoder().decode(bytes.subarray(0, 8)) !== MAGIC) return { error: 'Это не файл доски' };
  if (bytes[8] > VERSION) return { error: 'Файл из более новой версии Plan' };
  const n = new DataView(bytes.buffer, bytes.byteOffset).getUint32(10, true);
  if (HEAD + n > bytes.length) return { error: 'Файл повреждён: он короче, чем должен быть' };
  const update = bytes.slice(HEAD, HEAD + n);
  if (bytes[9] === 1) {
    try {
      const chat = JSON.parse(new TextDecoder().decode(bytes.subarray(HEAD + n)));
      if (validChat(chat)) return { update, chat:portable(chat) };
    } catch { /* keep the board readable if the optional attachment was damaged */ }
  }
  return { update };
}

/** Saves the board this is as a .plnt file named after it. */
export function saveBoardFile(ed: Editor, name?: string, chat?: PortableChat): void {
  // ("Сохранить как…": under a name of its own.)
  saveFile(new Blob([encodeBoardFile(ed.board.doc, name, chat)], { type: 'application/octet-stream' }), fileName(ed, 'plnt', name));
}

/** Saves the board through the browser's system "Save as" window. */
export async function saveBoardFileAs(ed: Editor, name = ed.board.title): Promise<boolean> {
  type Picker = (o: object) => Promise<{ name?: string; createWritable: () => Promise<{ write: (b: Blob) => Promise<void>; close: () => Promise<void> }> }>;
  const board = ed.board, original = board.title, suggestedName = fileName(ed, 'plnt', name);
  if (offlineApp) return saveOnAndroid(new Blob([encodeBoardFile(board.doc, name)], { type: 'application/octet-stream' }), suggestedName);
  const pick = (window as unknown as { showSaveFilePicker?: Picker }).showSaveFilePicker;
  if (!pick) { saveBoardFile(ed, name); return true; }
  let handle: Awaited<ReturnType<Picker>>;
  try {
    handle = await pick({
      suggestedName,
      types: [{ description: 'Доска Plan', accept: { 'application/octet-stream': ['.plnt'] } }],
    });
  } catch (e) {
    if ((e as Error).name === 'AbortError') return false;
    throw e;
  }
  const chosen = boardFileTitle(handle.name ?? suggestedName);
  const bytes = encodeBoardFile(board.doc, chosen);
  const writable = await handle.createWritable();
  await writable.write(new Blob([bytes], { type: 'application/octet-stream' }));
  await writable.close();
  if (chosen && chosen !== name && board.title === original) board.setTitle(chosen);
  return true;
}

/** Import into this browser, then show the new board on the shelf or open it by default. */
export async function openBoardFile(file: File, folder: string | null = null, onImported?: (id: string) => void): Promise<string | null> {
  if (restricted('uploads')) return accessText('Загрузка файлов приостановлена','File uploads are paused');
  const policy = access();
  if (policy && file.size > policy.quotas.board * MB) return accessText('Превышен лимит размера доски','Board size limit exceeded');
  const got = decodeBoardFile(new Uint8Array(await file.arrayBuffer()));
  if ('error' in got) return got.error;
  const chat = got.chat;
  const restore = chat && !offlineApp && window.confirm(accessText(
    'В файле есть личный чат AI. Восстановить его на этом устройстве? При следующем запросе фрагменты переписки могут быть отправлены в тот же сервис AI. При отмене откроется только доска.',
    'This file includes a private AI chat. Restore it on this device? Your next request may send parts of it to the same AI service. Cancel to open just the board.'));
  return openNewBoard(board => {
    Y.applyUpdate(board.doc, got.update);
    const title = boardFileTitle(file.name);
    if (title && title !== board.title && (board.title || board.items.size || board.links.size)) board.setTitle(title);
  }, folder, onImported, async (board, id) => {
    if (!restore || !chat || !chat.ids.every(key => board.get(key) || board.getLink(key))) return;
    const key = objectKey(id, loadMe().name, chat.provider, chat.ids);
    await appendArchive(key, { messages: chat.messages, summary: chat.summary });
  });
}

/** Give every imported file its own local document and shelf entry before opening it. */
export async function openNewBoard(populate: (board: Board) => void, folder: string | null = null,
  onImported: (id: string) => void = id => navigate(boardUrl(id)),
  beforeOpen?: (board: Board, id: string) => Promise<void>): Promise<string | null> {
  if (restricted('create')) return accessText('Создание досок приостановлено','Creating boards is paused');
  const id = newBoardId(), doc = new Y.Doc(), local = new IndexeddbPersistence(`planx-${id}`, doc);
  try {
    await local.whenSynced;
    const board = new Board(doc);
    populate(board);
    if (!board.list().length && !board.title) return 'В файле пустая доска';
    await beforeOpen?.(board, id);
    // Let the local document settle before the shelf starts reading its preview.
    await new Promise((r) => setTimeout(r, 300));
    updateEntry(id, { title: board.title, items: board.list().length, folder });
  } catch {
    return 'Не получилось прочитать файл';
  } finally {
    await local.destroy();
    doc.destroy();
  }
  onImported(id);
  return null;
}
