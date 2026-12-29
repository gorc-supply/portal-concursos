// Simulados (seção 6) e avaliações de evolução (seção 8.1): criar, entregar e calcular o resultado.
import { db, deviceId, gravar } from './db'
import { CONFIG, concurso, type Concurso } from './config'
import { exclusoesAtuais, todasQuestoes } from './estado'
import { montarAvaliacao, montarSimulado } from './selecao'
import { formato, type FormatoSim } from './calendario'
import { notaObjetiva, type AcertoBloco, type ResultadoObjetiva } from './nota'
import { tempoProvaPorQuestao, taxa, type Taxa } from './estatistica'
import { agoraISO, diaRecife, somarDias, uuid } from './tempo'
import type { Avaliacao, ProvaEmCasa, Questao, Resposta, Simulado, SimuladoQuestao } from './tipos'
import { mapaPadrao } from './resultado'

export const MIN_AVALIACAO = 150 // dia 0: 60 questões em 2h30

export function fimDoSimulado(s: Simulado): number { return new Date(s.inicio).getTime() + s.duracao_min * 60_000 }
export function restanteMs(s: Simulado, agora = Date.now()): number { return fimDoSimulado(s) - agora }

/** Monta e grava um simulado de 2h, 3h ou completo. O tempo começa a correr na criação. */
export async function criarSimulado(concursoId: string, f: FormatoSim, apenas?: Set<string>): Promise<{ sim: Simulado; faltaram: number }> {
  const c = concurso(concursoId)
  const fm = formato(concursoId, f)
  const [questoes, respostas, ex, anteriores] = await Promise.all([todasQuestoes(), db.respostas.toArray() as Promise<Resposta[]>, exclusoesAtuais(), db.simulados.where('concurso').equals(concursoId).count()])
  // empates do maior resto alternam entre simulados
  const plano = montarSimulado(c, fm.questoes, questoes, respostas, ex, anteriores, apenas)
  const agora = agoraISO()
  const sim: Simulado = {
    id: uuid(), device: await deviceId(), criado_em: agora, atualizado_em: agora, concurso: concursoId, formato: f, inicio: agora,
    duracao_min: fm.minutos, com_texto: fm.texto, repetidas: plano.repetidas, outra_banca: plano.outraBanca, desempate: anteriores,
    questoes: plano.questoes.map((x, i) => ({ questao_id: x.questao.id, ordem: i + 1, resposta: null, marcada: false, tempo_s: 0, trocas: [], repetida: x.repetida, bloco: x.bloco, disciplina: x.disciplina }))
  }
  // ordem da prova real: bloco a bloco
  const ordemBloco = new Map(c.objetiva.blocos.map((b, i) => [b.id, i]))
  sim.questoes.sort((a, b) => (ordemBloco.get(a.bloco!) ?? 0) - (ordemBloco.get(b.bloco!) ?? 0)).forEach((q, i) => (q.ordem = i + 1))
  await gravar('simulados', sim)
  return { sim, faltaram: plano.faltaram }
}

/** Prova em casa (seção 2.3): a prova real, na ordem do caderno, com a mesma duração e a redação junto. */
export async function criarProvaEmCasa(pec: ProvaEmCasa, questoes: Questao[]): Promise<Simulado> {
  const c = concurso(pec.concurso)
  const mapa = mapaPadrao(c)
  const agora = agoraISO()
  const ordem = [...questoes].sort((a, b) => a.numero - b.numero)
  const sim: Simulado = {
    id: uuid(), device: await deviceId(), criado_em: agora, atualizado_em: agora, concurso: c.id, formato: 'prova_em_casa', inicio: agora,
    duracao_min: c.duracao_min.valor, com_texto: true, repetidas: 0, desempate: 0, prova_casa_id: pec.id,
    questoes: ordem.map((q, i) => ({ questao_id: q.id, ordem: i + 1, resposta: null, marcada: false, tempo_s: 0, trocas: [], repetida: false, bloco: mapa[q.numero]?.bloco, disciplina: mapa[q.numero]?.disciplina }))
  }
  await gravar('simulados', sim)
  await gravar('provas_em_casa', { ...pec, simulado_id: sim.id, atualizado_em: agora })
  return sim
}

/** Reserva as questões de uma avaliação (não aparecem no treino antes do uso). */
export async function reservarAvaliacao(indice: number, previsto: string): Promise<Avaliacao> {
  const [questoes, respostas, ex] = await Promise.all([todasQuestoes(), db.respostas.toArray() as Promise<Resposta[]>, exclusoesAtuais()])
  const m = montarAvaliacao(questoes, respostas, ex)
  const agora = agoraISO()
  const a: Avaliacao = { id: uuid(), device: await deviceId(), criado_em: agora, atualizado_em: agora, indice, previsto_para: previsto, questoes: m.ids, outra_banca: m.outraBanca, simulado_id: null, concluida_em: null }
  await gravar('avaliacoes', a)
  return a
}

export async function iniciarAvaliacao(a: Avaliacao): Promise<Simulado> {
  if (a.simulado_id) { const s = await db.simulados.get(a.simulado_id); if (s) return s }
  const qs = new Map(((await todasQuestoes()) as Questao[]).map(q => [q.id, q]))
  const agora = agoraISO()
  const sim: Simulado = {
    id: uuid(), device: await deviceId(), criado_em: agora, atualizado_em: agora, concurso: 'avaliacao', formato: 'avaliacao', inicio: agora,
    duracao_min: MIN_AVALIACAO, com_texto: false, avaliacao_id: a.id,
    questoes: a.questoes.filter(id => qs.has(id)).map((id, i) => ({ questao_id: id, ordem: i + 1, resposta: null, marcada: false, tempo_s: 0, trocas: [], repetida: false, bloco: null, disciplina: qs.get(id)!.disciplina }))
  }
  await gravar('simulados', sim)
  await gravar('avaliacoes', { ...a, simulado_id: sim.id, atualizado_em: agoraISO() })
  return sim
}

