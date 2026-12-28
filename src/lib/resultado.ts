// Resultado real e cruzamento (seção 8.4) e prova em casa (seção 2.3).
// Questão anulada: o ponto vai para todos (DPE-PB item 16.12, CRC-PE 11.7.4.1, Banco Central 15.3.4).
import { CONFIG, concurso, type Concurso } from './config'
import { notaObjetiva, RUBRICAS, rubricaDaBanca, type AcertoBloco, type ResultadoObjetiva } from './nota'
import { notaProjetada, primeiras } from './estatistica'
import { resultado as resultadoSimulado } from './simulado'
import { diaRecife, somarDias } from './tempo'
import type { Correcao, PrevisaoCongelada, Questao, Redacao, Resposta, ResultadoReal, Simulado } from './tipos'

export const eAnulada = (g: string | undefined) => !!g && /^(X|\*|N|ANUL)/i.test(g)

/** Numeração padrão: blocos e disciplinas na ordem do edital (o caderno pode trazer outra ordem; o Gabriel ajusta). */
export function mapaPadrao(c: Concurso): Record<number, { bloco: string; disciplina: string }> {
  const m: Record<number, { bloco: string; disciplina: string }> = {}
  let n = 1
  for (const b of c.objetiva.blocos) for (const d of b.disciplinas) for (let i = 0; i < d.questoes; i++) m[n++] = { bloco: b.id, disciplina: d.id }
  return m
}

export interface Correcao_ {
  nota: ResultadoObjetiva
  porDisciplina: Record<string, { acertos: number; total: number }>
  anuladas: number[]; erradas: number[]; emBranco: number[]; corrigidas: number
}

/** Corrige a folha de respostas pelo gabarito, bloco a bloco, pela regra do edital. */
export function corrigirFolha(c: Concurso, respostas: Record<number, string>, gabarito: Record<number, string>, mapa = mapaPadrao(c)): Correcao_ {
  const porBloco: Record<string, AcertoBloco> = Object.fromEntries(c.objetiva.blocos.map(b => [b.id, { acertos: 0, total: b.questoes }]))
  const porDisciplina: Record<string, { acertos: number; total: number }> = {}
  const anuladas: number[] = [], erradas: number[] = [], emBranco: number[] = []
  let corrigidas = 0
  for (const [k, info] of Object.entries(mapa)) {
    const n = Number(k), g = gabarito[n]
    if (!g) continue
    corrigidas++
    const d = (porDisciplina[info.disciplina] ??= { acertos: 0, total: 0 })
    d.total++
    const r = respostas[n]
    let ok = false
    if (eAnulada(g)) { ok = true; anuladas.push(n) }
    else if (!r) emBranco.push(n)
    else if (r.toUpperCase() === g.toUpperCase()) ok = true
    else erradas.push(n)
    if (ok) { porBloco[info.bloco].acertos++; d.acertos++ }
  }
  return { nota: notaObjetiva(c, porBloco), porDisciplina, anuladas, erradas, emBranco, corrigidas }
}

/** Nota prévia com o preliminar e com o definitivo: as duas ficam guardadas. */
export function notasPrevias(r: ResultadoReal) {
  const c = concurso(r.concurso)
  const mapa = r.mapa_questoes ?? mapaPadrao(c)
  const pre = r.gabarito_preliminar && Object.keys(r.gabarito_preliminar).length ? corrigirFolha(c, r.respostas, r.gabarito_preliminar, mapa) : null
  const def = r.gabarito_definitivo && Object.keys(r.gabarito_definitivo).length ? corrigirFolha(c, r.respostas, r.gabarito_definitivo, mapa) : null
  return { pre, def }
}

/** Nota que vale: oficial > definitivo > preliminar. Diferença oficial × calculada aparece para conferência (pode render recurso). */
export function notaQueVale(r: ResultadoReal) {
  const { pre, def } = notasPrevias(r)
  const calc = def ?? pre
  const oficial = r.oficial?.total ?? (r.oficial?.blocos ? Object.values(r.oficial.blocos).reduce((s, v) => s + v, 0) : null)
  const objetivaOficial = r.oficial?.blocos ? Object.values(r.oficial.blocos).reduce((s, v) => s + v, 0) : null
  return {
    calc, pre, def, oficial,
    objetiva: objetivaOficial ?? calc?.nota.nota ?? null,
    origem: objetivaOficial != null ? 'oficial' : def ? 'definitivo' : pre ? 'preliminar' : null,
    divergencia: objetivaOficial != null && calc ? Math.round((objetivaOficial - calc.nota.nota) * 100) / 100 : null
  }
}

// ---------- Previsão congelada na véspera ----------
export function diaDeCongelar(c: Concurso): string { return somarDias(c.prova_data.valor, -1) }

