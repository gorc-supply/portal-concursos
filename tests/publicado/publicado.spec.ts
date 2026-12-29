// Teste do portal PUBLICADO no GitHub Pages.
// O primeiro roda sem conexão. O segundo só roda se E2E_GITHUB_TOKEN estiver no ambiente (nunca em arquivo)
// e não responde questões, para não sujar o histórico.
import { expect, test } from '@playwright/test'

const URL_PORTAL = 'https://gorc-supply.github.io/portal-concursos/'
const TOKEN = process.env.E2E_GITHUB_TOKEN
const ROTAS = ['', '#/concursos', '#/treinar', '#/treino', '#/simulado', '#/avaliacoes', '#/caderno', '#/base', '#/conexao', '#/redacao', '#/redacao?aba=temas', '#/redacao?aba=minhas', '#/redacao?aba=evolucao', '#/redacao/repertorio', '#/desempenho', '#/resultados', '#/resultados?concurso=bacen', '#/certo-errado']

test('portal publicado abre e todas as telas recarregam sem erro, no claro e no escuro', async ({ page }) => {
  const erros: string[] = []
  page.on('pageerror', e => erros.push(e.message))
  page.on('console', m => { if (m.type() === 'error') erros.push(m.text()) })
  for (const rota of ROTAS) {
    for (const tema of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: tema })
      await page.goto(URL_PORTAL + rota)
      const r = await page.reload()
      expect(r?.status()).toBe(200)
      await expect(page.locator('main')).toBeVisible()
      const [w, iw] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth])
      expect(w, `rolagem horizontal em ${rota || 'Hoje'}`).toBeLessThanOrEqual(iw + 1)
    }
  }
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto(URL_PORTAL + '#/concursos')
  await page.reload()
  await page.screenshot({ path: `test-results/publicado-concursos-${test.info().project.name}.png`, fullPage: true })
  await page.goto(URL_PORTAL)
  await page.reload()
  await page.screenshot({ path: `test-results/publicado-hoje-${test.info().project.name}.png` })
  expect(erros).toEqual([])
})

test('portal publicado conecta ao repositório privado', async ({ page }) => {
  test.skip(!TOKEN, 'sem E2E_GITHUB_TOKEN')
  await page.goto(URL_PORTAL + '#/conexao')
  await page.getByPlaceholder('github_pat_…').fill(TOKEN!)
  await page.getByRole('button', { name: 'Conectar este aparelho' }).click()
  await expect(page.getByText(/Pronto: \d+ questões/)).toBeVisible({ timeout: 120_000 })
  expect(page.url()).not.toContain(TOKEN!)
  await page.goto(URL_PORTAL + '#/treino')
  await expect(page.getByRole('list', { name: 'Alternativas' })).toBeVisible({ timeout: 30_000 })
})

test('portal publicado abre sem internet depois da primeira visita (PWA)', async ({ page, context }) => {
  await page.goto(URL_PORTAL)
  await page.evaluate(async () => { await navigator.serviceWorker.ready })
  await page.reload() // a segunda carga já passa pelo service worker
  await context.setOffline(true)
  await page.reload()
  await expect(page.locator('main')).toBeVisible()
  await page.goto(URL_PORTAL + '#/simulado')
  await expect(page.getByRole('heading', { name: /Simulado/ }).first()).toBeVisible()
  await context.setOffline(false)
})
