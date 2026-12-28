import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

// O portal é publicado em https://gorc-supply.github.io/portal-concursos/
export default defineConfig({
  base: '/portal-concursos/',
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'script',
      includeAssets: ['icone.svg'],
      manifest: {
        name: 'Portal de Concursos 2027',
        short_name: 'Concursos',
        description: 'Treino de questões, simulados e redações',
        lang: 'pt-BR',
        start_url: '/portal-concursos/',
        scope: '/portal-concursos/',
        display: 'standalone',
        background_color: '#0f172a',
        theme_color: '#1d4ed8',
        icons: [
          { src: 'icone-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icone-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icone-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ]
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,json,mjs,woff2}'],
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
        navigateFallback: '/portal-concursos/index.html'
      }
    })
  ],
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts']
  }
})
