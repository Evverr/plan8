import renderer from 'mermaid/dist/mermaid.min.js?url';
import runner from './mermaid-frame.js?raw';
import extractor from './flowchart-frame.js?raw';
import diagrams from './diagram-frame.js?raw';
import sequence from './sequence-frame.js?raw';

// Preview and conversion use the same isolated renderer, including for older saved boards.
export function connectMermaid(el: HTMLIFrameElement, ready: (port: MessagePort) => void, convert = false) {
  const { port1, port2 } = new MessageChannel();
  const nonce = crypto.getRandomValues(new Uint32Array(4)).join('');
  const url = new URL(renderer, location.href).href;
  el.onload = () => {
    el.contentWindow?.postMessage('connect', '*', [port2]);
    ready(port1);
  };
  el.srcdoc = `<!doctype html><meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'">
    <body><script nonce="${nonce}" src="${url}"></script><script nonce="${nonce}">${convert ? extractor + '\n' + sequence + '\n' + diagrams : ''}
    ${runner}</script></body>`;
  return () => { el.onload = null; port1.close(); port2.close(); };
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
