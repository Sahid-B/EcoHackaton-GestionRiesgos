import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import { viteStaticCopy } from 'vite-plugin-static-copy'

// Cesium carga workers, estilos y recursos en tiempo de ejecución desde /cesium/.
const cesium = 'node_modules/cesium/Build/Cesium'

export default defineConfig(({ mode }) => ({
  define: { CESIUM_BASE_URL: JSON.stringify('/cesium/'), ...(mode === 'test' ? { 'import.meta.env.VITE_CESIUM_ION_TOKEN': JSON.stringify('') } : {}) },
  plugins: [
    react(),
    tailwindcss(),
    viteStaticCopy({
      targets: ['Workers', 'ThirdParty', 'Assets', 'Widgets'].map((carpeta) => ({
        src: `${cesium}/${carpeta}`,
        dest: 'cesium',
        rename: { stripBase: 4 }, // node_modules/cesium/Build/Cesium
      })),
    }),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['logo-alertabarrio.webp', 'ilustracion-barrio.webp', 'icon.svg', 'icons/*.png', 'font-license.txt'],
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
        // El mapa 3D solo funciona con conexión: Cesium no entra en el precache offline.
        globIgnores: ['cesium/**', 'assets/Mapa3D-*', 'assets/MapaCuanticoReal-*', 'assets/mapa-motor-*'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api(?:\/|$)/, /^\/laboratorio-api(?:\/|$)/, /^\/salud(?:\/|$)/],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        // Solo se precachea la aplicación. Los datos públicos validados van a IndexedDB.
        runtimeCaching: [],
      },
      devOptions: { enabled: false },
    }),
  ],
  build: {
    // Cesium (~4,6 MB) va dentro del chunk diferido de Mapa3D: solo se descarga al abrir el mapa.
    chunkSizeWarningLimit: 5000,
    rollupOptions: { output: { manualChunks(id) {
      // React y el motor comparten el adaptador CommonJS. Mantenerlo pequeño y
      // precacheable evita que el arranque offline dependa del motor cartográfico.
      if (id.includes('commonjsHelpers') || id.includes('vite/preload-helper')) return 'runtime-comun'
      if (id.includes('/node_modules/cesium/') || id.includes('/node_modules/@cesium/')) return 'mapa-motor'
    } } },
  },
  server: { proxy: { '/api': 'http://127.0.0.1:8080', '/laboratorio-api': 'http://127.0.0.1:8080' } },
  preview: { proxy: { '/api': 'http://127.0.0.1:8080', '/laboratorio-api': 'http://127.0.0.1:8080' } },
}))
