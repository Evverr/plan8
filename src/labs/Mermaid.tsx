import { useEffect, useRef, useState } from 'react';
import renderer from 'mermaid/dist/mermaid.min.js?url';
import runner from './mermaid-frame.js?raw';
import { interfaceText as tr } from '../i18n/english';
import { FONTS } from '../canvas/text';
import { CODE_FS, CODE_LINE, codeCard, diagramPieces } from './codeBlock';

type Result = { preview: string; w: number; h: number };
type Reply = Partial<Result> & { id: number; error?: string; line?: string };

function DiagramCode({ code, example, change, apply }: {
  code: string; example: string; change: (text: string) => void; apply: () => void;
}) {
  const paint = useRef<HTMLPreElement>(null);
  const numbers = useRef<HTMLPreElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const sync = () => {
    const el = input.current!;
    paint.current!.style.transform = `translate(${-el.scrollLeft}px, ${-el.scrollTop}px)`;
    numbers.current!.style.transform = `translateY(${-el.scrollTop}px)`;
  };
  useEffect(sync, [code]);
  const lines = (code || example).split('\n').length;
  return <div>{tr('Код')}
    <div className="diagram-code" style={{ background: codeCard.bg, color: codeCard.name,
      fontFamily: FONTS.mono.css, fontSize: CODE_FS, lineHeight: CODE_LINE }}>
      <pre aria-hidden="true" ref={numbers} style={{ color: codeCard.nums }}>
        {Array.from({ length: lines }, (_, i) => i + 1).join('\n')}
      </pre>
      <div className="diagram-source">
        <pre aria-hidden="true" ref={paint}>{code ? diagramPieces(code).map(({ value, color }, i) =>
          <span key={i} style={{ color }}>{value}</span>) : <span style={{ color: codeCard.hint }}>{example}</span>}</pre>
        <textarea autoFocus ref={input} aria-label={tr('Код')} wrap="off" spellCheck={false} value={code} maxLength={50000}
          autoCapitalize="off" autoCorrect="off" onScroll={sync} onChange={e => change(e.target.value)}
          onKeyDown={e => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') apply(); }} />
      </div>
    </div>
  </div>;
}

export function Mermaid({ initial, save, close }: {
  initial?: string; save: (code: string, result: Result) => void; close: () => void;
}) {
  const [code, setCode] = useState(initial ?? '');
  const [result, setResult] = useState<Result>();
  const [error, setError] = useState('');
  const [channel, setChannel] = useState<MessagePort>();
  const frame = useRef<HTMLIFrameElement>(null);
  const revision = useRef(0);
  useEffect(() => {
    const el = frame.current!;
    const { port1, port2 } = new MessageChannel();
    const nonce = crypto.getRandomValues(new Uint32Array(4)).join('');
    const url = new URL(renderer, location.href).href;
    el.onload = () => {
      el.contentWindow?.postMessage('connect', '*', [port2]);
      setChannel(port1);
    };
    el.srcdoc = `<!doctype html><meta charset="utf-8">
      <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'">
      <body><script nonce="${nonce}" src="${url}"></script><script nonce="${nonce}">${runner}</script></body>`;
    return () => { el.onload = null; port1.close(); port2.close(); };
  }, []);
  useEffect(() => {
    if (!code.trim()) return;
    const id = ++revision.current;
    const timeout = setTimeout(() => setError(tr('Не удалось построить диаграмму. Попробуйте ещё раз.')), 15000);
    const debounce = setTimeout(() => channel?.postMessage({ code, id }), 300);
    if (channel) channel.onmessage = ({ data }: MessageEvent<Reply>) => {
      if (data.id !== id) return;
      clearTimeout(timeout);
      const { preview, w, h } = data;
      if (preview?.startsWith('data:image/png;base64,') && w && h && Number.isFinite(w + h)) {
        setError('');
        setResult({ preview, w, h });
      } else {
        setError(data.error === 'load' ? tr('Не удалось загрузить Mermaid.') :
          tr('Проверьте код диаграммы.') + (data.line ? ' ' + tr('Строка') + ' ' + data.line : ''));
      }
    };
    return () => {
      clearTimeout(timeout); clearTimeout(debounce);
      if (channel) channel.onmessage = null;
    };
  }, [code, channel]);
  const example = 'flowchart LR\n  A[' + tr('Идея') + '] --> B[' + tr('План') + ']\n  B --> C[' + tr('Результат') + ']';
  const change = (text: string) => { setResult(undefined); setError(''); setCode(text); };
  const apply = () => { if (result) save(code, result); };
  return <>
    <iframe className="diagram-engine" title={tr('Текстовая диаграмма')} sandbox="allow-scripts" ref={frame} tabIndex={-1} aria-hidden="true" />
    <div className="diagram-columns">
      <DiagramCode code={code} example={example} change={change} apply={apply} />
      <div>{tr('Предпросмотр')}<div className="diagram-preview" aria-live="polite">
        {result ? <img alt={tr('Текстовая диаграмма')} src={result.preview} /> : error ? <span role="alert">{error}</span> :
          code.trim() ? tr('Строим диаграмму…') : tr('Вставьте код Mermaid слева или попробуйте пример.')}
      </div></div>
    </div>
    <div className="modal-foot">
      {!code && <button className="btn example" onClick={() => change(example)}>{tr('Вставить пример')}</button>}
      <button className="btn" onClick={close}>{tr('Отмена')}</button>
      <button className="btn primary" disabled={!result} onClick={apply}>{tr(initial === undefined ? 'Добавить' : 'Применить')}</button>
    </div>
  </>;
}
