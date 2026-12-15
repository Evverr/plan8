import { useRef, useSyncExternalStore } from 'react';
import { currentLocale, interfaceText as tr, subscribeLocale } from '../i18n/english';
import { PanelIcon } from '../ui/PanelIcon';
import ru from './ai-help.ru.md?raw';
import en from './ai-help.en.md?raw';

// The guides use headings, paragraphs, bold labels and inline code. Render only text, never HTML.
function paragraph(block: string, index: number) {
  if (block.startsWith('## ')) return <h3 key={index}>{block.slice(3)}</h3>;
  return <p key={index}>{block.split(/(\*\*.+?\*\*|`[^`]+`)/g).map((part, i) => {
    if (part.startsWith('**')) return <strong key={i}>{part.slice(2, -2)}</strong>;
    if (part.startsWith('`')) return <code key={i}>{part.slice(1, -1)}</code>;
    return part;
  })}</p>;
}

export function AiHelp() {
  const dialog = useRef<HTMLDialogElement>(null);
  const locale = useSyncExternalStore(subscribeLocale, currentLocale);
  const [heading, ...blocks] = (locale === 'en' ? en : ru).trim().split(/\r?\n\r?\n/);
  const title = heading.slice(2);
  return <>
    <button className="ai-help-button" type="button" aria-label={title} title={title} aria-haspopup="dialog"
      onClick={() => dialog.current?.showModal()}>
      <PanelIcon name="question" />
    </button>
    <dialog className="modal ai-help" ref={dialog} aria-label={title} translate="no"
      onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
      <div className="modal-head">
        <h2>{title}</h2>
        <button type="button" className="ib" title={tr('Закрыть')} aria-label={tr('Закрыть')}
          onClick={() => dialog.current?.close()}><PanelIcon name="cross" /></button>
      </div>
      <div className="modal-body" tabIndex={0}>{blocks.map(paragraph)}</div>
    </dialog>
  </>;
}
