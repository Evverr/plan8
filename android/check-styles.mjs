// Check the emitted web assets, including styles that Vite inlines from CSS imports.
import { readdirSync, readFileSync } from 'node:fs';
import { strict as assert } from 'node:assert';

const assets = new URL('./build/web/assets/', import.meta.url);
const css = readdirSync(assets).filter(file => file.endsWith('.css'))
  .map(file => readFileSync(new URL(file, assets), 'utf8')).join('\n');
assert(css.includes('--e22:'), 'Missing shared panel sizes');
const errors = [];
if (!/\.rich-edit::-webkit-scrollbar\s*\{[^}]*display:\s*none/.test(css))
  errors.push('Document editor scrollbar visible in older WebViews');
// Even a hidden shortcut element would activate the two-column menu layout in WebView.
for (const file of readdirSync(assets).filter(file => file.endsWith('.js'))) {
  if (readFileSync(new URL(file, assets), 'utf8').includes('"menu-shortcut"')) {
    errors.push('Android menus still include keyboard shortcut labels');
  }
}
if (/\bround\(/.test(css)) errors.push('Unsupported round() left in Android CSS');
for (const selector of ['.search-lens', '.select-field::after', '.number-steps button::before']) {
  // Minifiers can emit :before and :after with a single colon.
  const rule = css.split('}').find(s => s.replace(/:(?=:(?:before|after)\b)/g, '').includes(selector.replace('::', ':') + '{') && s.includes('mask:'));
  if (!rule?.includes('-webkit-mask:')) errors.push('Missing WebView mask for ' + selector);
}
assert(!errors.length, errors.join('\n'));
