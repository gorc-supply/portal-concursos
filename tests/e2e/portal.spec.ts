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
  const alts = page.getByRole('list', { name: 'Alternativas' }).getByRole('button').and(page.locator(':not([aria-label^="Riscar"])'))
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
  // link com cara de botão primário: texto branco, não a cor de link (azul sobre azul)
  await page.goto('./')
  const comecar = page.getByRole('link', { name: /questões de hoje$/ }).first()
  await expect(comecar).toBeVisible()
  expect(await comecar.evaluate(e => getComputedStyle(e).color)).toBe('rgb(255, 255, 255)')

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
    for (const rota of ['', '#/concursos', '#/treinar', '#/treino', '#/simulado', '#/avaliacoes', '#/caderno', '#/base', '#/conexao', '#/redacao', '#/redacao?aba=temas', '#/redacao?aba=minhas', '#/redacao?aba=evolucao', '#/redacao/repertorio', '#/desempenho', '#/resultados', '#/resultados?concurso=crc-pe', '#/certo-errado']) {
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
  const t1 = await page.getByTestId('cronometro').textContent()
  await page.waitForTimeout(500) // tempo de a gravação no IndexedDB terminar, como numa pessoa real
  // fecha a aba e abre outra
  await page.close()
  await new Promise(r => setTimeout(r, 2500))
  const p2 = await context.newPage()
  await p2.goto(url)
  await expect(p2.getByText('2/40')).toBeVisible()
  const t2 = await p2.getByTestId('cronometro').textContent()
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
  await expect.poll(() => contarRespostas(pa), { timeout: 15_000 }).toBe(5)
  await expect.poll(() => contarRespostas(pb), { timeout: 15_000 }).toBe(5)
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

test('redação: abre pelo menu, escreve, copia o pedido, lê a correção e mostra margem e fonte', async ({ page, context }) => {
  const gh = new GitHubFalso(); await gh.instalar(context)
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await conectar(page)
  await page.goto('./')
  await page.getByRole('link', { name: /Redação/ }).first().click()
  await expect(page.getByRole('heading', { name: 'Redação' })).toBeVisible()
  await page.getByRole('combobox', { name: 'Tema' }).selectOption('tema-teste')
  await page.getByRole('button', { name: /Começar/ }).click()
  const texto = ['[TESTE] Primeiro parágrafo sintético sobre o tema.', '[TESTE] A lei existe, mas não é cumprida.', '[TESTE] Terceiro parágrafo sintético.', '[TESTE] Conclusão sintética.'].join('\n')
  await page.getByPlaceholder(/Escreva aqui/).fill(texto)
  await page.getByRole('button', { name: 'Terminei: corrigir' }).click()
  await expect(page).toHaveURL(/#\/redacao\/r\//)
  await page.getByRole('button', { name: 'Copiar para o Claude' }).click()
  const pedido = await page.evaluate(() => navigator.clipboard.readText())
  expect(pedido).toContain('FCC — DPE-PB')
  expect(pedido).toContain('[rep-teste-a]')
  const resposta = {
    criterios: [{ id: 'recorte', nota: 1.5, descontos: [{ motivo: 'recorte amplo', trecho: 'Primeiro parágrafo' }] }, { id: 'interpretacao', nota: 1 }, { id: 'progressao', nota: 2 }, { id: 'vocabulario', nota: 0.8 }, { id: 'coesao', nota: 1.2 }, { id: 'morfossintaxe', nota: 0.5 }],
    paragrafos: [{ n: 1, funcionou: 'f', enfraqueceu: 'e', versao_melhorada: 'v' }],
    aqui_cabia: [
      { paragrafo: 2, depois_de: 'A lei existe, mas não é cumprida', repertorio_id: 'rep-teste-a', por_que_agrega: 'agrega', como_encaixar: 'encaixe', tipo: 'parafrase' },
      { paragrafo: 1, depois_de: 'Primeiro parágrafo sintético', repertorio_id: 'rep-teste-b', por_que_agrega: 'agrega', como_encaixar: 'encaixe', tipo: 'parafrase' },
      { paragrafo: 3, depois_de: 'Terceiro parágrafo sintético', repertorio_id: 'Autor Inventado', por_que_agrega: 'x', como_encaixar: 'y' },
      { paragrafo: 4, depois_de: 'Conclusão sintética', repertorio_id: 'rep-teste-c', por_que_agrega: 'agrega', como_encaixar: 'encaixe', tipo: 'parafrase' }
    ],
    argumentos_faltantes: [{ angulo: 'jurídico', como_entraria: 'c' }], erros_lingua: [], prioridades: ['p1', 'p2', 'p3'], exercicio: { paragrafo: 3, instrucao: 'reescreva' }
  }
  await page.getByPlaceholder('{ "criterios": [ … ] }').fill('```json\n' + JSON.stringify(resposta) + '\n```')
  await page.getByRole('button', { name: 'Ler a correção' }).click()
  await expect(page.getByText('nota estimada por IA')).toBeVisible()
  await expect(page.getByText(/margem estimada ±0,5/)).toBeVisible()
  await expect(page.getByText('7', { exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: '[TESTE] Fonte a' })).toBeVisible()
  await expect(page.locator('blockquote')).toHaveCount(3) // a referência fora do banco conferido não aparece como sugestão…
  await expect(page.locator('blockquote', { hasText: 'Autor Inventado' })).toHaveCount(0)
  await expect(page.locator('details', { hasText: 'Autor Inventado' })).toHaveCount(1) // …só na lista de descartadas
  await page.reload()
  await expect(page.getByText('nota estimada por IA')).toBeVisible()
  await semRolagemHorizontal(page)
  // Meu repertório recebe as 3 referências e a evolução aparece
  await page.goto('./#/redacao/repertorio')
  await expect(page.getByText('[TESTE] Ideia sintética a')).toBeVisible()
  await page.goto('./#/redacao?aba=minhas')
  await expect(page.getByText('7/10')).toBeVisible()
})

test('lançar resultado: sequência, preliminar e definitivo guardados, recarrega igual', async ({ page, context }) => {
  const gh = new GitHubFalso(); await gh.instalar(context)
  await page.clock.setFixedTime(new Date('2027-04-10T12:00:00-03:00')) // depois da prova do CRC-PE
  await conectar(page)
  await page.goto('./#/resultados?concurso=crc-pe')
  await page.getByPlaceholder(/respostas já lançadas|^$/).first().fill('A'.repeat(60))
  await page.getByRole('button', { name: 'Usar esta sequência' }).click()
  await page.getByLabel('Gabarito preliminar').fill('A'.repeat(60))
  await page.getByRole('button', { name: 'Usar o preliminar' }).click()
  await page.getByLabel('Gabarito definitivo').fill('X' + 'B'.repeat(59))
  await page.getByRole('button', { name: 'Usar o definitivo' }).click()
  await expect(page.getByText('As duas notas ficam guardadas')).toBeVisible()
  await page.getByRole('button', { name: 'Salvar' }).click()
  await expect(page.getByRole('button', { name: '✓ Salvo' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Cruzamento' })).toBeVisible()
  await expect(page.getByText('As duas notas ficam guardadas')).toBeVisible()
  await semRolagemHorizontal(page)
  await page.goto('./#/desempenho')
  await expect(page.getByText('1. Acerto por semana')).toBeVisible()
  await semRolagemHorizontal(page)
})

test('certo ou errado: treino extra com C e E, fora do mínimo do dia', async ({ page, context }) => {
  const gh = new GitHubFalso(); await gh.instalar(context)
  await conectar(page)
  await page.goto('./#/certo-errado')
  await expect(page.getByText(/5 itens validados/)).toBeVisible()
  await page.getByRole('button', { name: 'Começar 20 itens' }).click()
  const alts = page.getByRole('list', { name: 'Alternativas' })
  await expect(alts.getByText('Certo')).toBeVisible()
  await expect(alts.getByText('C', { exact: true })).toBeVisible()
  await alts.getByRole('button').filter({ hasText: 'Certo' }).click()
  await page.getByRole('button', { name: 'Responder' }).click()
  await expect(page.getByText(/Explicação sintética do item/)).toBeVisible()
  await page.goto('./')
  await expect(page.getByText('Questões hoje: 0')).toBeVisible()
})

test('redação pela API: liga em Conexão, envia o pedido ao repositório e lê a resposta do Action', async ({ page, context }) => {
  const gh = new GitHubFalso(); await gh.instalar(context)
  await conectar(page)
  await page.getByLabel(/Já guardei a chave/).click()
  await expect(page.getByLabel(/Já guardei a chave/)).toBeChecked()
  await page.goto('./#/redacao/escrever?tema=tema-teste')
  await page.getByPlaceholder(/Escreva aqui/).fill(['[TESTE] Primeiro parágrafo sintético.', '[TESTE] Segundo parágrafo sintético.', '[TESTE] Conclusão sintética.'].join('\n'))
  await page.getByRole('button', { name: 'Terminei: corrigir' }).click()
  await expect(page).toHaveURL(/#\/redacao\/r\//)
  const id = decodeURIComponent(page.url().split('/redacao/r/')[1])
  await expect(page.getByRole('button', { name: 'Buscar a correção' })).toBeDisabled()
  await page.getByRole('button', { name: 'Corrigir pela API' }).click()
  await expect(page.getByText(/^Enviado\./)).toBeVisible()
  const pendente = JSON.parse(gh.arquivos.get(`redacoes/pendentes/${id}.json`)!)
  expect(pendente.pedido).toContain('FCC — DPE-PB')
  expect(pendente.pedido).not.toMatch(/sk-ant|github_pat_|token-de-teste/)
  await page.getByRole('button', { name: 'Buscar a correção' }).click()
  await expect(page.getByText(/ainda não chegou/)).toBeVisible()
  // O Action grava a resposta (aqui simulada) em redacoes/corrigidas/
  const resposta = {
    criterios: [{ id: 'recorte', nota: 1.5 }, { id: 'interpretacao', nota: 1 }, { id: 'progressao', nota: 2 }, { id: 'vocabulario', nota: 0.8 }, { id: 'coesao', nota: 1.2 }, { id: 'morfossintaxe', nota: 0.5 }],
    paragrafos: [], aqui_cabia: [], aqui_cabia_menos_motivo: '[TESTE] texto curto', argumentos_faltantes: [], erros_lingua: [], prioridades: ['p1', 'p2', 'p3'], exercicio: { paragrafo: 1, instrucao: 'reescreva' }
  }
  gh.put(`redacoes/corrigidas/${id}.json`, JSON.stringify({ redacao_id: id, pedido_id: pendente.pedido_id, gerado_em: '2027-01-02T10:00:00-03:00', resposta: JSON.stringify(resposta), erro: null }))
  await page.getByRole('button', { name: 'Buscar a correção' }).click()
  await expect(page.getByText('nota estimada por IA')).toBeVisible()
  await expect(page.getByText('7', { exact: true })).toBeVisible()
})

async function todasRespostas(page: Page): Promise<any[]> {
  return page.evaluate(() => new Promise<any[]>((ok, erro) => {
    const r = indexedDB.open('portal-concursos')
    r.onerror = () => erro(r.error)
    r.onsuccess = () => { const t = r.result.transaction('respostas').objectStore('respostas').getAll(); t.onsuccess = () => ok(t.result) }
  }))
}

test('4.2 e atalhos: responda antes de ver, riscar, confiança, letra no teclado, Enter avança e motivo do erro', async ({ page, context }) => {
  const gh = new GitHubFalso(); await gh.instalar(context)
  await conectar(page)
  await page.goto('./#/treino')
  await page.getByText('Recursos de raciocínio').click()
  for (const nome of [/Responda antes de ver/, /Elimine/, /certeza, dúvida ou chute/]) {
    const cb = page.getByRole('checkbox', { name: nome })
    if (!(await cb.isChecked())) { await cb.click(); await expect(cb).toBeChecked() }
  }
  // as opções valem a partir da próxima questão aberta
  await page.reload()
  let errou = false
  for (let i = 0; i < 15 && !errou; i++) {
    const art = page.locator('article[aria-label^="Questão"]')
    const rotulo = await art.getAttribute('aria-label')
    // enunciado primeiro: alternativas escondidas até Enter
    await expect(page.getByRole('button', { name: 'Já pensei. Mostrar alternativas' })).toBeVisible()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('list', { name: 'Alternativas' })).toBeVisible()
    await page.getByRole('button', { name: 'Riscar A' }).click()
    await expect(page.getByRole('button', { name: 'Riscar A' })).toHaveAttribute('aria-pressed', 'true')
    await page.getByRole('group', { name: 'Confiança' }).getByRole('button', { name: 'Dúvida' }).click()
    const antes = new Set((await todasRespostas(page)).map(x => x.id))
    await page.keyboard.press('B')
    await expect(page.getByRole('button', { name: /^Próxima/ })).toBeVisible()
    await expect.poll(async () => (await todasRespostas(page)).length).toBe(antes.size + 1)
    const r = (await todasRespostas(page)).find(x => !antes.has(x.id))
    expect(r.confianca).toBe('duvida')
    expect(r.riscadas.length).toBe(1)
    await expect(page.getByText('Padrão da banca: literalidade da norma')).toBeVisible()
    // marcações recuperadas do PDF: tabela de verdade e sublinhado
    await expect(art.getByRole('table')).toBeVisible()
    await expect(art.locator('u', { hasText: 'trecho sublinhado' })).toBeVisible()
    await semRolagemHorizontal(page)
    if (await page.getByText('Por que errou? (um toque)').isVisible()) {
      errou = true
      await page.getByRole('button', { name: 'Li errado' }).click()
      await expect.poll(async () => (await todasRespostas(page)).find(x => x.id === r.id)?.motivo_erro).toBe('li_errado')
    } else {
      await page.keyboard.press('Enter')
      await expect(art).not.toHaveAttribute('aria-label', rotulo!)
    }
  }
  expect(errou, 'em 15 respostas "B" nenhuma errada').toBe(true)
})

test('filtro esgotado: avisa e oferece outro assunto ou as repetidas', async ({ page, context }) => {
  const gh = new GitHubFalso(); await gh.instalar(context)
  await conectar(page)
  await page.goto('./#/treinar')
  await page.getByRole('combobox', { name: 'Disciplina' }).selectOption('auditoria')
  await expect(page.getByText('8 questões, 8 inéditas.')).toBeVisible()
  await page.getByRole('button', { name: 'Começar' }).click()
  for (let i = 0; i < 8; i++) await responderUma(page)
  await page.reload()
  await page.getByRole('combobox', { name: 'Disciplina' }).selectOption('auditoria')
  await expect(page.getByText('8 questões, 0 inéditas.')).toBeVisible()
  await expect(page.getByText(/Acabaram as inéditas deste filtro/)).toBeVisible()
  await page.getByRole('button', { name: 'Começar' }).click()
  await expect(page.getByText(/repetida/i).first()).toBeVisible()
})

test('calendário de simulados: edita, tira, acrescenta e se refaz pela participação sem apagar nada', async ({ page, context }) => {
  const gh = new GitHubFalso(); await gh.instalar(context)
  await page.clock.setFixedTime(new Date('2026-12-30T12:00:00-03:00'))
  await page.goto('./#/simulado')
  const cal = page.getByRole('listitem').filter({ hasText: /^\d\d\/\d\d\/\d{4} e / })
  const item = (d: string) => page.getByRole('listitem').filter({ hasText: new RegExp('^' + d.replace(/\//g, '\\/') + ' e ') })
  await expect(item('02/01/2027')).toContainText('DPE-PB')
  const antes = await cal.count()
  // editar: troca o concurso do primeiro fim de semana
  await item('02/01/2027').getByRole('button', { name: 'Editar' }).click()
  await item('02/01/2027').getByRole('combobox').first().selectOption('crc-pe')
  await expect(item('02/01/2027')).toContainText('CRC-PE')
  // tirar do calendário
  await item('09/01/2027').getByRole('button', { name: 'Editar' }).click()
  await item('09/01/2027').getByRole('button', { name: 'Tirar do calendário' }).click()
  await expect(item('09/01/2027')).toHaveCount(0)
  // acrescentar um sábado livre
  await page.getByLabel('Acrescentar fim de semana (sábado)').fill('2027-02-27')
  await page.getByRole('button', { name: 'Acrescentar' }).click()
  await expect(item('27/02/2027')).toBeVisible()
  await expect(cal).toHaveCount(antes)
  // a participação refaz o calendário, e as edições continuam depois de recarregar
  await page.goto('./#/concursos')
  const dpe = page.locator('section.cartao').filter({ has: page.getByRole('heading', { name: /^DPE-PB/ }) })
  await dpe.getByRole('button', { name: /farei em casa/ }).click()
  await expect(dpe.getByRole('button', { name: /farei em casa/ })).toHaveAttribute('aria-pressed', 'true')
  await page.goto('./#/simulado')
  await page.reload()
  await expect(page.getByText('PROVA DPE-PB (em casa)')).toBeVisible()
  await expect(item('23/01/2027')).toContainText('em casa')
  await expect(item('02/01/2027')).toContainText('CRC-PE')
  await expect(item('09/01/2027')).toHaveCount(0)
  await expect(item('27/02/2027')).toBeVisible()
})

test('véspera de prova: sem simulado e treino de 15 leves, opcional', async ({ page, context }) => {
  const gh = new GitHubFalso(); await gh.instalar(context)
  await page.clock.setFixedTime(new Date('2027-02-27T09:00:00-03:00')) // véspera da DPE-PB
  await conectar(page)
  await page.goto('./#/simulado')
  await expect(page.getByText('Amanhã é a prova DPE-PB: hoje não tem simulado.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Começar' })).toBeDisabled()
  await page.goto('./#/treino')
  await expect(page.getByText('Véspera da prova DPE-PB: sem simulado hoje. Este bloco tem 15 questões leves, opcionais.')).toBeVisible()
  for (let i = 0; i < 15; i++) await responderUma(page)
  expect(await contarRespostas(page)).toBe(15)
})

test('texto de apoio com linhas numeradas da prova, recuo de parágrafo e sem rolagem lateral', async ({ page, context }) => {
  const gh = new GitHubFalso(); await gh.instalar(context)
  await conectar(page)
  await page.goto('./#/treinar')
  await page.getByRole('combobox', { name: 'Disciplina' }).selectOption('raciocinio_logico')
  await page.getByRole('button', { name: 'Começar' }).click()
  const lista = page.getByRole('list', { name: 'Texto com linhas numeradas' })
  for (let i = 0; i < 8; i++) {
    await expect(page.getByRole('list', { name: 'Alternativas' })).toBeVisible()
    if (await lista.waitFor({ timeout: 1500 }).then(() => true, () => false)) break
    await responderUma(page)
  }
  await expect(lista).toBeVisible()
  await expect(lista.getByRole('listitem')).toHaveCount(4)
  await expect(lista.getByRole('listitem').nth(3)).toContainText('Segundo parágrafo sintético.')
  await expect(lista.getByText('Linha 4:')).toHaveCount(1)
  await semRolagemHorizontal(page)
})

test('inédita (IA): selo visível e estatística à parte, fora dos gráficos', async ({ page, context }) => {
  const gh = new GitHubFalso(); await gh.instalar(context)
  await conectar(page)
  await page.goto('./#/treinar')
  await page.getByRole('combobox', { name: 'Disciplina' }).selectOption('seguranca_institucional')
  await page.getByRole('button', { name: 'Começar' }).click()
  const selo = page.getByText('Inédita (IA)', { exact: true })
  let viu = false
  for (let i = 0; i < 11 && !viu; i++) {
    await expect(page.getByRole('list', { name: 'Alternativas' })).toBeVisible()
    viu = await selo.isVisible()
    await responderUma(page)
  }
  expect(viu).toBe(true)
  await page.goto('./#/desempenho')
  await expect(page.getByRole('heading', { name: 'Questões inéditas (IA), à parte' })).toBeVisible()
  await expect(page.getByText(/^\d+ de [1-3] certas na primeira tentativa, poucos dados\.$/)).toBeVisible()
})

test('qualquer banca: banca na questão, "só a banca da minha prova", figura, acerto por banca e aviso do caderno', async ({ page, context }) => {
  const gh = new GitHubFalso(); await gh.instalar(context)
  await conectar(page)
  // aviso nos cartões das provas cuja banca não publica o caderno
  await page.goto('./#/concursos')
  await expect(page.getByText(/A banca não publica o caderno de questões/)).toHaveCount(2)
  await expect(page.getByText(/"farei em casa" depende de conseguir uma cópia/).first()).toBeVisible()
  // filtro: Banco Central + só a banca da prova = as 5 FGV
  await page.goto('./#/treinar')
  await page.getByRole('combobox', { name: 'Concurso' }).selectOption('bacen')
  await page.getByRole('checkbox', { name: /Só a banca da minha prova \(FGV\)/ }).check()
  await expect(page.getByText('5 questões, 5 inéditas.')).toBeVisible()
  await page.getByRole('button', { name: 'Começar' }).click()
  let figura = false
  for (let i = 0; i < 5; i++) {
    await expect(page.getByRole('list', { name: 'Alternativas' })).toBeVisible()
    await expect(page.getByText(/^FGV · ÓRGÃO TESTE/)).toBeVisible()
    const img = page.getByRole('img', { name: /Figura da questão, recortada da prova original/ })
    if (await page.getByText('[TESTE] Questão sintética FGV 0.').isVisible()) {
      figura = true
      await expect(img).toBeVisible()
      await expect.poll(() => img.evaluate((e: HTMLImageElement) => e.complete)).toBe(true)
      expect(await img.evaluate((e: HTMLImageElement) => e.complete && e.naturalWidth)).toBe(8)
    }
    await responderUma(page)
  }
  expect(figura).toBe(true)
  // treino diário com o filtro ligado: só FGV
  await page.goto('./#/treino')
  const caixa = page.getByRole('checkbox', { name: /Só a banca da minha prova/ })
  await caixa.click()
  await expect(caixa).toBeChecked()
  // as 5 FGV já foram respondidas hoje: o bloco fica vazio e diz como sair
  await expect(page.getByText(/Não há questão disponível da banca da sua prova/)).toBeVisible()
  await page.reload()
  await expect(caixa).toBeChecked()
  await caixa.click()
  await expect(caixa).not.toBeChecked()
  await expect(page.getByRole('list', { name: 'Alternativas' })).toBeVisible()
  await responderUma(page)
  // desempenho por banca
  await page.goto('./#/desempenho')
  await expect(page.getByRole('heading', { name: 'Acerto por banca' })).toBeVisible()
  const tabela = page.getByRole('table', { name: 'Acerto por disciplina e banca' })
  await expect(tabela.getByRole('columnheader', { name: 'FGV' })).toBeVisible()
  await expect(tabela.getByRole('columnheader', { name: 'TESTE' })).toBeVisible()
})

test('botão de tema: troca claro e escuro, guarda a escolha e acompanha Preferências', async ({ page, context }) => {
  const gh = new GitHubFalso(); await gh.instalar(context)
  const escuro = () => page.evaluate(() => document.documentElement.classList.contains('dark'))
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('./#/conexao')
  expect(await escuro()).toBe(false)
  await page.getByRole('button', { name: 'Mudar para o tema escuro' }).click()
  expect(await escuro()).toBe(true)
  await expect(page.getByRole('combobox', { name: 'Tema' })).toHaveValue('escuro')
  await page.reload()
  expect(await escuro()).toBe(true)
  await page.getByRole('button', { name: 'Mudar para o tema claro' }).click()
  expect(await escuro()).toBe(false)
})
