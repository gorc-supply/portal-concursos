// Seleção de questões: treino diário (seção 4), simulados (seção 6) e avaliações (seção 8.1).
import type { Questao, Resposta } from './tipos'
import { CONFIG, type Concurso, disciplinasDoConcurso, disciplinasComuns, provaJaPassou } from './config'
import type { EstadoParticipacao } from './participacao'
import { pesoConcurso } from './participacao'
import { todasRevisoes, vencidas } from './revisao'
import { porDisciplina, primeiras, MIN_RESPOSTAS } from './estatistica'

export interface Exclusoes { reservadas: Set<string>; bloqueadas: Set<string>; reportadas?: Set<string> }

/** Só entra em treino ou simulado questão validada, com fonte, gabarito, explicação e classificação. */
export function questaoAtiva(q: Questao): boolean {
  return q.status === 'validada' && !!q.gabarito && !!q.explicacao?.correta && !!q.fonte?.url_prova &&
    !!q.disciplina && !!q.assunto && !q.bloqueada_ate_fim_de
}

export function elegivel(q: Questao, ex: Exclusoes, contexto: 'treino' | 'simulado' | 'avaliacao' | 'certo_errado' = 'treino'): boolean {
  if (!questaoAtiva(q)) return false
  if (ex.bloqueadas.has(q.id) || ex.reportadas?.has(q.id)) return false
  if (contexto === 'certo_errado') return q.formato === 'certo_errado'
  if (q.formato === 'certo_errado') return false
  if (contexto === 'avaliacao' && q.origem === 'ia') return false
  if (contexto !== 'avaliacao' && ex.reservadas.has(q.id)) return false
  return true
}

/** Concurso com a prova mais próxima, dando prioridade às presenciais. */
export function concursoMaisProximo(estados: Record<string, EstadoParticipacao>, agora = new Date(), pesoEmCasa = CONFIG.metas_padrao.peso_em_casa): Concurso | null {
  const ativos = CONFIG.concursos.filter(c => pesoConcurso(estados[c.id], pesoEmCasa) > 0 && !provaJaPassou(c, agora))
  const ordem = (l: Concurso[]) => [...l].sort((a, b) => a.prova_data.valor.localeCompare(b.prova_data.valor))
  const pres = ordem(ativos.filter(c => estados[c.id]?.opcao === 'presencial'))
  if (pres.length) return pres[0]
  const outros = ordem(ativos)
  return outros[0] ?? null
}

/** Distribuição pelo método do maior resto, com empates alternados pela semente. */
export function maiorResto(pesos: { id: string; peso: number }[], total: number, semente = 0): Record<string, number> {
  const soma = pesos.reduce((s, p) => s + p.peso, 0)
  const out: Record<string, number> = {}
  if (soma <= 0) { pesos.forEach(p => (out[p.id] = 0)); return out }
  const linhas = pesos.map((p, i) => { const exato = (p.peso / soma) * total; return { id: p.id, i, base: Math.floor(exato), resto: exato - Math.floor(exato) } })
  let falta = total - linhas.reduce((s, l) => s + l.base, 0)
  const n = linhas.length
  const ord = [...linhas].sort((a, b) => {
    if (Math.abs(b.resto - a.resto) > 1e-9) return b.resto - a.resto
    // empate: a semente gira a ordem, alternando quem leva a sobra entre simulados
    return ((a.i - semente) % n + n) % n - ((b.i - semente) % n + n) % n
  })
  for (const l of linhas) out[l.id] = l.base
  for (const l of ord) { if (falta <= 0) break; out[l.id]++; falta-- }
  return out
}

interface Visto { n: number; ultimo: string }
function vistos(rs: Resposta[]): Map<string, Visto> {
  const m = new Map<string, Visto>()
  for (const r of rs) {
    const v = m.get(r.questao_id)
    if (!v) m.set(r.questao_id, { n: 1, ultimo: r.em })
    else { v.n++; if (r.em > v.ultimo) v.ultimo = r.em }
  }
  return m
}

