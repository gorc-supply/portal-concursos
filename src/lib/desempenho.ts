// Dados e frases de conclusão dos 8 gráficos da seção 8.2, com as regras de honestidade da 8.3:
// só primeiras tentativas, quantidade ao lado do percentual, "poucos dados" abaixo de 20 respostas.
import { CONFIG, nomeDisciplina, type Concurso } from './config'
import { MIN_RESPOSTAS, notaProjetada, porDisciplina, primeiras, semanaDe, taxa, type Taxa } from './estatistica'
import { RUBRICAS } from './nota'
import { dataBR, diaRecife, somarDias } from './tempo'
import type { Correcao, Redacao, Resposta } from './tipos'

const pct = (t: Taxa) => (t.pct == null ? null : Math.round(t.pct * 100))
const fmtP = (t: Taxa) => `${pct(t) ?? 0}% (${t.acertos} de ${t.n})`

/** Mínimo de cada prova, em % de acerto da objetiva (para a linha do gráfico). */
export function minimoPct(c: Concurso): number {
  const r = c.regra_nota as any
  if (r.minimo_objetiva != null && r.maximo_objetiva) return Math.round((r.minimo_objetiva / r.maximo_objetiva) * 100)
  if (r.minimo_acertos_bloco) {
    const soma = Object.values(r.minimo_acertos_bloco as Record<string, number>).reduce((s, v) => s + v, 0)
    return Math.round((soma / c.objetiva.questoes) * 100)
  }
  return 0
}

function semanas(hoje: string, n: number): string[] {
  const ini = semanaDe(hoje)
  return Array.from({ length: n }, (_, i) => somarDias(ini, -7 * (n - 1 - i)))
}

// 1. Linha: acerto por semana com o mínimo de cada prova
export function g1Semanal(rs: Resposta[], hoje = diaRecife(), n = 12) {
  const p = primeiras(rs)
  const ss = semanas(hoje, n)
  const dados = ss.map(s => {
    const da = p.filter(r => semanaDe(r.dia) === s)
    const t = taxa(da.filter(r => r.acerto).length, da.length)
    return { semana: dataBR(s).slice(0, 5), inicio: s, pct: pct(t), n: t.n, acertos: t.acertos }
  })
  const minimos = CONFIG.concursos.map(c => ({ id: c.id, sigla: c.sigla, pct: minimoPct(c) }))
  const com = dados.filter(d => d.n > 0)
  let frase: string
  if (!com.length) frase = 'Poucos dados: nenhuma resposta nas últimas semanas.'
  else {
    const u = com[com.length - 1]
    const tot = com.reduce((s, d) => s + d.n, 0)
    if (tot < MIN_RESPOSTAS) frase = `Poucos dados: ${tot} respostas no período.`
    else {
      const abaixo = minimos.filter(m => (u.pct ?? 0) < m.pct).map(m => m.sigla)
      frase = `Semana de ${u.semana}: ${u.pct}% (${u.acertos} de ${u.n}). ${abaixo.length ? `Abaixo do mínimo de ${abaixo.join(' e ')}.` : 'Acima do mínimo das três provas.'} Atingir o mínimo não é ser classificado.`
    }
  }
  return { dados, minimos, frase }
}

// 2. Barras horizontais: acerto por disciplina, da mais fraca para a mais forte
export function g2Disciplinas(rs: Resposta[]) {
  const pd = porDisciplina(primeiras(rs))
  const dados = [...pd].map(([d, t]) => ({ id: d, nome: nomeDisciplina(d), pct: pct(t) ?? 0, n: t.n, acertos: t.acertos, poucos: t.n < MIN_RESPOSTAS }))
    .sort((a, b) => (a.poucos === b.poucos ? a.pct - b.pct : a.poucos ? 1 : -1))
  const ok = dados.filter(d => !d.poucos)
  const frase = ok.length
    ? `${ok[0].nome} é seu ponto mais fraco: ${ok[0].acertos} de ${ok[0].n}.${ok.length > 1 ? ` O mais forte é ${ok[ok.length - 1].nome}: ${ok[ok.length - 1].acertos} de ${ok[ok.length - 1].n}.` : ''}`
    : `Poucos dados: nenhuma disciplina tem ${MIN_RESPOSTAS} respostas ainda.`
  return { dados, frase }
}

