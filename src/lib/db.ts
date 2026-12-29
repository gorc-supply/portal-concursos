// Banco local no aparelho (IndexedDB via Dexie).
// Tabelas de conteúdo vêm do repositório privado; tabelas de histórico são gravadas aqui
// e enviadas em lote para o repositório privado (ver sync.ts).
import Dexie, { type Table } from 'dexie'
import type { TabelaHistorico } from './tipos'
import { agoraISO, uuid } from './tempo'

export interface Pendente { id?: number; tabela: TabelaHistorico; registro: any; em: string }
export interface KV { chave: string; valor: any }
export interface ArquivoRemoto { caminho: string; sha: string; lido_em: string }
export interface ImagemQuestao { caminho: string; sha: string; blob: Blob }

export class BancoPortal extends Dexie {
  // conteúdo (somente leitura no aparelho)
  concursos!: Table<any, string>
  disciplinas!: Table<any, string>
  assuntos!: Table<any, string>
  edital_assunto!: Table<any, string>
  provas_fonte!: Table<any, string>
  textos_apoio!: Table<any, string>
  questoes!: Table<any, string>
  temas_redacao!: Table<any, string>
  redacoes_modelo!: Table<any, string>
  repertorios!: Table<any, string>
  // histórico (sincronizado)
  respostas!: Table<any, string>
  revisoes!: Table<any, string>
  simulados!: Table<any, string>
  simulado_questoes!: Table<any, string>
  avaliacoes!: Table<any, string>
  redacoes!: Table<any, string>
  correcoes!: Table<any, string>
  repertorio_uso!: Table<any, string>
  participacoes!: Table<any, string>
  resultados_reais!: Table<any, string>
  resultado_respostas!: Table<any, string>
  previsoes_congeladas!: Table<any, string>
  metas!: Table<any, string>
  provas_em_casa!: Table<any, string>
  reportes!: Table<any, string>
  calendario!: Table<any, string>
  questoes_usuario!: Table<any, string>
  // controle
  pendentes!: Table<Pendente, number>
  kv!: Table<KV, string>
  arquivos_remotos!: Table<ArquivoRemoto, string>
  imagens!: Table<ImagemQuestao, string>

  constructor(nome = 'portal-concursos') {
    super(nome)
    this.version(1).stores({
      concursos: 'id',
      disciplinas: 'id',
      assuntos: 'id, disciplina',
      edital_assunto: 'id, concurso, assunto',
      provas_fonte: 'id, banca',
      textos_apoio: 'id',
      questoes: 'id, banca, disciplina, assunto, ano, status, formato',
      temas_redacao: 'id, banca',
      redacoes_modelo: 'id, banca',
      repertorios: 'id, area',
      respostas: 'id, questao_id, dia, contexto, disciplina',
      revisoes: 'questao_id, proxima',
      simulados: 'id, concurso',
      simulado_questoes: 'id, simulado_id',
      avaliacoes: 'id, indice',
      redacoes: 'id, tema_id',
      correcoes: 'id, redacao_id',
      repertorio_uso: 'id, repertorio_id, redacao_id',
      participacoes: 'id, concurso, em',
      resultados_reais: 'id, concurso',
      resultado_respostas: 'id, resultado_id',
      previsoes_congeladas: 'id, concurso',
      metas: 'id, chave',
      provas_em_casa: 'id, concurso',
      reportes: 'id, questao_id',
      calendario: 'id, inicio',
      questoes_usuario: 'id',
      pendentes: '++id, tabela',
      kv: 'chave',
      arquivos_remotos: 'caminho'
    })
    // versão 2: só acrescenta a tabela de figuras; nada do histórico muda
    this.version(2).stores({ imagens: 'caminho' })
  }
}

export let db = new BancoPortal()

/** Usado nos testes para trocar o banco. */
export function usarBanco(b: BancoPortal) { db = b }

export async function lerKV<T = any>(chave: string, padrao: T): Promise<T> {
  const r = await db.kv.get(chave)
  return r ? (r.valor as T) : padrao
}
export async function gravarKV(chave: string, valor: any) { await db.kv.put({ chave, valor }) }

let deviceCache: string | null = null
/** Identificador deste aparelho (gerado uma vez). */
export async function deviceId(): Promise<string> {
  if (deviceCache) return deviceCache
  let id = await lerKV<string | null>('device', null)
  if (!id) {
    id = 'ap-' + uuid().slice(0, 8)
    await gravarKV('device', id)
  }
  deviceCache = id
  return id
}
export function limparCacheDevice() { deviceCache = null }

/** Grava um registro de histórico e o coloca na fila de envio. */
export async function gravar<T extends { id: string }>(tabela: TabelaHistorico, registro: T): Promise<T> {
  const r: any = { ...registro }
  if (!r.device) r.device = await deviceId()
  if ('atualizado_em' in r || r.criado_em) r.atualizado_em = agoraISO()
  await db.transaction('rw', [db.table(tabela), db.pendentes], async () => {
    await db.table(tabela).put(r)
    await db.pendentes.add({ tabela, registro: r, em: agoraISO() })
  })
  return r
}