/** Entrega: grava as respostas (contam para o dia e a sequência) e libera o resultado. */
export async function entregar(s: Simulado, automatica = false): Promise<Simulado> {
  if (s.entregue_em) return s
  const qs = new Map(((await todasQuestoes()) as Questao[]).map(q => [q.id, q]))
  const dev = await deviceId()
  const em = agoraISO()
  const dia = diaRecife()
  const contexto = s.formato === 'avaliacao' ? 'avaliacao' : 'simulado'
  // prova em casa: o resultado vai para "Meus resultados" (ResultadoReal), não para as estatísticas do treino
  for (const sq of s.formato === 'prova_em_casa' ? [] : s.questoes) {
    const q = qs.get(sq.questao_id)
    if (!q || !sq.resposta) continue
    const anteriores = await db.respostas.where('questao_id').equals(q.id).count()
    const r: Resposta = {
      id: `${s.id}:${sq.questao_id}`, device: dev, questao_id: q.id, em, dia, alternativa: sq.resposta, acerto: sq.resposta === q.gabarito,
      tempo_s: Math.round(sq.tempo_s), confianca: null, contexto, contexto_id: s.id, primeira: anteriores === 0, motivo_erro: null,
      disciplina: q.disciplina, assunto: q.assunto, pegadinha: q.pegadinha ?? null, ia: q.origem === 'ia', banca: q.banca, formato: q.formato
    }
    await gravar('respostas', r)
  }
  const fim: Simulado = { ...s, entregue_em: em, entrega_automatica: automatica, atualizado_em: em }
  await gravar('simulados', fim)
  if (s.avaliacao_id) {
    const a = (await db.avaliacoes.get(s.avaliacao_id)) as Avaliacao | undefined
    if (a && !a.concluida_em) {
      await gravar('avaliacoes', { ...a, concluida_em: em, atualizado_em: em })
      // próxima: dia 7 depois do dia 0, depois a cada 28 dias
      const prox = a.indice === 0 ? somarDias(diaRecife(em), 7) : somarDias(a.previsto_para, 28)
      const ja = (await db.avaliacoes.toArray()) as Avaliacao[]
      if (!ja.some(x => x.indice === a.indice + 1)) await reservarAvaliacao(a.indice + 1, prox)
    }
  }
  return fim
}

export async function salvarProgresso(s: Simulado, mudanca: Partial<Simulado>) {
  const novo = { ...s, ...mudanca, atualizado_em: agoraISO() }
  await gravar('simulados', novo)
  return novo
}

export function responderQuestao(s: Simulado, idx: number, letra: string | null): SimuladoQuestao[] {
  return s.questoes.map((q, i) => (i === idx ? { ...q, resposta: letra, trocas: letra ? [...q.trocas, letra] : q.trocas } : q))
}

// ---------- resultado ----------
export interface ResultadoSimulado {
  objetiva: ResultadoObjetiva | null
  porDisciplina: { id: string; taxa: Taxa }[]
  acertos: number; total: number; emBranco: number
  tempoMedio: number; estouradas: string[]; tempoLimite: number | null
  certoParaErrado: string[]; erradoParaCerto: string[]
  erradas: string[]
}

export function resultado(s: Simulado, qs: Map<string, Questao>): ResultadoSimulado {
  const c: Concurso | null = CONFIG.concursos.find(x => x.id === s.concurso) ?? null
  const porBloco: Record<string, AcertoBloco> = {}
  const porD = new Map<string, { a: number; n: number }>()
  let acertos = 0, emBranco = 0, tempo = 0
  const estouradas: string[] = [], c2e: string[] = [], e2c: string[] = [], erradas: string[] = []
  const limite = c ? tempoProvaPorQuestao(c) : (MIN_AVALIACAO * 60) / Math.max(1, s.questoes.length)
  for (const sq of s.questoes) {
    const q = qs.get(sq.questao_id)
    if (!q) continue
    const ok = sq.resposta != null && sq.resposta === q.gabarito
    if (ok) acertos++
    else erradas.push(q.id)
    if (sq.resposta == null) emBranco++
    tempo += sq.tempo_s
    if (sq.tempo_s > limite) estouradas.push(q.id)
    if (sq.trocas.length > 1) {
      const primeira = sq.trocas[0] === q.gabarito
      if (primeira && !ok) c2e.push(q.id)
      if (!primeira && ok) e2c.push(q.id)
    }
    if (sq.bloco) { const b = porBloco[sq.bloco] ?? { acertos: 0, total: 0 }; b.total++; if (ok) b.acertos++; porBloco[sq.bloco] = b }
    const d = sq.disciplina ?? q.disciplina
    const x = porD.get(d) ?? { a: 0, n: 0 }; x.n++; if (ok) x.a++; porD.set(d, x)
  }
  const n = s.questoes.length
  return {
    objetiva: c ? notaObjetiva(c, porBloco) : null,
    porDisciplina: [...porD].map(([id, v]) => ({ id, taxa: taxa(v.a, v.n) })).sort((a, b) => (a.taxa.pct ?? 0) - (b.taxa.pct ?? 0)),
    acertos, total: n, emBranco, tempoMedio: n ? tempo / n : 0, estouradas, tempoLimite: Math.round(limite),
    certoParaErrado: c2e, erradoParaCerto: e2c, erradas
  }
}
