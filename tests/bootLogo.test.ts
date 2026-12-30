import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const read = (name: string) => readFileSync('src/shelf/assets/' + name + '.svg', 'utf8');
const logo = read('plan-logo');
const webLogo = read('plan-logo-3');
const compact = (s: string) => s.replace(/>\s+</g, '><').trim();

it('ships the complete Plan logo in the initial HTML even without the Vite pipeline', () => {
  const html = readFileSync('index.html', 'utf8');
  const boot = html.match(/<dialog class="boot"[^>]*>([\s\S]*?)<\/dialog>/)?.[1];
  const artwork = (svg: string) => svg.slice(svg.indexOf('>') + 1, svg.indexOf('</svg>')).replace('fill="#262626"', 'fill="currentColor"');
  expect(boot).toContain('<svg');
  expect(compact(boot ?? '')).toContain(compact(artwork(webLogo)));
  expect(compact(readFileSync('docs/colors.html', 'utf8'))).toContain(compact(artwork(logo)));
});

it('preserves web logo sizing and changes only the letters for dark mode', () => {
  expect(webLogo.split('>')[0]).toBe(logo.split('>')[0]);
  expect(webLogo).not.toContain('crispEdges');
  expect(read('plan-logo-3-dark')).toBe(webLogo.replace('fill="#262626"', 'fill="#FFFFFF"'));
});

it('keeps the original aspect ratio and smooth mark in both themes, with only the shadow filtered', () => {
  expect(logo).toContain('viewBox="0 0 1223 568"');
  expect(logo).not.toContain('crispEdges');
  expect(logo.match(/<[^>]* filter="/g)).toEqual(['<use href="#plan-mark" filter="']);
  expect(read('plan-logo-dark')).toBe(logo.replace('fill="#262626"', 'fill="#FFFFFF"'));
});

it('keeps the board lettering and uses the green web mark for the Android launcher', () => {
  const paths = (s: string) => [...s.matchAll(/(?: d|android:pathData)="([^"]+)"/g)].map(m => m[1]);
  expect(paths(logo)).toHaveLength(7);
  expect(paths(read('plan-wordmark'))).toEqual(paths(logo).slice(3));
  const launcher = readFileSync('android/res/drawable/plan.xml', 'utf8');
  expect(paths(launcher)).toHaveLength(4);
  expect(paths(launcher)[1]).toBe(paths(webLogo)[0]);
  expect(launcher).toContain('android:fillColor="#CC2BEF72"');
  expect(launcher).not.toContain('FFB932');
});
