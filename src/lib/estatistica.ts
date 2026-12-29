// Desempenho com honestidade estatística (seção 8.3).
import type { Resposta } from './tipos'
import { CONFIG, type Concurso, nomeDisciplina } from './config'
import { notaObjetiva, type AcertoBloco } from './nota'
import { diaRecife, somarDias, diffDias } from './tempo'

export const MIN_RESPOSTAS = 20

export interface Taxa { acertos: number; n: number; pct: number | null }
export const taxa = (acertos: number, n: number): Taxa => ({ acertos, n, pct: n > 0 ? acertos / n : null })

export function fmtTaxa(t: Taxa): string {
  if (t.n === 0) return 'sem respostas'
  return `${Math.round((t.pct ?? 0) * 100)}% (${t.acertos} de ${t.n})`
}

/** Só primeiras tentativas, fora as inéditas criadas por IA (estatística separada). */
// Banca e formato de cada resposta. Respostas antigas não guardam esses campos: a banca sai do prefixo do id da
// questão (fgv-, quadrix-...) e o formato do contexto. Assim o histórico antigo continua valendo sem ser reescrito.
const BANCA_PREFIXO: Record<string, string> = {
  fgv: 'FGV', fcc: 'FCC', quadrix: 'Quadrix', cebraspe: 'Cebraspe', cesgranrio: 'Cesgranrio', vunesp: 'Vunesp', ibfc: 'IBFC',
  consulplan: 'Consulplan', idecan: 'Idecan', aocp: 'AOCP', fundatec: 'Fundatec', iades: 'IADES', fundep: 'FUNDEP', fumarc: 'FUMARC',
  objetiva: 'Objetiva', selecon: 'Selecon', ia: 'Inédita (IA)', teste: 'TESTE'
}
export function bancaDaResposta(r: Pick<Resposta, 'banca' | 'questao_id' | 'ia'>): string {
  if (r.ia) return 'Inédita (IA)'
  if (r.banca) return r.banca
  const pre = r.questao_id.split('-')[0].toLowerCase()
  return BANCA_PREFIXO[pre] ?? (pre ? pre[0].toUpperCase() + pre.slice(1) : '?')
}
export function formatoDaResposta(r: Pick<Resposta, 'formato' | 'contexto'>): string {
  return r.formato ?? (r.contexto === 'certo_errado' ? 'certo_errado' : 'multipla_5')
}

/** Acerto por banca (primeiras tentativas, múltipla escolha), da mais fraca para a mais forte. */
export function porBanca(rs: Resposta[]): { banca: string; taxa: Taxa }[] {
  const m = new Map<string, { a: number; n: number }>()
  for (const r of primeiras(rs)) {
    const b = bancaDaResposta(r)
    const x = m.get(b) ?? { a: 0, n: 0 }
    x.n++; if (r.acerto) x.a++
    m.set(b, x)
  }
  return [...m].map(([banca, x]) => ({ banca, taxa: taxa(x.a, x.n) })).sort((a, b) => (a.taxa.pct ?? 0) - (b.taxa.pct ?? 0))
}

// tabela disciplina × banca, primeiras tentativas de múltipla escolha
export function disciplinaPorBanca(rs: Resposta[]): { bancas: string[]; linhas: { disciplina: string; total: Taxa; celulas: Record<string, Taxa> }[] } {
  const m = new Map<string, Map<string, { a: number; n: number }>>()
  const bancas = new Set<string>()
  for (const r of primeiras(rs)) {
    const b = bancaDaResposta(r); bancas.add(b)
    const d = m.get(r.disciplina) ?? new Map(); m.set(r.disciplina, d)
    const x = d.get(b) ?? { a: 0, n: 0 }; x.n++; if (r.acerto) x.a++; d.set(b, x)
  }
  const lb = [...bancas].sort()
  const linhas = [...m].map(([disciplina, d]) => {
    let a = 0, n = 0
    const celulas: Record<string, Taxa> = {}
    for (const [b, x] of d) { celulas[b] = taxa(x.a, x.n); a += x.a; n += x.n }
    return { disciplina, total: taxa(a, n), celulas }
  })
  return { bancas: lb, linhas }
}