function embaralharCom<T>(l: T[], seed: number): T[] {
  const a = [...l]; let s = seed || 1
  for (let i = a.length - 1; i > 0; i--) { s = (s * 1103515245 + 12345) & 0x7fffffff; const j = s % (i + 1); [a[i], a[j]] = [a[j], a[i]] }
  return a
}

/** Evita blocos longos de um assunto só: no máximo 2 seguidas da mesma disciplina, quando possível. */
export function misturar<T extends { disciplina: string }>(l: T[]): T[] {
  const restante = [...l]; const out: T[] = []
  while (restante.length) {
    const n = out.length
    const proibida = n >= 2 && out[n - 1].disciplina === out[n - 2].disciplina ? out[n - 1].disciplina : (n >= 1 ? out[n - 1].disciplina : null)
    let idx = restante.findIndex(q => q.disciplina !== proibida)
    if (idx < 0) idx = 0
    out.push(restante.splice(idx, 1)[0])
  }
  return out
}

export interface ItemBloco { questao: Questao; motivo: 'prova_proxima' | 'ponto_fraco' | 'revisao' | 'nova' | 'repetida'; repetida: boolean }

export interface ParamsBloco {
  questoes: Questao[]; respostas: Resposta[]; estados: Record<string, EstadoParticipacao>
  ex: Exclusoes; hoje: string; jaNoDia?: Set<string>; tamanho?: number; semente?: number; agora?: Date; pesoEmCasa?: number
  reforco?: string[] // disciplinas base que ficaram abaixo do previsto na prova real
  soBancaProva?: boolean // "só a banca da minha prova": só as bancas das provas que ele vai fazer
}

/** Bancas das provas que ainda contam no plano (peso > 0 e prova não passou). */
export function bancasDasProvas(estados: Record<string, EstadoParticipacao>, agora = new Date(), pesoEmCasa = CONFIG.metas_padrao.peso_em_casa): Set<string> {
  return new Set(CONFIG.concursos.filter(c => pesoConcurso(estados[c.id], pesoEmCasa) > 0 && !provaJaPassou(c, agora)).map(c => c.banca.valor))
}

/**
 * Bloco de 20, sem fim: 10 do concurso com prova mais próxima, 5 dos pontos fracos e 5 de erros a repetir.
 * Sem erros vencidos, completa com questões novas. Inéditas criadas por IA: no máximo 20% do bloco.
 */
