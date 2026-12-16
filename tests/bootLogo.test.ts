import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

it('ships the complete Plan logo in the initial HTML even without the Vite pipeline', () => {
  const html = readFileSync('index.html', 'utf8');
  const boot = html.match(/<dialog class="boot"[^>]*>([\s\S]*?)<\/dialog>/)?.[1];
  const logo = readFileSync('src/shelf/assets/plan-logo.svg', 'utf8')
    .replace('fill="#333333"', 'fill="currentColor"');
  const compact = (s: string) => s.replace(/>\s+</g, '><').trim();
  const artwork = logo.slice(logo.indexOf('>') + 1, logo.indexOf('</svg>'));
  expect(boot).toContain('<svg');
  expect(compact(boot ?? '')).toContain(compact(artwork));
});