// Certo ou Errado: estatística separada (só treino extra)
export function certoErrado(rs: Resposta[]): Taxa {
  const p = rs.filter(r => r.primeira && !r.ia && formatoDaResposta(r) === 'certo_errado')
  return taxa(p.filter(r => r.acerto).length, p.length)
}

export function primeiras(rs: Resposta[]): Resposta[] {
  return rs.filter(r => r.primeira && !r.ia && r.contexto !== 'repertorio' && formatoDaResposta(r) !== 'certo_errado')
}

export function porDisciplina(rs: Resposta[]): Map<string, Taxa> {
  const m = new Map<string, { a: number; n: number }>()
  for (const r of rs) {
    const x = m.get(r.disciplina) ?? { a: 0, n: 0 }
    x.n++; if (r.acerto) x.a++
    m.set(r.disciplina, x)
  }
  return new Map([...m].map(([k, v]) => [k, taxa(v.a, v.n)]))
}

export type Classe = 'forte' | 'fraca' | 'media' | 'poucos_dados'
export function classificar(t: Taxa, alvo = 0.7): Classe {
  if (t.n < MIN_RESPOSTAS) return 'poucos_dados'
  if ((t.pct ?? 0) >= alvo) return 'forte'
  if ((t.pct ?? 0) < 0.5) return 'fraca'
  return 'media'
}

/** Respostas por dia (todas as contextos contam, inclusive simulado). */
export function contagemPorDia(rs: Resposta[]): Map<string, number> {
  const m = new Map<string, number>()
  for (const r of rs) if (r.contexto !== 'repertorio' && r.contexto !== 'certo_errado') m.set(r.dia, (m.get(r.dia) ?? 0) + 1)
  return m
}

/** Sequência de dias com pelo menos 20 respostas, terminando hoje (ou ontem, se hoje ainda não bateu). */
export function sequencia(rs: Resposta[], hoje = diaRecife(), minimo = 20): number {
  const m = contagemPorDia(rs)
  let dia = (m.get(hoje) ?? 0) >= minimo ? hoje : somarDias(hoje, -1)
  let n = 0
  while ((m.get(dia) ?? 0) >= minimo) { n++; dia = somarDias(dia, -1) }
  return n
}

/** Semana (segunda-feira) do dia. */
export function semanaDe(dia: string): string {
  const [a, m, d] = dia.split('-').map(Number)
  const wd = new Date(Date.UTC(a, m - 1, d)).getUTCDay()
  return somarDias(dia, -((wd + 6) % 7))
}

export function porSemana(rs: Resposta[]): { semana: string; taxa: Taxa }[] {
  const m = new Map<string, { a: number; n: number }>()
  for (const r of rs) { const s = semanaDe(r.dia); const x = m.get(s) ?? { a: 0, n: 0 }; x.n++; if (r.acerto) x.a++; m.set(s, x) }
  return [...m].sort(([a], [b]) => a.localeCompare(b)).map(([semana, v]) => ({ semana, taxa: taxa(v.a, v.n) }))
}

