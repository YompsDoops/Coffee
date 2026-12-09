/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import pkg from './package.json';

export default defineConfig({
  base: '/Coffee/',
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['icons/icon.svg'],
      manifest: {
        name: 'Espresso Journal',
        short_name: 'Espresso',
        description: 'A tasting journal for espresso drinks and the beans behind them.',
        display: 'standalone',
        start_url: '/Coffee/',
        scope: '/Coffee/',
        theme_color: '#110f0e',
        background_color: '#110f0e',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // The app shell, fonts and icons are cached so the journal opens offline.
        globPatterns: ['**/*.{js,css,html,svg,png,woff,woff2,webmanifest}'],
        navigateFallback: '/Coffee/index.html',
        cleanupOutdatedCaches: true,
        // Google sign-in and Drive are never cached: always live, never stale.
        runtimeCaching: [
          { urlPattern: ({ url }) => url.hostname === 'accounts.google.com', handler: 'NetworkOnly' },
          { urlPattern: ({ url }) => url.hostname === 'oauth2.googleapis.com', handler: 'NetworkOnly' },
          { urlPattern: ({ url }) => url.hostname === 'www.googleapis.com', handler: 'NetworkOnly' },
        ],
      },
    }),
  ],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['src/test-setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    exclude: ['tests/e2e/**', 'node_modules/**'],
  },
});
