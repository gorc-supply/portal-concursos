// Congela a previsão do portal na véspera de cada prova (seção 8.4). Uma vez gravada, nunca é recalculada.
import { db, deviceId, gravar } from './db'
import { CONFIG } from './config'
import { todasQuestoes } from './estado'
import { deveCongelar, montarPrevisao } from './resultado'
import { agoraISO, diaRecife, uuid } from './tempo'
import type { Correcao, PrevisaoCongelada, Questao, Redacao, Resposta, Simulado } from './tipos'

export async function congelarPrevisoes(hoje = diaRecife()): Promise<number> {
  const previsoes = (await db.previsoes_congeladas.toArray()) as PrevisaoCongelada[]
  const alvo = CONFIG.concursos.filter(c => deveCongelar(c, previsoes, hoje))
  if (!alvo.length) return 0
  const [rs, sims, qs, reds, cors] = await Promise.all([
    db.respostas.toArray() as Promise<Resposta[]>, db.simulados.toArray() as Promise<Simulado[]>, todasQuestoes(),
    db.redacoes.toArray() as Promise<Redacao[]>, db.correcoes.toArray() as Promise<Correcao[]>
  ])
  const mapa = new Map((qs as Questao[]).map(q => [q.id, q]))
  for (const c of alvo) {
    const p = montarPrevisao(c, rs, sims, mapa, reds, cors, hoje)
    await gravar('previsoes_congeladas', { ...p, id: uuid(), device: await deviceId(), em: agoraISO() })
  }
  return alvo.length
}
