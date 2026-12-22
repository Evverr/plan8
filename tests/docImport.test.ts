import { describe, expect, it } from 'vitest';
import { fromRtf, isTextDoc, readTextDoc } from '../src/labs/docImport';

const bytes = (s: string) => new Uint8Array([...s].map((c) => c.charCodeAt(0)));

describe('«Файлы в документ»: rich text (RTF)', () => {
  it('has its paragraphs, bold and italic, its Cyrillic in its code page (TextEdit)', () => {
    // (Its Cyrillic as bytes in cp1251: «Привет» CF F0 E8 E2 E5 F2, «мир» EC E8 F0.)
    const rtf = "{\\rtf1\\ansi\\ansicpg1251\\cocoartf2709\n{\\fonttbl\\f0\\fswiss\\fcharset204 Helvetica;}\n{\\colortbl;\\red255\\green255\\blue255;}\n\\pard\\tx566\\pardirnatural\\partightenfactor0\n\n\\f0\\fs24 \\cf0 \\'cf\\'f0\\'e8\\'e2\\'e5\\'f2 \\b \\'ec\\'e8\\'f0\\b0 !\\\n\\i \\'e2\\'f2\\'ee\\'f0\\'e0\\'ff\\i0  \\'f1\\'f2\\'f0\\'ee\\'ea\\'e0}";
    const { text, rs } = fromRtf(bytes(rtf));
    expect(text).toBe('Привет мир!\nвторая строка');
    expect(rs).toEqual([{ s: 7, e: 10, b: true }, { s: 12, e: 18, i: true }]);
  });

  it('has its letters as \\u…, skipping what stands in for them (WordPad), its tables\' cells a space apart', () => {
    const rtf = "{\\rtf1\\ansi\\deff0{\\fonttbl{\\f0 Calibri;}}{\\*\\generator Riched20;}\\uc1\\pard \\u1044?\\u1072?\\ul\\u1090?\\ulnone\\u1072?\\par\n\\trowd\\cellx1000\\cellx2000 a\\cell b\\cell\\row}";
    const { text, rs } = fromRtf(bytes(rtf));
    expect(text).toBe('Дата\na b');
    expect(rs).toEqual([{ s: 2, e: 3, u: true }]);
  });
});

describe('PRD by content', () => {
  it('uses the usual Markdown reader, including links, tables and formatting', async () => {
    const md = '# План\r\n\r\n- **Важно** [проект](https://example.org/)\r\n\r\n| A | B |\r\n|---|---|\r\n| 1 | 2 |';
    const f = new File(['\uFEFF', md], 'test.PRD', { type: 'application/octet-stream' });
    expect(isTextDoc(f)).toBe(true);
    expect(await readTextDoc(f)).toEqual(await readTextDoc(new File([md], 'test.md')));
    expect((await readTextDoc(new File(['*важно*'], 'a.prd'))).text).toBe('важно');
  });

  it('keeps blank lines, JSON literals and Unicode text', async () => {
    for (const text of ['Первая\n\nВторая', '{"note":"**literal**"}', 'a_b_c']) {
      const f = new File([text], 'spec.prd', { type: 'text/markdown' });
      expect((await readTextDoc(f)).text).toBe(text);
    }
    const utf16 = Buffer.from('\uFEFFПлан', 'utf16le');
    expect((await readTextDoc(new File([utf16], 'spec.prd'))).text).toBe('План');
  });

  it('reads RTF bytes without decoding the whole file as UTF-8', async () => {
    const rtf = bytes('{\\rtf1\\ansi\\ansicpg1251 \\b \xcf\xf0\xe8\xe2\xe5\xf2}');
    expect(await readTextDoc(new File([rtf], 'spec.prd'))).toEqual(fromRtf(rtf));
  });

  it('rejects binary, unsupported PDF and broken UTF-8, even with a text MIME', async () => {
    for (const data of [bytes('test\0data'), bytes('%PDF-1.5\n'), bytes('x\xff'), bytes('PK\x03\x04')]) {
      await expect(readTextDoc(new File([data], 'test.prd', { type: 'text/plain' }))).rejects.toThrow();
    }
  });
});

describe('partial PRD import', () => {
  it.each([
    '# Plan\n![Preview](preview.png)',
    '# Diagram\n```mermaid\nflowchart TD\nA-->B\n```',
    '| A | B |\n|---|---|\n| 1 | 2 | lost |',
    '{\\rtf1\\ansi text{\\pict\\pngblip 1234}}',
  ])('reports a missing part in %s', async text => {
    const doc = await readTextDoc(new File([text], 'test.PRD'));
    expect(doc.partial).toBe(true);
  });

  it.each([
    '# Plan\n[Preview](preview.png)',
    '# Code\n```js\n![Preview](preview.png)\n```',
    'Example: `![Preview](preview.png)`',
    '| A | B |\n|---|---|\n| 1 | 2 |',
  ])('does not warn on supported content in %s', async text => {
    expect((await readTextDoc(new File([text], 'ok.prd'))).partial).toBeUndefined();
  });
  it('does not affect regular Markdown', async () => {
    expect((await readTextDoc(new File(['![Preview](preview.png)'], 'test.md'))).partial).toBeUndefined();
  });
});
