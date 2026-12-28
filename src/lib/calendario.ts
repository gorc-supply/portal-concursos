// Calendário de simulados (seção 6.1): o inicial do config, mais as mudanças do Gabriel,
// refeito conforme a participação, sem apagar o que já foi feito.
import { CONFIG, concurso } from './config'
import type { EstadoParticipacao } from './participacao'
import type { MudancaCalendario, Simulado } from './tipos'
import { diaRecife, somarDias } from './tempo'

export type FormatoSim = '2h' | '3h' | 'completo'
export interface EntradaCalendario { id: string; inicio: string; fim: string; concurso: string; formato: FormatoSim; feito?: Simulado; origem: 'inicial' | 'editado' }

export function formato(concursoId: string, f: FormatoSim): { questoes: number; minutos: number; texto: boolean } {
  return (CONFIG as any).formatos_simulado[concursoId][f]
}

export function calendarioAtual(estados: Record<string, EstadoParticipacao>, mudancas: MudancaCalendario[], simulados: Simulado[]): EntradaCalendario[] {
  const base = new Map<string, EntradaCalendario>()
  for (const e of CONFIG.calendario_simulados) base.set(e.inicio, { id: 'ini-' + e.inicio, ...e, origem: 'inicial' })
  for (const m of [...mudancas].sort((a, b) => a.em.localeCompare(b.em))) {
    if (m.removido) base.delete(m.inicio)
    else base.set(m.inicio, { id: m.id, inicio: m.inicio, fim: somarDias(m.inicio, 1), concurso: m.concurso, formato: m.formato as FormatoSim, origem: 'editado' })
  }
  const feitos = simulados.filter(s => s.formato === '2h' || s.formato === '3h' || s.formato === 'completo')
  const out: EntradaCalendario[] = []
  for (const e of [...base.values()].sort((a, b) => a.inicio.localeCompare(b.inicio))) {
    const feito = feitos.find(s => s.concurso === e.concurso && s.formato === e.formato && diaRecife(s.criado_em) >= e.inicio && diaRecife(s.criado_em) <= e.fim)
    if (feito) { out.push({ ...e, feito }); continue } // o que já foi feito nunca some
    const est = estados[e.concurso]
    if (est?.opcao === 'nao_vou') continue
    // passou a prova presencial: o simulado daquele concurso perde o sentido (a prova em casa tem fluxo próprio)
    if (e.inicio > concurso(e.concurso).prova_data.valor) continue
    out.push(e)
  }
  return out
}

/** Próximo simulado ainda não feito, a partir de hoje. */
export function proximoSimulado(cal: EntradaCalendario[], hoje = diaRecife()): EntradaCalendario | null {
  return cal.find(e => !e.feito && e.fim >= hoje) ?? null
}

/** Véspera de prova (presencial ou a decidir): sem simulado, só 15 questões leves opcionais. */
export function provaAmanha(estados: Record<string, EstadoParticipacao>, hoje = diaRecife()) {
  return CONFIG.concursos.find(c => somarDias(c.prova_data.valor, -1) === hoje && estados[c.id]?.opcao !== 'nao_vou' && estados[c.id]?.opcao !== 'em_casa') ?? null
}
