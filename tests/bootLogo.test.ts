import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const read = (name: string) => readFileSync('src/shelf/assets/' + name + '.svg', 'utf8');
const logo = read('plan-logo');
const compact = (s: string) => s.replace(/>\s+</g, '><').trim();

it('ships the complete Plan logo in the initial HTML even without the Vite pipeline', () => {
  const html = readFileSync('index.html', 'utf8');
  const boot = html.match(/<dialog class="boot"[^>]*>([\s\S]*?)<\/dialog>/)?.[1];
  const artwork = logo.slice(logo.indexOf('>') + 1, logo.indexOf('</svg>')).replace('fill="#262626"', 'fill="currentColor"');
  expect(boot).toContain('<svg');
  expect(compact(boot ?? '')).toContain(compact(artwork));
  expect(compact(readFileSync('docs/colors.html', 'utf8'))).toContain(compact(artwork));
});

it('keeps the original aspect ratio and smooth mark in both themes, with only the shadow filtered', () => {
  expect(logo).toContain('viewBox="0 0 1223 568"');
  expect(logo).not.toContain('crispEdges');
  expect(logo.match(/<[^>]* filter="/g)).toEqual(['<use href="#plan-mark" filter="']);
  expect(read('plan-logo-dark')).toBe(logo.replace('fill="#262626"', 'fill="#FFFFFF"'));
});

it('uses the same lettering on the board and the same three mark paths on Android', () => {
  const paths = (s: string) => [...s.matchAll(/(?: d|android:pathData)="([^"]+)"/g)].map(m => m[1]);
  expect(paths(logo)).toHaveLength(7);
  expect(paths(read('plan-wordmark'))).toEqual(paths(logo).slice(3));
  expect(paths(readFileSync('android/res/drawable/plan.xml', 'utf8')).slice(1)).toEqual(paths(logo).slice(0, 3));
});
