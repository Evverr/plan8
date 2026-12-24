import JSZip from 'jszip';

/** PptxGenJS 4.0.1 writes ref="A1:D31'" in chart workbooks. Keynote drops the entire
 * chart for that trailing apostrophe. Only repair our own generated table ranges. */
export async function fixPptxChartRanges(file: Blob): Promise<Blob> {
  const ppt = await JSZip.loadAsync(await file.arrayBuffer());
  let changed = false;
  for (const part of ppt.file(/^ppt\/embeddings\/[^/]+\.xlsx$/)) {
    const workbook = await JSZip.loadAsync(await part.async('uint8array'));
    let repaired = false;
    for (const table of workbook.file(/^xl\/tables\/table\d+\.xml$/)) {
      const xml = await table.async('string');
      const fixed = xml.replace(/(<table\b[^>]*\bref="[A-Z]+\d+:[A-Z]+\d+)'"/, '$1"');
      if (fixed === xml) continue;
      workbook.file(table.name, fixed);
      repaired = true;
    }
    if (!repaired) continue;
    ppt.file(part.name, await workbook.generateAsync({ type: 'uint8array', compression: 'DEFLATE' }));
    changed = true;
  }
  return changed ? ppt.generateAsync({ type: 'blob', compression: 'DEFLATE', mimeType: file.type }) : file;
}
