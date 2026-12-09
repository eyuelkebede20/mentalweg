import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  base: '/adminme/',
  plugins: [
    react(),
    {
      name: 'admin-redirect-middleware',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          const url = req.url || '';
          if (url === '/' || url === '') {
            res.writeHead(302, { Location: '/adminme/' });
            res.end();
            return;
          }
          next();
        });
      }
    },
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'YerasWEg · Clinical CMS',
        short_name: 'YW Admin',
        description: 'Clinical management portal: appointments, client records, and telebirr financial tracking.',
        theme_color: '#121816',
        background_color: '#121816',
        display: 'standalone',
        orientation: 'portrait-primary',
        start_url: '/adminme/',
        scope: '/adminme/',
        icons: [
          {
            src: '/adminme/pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any'
          },
          {
            src: '/adminme/pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any'
          },
          {
            src: '/adminme/pwa-maskable-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable'
          },
          {
            src: '/adminme/apple-touch-icon.png',
            sizes: '180x180',
            type: 'image/png',
            purpose: 'any'
          }
        ]
      },
      workbox: {
        navigateFallback: '/adminme/index.html',
        navigateFallbackDenylist: [/^\/api/, /^\/auth/, /^\/uploads/]
      },
      devOptions: {
        enabled: true
      }
    })
  ],
  server: {
    port: 5174,
    proxy: {
      '/api': 'http://localhost:3000',
      '/auth': 'http://localhost:3000',
      '/uploads': 'http://localhost:3000'
    }
  }
})
