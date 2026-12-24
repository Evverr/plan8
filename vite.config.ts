/// <reference types="vitest" />
import { defineConfig } from 'vite';
import { localAssistant } from './server/ai/local';
import { desktopAssistant } from './server/desktop';
import { localShelf } from './server/localShelf';
import react from '@vitejs/plugin-react';

const SYNC_PORT = Number(process.env.PLANX_PORT ?? 1234);

export default defineConfig({
  plugins: [react(), localAssistant(), desktopAssistant(), localShelf()],
  define: {
    'import.meta.env.PLAN_RENDER': JSON.stringify(process.env.RENDER === 'true' || process.env.PLAN_ACCESS === '1'),
    'import.meta.env.PLAN_ACCESS': JSON.stringify(process.env.PLAN_ACCESS === '1'),
  },
  cacheDir: process.env.PLAN_VITE_CACHE_DIR,
  // A first drop or download must not make Vite discover a new dependency and reload the board.
  optimizeDeps: { include: ['jszip', 'pptxgenjs'] },
  server: {
    fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/plan-access.json*', '**/plan-visitor.key', '**/.git/**', '**/.plan-local/**', '**/.planx/**', '**/macos/**', '**/plan-addons/**', '**/shelf-*.json*'] },
    ...(['1','codex','cowork','custom'].includes(process.env.PLAN_AI ?? '') ? {host:'127.0.0.1',cors:false as const} : {}),
    port: 5173,
    proxy: {
      '/__plan_access': { target: `http://localhost:${SYNC_PORT}` },
      '/ws': { target: `ws://localhost:${SYNC_PORT}`, ws: true },
      '/history': { target: `http://localhost:${SYNC_PORT}` },
    },
  },
  test: {
    environment: 'node',
  },
});
