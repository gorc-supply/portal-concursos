// Testes de aceite no navegador (seção 13), com o build de produção e a API do GitHub simulada.
import { expect, test, type Page } from '@playwright/test'
import { GitHubFalso } from './github-falso'

const TOKEN = 'token-de-teste-falso'

async function conectar(page: Page) {
  await page.goto('./#/conexao')
  await page.getByPlaceholder('github_pat_…').fill(TOKEN)
  await page.getByRole('button', { name: 'Conectar este aparelho' }).click()
  await expect(page.getByText(/Pronto: \d+ questões/)).toBeVisible({ timeout: 30_000 })
}

async function contarRespostas(page: Page): Promise<number> {
  return page.evaluate(() => new Promise<number>((ok, erro) => {
    const r = indexedDB.open('portal-concursos')
    r.onerror = () => erro(r.error)
    r.onsuccess = () => { const t = r.result.transaction('respostas').objectStore('respostas').count(); t.onsuccess = () => ok(t.result) }
  }))
}

async function responderUma(page: Page) {
  const alts = page.getByRole('list', { name: 'Alternativas' }).getByRole('button').filter({ hasNotText: /^[✂↺]$/ })
  await alts.first().click()
  await page.getByRole('button', { name: 'Responder' }).click()
  await page.getByRole('button', { name: /^(Próxima|Carregando)/ }).click()
}

async function semRolagemHorizontal(page: Page) {
  const larg = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth])
  expect(larg[0], 'conteúdo mais largo que a tela').toBeLessThanOrEqual(larg[1] + 1)
}

test('abre vazio, conecta, treina além de 20 e recarrega sem 404', async ({ page, context }) => {
  const gh = new GitHubFalso(); await gh.instalar(context)
  const erros: string[] = []
  page.on('pageerror', e => erros.push(e.message))
  await page.goto('./')
  await expect(page.getByRole('heading', { name: /^Hoje/ })).toBeVisible()
  await expect(page.getByText('não está conectado')).toBeVisible()
  await conectar(page)
  // o token não vai para a URL nem para o código
  expect(page.url()).not.toContain(TOKEN)

  await page.goto('./#/treino')
  for (let i = 0; i < 21; i++) {
    await responderUma(page)
    if (i === 19) await expect(page.getByText('Mínimo do dia feito').first()).toBeVisible()
  }
  expect(await contarRespostas(page)).toBe(21)
  // recarregar qualquer tela não dá erro
  for (const rota of ['#/treino', '#/concursos', '#/simulado', '#/base', '#/caderno', '#/conexao', '#/avaliacoes', '#/treinar']) {
    await page.goto('./' + rota)
    const r = await page.reload()
    expect(r?.status()).toBe(200)
    await expect(page.locator('main')).toBeVisible()
  }
  // rota fora do hash (link antigo) também volta para o portal
  const r404 = await page.goto('/portal-concursos/concursos')
  expect([200, 404]).toContain(r404?.status())
  expect(erros).toEqual([])
})

test('telas legíveis em claro e escuro, sem rolagem horizontal', async ({ page, context }) => {
  const gh = new GitHubFalso(); await gh.instalar(context)
  await conectar(page)
  for (const tema of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: tema })
    for (const rota of ['', '#/concursos', '#/treinar', '#/treino', '#/simulado', '#/avaliacoes', '#/caderno', '#/base', '#/conexao']) {
      await page.goto('./' + rota)
      await page.reload()
      await expect(page.locator('main')).toBeVisible()
      expect(await page.evaluate(() => document.documentElement.classList.contains('dark'))).toBe(tema === 'dark')
      await semRolagemHorizontal(page)
    }
  }
})

