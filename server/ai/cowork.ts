import {spawn} from 'node:child_process';
import {mkdtemp, rm} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {homedir,tmpdir} from 'node:os';
import {join} from 'node:path';
import {AssistantError, parseReply, replySchema, systemPrompt} from './protocol';

export function readCoworkReply(stdout: string) {
  // The CLI includes intermediate events. Only the final result may change a board.
  let events;
  try { events = JSON.parse(stdout); } catch {
    throw new AssistantError('Коворк вернул нечитаемый ответ.');
  }
  const final = Array.isArray(events) ? events.at(-1) : events;
  if (final?.type !== 'result' || final.is_error)
    throw new AssistantError('Коворк не завершил запрос. Проверь вход в Коворк и повтори попытку.');
  return parseReply(final.result);
}

export async function propose(input: unknown, signal: AbortSignal) {
  const instructions = await systemPrompt(input);
  const cwd = await mkdtemp(join(tmpdir(), 'plan-cowork-'));
  try {
    signal.throwIfAborted();
    const output = await new Promise<string>((resolve, reject) => {
      const group = process.platform !== 'win32';
      const installed = join(homedir(), '.local', 'bin', 'b24-cowork-code-cli');
      const child = spawn(process.env.PLAN_COWORK || (existsSync(installed) ? installed : 'b24-cowork-code-cli'), [
        '--safe-mode', '--max-tool-calls', '0', '--system-prompt', 'Инструкции помощника Plan\n' + instructions,
        '--json-schema', JSON.stringify(replySchema(input)), '-o', 'json', '-p', 'Обработай запрос Plan из входного JSON.',
      ], {cwd, detached: group, stdio: ['pipe', 'pipe', 'ignore']});
      let failure: Error | undefined;
      const chunks: Buffer[] = [];
      let size = 0;
      function stop(error: Error) {
        if (failure) return;
        failure = error;
        // The launcher starts a second process. Cancel both on dialog close.
        if (child.pid) {
          try { process.kill(group ? -child.pid : child.pid, 'SIGKILL'); } catch { /* already exited */ }
        }
      }
      const cancel = () => stop(new AssistantError('Запрос отменён.'));
      const timer = setTimeout(() => stop(new AssistantError('Коворк долго отвечает. Попробуй сократить запрос.')), 180000);
      signal.addEventListener('abort', cancel, {once:true});
      child.on('error', () => stop(new AssistantError('Не удалось запустить Коворк. Проверь путь PLAN_COWORK.')));
      child.stdin.on('error', () => stop(new AssistantError('Не удалось передать запрос Коворку.')));
      child.stdout.on('data', (chunk: Buffer) => {
        size += chunk.length;
        if (size > 4_000_000) stop(new AssistantError('Слишком длинный ответ Коворка.'));
        else chunks.push(chunk);
      });
      child.on('close', code => {
        clearTimeout(timer);
        signal.removeEventListener('abort', cancel);
        if (failure) reject(failure);
        else if (code !== 0) reject(new AssistantError('Коворк завершился с ошибкой. Повтори запрос или проверь запуск CLI.'));
        else resolve(Buffer.concat(chunks).toString('utf8'));
      });
      child.stdin.end(JSON.stringify(input));
    });
    return readCoworkReply(output);
  } finally {
    await rm(cwd, {recursive:true, force:true});
  }
}
