// The server only sends messages from this list, never CLI text or account data.
export const codexErrors={
  dns:['Компьютер не смог получить сетевой адрес ChatGPT. Проверь интернет и VPN, если он включён.',
    'Couldn’t resolve the ChatGPT address. Check your connection and VPN if you use one.'],
  network:['Связь с Codex прервалась. Проверь интернет.',
    'Lost the connection to Codex. Check your internet connection.'],
  busy:['Сервис Codex временно недоступен. Дай ему немного времени.',
    'Codex is temporarily unavailable. Give it a moment.'],
  timeout:['Codex не успел ответить за две минуты.',
    'Codex didn’t reply within two minutes.'],
  login:['Нужно заново войти в Codex через ChatGPT на этом компьютере.',
    'Sign in to Codex with ChatGPT again on this computer.'],
  limit:['Достигнут лимит Codex. Дождись его обновления.',
    'You reached the Codex usage limit. Wait for it to reset.'],
  start:['Не удалось запустить Codex. Проверь, установлен ли Codex CLI.',
    'Couldn’t start Codex. Check that the Codex CLI is installed.'],
  isolated:['Plan не смог запустить Codex в изолированном режиме. Проверь версию Codex CLI.',
    'Plan couldn’t run Codex in isolation. Check the Codex CLI version.'],
  stopped:['Codex завершил работу до получения ответа.',
    'Codex stopped before returning a response.'],
  protocol:['Plan не смог прочитать ответ Codex.',
    'Plan couldn’t read the reply from Codex.'],
} as const;
export type CodexProblem=keyof typeof codexErrors;
