import { interfaceText } from '../i18n/english';
import { navigate } from '../route';
import { headerTitle } from './header';
import type { Editor } from '../editor/editor';
import type { Item } from '../model/types';
import { cameraFor, flyTo } from '../editor/camera';
import { linkBox } from '../canvas/geometry';
import { labOn } from './labs';
import { docFragment, docLinkPage, localDocFragment } from './docLinks';
import { pageCount, pageShown } from './docPage';
import { slotOf } from './docObjects';
import { jumpToPage } from './pageSwipe';
import { embeddedLesson } from './welcomeRoute';

/**
 * «Ссылка на объект»: an item's menu copies a link to it (this board's, `item=` its id), «Ссылка скопирована»
 * said at the top a moment. Put in a text (a sticker's, say) and clicked, or opened: the board flies to it
 * (60% of the screen, at 100% at most), picked. Links to other boards open in a new tab.
 */

/** The link to item `id` on this board. */
export function itemUrl(id: string): string {
  const board = new URLSearchParams(location.search).get('board') ?? '';
  return `${location.origin}${location.pathname}?board=${encodeURIComponent(board)}&item=${encodeURIComponent(id)}`;
}

/** Keep the page that was visible when the document link was copied. */
export async function copyItemLink(it: Item, textAnchor?: string): Promise<void> {
  const count = it.type === 'page' && labOn('docLinks') ? pageCount(it) : 1;
  const url = itemUrl(it.id) + (textAnchor || (count > 1 ? '#page=' + (pageShown(it, count) + 1) : ''));
  let said = 'Ссылка скопирована';
  try { await navigator.clipboard.writeText(url); } catch { said = url; }
  window.dispatchEvent(new CustomEvent('planx:say', { detail: { text: said } }));
}

function followFragment(ed: Editor, doc: Item, fragment: string): void {
  const page = docLinkPage(doc, fragment);
  if (page === null) {
    window.dispatchEvent(new CustomEvent('planx:toast', { detail: { bottom: true, text: interfaceText('Раздел или страница не найдены') } }));
  } else jumpToPage(ed, doc, page);
}

/** Show the destination sheet before focusing an embedded object. Stay put for links within it. */
export function goToItem(ed: Editor, id: string, hash = '', source?: Item | null): boolean {
  const it = ed.board.get(id);
  if (!it) return false;
  if (labOn('docLinks')) {
    const doc = it.inDoc ? ed.board.get(it.inDoc) : it;
    if (doc?.type === 'page') {
      const fragment = docFragment(hash);
      if (it.inDoc) {
        const slot = slotOf(doc, it.id);
        if (slot) jumpToPage(ed, doc, slot.page);
      } else if (fragment !== null) followFragment(ed, doc, fragment);
      if (source?.id === doc.id || source?.inDoc === doc.id) return true;
    }
  }
  flyTo(ed, cameraFor(ed, linkBox(it), 0.6, 1));
  ed.setSelection([id]);
  return true;
}

/** Navigate within this board in place. Open other boards and external links in a new tab. */
export function openUrl(ed: Editor, url: string, source?: Item | null): void {
  // The welcome footer returns to the root shelf, even from inside a folder.
  if (source?.id === 'welcome34' && url === '?') {
    navigate(location.pathname);
    return;
  }
  const fragment = source ? localDocFragment(source, url) : null;
  if (source && fragment !== null) {
    if (labOn('docLinks')) followFragment(ed, source, fragment);
    return;
  }
  if (labOn('itemLinks')) {
    try {
      const u = new URL(url, location.href), here = new URLSearchParams(location.search).get('board');
      if (here && u.origin === location.origin && u.pathname === location.pathname && u.searchParams.get('board') === here) {
        const id = u.searchParams.get('item');
        if (id) {
          if (!goToItem(ed, id, u.hash, source)) window.dispatchEvent(new CustomEvent('planx:say', { detail: { text: 'Этого объекта на доске уже нет' } }));
          return;
        }
        location.href = u.href;
        return;
      }
    } catch { /* not an address: as any */ }
  }
  const target = embeddedLesson(url, source);
  // Resolve against the running app even if the embedding page supplies a different base URL.
  window.open(target.startsWith('?') ? new URL(target, location.href).href : target, '_blank', 'noopener');
}