export function montarBloco(p: ParamsBloco): { itens: ItemBloco[]; avisoEsgotou: boolean } {
  const tamanho = p.tamanho ?? 20
  const semente = p.semente ?? Date.now() % 100000
  const ja = p.jaNoDia ?? new Set<string>()
  const vis = vistos(p.respostas)
  const alvo = bancasDasProvas(p.estados, p.agora, p.pesoEmCasa ?? CONFIG.metas_padrao.peso_em_casa)
  const ativos = p.questoes.filter(q => elegivel(q, p.ex) && !ja.has(q.id) && (!p.soBancaProva || alvo.has(q.banca)))
  const pesos: Record<string, number> = {}
  for (const c of CONFIG.concursos) pesos[c.id] = provaJaPassou(c, p.agora) ? 0 : pesoConcurso(p.estados[c.id], p.pesoEmCasa ?? CONFIG.metas_padrao.peso_em_casa)
  const servem = (q: Questao) => q.serve_para.some(id => (pesos[id] ?? 0) > 0)
  const comuns = disciplinasComuns()
  const usados = new Set<string>()
  const itens: ItemBloco[] = []
  const maxIA = Math.floor(tamanho * 0.2)
  let nIA = 0
  const pode = (q: Questao) => !usados.has(q.id) && (q.origem !== 'ia' || nIA < maxIA)
  const add = (q: Questao, motivo: ItemBloco['motivo']) => {
    usados.add(q.id); if (q.origem === 'ia') nIA++
    itens.push({ questao: q, motivo, repetida: vis.has(q.id) && motivo !== 'revisao' })
  }
  // prioridade: nunca vistas; a banca da prova-alvo primeiro; assuntos comuns a várias provas; depois as vistas há mais tempo
  const ordenarNovas = (l: Questao[], bancas: Set<string> = alvo) => {
    const novas = embaralharCom(l.filter(q => !vis.has(q.id)), semente)
    novas.sort((a, b) => Number(bancas.has(b.banca)) - Number(bancas.has(a.banca))
      || Number(comuns.has(b.disciplina)) * (pesoMax(b)) - Number(comuns.has(a.disciplina)) * (pesoMax(a)))
    return novas
  }
  const pesoMax = (q: Questao) => Math.max(0, ...q.serve_para.map(id => pesos[id] ?? 0))

  // 1) 5 de erros antigos a repetir (revisões vencidas)
  const rev = vencidas(todasRevisoes(p.respostas), p.hoje)
  const porId = new Map(p.questoes.map(q => [q.id, q]))
  let nRev = 0
  for (const s of rev) {
    if (nRev >= 5) break
    const q = porId.get(s.questao_id)
    if (q && elegivel(q, p.ex) && !ja.has(q.id) && pode(q)) { add(q, 'revisao'); nRev++ }
  }
  // 2) 10 do concurso com prova mais próxima
  const prox = concursoMaisProximo(p.estados, p.agora, p.pesoEmCasa ?? CONFIG.metas_padrao.peso_em_casa)
  if (prox) {
    const discs = new Set(disciplinasDoConcurso(prox))
    const cand = ordenarNovas(ativos.filter(q => q.serve_para.includes(prox.id) && discs.has(q.disciplina)), new Set([prox.banca.valor]))
    let n = 0
    // espalha pelas disciplinas do edital
    const porDisc = new Map<string, Questao[]>()
    for (const q of cand) { const l = porDisc.get(q.disciplina) ?? []; l.push(q); porDisc.set(q.disciplina, l) }
    const filas = [...porDisc.values()]
    let i = 0
    while (n < 10 && filas.some(f => f.length)) {
      const f = filas[i % filas.length]; i++
      const q = f.shift()
      if (q && pode(q)) { add(q, 'prova_proxima'); n++ }
    }
  }
  // 3) 5 dos pontos fracos (disciplinas com pior acerto, com dados suficientes; senão as de menos dados)
  const pd = porDisciplina(primeiras(p.respostas))
  const discAtivas = [...new Set(ativos.filter(servem).map(q => q.disciplina))]
  const fracas = discAtivas.sort((a, b) => {
    const ta = pd.get(a), tb = pd.get(b)
    const va = ta && ta.n >= MIN_RESPOSTAS ? ta.pct ?? 0 : 0.5 + (ta?.n ?? 0) / 1000
    const vb = tb && tb.n >= MIN_RESPOSTAS ? tb.pct ?? 0 : 0.5 + (tb?.n ?? 0) / 1000
    const ra = p.reforco?.includes(a) ? -1 : 0, rb = p.reforco?.includes(b) ? -1 : 0
    return ra - rb || va - vb
  }).slice(0, 3)
  let nf = 0
  for (let rodada = 0; nf < 5 && rodada < 5; rodada++) {
    for (const d of fracas) {
      if (nf >= 5) break
      const q = ordenarNovas(ativos.filter(x => x.disciplina === d && servem(x))).find(pode)
      if (q) { add(q, 'ponto_fraco'); nf++ }
    }
  }
  // 4) completa com novas (de qualquer concurso que ele vai fazer)
  for (const q of ordenarNovas(ativos.filter(servem))) { if (itens.length >= tamanho) break; if (pode(q)) add(q, 'nova') }
  // 5) acabaram as inéditas: as vistas há mais tempo, marcadas como repetidas
  let avisoEsgotou = false
  if (itens.length < tamanho) {
    avisoEsgotou = true
    const velhas = ativos.filter(q => servem(q) && vis.has(q.id)).sort((a, b) => vis.get(a.id)!.ultimo.localeCompare(vis.get(b.id)!.ultimo))
    for (const q of velhas) { if (itens.length >= tamanho) break; if (pode(q)) add(q, 'repetida') }
  }
  const mist = misturar(itens.map(it => ({ ...it, disciplina: it.questao.disciplina })))
  return { itens: mist.slice(0, tamanho), avisoEsgotou }
}