test('simulado: fechar e reabrir mantém respostas e tempo, sem gabarito antes do fim', async ({ page, context, browser }) => {
  const gh = new GitHubFalso(); await gh.instalar(context)
  await conectar(page)
  await page.goto('./#/simulado')
  page.on('dialog', d => d.accept())
  await page.getByRole('button', { name: 'Começar', exact: true }).click()
  await expect(page.getByText('Questão 1')).toBeVisible()
  const url = page.url()
  await page.getByRole('button', { name: /^A opção A/ }).click()
  await page.getByRole('button', { name: 'Próxima →' }).click()
  await page.getByRole('button', { name: /^C opção C/ }).click()
  await expect(page.getByText(/✓ certa|✗ sua|Não era a/)).toHaveCount(0)
  await expect(page.getByText('2/40')).toBeVisible()
  const t1 = await page.getByText(/^⏱ /).first().textContent()
  await page.waitForTimeout(500) // tempo de a gravação no IndexedDB terminar, como numa pessoa real
  // fecha a aba e abre outra
  await page.close()
  await new Promise(r => setTimeout(r, 2500))
  const p2 = await context.newPage()
  await p2.goto(url)
  await expect(p2.getByText('2/40')).toBeVisible()
  const t2 = await p2.getByText(/^⏱ /).first().textContent()
  expect(t2).not.toBe(t1) // o tempo continuou correndo
  await p2.getByRole('tab', { name: 'Folha de respostas' }).click()
  await expect(p2.getByRole('button', { name: 'Questão 1, A' })).toHaveAttribute('aria-pressed', 'true')
  await expect(p2.getByRole('button', { name: 'Questão 2, C' })).toHaveAttribute('aria-pressed', 'true')
  p2.on('dialog', d => d.accept())
  await p2.getByRole('button', { name: 'Entregar' }).click()
  await expect(p2.getByRole('heading', { name: 'Nota' })).toBeVisible()
  await expect(p2.getByText('Treinar o que errei')).toBeVisible()
  void browser
})

test('celular e computador no mesmo dia: as duas sessões se juntam', async ({ browser }) => {
  const gh = new GitHubFalso()
  const a = await browser.newContext({ serviceWorkers: 'block', timezoneId: 'America/Recife' })
  const b = await browser.newContext({ serviceWorkers: 'block', timezoneId: 'America/Recife' })
  await gh.instalar(a); await gh.instalar(b)
  const pa = await a.newPage(), pb = await b.newPage()
  for (const p of [pa, pb]) await conectar(p)
  await pa.goto('./#/treino'); for (let i = 0; i < 3; i++) await responderUma(pa)
  await pa.getByRole('button', { name: 'Encerrar por hoje' }).click()
  await pb.goto('./#/treino'); for (let i = 0; i < 2; i++) await responderUma(pb)
  await pb.getByRole('button', { name: 'Encerrar por hoje' }).click()
  await expect.poll(async () => [...gh.arquivos.keys()].filter(k => k.startsWith('historico/')).length, { timeout: 20_000 }).toBe(2)
  for (const p of [pa, pb]) {
    await p.goto('./#/conexao')
    await p.getByRole('button', { name: 'Sincronizar agora' }).click()
    await expect(p.getByText(/Sincronizado:/).first()).toBeVisible({ timeout: 20_000 })
  }
  expect(await contarRespostas(pa)).toBe(5)
  expect(await contarRespostas(pb)).toBe(5)
  await a.close(); await b.close()
})

test('participação: só CRC-PE e Banco Central presenciais somam R$ 145', async ({ page, context }) => {
  const gh = new GitHubFalso(); await gh.instalar(context)
  await page.goto('./#/concursos')
  const cartoes = page.locator('section.cartao')
  for (const sigla of ['CRC-PE', 'Banco Central']) {
    const c = cartoes.filter({ has: page.getByRole('heading', { name: new RegExp('^' + sigla) }) })
    await c.getByRole('button', { name: /Vou presencial/ }).click()
  }
  const dpe = cartoes.filter({ has: page.getByRole('heading', { name: /^DPE-PB/ }) })
  await dpe.getByRole('button', { name: /farei em casa/ }).click()
  await expect(page.getByText('R$ 145,00').first()).toBeVisible()
})