/** What an item is called after «Ссылка на» (in the accusative), with its name where it has one. */
const SHAPES: Record<string, string> = { cloud: 'облако', cylinder: 'цилиндр', triangle: 'треугольник', rhombus: 'ромб', star: 'звезду', pentagon: 'пятиугольник', hexagon: 'шестиугольник', longHexagon: 'вытянутый шестиугольник', parallelogram: 'параллелограмм', trapezoid: 'трапецию', arrow: 'стрелку', cross: 'крест' };
const linkTo = (type: string) => interfaceText(`Ссылка на ${type}`);
function whatItIs(it: Item, get: (id: string) => Item | undefined): string {
  const named = (what: string) => { const t = (it.hd ? headerTitle(it) : it.text ?? '').trim().replace(/\s+/g, ' '); return t ? `${linkTo(what)} «${t.length > 30 ? `${t.slice(0, 30).trimEnd()}…` : t}»` : linkTo(what); };
  if (it.host) { const inst = get(it.host); return inst ? `${whatItIs({ ...it, host: undefined }, get)} ${interfaceText('в экземпляре')} «${inst.text ?? ''}»` : linkTo('часть экземпляра'); }
  if (it.type === 'frame') return it.tl ? named('таймлайн') : it.kb ? named('канбан') : it.comp ? named('компонент') : it.inst ? named('экземпляр компонента') : named('фрейм');
  if (it.type === 'mind') return it.parent ? named('ветку майнд-карты') : named('майнд-карту');
  if (it.type === 'task') return named('задачу');
  if (it.hd) return named('титул');
  if (it.code) return linkTo('блок кода');
  if (it.webObject) return linkTo(it.webObject.kind === 'embed' ? 'встраивание' : 'текстовую диаграмму');
  if (it.opinion) return linkTo('мнение');
  if (it.poll) return linkTo('голосование');
  if (it.form) return linkTo('форму');
  if (it.type === 'polygon') return linkTo(SHAPES[it.shape ?? 'triangle'] ?? 'фигуру');
  if (it.type === 'image') return linkTo(it.doodle ? 'стикер-рисунок' : 'картинку');
  const plain: Record<string, string> = { sticky: 'стикер', rect: 'прямоугольник', ellipse: 'эллипс', text: 'текст', table: 'таблицу', icon: 'иконку', emoji: 'эмодзи', ink: 'рисунок', audio: 'аудиозапись', page: 'документ' };
  return linkTo(plain[it.type] ?? 'объект');
}

/** The hint of a link in a text: what it leads to (something on this board, by what it is; another board;
 *  a site, by its address). */
export function linkTip(ed: Editor, url: string, source?: Item | null): string {
  const fragment = source ? localDocFragment(source, url) : null;
  if (fragment?.startsWith('text=')) return interfaceText('Перейти к тексту документа');
  if (fragment !== null) return interfaceText(!fragment || /^page=/i.test(fragment) ? 'Перейти к странице документа' : 'Перейти к разделу документа');
  try {
    const u = new URL(url, location.href), here = new URLSearchParams(location.search).get('board');
    if (labOn('itemLinks') && u.origin === location.origin && u.pathname === location.pathname && u.searchParams.get('board')) {
      if (u.searchParams.get('board') !== here) return interfaceText('Ссылка на другую доску');
      const id = u.searchParams.get('item'), it = id ? ed.board.get(id) : undefined;
      return !id ? interfaceText('Ссылка на эту доску') : it ? whatItIs(it, (k) => ed.board.get(k)) : interfaceText('Ссылка на удалённый объект');
    }
    return `${interfaceText('Ссылка на')} ${u.host || url}`;
  } catch { return `${interfaceText('Ссылка:')} ${url}`; }
}

/** The hint at the pointer over the board (`at`, on the screen), or none; shown as the panels' are (see
 *  ui/Tooltips.tsx, "planx:board-tip"). */
let tipNow: string | null = null;
export function boardTip(text: string | null, at: { x: number; y: number }): void {
  if (text === tipNow) return;
  tipNow = text;
  window.dispatchEvent(new CustomEvent('planx:board-tip', { detail: text ? { text, ...at } : null }));
}