// ---------- filtros da tela Treinar ----------
export interface Filtros { concurso?: string; banca?: string; disciplina?: string; assunto?: string; ano?: number; dificuldade?: number; soErradas?: boolean; nuncaVi?: boolean; pegadinha?: string }

export function filtrar(questoes: Questao[], respostas: Resposta[], f: Filtros, ex: Exclusoes): { lista: Questao[]; ineditas: number } {
  const vis = vistos(respostas)
  const erradas = new Set(respostas.filter(r => !r.acerto).map(r => r.questao_id))
  let l = questoes.filter(q => elegivel(q, ex))
  if (f.concurso) l = l.filter(q => q.serve_para.includes(f.concurso!))
  if (f.banca) l = l.filter(q => q.banca === f.banca)
  if (f.disciplina) l = l.filter(q => q.disciplina === f.disciplina)
  if (f.assunto) l = l.filter(q => q.assunto === f.assunto)
  if (f.ano) l = l.filter(q => q.ano === f.ano)
  if (f.dificuldade) l = l.filter(q => q.dificuldade === f.dificuldade)
  if (f.pegadinha) l = l.filter(q => q.pegadinha === f.pegadinha)
  if (f.soErradas) l = l.filter(q => erradas.has(q.id))
  if (f.nuncaVi) l = l.filter(q => !vis.has(q.id))
  const novas = l.filter(q => !vis.has(q.id))
  const velhas = l.filter(q => vis.has(q.id)).sort((a, b) => vis.get(a.id)!.ultimo.localeCompare(vis.get(b.id)!.ultimo))
  return { lista: misturar([...embaralharCom(novas, novas.length), ...velhas]), ineditas: novas.length }
}

// ---------- simulados ----------
export interface PlanoSimulado { questoes: { questao: Questao; bloco: string; disciplina: string; repetida: boolean }[]; repetidas: number; faltaram: number; cotas: Record<string, Record<string, number>>; outraBanca: number }

