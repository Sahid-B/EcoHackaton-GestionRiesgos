import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import cesium from 'vite-plugin-cesium'

function cargarCesiumSoloCuandoSeUse() {
  return {
    name: 'alertabarrio-cesium-lazy-script',
    transformIndexHtml: {
      order: 'post' as const,
      handler(html: string) {
        return html.replace(
          /\s*<script[^>]*src="[^\"]*\/cesium\/Cesium\.js"[^>]*><\/script>/,
          '',
        )
      },
    },
  }
}

export default defineConfig({
  plugins: [
    cesium(),
    cargarCesiumSoloCuandoSeUse(),
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['icon.svg', 'icons/*.png', 'font-license.txt'],
      manifest: {
        id: '/',
        name: 'AlertaBarrio EC',
        short_name: 'AlertaBarrio',
        description:
          'Tu última consulta de riesgo y puntos seguros, también sin conexión.',
        lang: 'es-EC',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        background_color: '#f5f4ef',
        theme_color: '#183e35',
        categories: ['weather', 'utilities'],
        icons: [
          {
            src: '/icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icons/icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        // Cesium es una dependencia opcional del mapa online y sus assets
        // pesan varios MiB. No deben retrasar la instalación/offline de la PWA.
        globIgnores: ['cesium/**'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api(?:\/|$)/, /^\/salud(?:\/|$)/],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        // Solo se precachea la aplicación. Los datos públicos validados van a IndexedDB.
        runtimeCaching: [],
      },
      devOptions: { enabled: false },
    }),
  ],
  server: { proxy: { '/api': 'http://127.0.0.1:8080' } },
  preview: { proxy: { '/api': 'http://127.0.0.1:8080' } },
})
