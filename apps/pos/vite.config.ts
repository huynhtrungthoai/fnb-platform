import tailwindcss from '@tailwindcss/vite';
import { tanstackRouter } from '@tanstack/router-plugin/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

import { themes } from '@fnb/design-tokens';

// Colours of the installed app come from the pos theme, never written here.
const posColors = themes.pos.light.colors;

export default defineConfig({
  // Variables come from the single .env at the repo root (see .env.example).
  envDir: '../..',
  plugins: [
    // The router plugin must run before the React plugin.
    tanstackRouter({
      target: 'react',
      autoCodeSplitting: true,
      routesDirectory: './src/routes',
      // Named in kebab-case to satisfy scripts/check-filenames.mjs.
      generatedRouteTree: './src/route-tree.gen.ts',
    }),
    react(),
    tailwindcss(),
    // SYNC-08: installable, and the app shell loads without a network. Data lives in IndexedDB
    // (Dexie); API calls are never cached by the service worker.
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['favicon.png'],
      manifest: {
        name: 'Banhkepchonong POS',
        short_name: 'POS',
        lang: 'vi',
        display: 'standalone',
        orientation: 'any',
        theme_color: posColors.primary ?? '',
        background_color: posColors.bg ?? '',
        start_url: '/',
        scope: '/',
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,svg,woff2,wasm}'],
        navigateFallback: 'index.html',
        // The component sample page is for development only.
        navigateFallbackDenylist: [/^\/dev\//],
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  server: { port: 5174, strictPort: true },
  preview: { port: 5174, strictPort: true },
});
