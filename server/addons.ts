import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { AddonProvider } from './ai/addon';

type Route = (req: IncomingMessage, res: ServerResponse, url: URL) => void | Promise<void>;

/** Public contract for the deployment's trusted server code. See docs/Plan-Addons.md. */
export type PlanAddons = {
  routes?: Record<string, Route>;
  providers?: Record<string, AddonProvider>;
  favicon?: string;
  /** Enable the read-only profile served by /whoami and /avatar. */
  profile?: boolean;
};

const builtins = ['1', 'off', 'codex', 'cowork', 'custom'];
const reserved = /^\/(?:__|mcp|(?:health|history|ws|assets|fonts|index\.html)(?:\/|$))/;
const localPath = /^\/(?:[a-zA-Z0-9_-][a-zA-Z0-9._-]*\/)*[a-zA-Z0-9_-][a-zA-Z0-9._-]*$/;

export function prepareAddons(addons: PlanAddons, mode?: string) {
  if (!addons || typeof addons !== 'object' || Array.isArray(addons)) throw Error('Invalid plan-addons default export');
  const routes = new Map<string, Route>();
  for (const [path, handler] of Object.entries(addons.routes ?? {})) {
    if (!localPath.test(path) || reserved.test(path) || typeof handler !== 'function')
      throw Error('Invalid or reserved Plan route: ' + path);
    routes.set(path, handler);
  }

  const favicon = addons.favicon;
  if (favicon !== undefined && (typeof favicon !== 'string' || !localPath.test(favicon)))
    throw Error('Expected a same-site path for the Plan favicon');

  const providers = new Map(Object.entries(addons.providers ?? {}));
  for (const [id, provider] of providers) {
    if (!/^[a-z][a-z0-9_-]{0,63}$/.test(id) || builtins.includes(id) || id.startsWith('custom-') ||
      !provider || typeof provider.label !== 'string' || !provider.label.trim() ||
      typeof provider.authorize !== 'function' || typeof provider.propose !== 'function')
      throw Error('Invalid or reserved Plan provider: ' + id);
  }
  const selected = mode && providers.get(mode);
  if (mode && !builtins.includes(mode) && !selected) throw Error('Unknown Plan provider: ' + mode);
  if (addons.profile === true && (!routes.has('/whoami') || !routes.has('/avatar')))
    throw Error('The Plan profile requires /whoami and /avatar');
  return { routes, favicon, profile: addons.profile === true, ai: mode && selected ? { id: mode, provider: selected } : undefined };
}

export async function loadAddons(root: string, env: NodeJS.ProcessEnv) {
  if (env.PLAN_ADDONS !== '1') return prepareAddons({});
  // The Bitrix router reads its per-user daily limit at module initialization.
  if (env.PLAN_AI === 'router' && env.BITRIX_API_KEY && !env.PLAN_AI_DAILY_LIMIT?.trim())
    env.PLAN_AI_DAILY_LIMIT = '400';
  // Only this fixed, server-side entry point. A broken installation must fail at startup.
  const entry = pathToFileURL(join(root, 'plan-addons', 'index.ts'));
  const module = await import(entry.href);
  return prepareAddons(module.default, env.PLAN_AI);
}

/** Keep a single tab icon, including when serving a client built before the default icon. */
export function applyAddonHead(html: string, { favicon, profile }: Pick<PlanAddons, 'favicon' | 'profile'>) {
  const icon = favicon ? `<link rel="icon" href="${favicon}">` : '';
  const meta = profile ? '<meta name="plan-profile" content="external">' : '';
  if (favicon) html = html.replace(/<link rel="icon"[^>]*>/, '');
  return html.replace('</head>', icon + meta + '</head>');
}

export async function serveRoute(handler: Route, req: IncomingMessage, res: ServerResponse, url: URL) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    await handler(req, res, url);
  } catch {
    if (res.headersSent) res.destroy();
    else { res.writeHead(500); res.end(); }
  }
}
