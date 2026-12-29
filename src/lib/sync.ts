// Conexão com o repositório privado portal-concursos-dados pela API do GitHub (seção 10).
// O token fine-grained fica só neste aparelho (localStorage), nunca no código, em log ou em URL.
import { db, deviceId, gravarKV, lerKV } from './db'
import { TABELAS_HISTORICO, type TabelaHistorico } from './tipos'
import { agoraISO, diaRecife } from './tempo'

export const REPO_PADRAO = { dono: 'gorc-supply', nome: 'portal-concursos-dados', ramo: 'main' }
const API = 'https://api.github.com'
const CHAVE_TOKEN = 'portal.github.token'

export function lerToken(): string | null {
  try { return localStorage.getItem(CHAVE_TOKEN) } catch { return null }
}
export function salvarToken(t: string) { localStorage.setItem(CHAVE_TOKEN, t.trim()) }
export function desconectar() { localStorage.removeItem(CHAVE_TOKEN) }
export const conectado = () => !!lerToken()

export class ErroGitHub extends Error { constructor(public status: number, msg: string) { super(msg) } }

async function gh(caminho: string, init: RequestInit & { raw?: boolean } = {}): Promise<Response> {
  const token = lerToken()
  if (!token) throw new ErroGitHub(401, 'Aparelho não conectado.')
  const r = await fetch(API + caminho, {
    ...init,
    headers: {
      Accept: init.raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init.headers ?? {})
    },
    cache: 'no-store'
  })
  if (!r.ok && r.status !== 404) {
    let msg = `GitHub respondeu ${r.status}`
    if (r.status === 401) msg = 'Token inválido ou vencido. Crie um novo e conecte de novo.'
    if (r.status === 403) msg = 'Sem permissão: confira se o token tem acesso de leitura e escrita em Contents do repositório portal-concursos-dados.'
    throw new ErroGitHub(r.status, msg)
  }
  return r
}

async function repo() { return (await lerKV('repo', REPO_PADRAO)) as typeof REPO_PADRAO }
const caminhoRepo = async (s: string) => { const r = await repo(); return `/repos/${r.dono}/${r.nome}${s}` }

/** Testa o token: precisa enxergar o repositório privado. */
export async function testarConexao(): Promise<{ ok: boolean; mensagem: string }> {
  try {
    const r = await gh(await caminhoRepo(''))
    if (r.status === 404) return { ok: false, mensagem: 'Repositório portal-concursos-dados não encontrado com este token.' }
    const j = await r.json()
    if (!j.private) return { ok: false, mensagem: 'O repositório de dados precisa ser privado.' }
    return { ok: true, mensagem: 'Conectado ao repositório privado.' }
  } catch (e: any) { return { ok: false, mensagem: e.message } }
}

interface ItemArvore { path: string; sha: string; type: string; size?: number }
async function arvore(): Promise<ItemArvore[]> {
  const r0 = await repo()
  const r = await gh(await caminhoRepo(`/git/trees/${r0.ramo}?recursive=1`))
  if (r.status === 404) return []
  const j = await r.json()
  return (j.tree ?? []) as ItemArvore[]
}

async function lerBlob(sha: string): Promise<string> {
  const r = await gh(await caminhoRepo(`/git/blobs/${sha}`), { raw: true })
  return await r.text()
}

async function lerBlobBinario(sha: string): Promise<Blob> {
  const r = await gh(await caminhoRepo(`/git/blobs/${sha}`), { raw: true })
  const b = await r.blob()
  return new Blob([b], { type: 'image/png' })
}

async function lerArquivo(caminho: string): Promise<{ texto: string; sha: string } | null> {
  const r = await gh(await caminhoRepo(`/contents/${caminho}`))
  if (r.status === 404) return null
  const j = await r.json()
  const texto = j.content ? decodificarBase64(j.content) : await lerBlob(j.sha)
  return { texto, sha: j.sha }
}

function codificarBase64(s: string): string {
  const bytes = new TextEncoder().encode(s)
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin)
}
function decodificarBase64(b: string): string {
  const bin = atob(b.replace(/\n/g, ''))
  const bytes = Uint8Array.from(bin, c => c.charCodeAt(0))
  return new TextDecoder().decode(bytes)
}

async function gravarArquivo(caminho: string, texto: string, sha: string | null, mensagem: string) {
  const r0 = await repo()
  const r = await gh(await caminhoRepo(`/contents/${caminho}`), {
    method: 'PUT',
    body: JSON.stringify({ message: mensagem, content: codificarBase64(texto), branch: r0.ramo, ...(sha ? { sha } : {}) })
  })
  if (r.status === 404) throw new ErroGitHub(404, 'Repositório não encontrado ao gravar.')
  return (await r.json()).content?.sha as string
}

// ---------------- Base de questões (baixada em partes, por banca) ----------------
export interface Progresso { (msg: string): void }