/** Monta a previsão do portal (só primeiras tentativas, últimas 8 semanas). */
export function montarPrevisao(c: Concurso, rs: Resposta[], simulados: Simulado[], qs: Map<string, Questao>, redacoes: Redacao[], correcoes: Correcao[], hoje: string): Omit<PrevisaoCongelada, 'id' | 'device' | 'em'> {
  const janela = rs.filter(r => r.dia >= somarDias(hoje, -55))
  const p = notaProjetada(c, janela)
  const pr = primeiras(janela).filter(r => r.tempo_s > 0)
  const rub = rubricaDaBanca(c.banca.valor).id
  const ultimas = redacoes.map(r => correcoes.filter(k => k.redacao_id === r.id).sort((a, b) => b.atualizado_em.localeCompare(a.atualizado_em))[0])
    .filter((k): k is Correcao => !!k && k.rubrica === rub).sort((a, b) => b.criado_em.localeCompare(a.criado_em)).slice(0, 3)
  const recentes = simulados.filter(s => s.concurso === c.id && s.entregue_em && s.formato !== 'prova_em_casa')
    .sort((a, b) => b.entregue_em!.localeCompare(a.entregue_em!)).slice(0, 3)
    .map(s => ({ nota: resultadoSimulado(s, qs).objetiva?.nota ?? 0, em: s.entregue_em! }))
  return {
    concurso: c.id,
    nota_objetiva: p.resultado.nota,
    por_disciplina: p.detalhe,
    nota_redacao: ultimas.length ? Math.round((ultimas.reduce((s, k) => s + k.total, 0) / ultimas.length) * 100) / 100 : null,
    tempo_medio_s: pr.length ? Math.round(pr.reduce((s, r) => s + r.tempo_s, 0) / pr.length) : null,
    simulados_recentes: recentes
  }
}

/** A previsão que vale é a primeira congelada; nunca é recalculada depois (T15). */
export function previsaoDe(previsoes: PrevisaoCongelada[], concursoId: string): PrevisaoCongelada | null {
  return previsoes.filter(p => p.concurso === concursoId).sort((a, b) => a.em.localeCompare(b.em))[0] ?? null
}

/** Congela na véspera (ou no dia da prova, se o portal não foi aberto na véspera). */
export function deveCongelar(c: Concurso, previsoes: PrevisaoCongelada[], hoje = diaRecife()): boolean {
  return !previsaoDe(previsoes, c.id) && hoje >= diaDeCongelar(c) && hoje <= c.prova_data.valor
}

// ---------- Cruzamento ----------
export interface LinhaCruzamento { medida: string; previsto: string; simulados: string; resultado: string; diferenca: string; delta?: number | null }

const f2 = (n: number | null | undefined) => (n == null ? '—' : (Math.round(n * 100) / 100).toLocaleString('pt-BR'))
const pctS = (n: number | null | undefined) => (n == null ? '—' : `${Math.round(n * 100)}%`)

export function cruzamento(r: ResultadoReal, prev: PrevisaoCongelada | null) {
  const c = concurso(r.concurso)
  const v = notaQueVale(r)
  const linhas: LinhaCruzamento[] = []
  const simMedia = prev?.simulados_recentes.length ? prev.simulados_recentes.reduce((s, x) => s + x.nota, 0) / prev.simulados_recentes.length : null
  linhas.push({ medida: 'Nota da objetiva', previsto: f2(prev?.nota_objetiva), simulados: f2(simMedia), resultado: f2(v.objetiva), diferenca: dif(v.objetiva, prev?.nota_objetiva), delta: v.objetiva != null && prev ? v.objetiva - prev.nota_objetiva : null })
  const real = v.calc?.porDisciplina ?? {}
  const piores: { nome: string; prev: number; real: number }[] = []
  for (const b of c.objetiva.blocos) for (const d of b.disciplinas) {
    const pv = prev?.por_disciplina[d.id], rv = real[d.id]
    const rp = rv && rv.total ? rv.acertos / rv.total : null
    linhas.push({ medida: `Acerto: ${d.nome}`, previsto: pv?.n ? pctS(pv.pct) : '—', simulados: '—', resultado: rv ? `${pctS(rp)} (${rv.acertos} de ${rv.total})` : '—', diferenca: pv?.n && rp != null ? `${Math.round((rp - pv.pct) * 100)} p.p.` : '—', delta: pv?.n && rp != null ? rp - pv.pct : null })
    if (pv?.n && rp != null) piores.push({ nome: d.nome, prev: pv.pct, real: rp })
  }
  const red = r.oficial?.redacao ?? null
  linhas.push({ medida: 'Nota da redação', previsto: f2(prev?.nota_redacao), simulados: '—', resultado: f2(red), diferenca: dif(red, prev?.nota_redacao) })
  const n = c.objetiva.questoes
  const tempoReal = r.como_foi?.tempo_sobrando_min != null ? Math.round(((c.duracao_min.valor - r.como_foi.tempo_sobrando_min) * 60) / n) : null
  linhas.push({ medida: 'Tempo por questão (s)', previsto: f2(prev?.tempo_medio_s), simulados: '—', resultado: tempoReal == null ? '—' : `≈${tempoReal} (com o texto)`, diferenca: '—' })
  piores.sort((a, b) => (a.real - a.prev) - (b.real - b.prev))
  const pior = piores[0]
  const frase = !prev ? 'Não houve previsão congelada na véspera desta prova; o cruzamento fica só com o resultado.'
    : pior && pior.real < pior.prev ? `Previ ${pctS(pior.prev)} em ${pior.nome}, você fez ${pctS(pior.real)}.`
      : v.objetiva != null ? `A previsão da objetiva foi ${f2(prev.nota_objetiva)}; o resultado foi ${f2(v.objetiva)}.` : 'Falta lançar as respostas ou a nota para cruzar.'
  const abaixo = piores.filter(p => p.real < p.prev - 0.05).map(p => p.nome)
  return { linhas, frase, abaixo }
}
function dif(a: number | null | undefined, b: number | null | undefined) {
  if (a == null || b == null) return '—'
  const d = Math.round((a - b) * 100) / 100
  return d > 0 ? `▲ +${f2(d)}` : d < 0 ? `▼ ${f2(d)}` : '='
}

