import { describe, expect, it } from 'vitest';
import { embedUrl } from '../src/labs/embed';

describe('web embeds', () => {
  it('keeps paths, parameters and fragments', () => {
    const url = 'https://example.org/demo?a=1&b=2#part';
    expect(embedUrl(url)).toBe(url);
    expect(embedUrl('https://youtu.be/dQw4w9WgXcQ')).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');
  });
  it('rejects local markup, credentials, insecure and executable addresses', () => {
    for (const text of ['data:text/html,foo', 'javascript:alert(0)', 'http://example.org', 'file:///tmp/foo',
      '//example.org', 'https://x:y@example.org', '<script>bad()</script>']) expect(embedUrl(text)).toBeNull();
  });
});

describe('diagram code editor', () => {
  it('highlights the language without changing text or indentation', async () => {
    const { diagramPieces } = await import('../src/labs/codeBlock');
    const code = 'flowchart LR\n  A[Идея] --> B["План"]\n  %% Подпись\n';
    const spans = diagramPieces(code);
    expect(spans.map(s => s.value).join('')).toBe(code);
    expect(spans.find(s => s.value === 'flowchart')?.color).toBe('#FF7B72');
    expect(spans.find(s => s.value === '%% Подпись')?.color).toBe('#8B949E');
  });
});
