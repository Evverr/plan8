import type { Editor } from '../editor/editor';
import { newBoardId } from '../collab/connection';
import { addFolder, FOLDER_PALETTE, MAX_ROOT_FOLDERS, readFolders, rootFolderCount, updateEntry } from '../shelf/boards';
import { checkFiles, restricted, tr } from './access';
import { isTextDoc, placeTextFiles, readDocument, warnPartialPrd } from './docImport';
import { docLines, showPage } from './docPage';
import { placeMdTables } from './mdFull';
import { isLocked } from './labs';

interface DocumentTarget { itemId: string; tables: string[] }
type DesktopDocument = { name: string; token?: string; target?: DocumentTarget } & ({ text: string } | { bytes: ArrayBuffer });
export interface DocumentHost {
  takeDocument(id: string): Promise<DesktopDocument | null>;
  finishDocument?(id: string, token: string, result: DocumentTarget | null): void;
}

function temporaryFolder() {
  const folders = readFolders();
  const title = 'Временное';
  const found = folders.find(f => !f.parent && !f.trashedAt && (f.defaultTitle === title || f.title === title));
  if (found) return found.id;
  if (rootFolderCount(folders) >= MAX_ROOT_FOLDERS) return null;
  return addFolder(newBoardId(), { title, defaultTitle: title, color: FOLDER_PALETTE.green.color }).id;
}

// Only replace the original page and its imported tables. Other objects that
// the user embedded since import stay on the board as independent objects.
async function replaceDocument(editor: Editor, file: File, target: DocumentTarget, notify: (text: string) => void) {
  const { board } = editor;
  const doc = await readDocument(file);
  editor.stopEditing();
  const page = board.get(target.itemId);
  if ('src' in doc) {
    if (page?.type !== 'image' || editor.looking || isLocked(page))
      return notify(tr('Документ недоступен для редактирования', 'The document cannot be edited'));
    board.update(page.id, { src: doc.src, doc: doc.doc, dn: doc.dn, imageCrop: undefined });
    return page.id;
  }
  if (page?.type !== 'page') return notify(tr('Документ не найден на доске', 'Document not found on this board'));
  const embedded = board.list().filter(item => item.inDoc === page.id);
  if (editor.looking || isLocked(page) || embedded.some(isLocked))
    return notify(tr('Документ недоступен для редактирования', 'The document cannot be edited'));
  const imported = new Set(target.tables);
  board.beginGesture();
  try {
    board.transact(() => {
      const patch = { text: doc.text, rs: doc.rs, links: doc.links, fw: doc.fw };
      if (doc.tables?.length) Object.assign(patch, placeMdTables(editor, { ...page, ...patch }, doc.tables));
      for (const item of embedded) {
        if (item.type === 'table' && imported.has(item.id)) board.remove([item.id]);
        else board.update(item.id, { inDoc: undefined });
      }
      board.update(page.id, patch);
      showPage(page.id, 0);
    });
  } finally { board.endGesture(); }
  const updated = board.get(page.id)!;
  const lines = docLines(updated);
  const clipped = lines.length > 0 && lines[lines.length - 1].e < (updated.text?.length ?? 0);
  if (/\.prd$/i.test(file.name) && (clipped || doc.partial)) warnPartialPrd([file.name], clipped);
  else if (clipped) notify(longMessage(file.name));
  return page.id;
}

const longMessage = (name: string) => tr(`«${name}» длиннее ста страниц: показаны первые сто`,
  `“${name}” is longer than 100 pages. Only the first 100 are shown.`);

// The host provides only the selected document, never a filesystem path.
export async function openDocument(id: string, editor: Editor, doc: DesktopDocument, notify: (text: string) => void) {
  if (!doc.target && restricted('create')) return notify(tr('Создание досок приостановлено', 'Creating boards is paused'));
  const file = new File(['bytes' in doc ? doc.bytes : doc.text], doc.name);
  if (!checkFiles([file])) return;
  const { board } = editor;
  const failed = tr('Не получилось прочитать файл', 'Could not read the file');
  if (!isTextDoc(file)) return notify(failed);
  let itemId;
  if (doc.target) {
    itemId = await replaceDocument(editor, file, doc.target, notify);
    if (!itemId) return;
  } else {
    if (board.list().length || board.title) return notify(failed);
    const result = await placeTextFiles(editor, [{ file }], { x: innerWidth / 2, y: innerHeight / 2 });
    itemId = board.list().find(item => item.type === 'page' || item.type === 'image')?.id;
    if (result.failed || !itemId) return notify(failed);
    const title = file.name.replace(/\.[^.]+$/, '') || file.name;
    board.setTitle(title);
    updateEntry(id, { title, folder: temporaryFolder(), items: board.list().length });
    board.undoManager.clear();
    editor.setSelection([]);
    editor.fit();
    if (result.long.length) notify(longMessage(file.name));
  }
  const tables = board.list().filter(it => it.type === 'table' && it.inDoc === itemId).map(it => it.id);
  return { itemId, tables };
}
