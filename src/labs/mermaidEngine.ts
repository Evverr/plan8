import renderer from 'mermaid/dist/mermaid.min.js?url';
import runner from './mermaid-frame.js?raw';
import extractor from './flowchart-frame.js?raw';
import diagrams from './diagram-frame.js?raw';
import sequence from './sequence-frame.js?raw';

// The sandbox has an opaque origin. Only Plan can request the bundled asset
// with the host's session. Share the download, but allow a retry after failure.
let library: Promise<string> | undefined;
function loadMermaid() {
  return library ??= fetch(renderer, {
    mode: 'same-origin', credentials: 'same-origin', redirect: 'error', signal: AbortSignal.timeout(15000),
  }).then(async response => {
    if (!response.ok || !/^(?:application|text)\/(?:x-)?(?:java|ecma)script\b/i.test(response.headers.get('content-type') ?? ''))
      throw Error('Mermaid unavailable');
    const source = await response.text();
    if (!source.trim()) throw Error('Empty Mermaid script');
    return source;
  }).catch(() => {
    library = undefined;
    return '';
  });
}

// Preview and conversion use the same isolated renderer, including for older saved boards.
export function connectMermaid(el: HTMLIFrameElement, ready: (port: MessagePort) => void, convert = false) {
  const { port1, port2 } = new MessageChannel();
  const nonce = crypto.getRandomValues(new Uint32Array(4)).join('');
  const source = loadMermaid();
  let closed = false;
  el.onload = async () => {
    el.onload = null;
    const script = await source;
    if (closed || !el.contentWindow) return;
    el.contentWindow.postMessage({ type: 'connect', script }, '*', [port2]);
    ready(port1);
  };
  el.srcdoc = `<!doctype html><meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'">
    <body><script nonce="${nonce}">${convert ? extractor + '\n' + sequence + '\n' + diagrams : ''}
    ${runner}</script></body>`;
  return () => { closed = true; el.onload = null; port1.close(); port2.close(); };
}

export function readFlowchart(code: string): Promise<unknown> {
  const frame = document.createElement('iframe');
  frame.className = 'diagram-engine';
  frame.sandbox.add('allow-scripts');
  frame.tabIndex = -1;
  frame.setAttribute('aria-hidden', 'true');
  let disconnect: (() => void) | undefined;
  let timer: number;
  return new Promise((resolve, reject) => {
    timer = window.setTimeout(reject, 15000);
    disconnect = connectMermaid(frame, port => {
      port.onmessage = ({ data }) => data?.flow ? resolve(data.flow) : reject();
      port.postMessage({ id: 1, code, convert: true });
    }, true);
    document.body.appendChild(frame);
  }).finally(() => { clearTimeout(timer); disconnect?.(); frame.remove(); });
}
