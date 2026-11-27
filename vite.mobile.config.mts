import { resolve } from 'node:path';
import fs from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/** Builds the Android app's web part into dist-mobile/ (Capacitor copies it into the APK). */
function mobileCsp(): Plugin {
  const csp = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    // The phone talks to Claude and Google Drive itself (with your key / your Google sign-in).
    // 'self' is required: Capacitor's native HTTP sends fetch() through https://localhost/_capacitor_http_interceptor_?u=...
    `connect-src 'self' https://api.anthropic.com https://oauth2.googleapis.com https://www.googleapis.com https://accounts.google.com${process.env.VITE_TEST_HOOKS === '1' ? ' http://127.0.0.1:8787' : ''}`,
    "base-uri 'none'",
    "form-action 'none'",
    "object-src 'none'",
  ].join('; ');
  return {
    name: 'mobile-csp',
    transformIndexHtml: (html) => html.replace('%CSP%', csp),
    // Capacitor expects index.html.
    closeBundle() {
      const out = resolve(__dirname, 'dist-mobile');
      if (fs.existsSync(`${out}/mobile.html`)) fs.renameSync(`${out}/mobile.html`, `${out}/index.html`);
    },
  };
}

export default defineConfig({
  root: 'src/renderer',
  base: './',
  plugins: [react(), tailwindcss(), mobileCsp()],
  define: {
    __GOOGLE_CLIENT_ID__: JSON.stringify(process.env.GOOGLE_CLIENT_ID ?? ''),
    __GOOGLE_CLIENT_SECRET__: JSON.stringify(process.env.GOOGLE_CLIENT_SECRET ?? ''),
  },
  build: {
    outDir: resolve(__dirname, 'dist-mobile'),
    emptyOutDir: true,
    rollupOptions: { input: { mobile: resolve(__dirname, 'src/renderer/mobile.html') } },
  },
});
