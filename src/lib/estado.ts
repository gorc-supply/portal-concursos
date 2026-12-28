// Hooks que leem o banco local e montam o estado derivado.
import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo } from 'react'
import { db } from './db'
import { CONFIG } from './config'
import { estadoParticipacao, type EstadoParticipacao } from './participacao'
import type { Avaliacao, ParticipacaoRegistro, ProvaEmCasa, Questao, Resposta, Simulado, Redacao, Correcao } from './tipos'
import type { Exclusoes } from './selecao'

export function useRespostas(): Resposta[] {
  return useLiveQuery(() => db.respostas.toArray(), [], []) as Resposta[]
}
export function useQuestoes(): Questao[] | undefined {
  return useLiveQuery(() => db.questoes.toArray(), []) as Questao[] | undefined
}
export function useParticipacoes(): Record<string, EstadoParticipacao> {
  const regs = useLiveQuery(() => db.participacoes.toArray(), [], []) as ParticipacaoRegistro[]
  return useMemo(() => Object.fromEntries(CONFIG.concursos.map(c => [c.id, estadoParticipacao(regs, c.id)])), [regs])
}
export function useSimulados(): Simulado[] {
  return useLiveQuery(() => db.simulados.toArray(), [], []) as Simulado[]
}
export function useAvaliacoes(): Avaliacao[] {
  return useLiveQuery(() => db.avaliacoes.toArray(), [], []) as Avaliacao[]
}
export function useRedacoes(): Redacao[] {
  return useLiveQuery(() => db.redacoes.toArray(), [], []) as Redacao[]
}
export function useCorrecoes(): Correcao[] {
  return useLiveQuery(() => db.correcoes.toArray(), [], []) as Correcao[]
}
export function useKV<T>(chave: string, padrao: T): T {
  const v = useLiveQuery(() => db.kv.get(chave), [chave])
  return (v?.valor as T) ?? padrao
}

/** Reservadas para avaliação ainda não feita; bloqueadas por prova em casa em andamento; reportadas. */
export async function exclusoesAtuais(): Promise<Exclusoes> {
  const avs = (await db.avaliacoes.toArray()) as Avaliacao[]
  const reservadas = new Set<string>()
  for (const a of avs) if (!a.concluida_em) a.questoes.forEach(id => reservadas.add(id))
  const pcs = (await db.provas_em_casa.toArray()) as ProvaEmCasa[]
  const bloqueadas = new Set<string>()
  for (const p of pcs) if (!p.concluida_em) p.questoes.forEach(id => bloqueadas.add(id))
  const reps = await db.reportes.toArray()
  const reportadas = new Set<string>(reps.map((r: any) => r.questao_id))
  return { reservadas, bloqueadas, reportadas }
}

export function useExclusoes(): Exclusoes | undefined {
  return useLiveQuery(() => exclusoesAtuais(), [])
}

/** Questões oficiais + as importadas pelo Gabriel (provas em casa, importador de PDF). */
export async function todasQuestoes(): Promise<Questao[]> {
  const [a, b] = await Promise.all([db.questoes.toArray(), db.questoes_usuario.toArray()])
  return [...a, ...b] as Questao[]
}
export function useTodasQuestoes(): Questao[] | undefined {
  return useLiveQuery(() => todasQuestoes(), [])
}
