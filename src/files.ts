import { interfaceText as tr } from './i18n/english';
import { offlineApp, saveOnAndroid } from './offline';
import type { Editor } from './editor/editor';

/** Files handed to the browser to save: pictures, PDFs, the board itself. */

/** A file name after the board's title (or `name`, given one), with this ending. */
export const fileName = (ed: Editor, ext: string, name = ed.board.title) => `${(name.trim() || ed.board.title.trim() || 'Доска').replace(/[\\/:*?"<>|]+/g, ' ')}.${ext}`;

/** Hands the browser a file to save. */
export function saveFile(blob: Blob, name: string): void {
  if (offlineApp) {
    void saveOnAndroid(blob, name).catch(() => window.alert(tr('Не получилось сохранить файл')));
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
