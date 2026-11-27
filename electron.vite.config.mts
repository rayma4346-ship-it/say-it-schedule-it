import { resolve } from 'node:path';
import { defineConfig } from 'electron-vite';
import type { Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/**
 * Strict Content Security Policy for the renderer. The renderer makes no network requests at all:
 * every Claude call happens in the main process over IPC.
 * Dev mode additionally allows Vite's HMR websocket and the React Refresh inline preamble.
 */
function csp(): Plugin {
  const prod = [
    "default-src 'none'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'", // FullCalendar injects its own <style> tags
    "img-src 'self' data:",
    "font-src 'self' data:",
    "connect-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "object-src 'none'",
  ].join('; ');
  const dev = prod.replace("script-src 'self'", "script-src 'self' 'unsafe-inline'").replace("connect-src 'none'", 'connect-src ws://localhost:* http://localhost:*');
  let isDev = false;
  return {
    name: 'csp',
    configResolved(c) {
      isDev = c.command === 'serve';
    },
    transformIndexHtml(html) {
      return html.replace('%CSP%', isDev ? dev : prod);
    },
  };
}

const buildDefines = {
  __GOOGLE_CLIENT_ID__: JSON.stringify(process.env.GOOGLE_CLIENT_ID ?? ''),
  __GOOGLE_CLIENT_SECRET__: JSON.stringify(process.env.GOOGLE_CLIENT_SECRET ?? ''),
};

export default defineConfig({
  main: {
    build: { outDir: 'out/main', externalizeDeps: true },
    define: buildDefines,
  },
  preload: {
    // Sandboxed preload: bundle everything, it can only require('electron').
    build: { outDir: 'out/preload', externalizeDeps: false },
  },
  renderer: {
    root: 'src/renderer',
    plugins: [react(), tailwindcss(), csp()],
    build: {
      outDir: 'out/renderer',
      rollupOptions: {
        input: {
          index: resolve(__dirname, 'src/renderer/index.html'),
          quick: resolve(__dirname, 'src/renderer/quick.html'),
        },
      },
    },
  },
});
