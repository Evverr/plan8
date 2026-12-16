/// <reference types="vitest" />
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import { localAssistant } from './server/ai/local';
import react from '@vitejs/plugin-react';

const SYNC_PORT = Number(process.env.PLANX_PORT ?? 1234);

export default defineConfig({
  plugins: [react(), localAssistant(), {
    name: 'plan-boot-logo',
    transformIndexHtml(html) {
      // The two logo variants differ only in the wordmark colour.
      const logo = readFileSync(new URL('./src/shelf/assets/plan-logo.svg', import.meta.url), 'utf8');
      return html.replace('<!-- plan-boot-logo -->', logo
        .replace('<svg ', '<svg role="img" aria-label="Plan" ')
        .replace('fill="#333333"', 'fill="currentColor"'));
    },
  }],
  cacheDir: process.env.PLAN_VITE_CACHE_DIR,
  server: {
    ...(['1','codex','cowork','custom'].includes(process.env.PLAN_AI ?? '') ? {host:'127.0.0.1',cors:false as const} : {}),
    port: 5173,
    proxy: {
      '/ws': { target: `ws://localhost:${SYNC_PORT}`, ws: true },
      '/history': { target: `http://localhost:${SYNC_PORT}` },
    },
  },
  test: {
    environment: 'node',
  },
});
