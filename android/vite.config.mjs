import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Vite resolves CSS @imports after the pre-transform hook. Process the combined
// declarations here so shared styles get the same fallbacks as direct imports.
const webviewStyles = {
  postcssPlugin: 'plan-webview-styles',
  Declaration(decl) {
    if (decl.value.includes('round(')) {
      decl.value = decl.value.replace(/round\((calc\((?:var\(--type-[a-z]+\)|-?[\d.]+px) \* var\(--k\)\)), [12]px\)/g, '$1');
    }
    // Old WebViews paint the full background rectangle without a prefixed SVG mask.
    if (decl.prop === 'mask' && decl.value.startsWith('url(') && !decl.parent.some(d => d.prop === '-webkit-mask')) {
      decl.cloneBefore({ prop: '-webkit-mask' });
    }
  },
};

export default defineConfig({
  plugins: [react()],
  css: { postcss: { plugins: [webviewStyles] } },
  build: {
    target: 'chrome100',
    outDir: 'android/build/web',
    reportCompressedSize: false,
    // Keep paths portable across APK readers and Android filesystem encodings.
    rollupOptions: { output: { assetFileNames: 'assets/[hash][extname]' } },
  },
});
