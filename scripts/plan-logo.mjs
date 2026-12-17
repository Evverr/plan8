// Keep the static loading screen, colour demo and platform assets in sync with the main SVG.
// Run from the repository root with: node scripts/plan-logo.mjs
import { readFileSync, writeFileSync } from 'node:fs';

const read = path => readFileSync(path, 'utf8');
const assets = 'src/shelf/assets/';
const logo = read(assets + 'plan-logo.svg');
const themed = logo.replace('fill="#262626"', 'fill="currentColor"');
const body = themed.slice(themed.indexOf('>') + 1, themed.indexOf('</svg>')).trimEnd();
const letters = logo.match(/<g id="plan-word"[^>]*>([\s\S]*?)<\/g>/)[1].trim();
const paths = [...logo.matchAll(/<path d="([^"]+)" fill="url\(#plan-([a-z]+)\)"\/>/g)];
if (paths.length !== 3 || themed === logo) throw Error('Check the Plan mark and word groups');

function update(path, pattern, replacement) {
  const source = read(path);
  if (!pattern.test(source)) throw Error('Missing logo in ' + path);
  writeFileSync(path, source.replace(pattern, replacement));
}

writeFileSync(assets + 'plan-logo-dark.svg', themed.replace('fill="currentColor"', 'fill="#FFFFFF"'));
writeFileSync(assets + 'plan-wordmark.svg',
  '<svg viewBox="402 21 723 257" xmlns="http://www.w3.org/2000/svg">\n  ' + letters.replaceAll('\n      ', '\n  ') + '\n</svg>\n');
update('index.html', /<svg role="img" aria-label="Plan"[\s\S]*?<\/svg>/,
  themed.trim().replace('<svg ', '<svg role="img" aria-label="Plan" ').replaceAll('\n', '\n        '));
update('docs/colors.html', /(<symbol id="logo"[^>]*>)[\s\S]*?<\/symbol>/, '$1' + body + '\n</symbol>');

// VectorDrawable on Android 8+ supports linear gradients. Preserve the launcher tile and safe area.
const mark = paths.map(([, d, name]) => {
  const gradient = logo.split('<linearGradient id="plan-' + name + '"')[1].split('</linearGradient>')[0];
  const [, x1, y1, x2, y2] = gradient.match(/x1="([^"]+)" y1="([^"]+)" x2="([^"]+)" y2="([^"]+)"/);
  const [, color, end, alpha] = gradient.match(/stop-color="(#[\dA-F]+)"[\s\S]*?stop-color="#([\dA-F]+)" stop-opacity="([\d.]+)"/);
  const opacity = Math.round(Number(alpha) * 255).toString(16).padStart(2, '0').toUpperCase();
  return `        <path android:pathData="${d}">
            <aapt:attr name="android:fillColor">
                <gradient android:type="linear" android:startX="${x1}" android:startY="${y1}"
                    android:endX="${x2}" android:endY="${y2}" android:startColor="${color}" android:endColor="#${opacity}${end}"/>
            </aapt:attr>
        </path>`;
}).join('\n');
update('android/res/drawable/plan.xml', /<group [\s\S]*?<\/group>/,
  `<group xmlns:aapt="http://schemas.android.com/aapt"
        android:translateX="71.702" android:translateY="86.469" android:scaleX="1.094909" android:scaleY="1.094909">
${mark}
    </group>`);
