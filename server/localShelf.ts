import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';

// Only the local development server on this port owns a shared home page.
// Keep the catalogue separate from public board rooms, exports and the built app.
export function localShelf(): Plugin {
  const port = Number(process.env.PLAN_LOCAL_SHELF_PORT || 5191);
  return {
    name: 'plan-local-shelf',
    apply: 'serve',
    config: () => ({ define: { 'import.meta.env.PLAN_LOCAL_SHELF_PORT': JSON.stringify(String(port)) } }),
    configureServer(server) {
      if (server.config.server.port !== port) return;
      const dir = process.env.DATA_DIR || join(server.config.root, '.plan-local');
      const file = join(dir, 'shelf-' + port + '.json');
      let state: { version: string; shelf: unknown } | undefined;
      server.middlewares.use('/__plan_shelf', async (req, res) => {
        const end = (status: number, data?: unknown) => {
          res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
          res.end(JSON.stringify(data));
        };
        const host = req.headers.host;
        if (req.method !== 'POST' || req.headers['x-plan-shelf'] !== '1' ||
            !['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '') ||
            !['localhost:' + port, '127.0.0.1:' + port].includes(host ?? '') ||
            req.headers.origin !== 'http://' + host) return end(403);
        try {
          const chunks: Buffer[] = [];
          let bytes = 0;
          for await (const chunk of req) {
            if ((bytes += chunk.length) > 8 * 1024 * 1024) return end(413);
            chunks.push(chunk);
          }
          const { version, shelf } = JSON.parse(Buffer.concat(chunks).toString());
          // The compare and atomic replacement run together, even if two browsers just connected.
          if (!state) {
            try { state = JSON.parse(readFileSync(file, 'utf8')); }
            catch (error) {
              if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
              state = { version: '', shelf: null };
            }
          }
          if (!state || typeof state.version !== 'string') return end(500);
          if (version !== state.version) return end(shelf ? 409 : 200, state);
          if (!shelf) return end(204);
          if (!Array.isArray(shelf.boards) || !Array.isArray(shelf.folders) || !shelf.view) return end(400);
          const next = { version: randomUUID(), shelf };
          mkdirSync(dir, { recursive: true });
          writeFileSync(file + '.tmp', JSON.stringify(next), { mode: 0o600 });
          renameSync(file + '.tmp', file);
          state = next;
          end(200, next);
        } catch { end(500); }
      });
    },
  };
}
