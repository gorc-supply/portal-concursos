// Participação em cada concurso (seção 2.3) e totais de taxa (seção 3).
import type { Concurso } from './config'
import type { Participacao, ParticipacaoRegistro } from './tipos'
import { diaRecife, diffDias } from './tempo'

export interface EstadoParticipacao { opcao: Participacao; inscrito: boolean; pago: boolean; nao_compareceu: boolean; historico: ParticipacaoRegistro[] }

export function estadoParticipacao(registros: ParticipacaoRegistro[], concursoId: string): EstadoParticipacao {
  const hist = registros.filter(r => r.concurso === concursoId).sort((a, b) => a.em.localeCompare(b.em))
  const ult = hist[hist.length - 1]
  return {
    opcao: ult?.opcao ?? 'a_decidir',
    inscrito: ult?.inscrito ?? false,
    pago: ult?.pago ?? false,
    nao_compareceu: ult?.nao_compareceu ?? false,
    historico: hist
  }
}

export const ROTULO_PARTICIPACAO: Record<Participacao, string> = {
  a_decidir: 'A decidir',
  presencial: 'Vou presencial',
  em_casa: 'Recusado presencialmente: farei em casa',
  nao_vou: 'Não vou fazer'
}

export function inscricaoEncerrada(c: Concurso, agora = new Date()): boolean {
  return agora.getTime() > new Date(c.inscricao_fim.valor).getTime()
}

/** Opções que podem ser escolhidas agora. "Vou presencial" depois do prazo só se "me inscrevi" estiver marcado. */
export function opcoesDisponiveis(c: Concurso, e: EstadoParticipacao, agora = new Date()): Participacao[] {
  const ops: Participacao[] = ['a_decidir', 'presencial', 'em_casa', 'nao_vou']
  if (inscricaoEncerrada(c, agora) && !e.inscrito) return ops.filter(o => o !== 'presencial')
  return ops
}

export interface TotalTaxas { total: number; pago: number; falta: number; presenciais: string[] }

/** Soma só as presenciais. As três juntas dão R$ 268. */
export function totalTaxas(concursos: Concurso[], estados: Record<string, EstadoParticipacao>): TotalTaxas {
  let total = 0, pago = 0
  const presenciais: string[] = []
  for (const c of concursos) {
    const e = estados[c.id]
    if (e?.opcao !== 'presencial') continue
    presenciais.push(c.id)
    total += c.taxa.valor
    if (e.pago) pago += c.taxa.valor
  }
  return { total: arred(total), pago: arred(pago), falta: arred(total - pago), presenciais }
}
const arred = (n: number) => Math.round(n * 100) / 100

export type NivelAlerta = 'amarelo' | 'vermelho'
export interface Alerta { nivel: NivelAlerta; texto: string; prazo: string }

/** Alerta amarelo a 7 dias e vermelho a 2 dias do prazo. Em casa / não vou: sem alertas de pagamento. */
export function alertasPrazo(c: Concurso, e: EstadoParticipacao, agora = new Date()): Alerta[] {
  const out: Alerta[] = []
  const hojeDia = diaRecife(agora)
  const avaliar = (prazoISO: string, texto: string) => {
    const ms = new Date(prazoISO).getTime() - agora.getTime()
    if (ms < 0) return
    const dias = diffDias(hojeDia, diaRecife(prazoISO))
    if (dias <= 2) out.push({ nivel: 'vermelho', texto, prazo: prazoISO })
    else if (dias <= 7) out.push({ nivel: 'amarelo', texto, prazo: prazoISO })
  }
  if (e.opcao === 'a_decidir') avaliar(c.inscricao_fim.valor, 'Decida a participação: a inscrição termina')
  if (e.opcao === 'presencial') {
    if (!e.inscrito) avaliar(c.inscricao_fim.valor, 'Inscrição termina')
    if (!e.pago) avaliar(c.pagamento_fim.valor, 'Pagamento da taxa termina')
  }
  return out
}

/** Prazo vencido sem "me inscrevi": perguntar se passa para "em casa" (nunca muda sozinho). */
export function perguntarEmCasa(c: Concurso, e: EstadoParticipacao, agora = new Date()): boolean {
  return inscricaoEncerrada(c, agora) && !e.inscrito && (e.opcao === 'presencial' || e.opcao === 'a_decidir')
}

/** Peso no treino diário: presenciais têm prioridade; em casa com metade do peso (ajustável). */
export function pesoConcurso(e: EstadoParticipacao | undefined, pesoEmCasa = 0.5): number {
  if (!e) return 0.75
  switch (e.opcao) {
    case 'presencial': return 1
    case 'a_decidir': return 0.75
    case 'em_casa': return pesoEmCasa
    case 'nao_vou': return 0
  }
}

export function isencaoAberta(c: Concurso, agora = new Date()): 'antes' | 'aberta' | 'encerrada' {
  const t = agora.getTime()
  if (t < new Date(c.isencao.inicio).getTime()) return 'antes'
  if (t <= new Date(c.isencao.fim).getTime()) return 'aberta'
  return 'encerrada'
}