export function montarSimulado(c: Concurso, n: number, questoes: Questao[], respostas: Resposta[], ex: Exclusoes, semente = 0, apenas?: Set<string>): PlanoSimulado {
  const vis = vistos(respostas)
  // como na prova: múltipla escolha de 5 alternativas; a banca da prova primeiro, depois outra banca (contada)
  const ativos = questoes.filter(q => (apenas ? apenas.has(q.id) : elegivel(q, ex, 'simulado') && q.formato === 'multipla_5') && q.formato !== 'certo_errado')
  const daBanca = (q: Questao) => q.banca === c.banca.valor
  const cotaBloco = maiorResto(c.objetiva.blocos.map(b => ({ id: b.id, peso: b.questoes })), n, semente)
  const usados = new Set<string>()
  const out: PlanoSimulado['questoes'] = []
  const cotas: Record<string, Record<string, number>> = {}
  let faltaram = 0
  for (const b of c.objetiva.blocos) {
    const cotaDisc = maiorResto(b.disciplinas.map(d => ({ id: d.id, peso: d.questoes })), cotaBloco[b.id], semente)
    cotas[b.id] = cotaDisc
    let sobraBloco = 0
    for (const d of b.disciplinas) {
      const cand = ativos.filter(q => d.base.includes(q.disciplina) && q.serve_para.includes(c.id) && !usados.has(q.id))
      const novas = embaralharCom(cand.filter(q => !vis.has(q.id)), semente + 7)
      const velhas = cand.filter(q => vis.has(q.id)).sort((x, y) => vis.get(x.id)!.ultimo.localeCompare(vis.get(y.id)!.ultimo))
      // inéditas da banca da prova > inéditas de outra banca > repetidas da banca > repetidas de outra
      const esc = [...novas.filter(daBanca), ...novas.filter(q => !daBanca(q)), ...velhas.filter(daBanca), ...velhas.filter(q => !daBanca(q))].slice(0, cotaDisc[d.id])
      esc.forEach(q => { usados.add(q.id); out.push({ questao: q, bloco: b.id, disciplina: d.id, repetida: vis.has(q.id) }) })
      sobraBloco += cotaDisc[d.id] - esc.length
    }
    // falta questão numa disciplina: completa com outras do mesmo bloco
    if (sobraBloco > 0) {
      const bases = new Set(b.disciplinas.flatMap(d => d.base))
      const extra = ativos.filter(q => bases.has(q.disciplina) && q.serve_para.includes(c.id) && !usados.has(q.id))
        .sort((x, y) => Number(vis.has(x.id)) - Number(vis.has(y.id)) || Number(!daBanca(x)) - Number(!daBanca(y)))
      for (const q of extra) {
        if (sobraBloco <= 0) break
        const d = b.disciplinas.find(d => d.base.includes(q.disciplina))!
        usados.add(q.id); out.push({ questao: q, bloco: b.id, disciplina: d.id, repetida: vis.has(q.id) }); sobraBloco--
      }
      faltaram += sobraBloco
    }
  }
  return { questoes: out, repetidas: out.filter(x => x.repetida).length, faltaram, cotas, outraBanca: apenas ? 0 : out.filter(x => !daBanca(x.questao)).length }
}

// ---------- avaliações de evolução (seção 8.1) ----------
/** Todas as disciplinas das três provas. */
export function disciplinasAvaliacao(): string[] {
  const s = new Set<string>()
  for (const c of CONFIG.concursos) disciplinasDoConcurso(c).forEach(d => s.add(d))
  return [...s].sort()
}

/** 60 questões inéditas, mesma distribuição por disciplina e por dificuldade em todas as avaliações. */
export function montarAvaliacao(questoes: Questao[], respostas: Resposta[], ex: Exclusoes, total = 60): { ids: string[]; cotas: Record<string, number>; faltaram: number; outraBanca: number } {
  const vis = vistos(respostas)
  const discs = disciplinasAvaliacao()
  const cotas = maiorResto(discs.map(d => ({ id: d, peso: 1 })), total, 0)
  const ids: string[] = []
  let faltaram = 0, outraBanca = 0
  for (const d of discs) {
    // bancas das provas que cobram a disciplina vêm primeiro; outra banca só de 5 alternativas, e é contada
    const bancasD = new Set(CONFIG.concursos.filter(c => disciplinasDoConcurso(c).includes(d)).map(c => c.banca.valor))
    const todas = questoes.filter(q => q.disciplina === d && q.formato === 'multipla_5' && elegivel(q, ex, 'avaliacao') && !ex.reservadas.has(q.id) && !vis.has(q.id))
    const cand = [...todas.filter(q => bancasD.has(q.banca)), ...todas.filter(q => !bancasD.has(q.banca))]
    // mesma mistura de dificuldade: alterna fácil, média e difícil
    const fac = cand.filter(q => q.dificuldade <= 2), med = cand.filter(q => q.dificuldade === 3), dif = cand.filter(q => q.dificuldade >= 4)
    const filas = [med, fac, dif]
    const esc: Questao[] = []
    let i = 0
    while (esc.length < cotas[d] && filas.some(f => f.length)) { const f = filas[i % 3]; i++; const q = f.shift(); if (q) esc.push(q) }
    esc.forEach(q => ids.push(q.id))
    outraBanca += esc.filter(q => !bancasD.has(q.banca)).length
    faltaram += cotas[d] - esc.length
  }
  return { ids, cotas, faltaram, outraBanca }
}
