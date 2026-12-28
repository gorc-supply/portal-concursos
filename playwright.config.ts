import { defineConfig, devices } from '@playwright/test'

// Testes de ponta a ponta contra o build de produção, com a API do GitHub simulada (dados sintéticos).
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 90_000,
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4173/portal-concursos/',
    serviceWorkers: 'block',
    timezoneId: 'America/Recife',
    locale: 'pt-BR'
  },
  projects: [
    { name: 'celular', use: { ...devices['Pixel 7'], viewport: { width: 380, height: 800 } } },
    { name: 'computador', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } }
  ],
  webServer: { command: 'npx vite preview --port 4173 --strictPort', url: 'http://localhost:4173/portal-concursos/', reuseExistingServer: true, timeout: 60_000 }
})
