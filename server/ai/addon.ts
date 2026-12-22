import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createAskHandler } from './local';
import { parseReply } from './protocol';

export type AddonProvider = {
  label: string;
  origin: string;
  /** Return a stable, scoped identity only after checking the session and access to this board. */
  authorize(req: IncomingMessage, boardId: string): string | null | Promise<string | null>;
  propose(input: unknown, signal: AbortSignal, context: { userId: string; boardId: string }):
    Promise<ReturnType<typeof parseReply>>;
};

// An explicitly selected platform provider has no access to local preferences or CLI endpoints.
export function addonAssistant({ id, provider }: { id: string; provider: AddonProvider }) {
  const origin = new URL(provider.origin);
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname);
  if (origin.origin !== provider.origin || !(origin.protocol === 'https:' || (loopback && origin.protocol === 'http:')))
    throw Error('Expected an HTTPS origin for the Plan provider');
  const key = randomBytes(32);
  const ask = createAskHandler();
  return async (req: IncomingMessage, res: ServerResponse, path: string) => {
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store');
    const reply = (status: number, data: unknown) => { res.statusCode = status; res.end(JSON.stringify(data)); };
    const config = path === '/config' && req.method === 'GET';
    const session = path === '/session';
    const deny = () => config ? reply(200, null) : reply(403, {});
    const boardId = req.headers['x-plan-board'];
    if (typeof boardId !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(boardId) ||
      req.headers['sec-fetch-site'] !== 'same-origin') return deny();
    if (!config && (req.method !== 'POST' || (!session && path !== '/ask') ||
      req.headers.origin !== origin.origin || req.headers['content-type'] !== 'application/json' ||
      (session && req.headers['x-plan-session'] !== 'start'))) return deny();

    let userId;
    try { userId = await provider.authorize(req, boardId); }
    catch { return deny(); }
    if (typeof userId !== 'string' || !userId.trim()) return deny();
    if (config) return reply(200, { id, label: provider.label });

    const secret = createHmac('sha256', key).update(JSON.stringify([id, userId, boardId])).digest('hex');
    if (session) return reply(200, { secret, id });
    const supplied = req.headers['x-plan-session'];
    if (typeof supplied !== 'string' || !/^[a-f0-9]{64}$/.test(supplied) ||
      !timingSafeEqual(Buffer.from(supplied), Buffer.from(secret))) return deny();
    return ask(req, res, async (input, signal) => {
      const { message, actions, summary } = await provider.propose(input, signal, { userId, boardId });
      return parseReply(JSON.stringify({ message, actions, summary }));
    });
  };
}