export async function baixarBase(progresso: Progresso = () => {}): Promise<{ questoes: number; mudou: boolean }> {
  const itens = await arvore()
  const porCaminho = new Map(itens.map(i => [i.path, i]))
  const indice = porCaminho.get('base/indice.json')
  if (!indice) throw new ErroGitHub(404, 'base/indice.json não existe no repositório de dados.')
  const idx = JSON.parse(await lerBlob(indice.sha))
  let mudou = false
  const precisa = async (caminho: string) => {
    const it = porCaminho.get(caminho)
    if (!it) return null
    const cache = await db.arquivos_remotos.get(caminho)
    return cache?.sha === it.sha ? null : it
  }
  for (const [banca, info] of Object.entries<any>(idx.bancas)) {
    const it = await precisa('base/' + info.arquivo)
    if (it) {
      progresso(`Baixando questões ${banca}…`)
      const qs = JSON.parse(await lerBlob(it.sha))
      await db.transaction('rw', db.questoes, async () => {
        const antigas = await db.questoes.where('banca').equals(banca).primaryKeys()
        const novas = new Set(qs.map((q: any) => q.id))
        await db.questoes.bulkDelete(antigas.filter(id => !novas.has(id)))
        await db.questoes.bulkPut(qs)
      })
      await db.arquivos_remotos.put({ caminho: 'base/' + info.arquivo, sha: it.sha, lido_em: agoraISO() })
      mudou = true
    }
    const t = await precisa('base/' + info.textos)
    if (t) {
      await db.textos_apoio.bulkPut(JSON.parse(await lerBlob(t.sha)))
      await db.arquivos_remotos.put({ caminho: 'base/' + info.textos, sha: t.sha, lido_em: agoraISO() })
    }
  }
  // figuras das questões (base/imagens/*.png), só as que mudaram
  const caminhosImg = new Set<string>()
  await db.questoes.each((q: any) => { for (const c of q.imagens ?? []) caminhosImg.add('base/' + c) })
  const faltam: ItemArvore[] = []
  for (const c of caminhosImg) {
    const it = porCaminho.get(c)
    if (!it) continue
    const atual = await db.imagens.get(c)
    if (atual?.sha !== it.sha) faltam.push(it)
  }
  for (let i = 0; i < faltam.length; i++) {
    progresso(`Baixando figuras ${i + 1} de ${faltam.length}…`)
    await db.imagens.put({ caminho: faltam[i].path, sha: faltam[i].sha, blob: await lerBlobBinario(faltam[i].sha) })
    mudou = true
  }
  for (const [arq, tabela] of [['temas.json', 'temas_redacao'], ['repertorios.json', 'repertorios'], ['redacoes_modelo.json', 'redacoes_modelo'], ['provas_fonte.json', 'provas_fonte']] as const) {
    const it = await precisa('base/' + arq)
    if (it) {
      progresso(`Baixando ${arq}…`)
      const dados = JSON.parse(await lerBlob(it.sha))
      await db.table(tabela).clear()
      await db.table(tabela).bulkPut(Array.isArray(dados) ? dados : dados.itens ?? [])
      await db.arquivos_remotos.put({ caminho: 'base/' + arq, sha: it.sha, lido_em: agoraISO() })
      mudou = true
    }
  }
  const fila = await precisa('base/fila_revisao.json')
  if (fila) { await gravarKV('fila_revisao', JSON.parse(await lerBlob(fila.sha))); await db.arquivos_remotos.put({ caminho: 'base/fila_revisao.json', sha: fila.sha, lido_em: agoraISO() }) }
  const cal = await precisa('base/calibracao.json')
  if (cal) { await gravarKV('calibracao', JSON.parse(await lerBlob(cal.sha))); await db.arquivos_remotos.put({ caminho: 'base/calibracao.json', sha: cal.sha, lido_em: agoraISO() }) }
  await gravarKV('indice', idx)
  await gravarKV('base_baixada_em', agoraISO())
  return { questoes: await db.questoes.count(), mudou }
}

// ---------------- Histórico: arquivos por aparelho e dia, só acrescentando ----------------
interface ArquivoHistorico { device: string; dia: string; registros: { tabela: TabelaHistorico; r: any }[] }

const carimbo = (r: any) => r.atualizado_em ?? r.em ?? r.criado_em ?? ''

/** Junta um registro vindo de outro aparelho: o mais recente vence; respostas nunca são sobrescritas. */
export async function aplicarRegistro(tabela: TabelaHistorico, r: any) {
  if (!TABELAS_HISTORICO.includes(tabela)) return
  const t = db.table(tabela)
  const atual = await t.get(r.id)
  if (!atual || carimbo(r) > carimbo(atual)) await t.put(r)
}

/** Lê os arquivos de histórico de todos os aparelhos e junta com o que está aqui. */
export async function puxarHistorico(): Promise<number> {
  const itens = (await arvore()).filter(i => i.type === 'blob' && i.path.startsWith('historico/') && i.path.endsWith('.json'))
  let n = 0
  for (const it of itens) {
    const cache = await db.arquivos_remotos.get(it.path)
    if (cache?.sha === it.sha) continue
    const arq: ArquivoHistorico = JSON.parse(await lerBlob(it.sha))
    for (const { tabela, r } of arq.registros) { await aplicarRegistro(tabela, r); n++ }
    await db.arquivos_remotos.put({ caminho: it.path, sha: it.sha, lido_em: agoraISO() })
  }
  return n
}