/** Nota projetada num concurso: só primeiras tentativas, por disciplina do edital. */
export function notaProjetada(c: Concurso, rs: Resposta[]) {
  // só múltipla escolha de 5 alternativas, como na prova; por disciplina, primeiro a banca da prova e, se ela tiver
  // menos de MIN_RESPOSTAS respostas, completa com as outras bancas (e conta quantas vieram delas)
  const pr = primeiras(rs).filter(r => formatoDaResposta(r) === 'multipla_5')
  const bancaProva = c.banca.valor
  const porBloco: Record<string, AcertoBloco> = {}
  const detalhe: Record<string, { pct: number; n: number; outras: number }> = {}
  let nTotal = 0, outrasBancas = 0
  for (const b of c.objetiva.blocos) {
    let esperado = 0
    for (const d of b.disciplinas) {
      const daDisc = pr.filter(r => d.base.includes(r.disciplina))
      const daBanca = daDisc.filter(r => bancaDaResposta(r) === bancaProva)
      const usar = daBanca.length >= MIN_RESPOSTAS ? daBanca : daDisc
      const n = usar.length, a = usar.filter(r => r.acerto).length
      const outras = n - usar.filter(r => bancaDaResposta(r) === bancaProva).length
      const pct = n > 0 ? a / n : 0
      detalhe[d.id] = { pct, n, outras }
      nTotal += n; outrasBancas += outras
      esperado += pct * d.questoes
    }
    porBloco[b.id] = { acertos: esperado, total: b.questoes }
  }
  return { resultado: notaObjetiva(c, porBloco), detalhe, n: nTotal, outrasBancas }
}

export function motivosErro(rs: Resposta[]): Record<string, number> {
  const o: Record<string, number> = { nao_sabia: 0, confundi: 0, li_errado: 0, faltou_tempo: 0, sem_motivo: 0 }
  for (const r of rs) if (!r.acerto) o[r.motivo_erro ?? 'sem_motivo']++
  return o
}

/** Calibragem: acerto real em cada nível de confiança. */
export function calibragem(rs: Resposta[]): Record<'certeza' | 'duvida' | 'chute', Taxa> {
  const o = { certeza: { a: 0, n: 0 }, duvida: { a: 0, n: 0 }, chute: { a: 0, n: 0 } }
  for (const r of rs) if (r.confianca) { o[r.confianca].n++; if (r.acerto) o[r.confianca].a++ }
  return { certeza: taxa(o.certeza.a, o.certeza.n), duvida: taxa(o.duvida.a, o.duvida.n), chute: taxa(o.chute.a, o.chute.n) }
}

/** Tempo da prova real por questão, em segundos (reserva 60 min para o texto). */
export function tempoProvaPorQuestao(c: Concurso): number {
  return ((c.duracao_min.valor - 60) * 60) / c.objetiva.questoes
}

/** Ritmo: o tempo-alvo cai aos poucos até o da prova, só em disciplinas com acerto acima de 70%. */
export function tempoAlvo(c: Concurso, t: Taxa): number | null {
  if (t.n < MIN_RESPOSTAS || (t.pct ?? 0) <= 0.7) return null
  const prova = tempoProvaPorQuestao(c)
  const folga = Math.max(0, 1 - ((t.pct ?? 0) - 0.7) / 0.2) // 70% → 1,5×; 90%+ → 1×
  return Math.round(prova * (1 + 0.5 * folga))
}

/** Frase de conclusão para o gráfico de disciplinas. */
export function fraseMaisFraca(pd: Map<string, Taxa>): string {
  const ok = [...pd].filter(([, t]) => t.n >= MIN_RESPOSTAS).sort((a, b) => (a[1].pct ?? 0) - (b[1].pct ?? 0))
  if (ok.length === 0) return `Poucos dados: nenhuma disciplina tem ${MIN_RESPOSTAS} respostas ainda.`
  const [d, t] = ok[0]
  return `${nomeDisciplina(d)} é seu ponto mais fraco: ${t.acertos} de ${t.n}.`
}

export function mediaDiaria(rs: Resposta[], hoje = diaRecife(), dias = 7): number {
  const m = contagemPorDia(rs)
  let s = 0
  for (let i = 1; i <= dias; i++) s += m.get(somarDias(hoje, -i)) ?? 0
  return s / dias
}

export function diasAte(dia: string, hoje = diaRecife()): number { return diffDias(hoje, dia) }

export const nomesConcursos = () => Object.fromEntries(CONFIG.concursos.map(c => [c.id, c.sigla]))
