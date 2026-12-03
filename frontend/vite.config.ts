import react from '@vitejs/plugin-react'
import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vitest/config'
import { VitePWA, type VitePWAOptions } from 'vite-plugin-pwa'

// La API de Laravel y los audios que genera se piden al mismo origen que la web (sin CORS).
// Por defecto, el puerto publicado por Docker; docker-compose.yml fija VITE_API_PROXY=http://nginx para Vite dentro de la red.
const destinoApi = process.env.VITE_API_PROXY ?? 'http://localhost:8000'
const haciaLaApi = { target: destinoApi, changeOrigin: true }
const proxy = { '/api': haciaLaApi, '/audio-generado': haciaLaApi }

// PWA: el shell y los recursos locales se precachean para usar la app sin conexión desde la primera visita.
// Los datos de la app viven en IndexedDB. La API (/api/*) lleva sesión: NUNCA se cachea.
const pwa: Partial<VitePWAOptions> = {
  registerType: 'autoUpdate',
  injectRegister: 'auto',
  manifest: {
    name: 'Leer para Todos',
    short_name: 'Leer',
    description: 'Fomento lector con pictogramas SAAC para el Liceo Piedra Azul.',
    lang: 'es-CL',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#d6ebf5', // --bg-app de src/styles/theme.css
    theme_color: '#d6ebf5',
    icons: [
      { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
      { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
      { src: 'pwa-maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  },
  workbox: {
    globPatterns: [
      '**/*.{js,css,html,woff2}',
      'assets/personajes/**/*',
      'pictogramas/**/*',
      'audio/**/*.mp3',
      '*.{svg,png}',
    ],
    globIgnores: ['revision-audios.html'],
    maximumFileSizeToCacheInBytes: 3 * 1024 * 1024, // el archivo más grande es cabeza_base.png (~2,4 MB)
    navigateFallback: '/index.html',
    navigateFallbackDenylist: [/^\/api\//, /^\/audio-generado\//],
    runtimeCaching: [
      // La API de Laravel tiene datos con sesión: nunca se cachea.
      // Solo la del mismo origen: una URL externa con «/api/» no debe caer aquí.
      { urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith('/api/'), handler: 'NetworkOnly' },
      {
        urlPattern: /^https:\/\/(static|api)\.arasaac\.org\//,
        handler: 'CacheFirst',
        options: {
          cacheName: 'arasaac',
          expiration: { maxEntries: 3000, maxAgeSeconds: 60 * 60 * 24 * 30 },
          cacheableResponse: { statuses: [0, 200] },
        },
      },
      {
        urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith('/audio-generado/'),
        handler: 'CacheFirst',
        options: {
          cacheName: 'audio-generado',
          expiration: { maxEntries: 1000, maxAgeSeconds: 60 * 60 * 24 * 60 },
          rangeRequests: true,
          cacheableResponse: { statuses: [200] },
        },
      },
    ],
  },
  devOptions: { enabled: false },
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), VitePWA(pwa)],
  test: { environment: 'jsdom', setupFiles: ['./src/test/setup.ts'], include: ['src/**/*.test.{ts,tsx}'] },
  // En Docker sobre Windows los cambios de archivos no llegan al contenedor: se revisan por intervalos.
  server: {
    watch: { usePolling: process.env.VITE_USE_POLLING === 'true' },
    proxy,
    // Los nombres de la red local (leer.local, mi-mac.local) llegan al servidor de desarrollo, para las demos en tablet.
    allowedHosts: ['.local'],
  },
  // `npm run preview` (la PWA compilada) también necesita llegar a la API.
  preview: { proxy, allowedHosts: ['.local'] },
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
})
