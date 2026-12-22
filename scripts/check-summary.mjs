import { closeSync, mkdtempSync, openSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { stripVTControlCharacters } from 'node:util';

const dir = mkdtempSync(join(tmpdir(), 'plan-check-'));
console.log('Логи', dir);
for (const [name, title, ...args] of [
  // The shared suite lives in tests/. The separate Mac project uses Node and Electron as well.
  ['test', 'Модульные тесты', '--', '--dir', 'tests'],
  ['typecheck', 'Проверка типов'],
  ['build:web', 'Сборка'],
  ['e2e', 'Браузерные сценарии'],
]) {
  const file = join(dir, name.replace(':', '-') + '.log');
  const fd = openSync(file, 'w');
  const start = Date.now();
  const result = spawnSync('npm', ['run', name, ...args], { stdio: ['ignore', fd, fd] });
  closeSync(fd);
  const lines = stripVTControlCharacters(readFileSync(file, 'utf8')).split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  const totals = lines.findLast(s => /^Tests\s+\d|^\d+ passed, \d+ failed/.test(s));
  const empty = name === 'e2e' && (!totals || totals === '0 passed, 0 failed');
  const ok = result.status === 0 && !empty;
  console.log(ok ? '✓' : '✗', title, totals ?? '', Math.round((Date.now() - start) / 1000) + ' с');
  if (ok) continue;
  process.exitCode = 1;
  if (empty) console.log('Нет подтверждения выполнения браузерных сценариев');
  if (result.error || result.signal) console.log(result.error?.message ?? result.signal);
  const errors = lines.filter(s => /^(✗|FAIL\b|×)|error TS\d+|Error:/.test(s));
  for (const line of errors.length ? errors.slice(0, 5) : lines.slice(-3)) console.log(' ', line.slice(0, 200));
  if (result.signal) break;
}