/** Envia, em lote, o que está na fila: um arquivo por aparelho e dia. */
export async function enviarPendentes(): Promise<number> {
  const pend = await db.pendentes.toArray()
  if (!pend.length) return 0
  const dev = await deviceId()
  const porDia = new Map<string, typeof pend>()
  for (const p of pend) {
    const dia = diaRecife(carimbo(p.registro) || p.em)
    const l = porDia.get(dia) ?? []; l.push(p); porDia.set(dia, l)
  }
  let enviados = 0
  for (const [dia, lista] of porDia) {
    const caminho = `historico/${dev}/${dia}.json`
    for (let tentativa = 0; tentativa < 3; tentativa++) {
      const atual = await lerArquivo(caminho)
      const arq: ArquivoHistorico = atual ? JSON.parse(atual.texto) : { device: dev, dia, registros: [] }
      const mapa = new Map(arq.registros.map(x => [x.tabela + ':' + x.r.id, x]))
      for (const p of lista) {
        const k = p.tabela + ':' + p.registro.id
        const ant = mapa.get(k)
        if (!ant || carimbo(p.registro) >= carimbo(ant.r)) mapa.set(k, { tabela: p.tabela, r: p.registro })
      }
      arq.registros = [...mapa.values()]
      try {
        const sha = await gravarArquivo(caminho, JSON.stringify(arq), atual?.sha ?? null, `historico ${dev} ${dia}`)
        await db.arquivos_remotos.put({ caminho, sha, lido_em: agoraISO() })
        await db.pendentes.bulkDelete(lista.map(p => p.id!))
        enviados += lista.length
        break
      } catch (e: any) {
        if (e.status === 409 || e.status === 422) continue // outra aba gravou: lê de novo e junta
        throw e
      }
    }
  }
  return enviados
}

export type EstadoSync = { ok: boolean; mensagem: string; em: string }

let sincronizando: Promise<EstadoSync> | null = null
/** Envia o que falta e lê o que os outros aparelhos gravaram. */
export function sincronizar(): Promise<EstadoSync> {
  if (sincronizando) return sincronizando
  sincronizando = (async () => {
    if (!conectado()) return { ok: false, mensagem: 'Aparelho não conectado ao repositório de dados.', em: agoraISO() }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return { ok: false, mensagem: 'Sem internet: os dados ficam salvos aqui e vão quando a conexão voltar.', em: agoraISO() }
    try {
      const env = await enviarPendentes()
      const rec = await puxarHistorico()
      const est = { ok: true, mensagem: `Sincronizado: ${env} enviados, ${rec} recebidos.`, em: agoraISO() }
      await gravarKV('ultimo_sync', est)
      return est
    } catch (e: any) {
      const est = { ok: false, mensagem: e.message ?? String(e), em: agoraISO() }
      await gravarKV('ultimo_sync', est)
      return est
    } finally { sincronizando = null }
  })()
  return sincronizando
}

// ---------------- Correção de redação pela API (GitHub Actions no repositório privado) ----------------
/** Grava a redação em redacoes/pendentes/, o que dispara o Action de correção (se a chave estiver configurada). */
export async function enviarParaCorrecaoAPI(pedido: { id: string; [k: string]: any }) {
  const caminho = `redacoes/pendentes/${pedido.id}.json`
  const atual = await lerArquivo(caminho)
  await gravarArquivo(caminho, JSON.stringify(pedido, null, 1), atual?.sha ?? null, `redacao para correcao ${pedido.id}`)
}

export interface RespostaAPI { redacao_id: string; pedido_id: string | null; modelo?: string; gerado_em: string; resposta: string | null; erro: string | null }

/** Lê a resposta do Action para uma redação (redacoes/corrigidas/<id>.json), ou null se ainda não chegou. */
export async function buscarCorrecaoAPI(redacaoId: string): Promise<RespostaAPI | null> {
  const a = await lerArquivo(`redacoes/corrigidas/${redacaoId}.json`)
  return a ? JSON.parse(a.texto) as RespostaAPI : null
}

/** Salva arquivo enviado pelo Gabriel (PDF de prova, foto) no repositório privado. */
export async function enviarArquivoBinario(caminho: string, base64: string, mensagem: string) {
  const r0 = await repo()
  const atual = await gh(await caminhoRepo(`/contents/${caminho}`))
  const sha = atual.status === 404 ? null : (await atual.json()).sha
  await gh(await caminhoRepo(`/contents/${caminho}`), { method: 'PUT', body: JSON.stringify({ message: mensagem, content: base64, branch: r0.ramo, ...(sha ? { sha } : {}) }) })
}
