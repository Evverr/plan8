import rules from '../fonts.css?raw';
import license from './slideFonts.LICENSE.txt?raw';

// Read only Plan's bundled faces. Never copy a page stylesheet or a board-supplied URL.
function faces(css: string) {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(css.replace(/@import[^;]+;/g, ''));
  const fonts = new Map<string, { family: string; style: string; min: number; max: number; range: string; covers: RegExp }>();
  for (const rule of sheet.cssRules) {
    if (!(rule instanceof CSSFontFaceRule)) continue;
    const prop = (name: string) => rule.style.getPropertyValue(name);
    const src = prop('src').match(/url\(["']?([^"')]+)["']?\)/)?.[1];
    if (!src || !/^(?:\/fonts\/[a-z0-9-]+\.woff2$|data:font\/woff2;base64,)/.test(src)) continue;
    const [lo, hi = lo] = prop('font-weight').split(' ').map(Number);
    const old = fonts.get(src);
    if (old) {
      // Several weights point at the same variable WOFF2. Include the bytes once.
      old.min = Math.min(old.min, lo);
      old.max = Math.max(old.max, hi);
      continue;
    }
    const range = prop('unicode-range');
    const chars = range.replace(/U\+([\da-f]+)(?:-([\da-f]+))?/gi, (_, a, b) =>
      '\\u{' + a + '}' + (b ? '-\\u{' + b + '}' : '')).replace(/[,\s]/g, '');
    fonts.set(src, { family: prop('font-family').replace(/["']/g, ''), style: prop('font-style'),
      min: lo, max: hi, range, covers: new RegExp('[' + chars + ']', 'u') });
  }
  return fonts;
}

async function inline(src: string) {
  if (src.startsWith('data:')) return src;
  const res = await fetch(src, { mode: 'same-origin' });
  if (!res.ok) throw Error('Font unavailable');
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (String.fromCharCode(...bytes.subarray(0, 4)) !== 'wOF2') throw Error('Invalid font');
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return 'data:font/woff2;base64,' + btoa(binary);
}

/** One set per exported file. A missing face sends just that layer to the PNG renderer. */
export class SlideFonts {
  private fonts = faces(rules);
  private readonly loaded = new Map<string, Promise<string | null>>();
  private readonly used = new Set<string>();
  private shantell = false;

  async include(group: SVGGElement) {
    const needed = new Set<string>();
    for (const node of group.querySelectorAll('text')) {
      const family = node.style.fontFamily.split(',')[0].replace(/["']/g, '').trim();
      if (family === 'Shantell Sans' && !this.shantell) {
        for (const [src, face] of faces((await import('../shantell.css?raw')).default)) this.fonts.set(src, face);
        this.shantell = true;
      }
      const weight = node.style.fontWeight === 'bold' ? 700 : Number(node.style.fontWeight) || 400;
      const styles = [...this.fonts].filter(([, f]) => f.family === family);
      if (!styles.length) return false;
      const style = styles.some(([, f]) => f.style === node.style.fontStyle) ? node.style.fontStyle : 'normal';
      const candidates = styles.filter(([, f]) => f.style === style);
      const distance = (f: {min: number; max: number}) => Math.max(f.min - weight, weight - f.max, 0);
      const nearest = Math.min(...candidates.map(([, f]) => distance(f)));
      for (const [src, f] of candidates) {
        if (distance(f) === nearest && f.covers.test(node.textContent ?? '')) needed.add(src);
      }
    }
    for (const src of needed) {
      if (!this.loaded.has(src)) this.loaded.set(src, inline(src).catch(() => null));
    }
    if (!(await Promise.all([...needed].map(src => this.loaded.get(src)))).every(Boolean)) return false;
    for (const src of needed) this.used.add(src);
    return true;
  }

  async css() {
    const styles = [];
    for (const src of this.used) {
      const f = this.fonts.get(src)!;
      styles.push('@font-face{font-family:"' + f.family + '";font-style:' + f.style +
        ';font-weight:' + (f.min === f.max ? f.min : f.min + ' ' + f.max) +
        ';font-display:block;unicode-range:' + f.range + ';src:url(' + await this.loaded.get(src) + ') format("woff2")}');
    }
    return styles.length ? '\n/*\n' + license + '\n*/\n' + styles.join('\n') : '';
  }
}