// 3. Mapa de calor: assunto por semana
export function g3Calor(rs: Resposta[], hoje = diaRecife(), n = 8, maxAssuntos = 12) {
  const p = primeiras(rs).filter(r => r.assunto)
  const ss = semanas(hoje, n)
  const cont = new Map<string, number>()
  for (const r of p) cont.set(r.assunto, (cont.get(r.assunto) ?? 0) + 1)
  const assuntos = [...cont].sort((a, b) => b[1] - a[1]).slice(0, maxAssuntos).map(([a]) => a)
  const disc = new Map(p.map(r => [r.assunto, r.disciplina]))
  const linhas = assuntos.map(a => ({
    assunto: a, disciplina: disc.get(a) ?? '',
    celulas: ss.map(s => { const da = p.filter(r => r.assunto === a && semanaDe(r.dia) === s); return taxa(da.filter(r => r.acerto).length, da.length) }),
    total: (() => { const da = p.filter(r => r.assunto === a); return taxa(da.filter(r => r.acerto).length, da.length) })()
  }))
  const comDados = linhas.filter(l => l.total.n >= MIN_RESPOSTAS).sort((a, b) => (a.total.pct ?? 0) - (b.total.pct ?? 0))
  const frase = comDados.length
    ? `Assunto mais fraco com dados suficientes: ${comDados[0].assunto} (${nomeDisciplina(comDados[0].disciplina)}), ${fmtP(comDados[0].total)}.`
    : `Poucos dados: nenhum assunto tem ${MIN_RESPOSTAS} respostas ainda.`
  return { semanas: ss.map(s => dataBR(s).slice(0, 5)), linhas, frase }
}

// 4. Linha: nota projetada em cada concurso (janela das últimas 8 semanas até o fim de cada semana)
export function g4Projecao(rs: Resposta[], hoje = diaRecife(), n = 8) {
  const ss = semanas(hoje, n)
  const dados = ss.map(s => {
    const fim = somarDias(s, 6), ini = somarDias(s, -7 * 7)
    const janela = rs.filter(r => r.dia >= ini && r.dia <= fim)
    const o: Record<string, any> = { semana: dataBR(s).slice(0, 5) }
    for (const c of CONFIG.concursos) {
      const p = notaProjetada(c, janela)
      o[c.id] = p.n >= MIN_RESPOSTAS && semLacuna(p) ? Math.round((p.resultado.nota / p.resultado.maximo) * 100) : null
      o[c.id + '_n'] = p.n
    }
    return o
  })
  const atuais = CONFIG.concursos.map(c => {
    const p = notaProjetada(c, rs.filter(r => r.dia >= somarDias(hoje, -55)))
    return { c, p }
  })
  const frase = atuais.map(({ c, p }) => p.n < MIN_RESPOSTAS
    ? `${c.sigla}: poucos dados (${p.n} respostas).`
    : !semLacuna(p) ? `${c.sigla}: sem respostas em ${lacunas(c, p).join(', ')}; projeção não calculada.`
    : `${c.sigla}: ${fmtNum(p.resultado.nota)} de ${fmtNum(p.resultado.maximo)}${p.resultado.minimo != null ? ` (mínimo ${fmtNum(p.resultado.minimo)})` : ''}, com ${p.n} respostas${p.outrasBancas ? `, ${p.outrasBancas} delas de outras bancas (faltou questão da ${c.banca.valor})` : ''}.`).join(' ')
  return { dados, atuais, frase: frase + ' Nota projetada só com primeiras tentativas; não é chance de aprovação.' }
}
type Proj = ReturnType<typeof notaProjetada>
const semLacuna = (p: Proj) => Object.values(p.detalhe).every(d => d.n > 0)
const lacunas = (c: Concurso, p: Proj) => c.objetiva.blocos.flatMap(b => b.disciplinas).filter(d => !p.detalhe[d.id]?.n).map(d => d.nome)
const fmtNum = (n: number) => (Math.round(n * 100) / 100).toLocaleString('pt-BR')

// 5. Barras: questões por dia e meta
export function g5PorDia(rs: Resposta[], meta: number, hoje = diaRecife(), n = 30) {
  const cont = new Map<string, number>()
  for (const r of rs) if (r.contexto !== 'repertorio') cont.set(r.dia, (cont.get(r.dia) ?? 0) + 1)
  const dados = Array.from({ length: n }, (_, i) => { const d = somarDias(hoje, -(n - 1 - i)); return { dia: dataBR(d).slice(0, 5), questoes: cont.get(d) ?? 0 } })
  const bateu = dados.filter(d => d.questoes >= meta).length
  const total = dados.reduce((s, d) => s + d.questoes, 0)
  return { dados, frase: `Meta de ${meta} por dia batida em ${bateu} dos últimos ${n} dias; ${total} questões no período.` }
}

