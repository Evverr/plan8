import { looksLikeMarkdown } from './richDoc';
import { MAX_DOC_MB } from './docx';

// PRD describes the contents, not the encoding. Ignore the browser's MIME guess.
export async function identifyPrd(file: File): Promise<File> {
  if (file.size > MAX_DOC_MB * 1024 * 1024) throw Error('PRD too large');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 512));
  const binary = (type: string) => new File([file], file.name, { type });
  if (head.startsWith('PK\x03\x04')) {
    // Both filenames occur in the ZIP directory even when the entries are compressed.
    const zip = new TextDecoder('latin1').decode(bytes);
    if (!zip.includes('[Content_Types].xml') || !zip.includes('word/document.xml')) throw Error('Unknown archive');
    return binary('application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  }
  if (head.startsWith('\x89PNG\r\n\x1a\n')) return binary('image/png');
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return binary('image/jpeg');
  if (/^GIF8[79]a/.test(head)) return binary('image/gif');
  if (head.startsWith('RIFF') && head.slice(8, 12) === 'WEBP') return binary('image/webp');
  if (/^BM/.test(head) && bytes[6] === 0 && bytes[7] === 0) return binary('image/bmp');
  const name = file.name.slice(0, -3);
  const offset = bytes[0] === 239 && bytes[1] === 187 && bytes[2] === 191 ? 3 : 0;
  if (/^\{\\rtf\d/.test(head.slice(offset))) return new File([file.slice(offset)], name + 'rtf');

  const encoding = head.startsWith('\xff\xfe') ? 'utf-16le' : head.startsWith('\xfe\xff') ? 'utf-16be' : 'utf-8';
  const text = new TextDecoder(encoding, { fatal: true }).decode(bytes).replace(/\r\n?/g, '\n');
  if (/[\x00-\x08\x0b\x0e-\x1f\x7f]/.test(text) || /^\s*%PDF-/.test(text)) throw Error('Unsupported document');
  const start = text.trimStart();
  if (/^(?:<\?xml[^>]*>\s*)?<svg[\s>]/i.test(start)) return new File([text], file.name, { type: 'image/svg+xml' });
  if (/^(?:<!doctype\s+html\b|<(?:html|head|body|h[1-6]|p|div|ul|ol|article|section|strong|b|em|blockquote|pre|a|table)[\s>])/i.test(start))
    return new File([text], name + 'html');
  if (/^[{[]/.test(start)) {
    try { JSON.parse(text); return new File([text], name + 'txt'); } catch { /* e.g. Markdown link */ }
  }
  const markdown = looksLikeMarkdown(text) || /(?:^|\s)(\*|__?|~~|==)[^\s\n].*?\1(?=\s|[.,!?;:]|$)/m.test(text);
  return new File([text], name + (markdown ? 'md' : 'txt'));
}