/** Disciplinas base que ficaram abaixo do previsto na última prova presencial ou em casa: ganham peso no treino. */
export function reforcoDisciplinas(resultados: ResultadoReal[], previsoes: PrevisaoCongelada[]): string[] {
  const ult = [...resultados].sort((a, b) => b.atualizado_em.localeCompare(a.atualizado_em))[0]
  if (!ult) return []
  const c = concurso(ult.concurso)
  const { abaixo } = cruzamento(ult, previsaoDe(previsoes, ult.concurso))
  const nomes = new Set(abaixo)
  return [...new Set(c.objetiva.blocos.flatMap(b => b.disciplinas).filter(d => nomes.has(d.nome)).flatMap(d => d.base))]
}

/** Depois de duas provas: as previsões costumam sair altas ou baixas, e quanto (em % do máximo). */
export function viesPrevisao(resultados: ResultadoReal[], previsoes: PrevisaoCongelada[]): string {
  const pares = resultados.map(r => ({ r, p: previsaoDe(previsoes, r.concurso), v: notaQueVale(r) }))
    .filter(x => x.p && x.v.objetiva != null)
    .map(x => { const c = concurso(x.r.concurso); const max = (c.regra_nota as any).maximo_objetiva ?? 10; return ((x.p!.nota_objetiva - x.v.objetiva!) / max) * 100 })
  if (pares.length < 2) return `Poucos dados: ${pares.length} ${pares.length === 1 ? 'prova' : 'provas'} com previsão e resultado. Com duas, o portal diz se as previsões saem altas ou baixas.`
  const m = pares.reduce((s, x) => s + x, 0) / pares.length
  return Math.abs(m) < 1 ? `Em ${pares.length} provas, as previsões acertaram em média (diferença menor que 1% do máximo).`
    : `Em ${pares.length} provas, as previsões saíram ${m > 0 ? 'altas' : 'baixas'} em média ${Math.abs(Math.round(m * 10) / 10).toLocaleString('pt-BR')}% da nota máxima.`
}

/** "Eu teria passado?" (só prova em casa): compara com o mínimo e com o último classificado; nunca diz "aprovado". */
export function euTeriaPassado(r: ResultadoReal, notaUltimo: number | null | undefined) {
  const c = concurso(r.concurso)
  const v = notaQueVale(r)
  if (r.modalidade !== 'em_casa') return null
  if (!v.def) return { texto: 'Falta o gabarito definitivo para comparar na mesma escala.', ok: null as boolean | null }
  const obj = v.def.nota
  const textoMin = obj.aprovado ? `Ficaria acima do mínimo da objetiva (${f2(obj.minimo ?? null)}).` : 'Ficaria abaixo do mínimo da objetiva' + (obj.minimo != null ? ` (${f2(obj.minimo)}).` : ' por bloco.')
  if (notaUltimo == null) return { texto: textoMin + ' A nota do último classificado ainda não foi lançada.', ok: obj.aprovado }
  const red = r.oficial?.redacao ?? null
  const total = red != null ? obj.nota + red : null
  const comparar = total ?? obj.nota
  const estimativa = r.redacao_ia && red != null ? ' A parte da redação é estimativa (corrigida por IA).' : ''
  const acima = comparar >= notaUltimo
  return { texto: `${textoMin} Com ${f2(comparar)}${total != null ? ' (objetiva + redação)' : ' (só objetiva)'}, ficaria ${acima ? 'acima' : 'abaixo'} da nota do último classificado (${f2(notaUltimo)}).${estimativa}`, ok: acima }
}

/** Médias da objetiva em % do máximo, presencial e em casa sempre separadas (T16). */
export function mediasSeparadas(resultados: ResultadoReal[]) {
  const m = (mod: 'presencial' | 'em_casa') => {
    const l = resultados.filter(r => r.modalidade === mod).map(r => { const v = notaQueVale(r); const max = (concurso(r.concurso).regra_nota as any).maximo_objetiva ?? 10; return v.objetiva != null ? v.objetiva / max : null }).filter((x): x is number => x != null)
    return l.length ? { pct: l.reduce((s, x) => s + x, 0) / l.length, n: l.length } : null
  }
  return { presencial: m('presencial'), em_casa: m('em_casa') }
}

export const RUBRICA_DO_CONCURSO = (id: string) => RUBRICAS[rubricaDaBanca(concurso(id).banca.valor).id]
export { CONFIG }
