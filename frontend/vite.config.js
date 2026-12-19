import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      // Fetch the manifest with cookies. nginx serves it without the unlock check, so this is
      // only a safeguard.
      useCredentials: true,
      includeAssets: ['favicon.svg', 'apple-touch-icon.png', 'pwa-192x192.png', 'pwa-512x512.png'],
      manifest: {
        name: 'Task Manager Pro',
        short_name: 'TaskPro',
        description: 'High-performance, lightweight task manager designed for all devices.',
        theme_color: '#3048e0',
        background_color: '#f3f5f8',
        display: 'standalone',
        orientation: 'portrait-primary',
        start_url: '/',
        icons: [
          {
            src: '/pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any maskable'
          },
          {
            src: '/pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable'
          }
        ]
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
        // The unlock gate and the API must always reach the server, never the cached app shell
        navigateFallbackDenylist: [/^\/gate\//, /^\/api\//],
        runtimeCaching: [
          // Tasks: fresh if the server answers within 4 seconds, else the last copy.
          // The cache name is also in src/services/offlineSync.js, which clears it on sign-out.
          {
            urlPattern: ({ url }) => url.pathname.startsWith('/api/tasks'),
            handler: 'NetworkFirst',
            options: {
              cacheName: 'api-tasks-cache',
              expiration: {
                maxEntries: 100,
                maxAgeSeconds: 24 * 60 * 60
              },
              networkTimeoutSeconds: 4,
              cacheableResponse: {
                statuses: [0, 200]
              }
            }
          },
          // Fonts: keep for a year
          {
            urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts-stylesheets',
              expiration: {
                maxEntries: 10,
                maxAgeSeconds: 60 * 60 * 24 * 365
              },
              cacheableResponse: {
                statuses: [0, 200]
              }
            }
          },
          {
            urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts-webfonts',
              expiration: {
                maxEntries: 30,
                maxAgeSeconds: 60 * 60 * 24 * 365
              },
              cacheableResponse: {
                statuses: [0, 200]
              }
            }
          }
        ]
      }
    })
  ],
  server: {
    host: true,
    port: 5173
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/tests/setup.js'],
    globals: true,
  }
})