// 6. Dispersão: tempo por questão e acerto, por disciplina
export function g6Tempo(rs: Resposta[]) {
  const p = primeiras(rs).filter(r => r.tempo_s > 0)
  const m = new Map<string, { a: number; n: number; t: number }>()
  for (const r of p) { const x = m.get(r.disciplina) ?? { a: 0, n: 0, t: 0 }; x.n++; x.t += r.tempo_s; if (r.acerto) x.a++; m.set(r.disciplina, x) }
  const dados = [...m].map(([d, x]) => ({ id: d, nome: nomeDisciplina(d), tempo: Math.round(x.t / x.n), pct: Math.round((x.a / x.n) * 100), n: x.n, acertos: x.a }))
  const ok = dados.filter(d => d.n >= MIN_RESPOSTAS)
  let frase = `Poucos dados: nenhuma disciplina tem ${MIN_RESPOSTAS} respostas com tempo.`
  if (ok.length) {
    const lenta = [...ok].sort((a, b) => b.tempo - a.tempo)[0]
    frase = `Mais lenta: ${lenta.nome}, ${lenta.tempo} s por questão, com ${lenta.pct}% de acerto (${lenta.acertos} de ${lenta.n}).`
  }
  return { dados, frase }
}

// 7. Linha: nota das redações por critério (em % do máximo)
export function g7Redacoes(redacoes: Redacao[], correcoes: Correcao[]) {
  const ult = new Map<string, Correcao>()
  for (const c of [...correcoes].sort((a, b) => a.atualizado_em.localeCompare(b.atualizado_em))) ult.set(c.redacao_id, c)
  const lista = redacoes.filter(r => ult.has(r.id)).sort((a, b) => a.criado_em.localeCompare(b.criado_em))
  const porRub = new Map<string, { dia: string; total: number; criterios: Record<string, number> }[]>()
  for (const r of lista) {
    const c = ult.get(r.id)!
    porRub.set(c.rubrica, [...(porRub.get(c.rubrica) ?? []), { dia: dataBR(diaRecife(r.criado_em)).slice(0, 5), total: Math.round((c.total / c.max) * 100), criterios: Object.fromEntries(c.criterios.map(k => [k.id, Math.round((k.nota / k.max) * 100)])) }])
  }
  const series = [...porRub].map(([rid, l]) => ({ rubrica: RUBRICAS[rid], dados: l.map(x => ({ dia: x.dia, total: x.total, ...x.criterios })) }))
  let frase = 'Poucos dados: nenhuma redação corrigida ainda.'
  if (series.length) {
    const s = series.sort((a, b) => b.dados.length - a.dados.length)[0]
    const d = s.dados
    if (d.length < 2) frase = `${d.length} redação corrigida em ${s.rubrica.banca}: ${d[0].total}% do máximo (nota estimada por IA).`
    else {
      const crits = s.rubrica.criterios.map(k => ({ k, v: (d[d.length - 1] as any)[k.id] as number })).sort((a, b) => a.v - b.v)
      frase = `${s.rubrica.banca}: de ${d[0].total}% para ${d[d.length - 1].total}% do máximo em ${d.length} redações. Critério mais fraco na última: ${crits[0].k.nome} (${crits[0].v}%). Notas estimadas por IA.`
    }
  }
  return { series, frase }
}

// 8. Barras empilhadas: motivo dos erros por semana
export const MOTIVOS = [
  { id: 'nao_sabia', nome: 'Não sabia', cor: '#dc2626' },
  { id: 'confundi', nome: 'Confundi', cor: '#d97706' },
  { id: 'li_errado', nome: 'Li errado', cor: '#2563eb' },
  { id: 'faltou_tempo', nome: 'Faltou tempo', cor: '#9333ea' },
  { id: 'sem_motivo', nome: 'Sem motivo marcado', cor: '#64748b' }
]
export function g8Motivos(rs: Resposta[], hoje = diaRecife(), n = 8) {
  const erros = rs.filter(r => !r.acerto && r.contexto !== 'repertorio')
  const ss = semanas(hoje, n)
  const dados = ss.map(s => {
    const o: Record<string, any> = { semana: dataBR(s).slice(0, 5) }
    for (const m of MOTIVOS) o[m.id] = 0
    for (const r of erros) if (semanaDe(r.dia) === s) o[r.motivo_erro ?? 'sem_motivo']++
    return o
  })
  const tot: Record<string, number> = {}
  for (const r of erros) { const k = r.motivo_erro ?? 'sem_motivo'; tot[k] = (tot[k] ?? 0) + 1 }
  const marcados = Object.entries(tot).filter(([k]) => k !== 'sem_motivo').sort((a, b) => b[1] - a[1])
  const nErr = erros.length
  const frase = !nErr ? 'Nenhum erro registrado ainda.'
    : marcados.length ? `Motivo mais comum: ${MOTIVOS.find(m => m.id === marcados[0][0])!.nome}, ${marcados[0][1]} de ${nErr} erros.${(tot.sem_motivo ?? 0) > 0 ? ` ${tot.sem_motivo} sem motivo marcado.` : ''}`
      : `${nErr} erros, nenhum com motivo marcado. Marque o motivo com um toque depois de errar.`
  return { dados, frase }
}
