import { defineConfig, devices } from '@playwright/test'

// Teste do site publicado (sem servidor local). Uso: npx playwright test -c playwright.publicado.config.ts
export default defineConfig({
  testDir: 'tests/publicado',
  timeout: 180_000,
  workers: 1,
  reporter: [['list']],
  use: { timezoneId: 'America/Recife', locale: 'pt-BR' },
  projects: [
    { name: 'celular', use: { ...devices['Pixel 7'], viewport: { width: 380, height: 800 } } },
    { name: 'computador', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } }
  ]
})
