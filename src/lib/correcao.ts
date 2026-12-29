// Correção de redação (seções 7.1 a 7.4): pedido para o Claude e leitura do JSON de volta.
// Regra que não pode falhar: nenhuma referência aparece sem estar no banco de repertório conferido.
import { RUBRICAS, notaTexto, type Rubrica } from './nota'
import type { Correcao, Redacao, Repertorio, TemaRedacao } from './tipos'

export interface Modelo {
  id: string; tipo: string; uso?: 'redacao' | 'discursiva'; banca: string; ano?: number | string; tema: string; texto: string
  nota: number | null; nota_max: number | null; autor?: string | null; cargo?: string | null
  comentario_oficial?: string | null; fonte_descricao: string; fonte_url: string
}

export interface Calibracao {
  rubrica: string; n: number; diferenca_media_absoluta: number; percentual_da_nota_max: number; feita_em: string
  observacoes?: string | null; ajustes?: string | null
}

/** Escolhe as referências do pedido: uma redação nota 1000 do Enem (varia com a redação) e,
 *  se houver, um espelho oficial de redação da mesma banca. Padrões de questão técnica ficam de fora. */
export function escolherReferencias(modelos: Modelo[], rubricaId: string, redacaoId: string): { modelo: Modelo | null; espelho: Modelo | null } {
  const mil = modelos.filter(m => m.tipo === 'enem_1000' && m.nota === 1000).sort((a, b) => a.id.localeCompare(b.id))
  let h = 0
  for (const ch of redacaoId) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  const banca = RUBRICAS[rubricaId]?.banca
  const espelhos = modelos.filter(m => m.tipo === 'padrao_resposta' && m.uso === 'redacao' && m.banca === banca).sort((a, b) => a.id.localeCompare(b.id))
  return { modelo: mil.length ? mil[h % mil.length] : null, espelho: espelhos.length ? espelhos[h % espelhos.length] : null }
}

/** Margem de calibração a mostrar ao lado da nota, na escala da rubrica escolhida. */
export function margemCalibracao(cal: Calibracao[] | null | undefined, rubricaId: string): { texto: string; medida: boolean; liberada: boolean } {
  const r = RUBRICAS[rubricaId]
  const propria = cal?.find(c => c.rubrica === rubricaId && c.n >= 10)
  if (propria) {
    const m = (propria.percentual_da_nota_max / 100) * r.max
    return { texto: `margem de calibração ±${fmt(m)} (${fmt(propria.percentual_da_nota_max)}% da nota máxima, ${propria.n} textos de nota conhecida)`, medida: true, liberada: true }
  }
  const enem = cal?.find(c => c.rubrica === 'enem' && c.n >= 10)
  if (enem) {
    const m = (enem.percentual_da_nota_max / 100) * r.max
    return {
      texto: `margem estimada ±${fmt(m)}: medida na rubrica do Enem (${enem.n} textos de nota conhecida, erro médio de ${fmt(enem.percentual_da_nota_max)}% da nota máxima); a rubrica ${r.banca === 'Enem' ? 'do Enem' : 'desta banca'} não tem 10 textos públicos de nota conhecida para medir à parte`,
      medida: false, liberada: true
    }
  }
  return { texto: 'sem calibração: a base de calibração ainda não foi baixada', medida: false, liberada: false }
}

const fmt = (n: number) => (Math.round(n * 100) / 100).toLocaleString('pt-BR')

export function paragrafos(texto: string): string[] {
  return texto.split(/\n\s*\n|\n/).map(p => p.trim()).filter(Boolean)
}

const ORIENTACAO_BANCA: Record<string, string> = {
  'fcc-dpepb': 'Tema geral (FCC): avalie o recorte do tema, a posição crítica, a interpretação crítica dos textos de apoio (penalize paráfrase deles) e a progressão. O edital avisa que o texto pode ser prejudicado se se detiver predominantemente em citação de autores consagrados e produtos culturais. A conclusão deve se ligar aos argumentos, sem se reduzir a propostas de solução desarticuladas. Fórmulas prontas que servem a qualquer tema devem ser apontadas.',
  'quadrix-crcpe': 'Tema técnico (Quadrix, CRC-PE): o conteúdo pesa 7 dos 10 pontos (CAC com peso 7,5). Verifique item por item se o comando foi atendido, se o conceito está certo e se a norma aplicável foi citada corretamente, com exemplo da administração pública. Lei e conceito rendem mais que filosofia aqui; citação literária no lugar do conteúdo pedido não pontua, e a correção deve dizer isso.',
  'fgv-bacen': 'FGV (Banco Central): abordagem do tema (argumentos convenientes, aspectos mais importantes, dentro do perfil esperado do cargo) e progressão (coesão e coerência entre parágrafos). Abordagem tangencial, parcial ou diluída em divagações e colagem de textos prejudicam a nota proporcionalmente. Seleção vocabular: −0,6 por erro (máx. 6). Norma culta: −1,2 por erro (máx. 12). Conte os erros e mostre a conta.',
  'enem': 'Enem (treino): cinco competências de 0 a 200 (níveis 0, 40, 80, 120, 160, 200). Em concurso a proposta de intervenção completa não é obrigatória; aqui, no modo Enem, ela vale a C5.'
}

const REGRA_LINHAS: Record<string, string> = {
  'fcc-dpepb': 'Até 7 linhas = nota zero. Fora de 20 a 30 linhas perde pontos no critério Tema (item 14.10).',
  'quadrix-crcpe': 'Menos de 20 linhas = nota zero (item 12.3.4.5, e).',
  'fgv-bacen': 'O texto deve ter de 20 a 30 linhas (item 11.1). Fuga ao tema = zero.',
  'enem': 'Até 7 linhas = texto insuficiente (nota zero).'
}

function resumoRubrica(r: Rubrica): string {
  return [
    `Rubrica: ${r.nome}. Nota máxima ${r.max}${r.minimo != null ? `, mínimo para aprovação ${r.minimo}` : ''}.`,
    `Fórmula: ${r.formula}`,
    ...r.criterios.map(c => `- "${c.id}": ${c.nome}, de 0 a ${c.max}${c.peso ? ` (peso ${c.peso})` : ''}${c.desconto_por_erro ? `, desconto de ${c.desconto_por_erro} por erro` : ''}. ${c.descricao}`),
    `Fonte da rubrica: ${r.fonte}`
  ].join('\n')
}

function linhaRepertorio(x: Repertorio): string {
  const quem = [x.autor, x.obra].filter(Boolean).join(', ')
  const cit = x.citacao ? ` | trecho literal conferido (${x.capitulo ?? 's/ capítulo'}): "${x.citacao}"` : ''
  return `- [${x.id}] (${x.area}; ${x.tipo}${x.protegida ? '; obra protegida: só paráfrase' : ''}) ${quem ? quem + ': ' : ''}${x.ideia}${cit} | serve para: ${x.temas.join(', ')}`
}

export interface DadosPedido {
  redacao: Redacao
  tema: TemaRedacao
  repertorio: Repertorio[]
  recentes: string[] // ids de repertório sugeridos nas últimas cinco redações
  modelo?: Modelo | null
  espelho?: Modelo | null
  ajusteCalibracao?: string | null
  caracteresPorLinha: number
  linhas: number
}

/** Monta o pedido completo do modo "Copiar para o Claude" (seção 7.4, item 2). */
export function montarPedido(d: DadosPedido): string {
  const r = RUBRICAS[d.redacao.rubrica]
  const pars = paragrafos(d.redacao.texto)
  const exemploCrit = r.criterios.map(c => `{ "id": "${c.id}", "nota": 0, "descontos": [{ "motivo": "...", "trecho": "trecho exato do texto" }] }`).join(',\n      ')
  return `Você é examinador de prova discursiva de concurso. Corrija a redação abaixo com o rigor de um examinador da banca, sem elogio vazio. Responda SOMENTE com um JSON válido, no formato pedido no fim, sem texto antes ou depois.

## Tema (${d.tema.origem === 'oficial' ? 'proposta oficial' : 'tema inspirado no estilo da banca, não oficial'})
${d.tema.titulo}
${d.tema.proposta}
${(d.tema.textos_apoio ?? []).map((t, i) => `Texto de apoio ${i + 1}:\n${t}`).join('\n\n')}
${d.tema.fonte ? `Fonte: ${d.tema.fonte.descricao}${d.tema.fonte.url ? ' — ' + d.tema.fonte.url : ''}` : ''}

## Redação do candidato (${pars.length} parágrafos, cerca de ${d.linhas} linhas de ${d.caracteresPorLinha} caracteres${d.redacao.manuscrita ? '; transcrita de manuscrito e conferida pelo candidato' : ''})
${pars.map((p, i) => `[§${i + 1}] ${p}`).join('\n\n')}

## Régua: duas medidas separadas
1. NOTA DA BANCA (estimada): siga só a rubrica abaixo. É a que vale para a projeção.
${resumoRubrica(r)}
${REGRA_LINHAS[r.id] ?? ''}
${ORIENTACAO_BANCA[r.id] ?? ''}
2. DISTÂNCIA DO NÍVEL MÁXIMO: o que separa o texto de uma redação nota 1000 do Enem ou de nota máxima em concurso, ponto a ponto. Do Enem nota 1000 aproveite: tese clara, projeto de texto, repertório ligado ao argumento, coesão entre parágrafos (a proposta de intervenção completa não é obrigatória em concurso, só se o comando pedir). De concurso de tema geral: recorte, posição crítica, uso dos textos de apoio, progressão. De concurso de tema técnico: resposta a cada item do comando, conceito certo, norma aplicável, exemplo da administração pública.
${d.modelo ? `
Referência de nível máximo, só para calibrar o seu nível de exigência (NÃO reproduza trechos dela como sugestão de texto):
Redação nota ${d.modelo.nota}/${d.modelo.nota_max} do Enem — ${d.modelo.fonte_descricao} (${d.modelo.fonte_url}); tema: ${d.modelo.tema}.
${d.modelo.texto}
${d.modelo.comentario_oficial ? `Comentário oficial: ${d.modelo.comentario_oficial}` : ''}` : ''}
${d.espelho ? `
Espelho oficial de correção de redação da banca (critérios e pontuação; não é texto de candidato) — ${d.espelho.fonte_descricao} (${d.espelho.fonte_url}); ${d.espelho.tema}${d.espelho.nota_max ? `; máximo ${d.espelho.nota_max} pontos` : ''}:
${d.espelho.texto}` : ''}
${d.ajusteCalibracao ? `
Ajuste de calibração (medido comparando correções às cegas com notas oficiais): ${d.ajusteCalibracao}` : ''}

## O que entregar, nesta ordem
1. Nota por critério e total, com o motivo de cada desconto e o trecho exato que o causou.
2. Texto comentado, parágrafo por parágrafo: o que funcionou, o que enfraqueceu e uma versão melhorada do trecho, preservando a voz do candidato (não reescreva no seu estilo).
3. "Aqui cabia...": de 3 a 5 sugestões de repertório, cada uma presa a um parágrafo e a uma frase exata do texto ("depois_de"). Regras obrigatórias:
   - Use SOMENTE referências da lista "Banco de repertório conferido" abaixo, pelo id. Nunca invente citação, trecho, autor, obra, dado ou capítulo, e não use referência de fora da lista.
   - Trecho entre aspas só se a lista trouxer o trecho literal conferido; senão é paráfrase (tipo "parafrase"). Obra protegida: só paráfrase.
   - Não repita estas referências, já sugeridas nas últimas cinco redações: ${d.recentes.length ? d.recentes.join(', ') : '(nenhuma)'}.
   - Evite "repertório de bolso" (referência decorada que serve a qualquer tema). Se o parágrafo já está bom, não force: repertório a mais piora o texto. Se sugerir menos de 3, explique em "aqui_cabia_menos_motivo".
   - "como_encaixar": uma frase pronta de exemplo, no tom do texto do candidato.
4. Se o candidato citou algo errado (autor, obra, lei, dado), aponte em "citacoes_erradas" com destaque: citação errada custa mais que citação ausente.
5. Argumentos que faltaram: de 3 a 5 ângulos do tema não explorados (econômico, jurídico, histórico, ético, social, administrativo), cada um com uma frase de como entraria.
6. Erros de língua: trecho, correção e regra em uma linha.
7. Três prioridades para a próxima redação.
8. Exercício imediato: escolha o parágrafo mais fraco e dê a instrução para reescrevê-lo usando uma das sugestões.

## Banco de repertório conferido (use só estes ids)
${d.repertorio.map(linhaRepertorio).join('\n')}

## Formato da resposta (JSON)
{
  "criterios": [
      ${exemploCrit}
  ],
  "distancia_nivel_maximo": [{ "ponto": "...", "o_que_falta": "..." }],
  "paragrafos": [{ "n": 1, "funcionou": "...", "enfraqueceu": "...", "versao_melhorada": "..." }],
  "aqui_cabia": [{ "paragrafo": 2, "depois_de": "frase exata do texto", "repertorio_id": "id da lista", "por_que_agrega": "...", "como_encaixar": "...", "tipo": "parafrase" }],
  "aqui_cabia_menos_motivo": null,
  "citacoes_erradas": [{ "trecho": "...", "problema": "...", "correcao": "..." }],
  "argumentos_faltantes": [{ "angulo": "jurídico", "como_entraria": "..." }],
  "erros_lingua": [{ "trecho": "...", "correcao": "...", "regra": "..." }],
  "prioridades": ["...", "...", "..."],
  "exercicio": { "paragrafo": 3, "instrucao": "..." }
}
Os ids de "criterios" são exatamente: ${r.criterios.map(c => c.id).join(', ')}. Notas em número (use ponto decimal), dentro do máximo de cada critério. Não inclua o total: o portal calcula pela fórmula do edital.`
}

export interface Leitura { correcao: Omit<Correcao, 'id' | 'device' | 'criado_em' | 'atualizado_em' | 'redacao_id' | 'modo'> | null; erros: string[]; avisos: string[] }

/** Extrai o primeiro objeto JSON de um texto colado (aceita cercas ```json). */
export function extrairJSON(txt: string): any {
  const s = txt.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '')
  const i = s.indexOf('{'), j = s.lastIndexOf('}')
  if (i < 0 || j < i) throw new Error('Não encontrei um objeto JSON no texto colado.')
  return JSON.parse(s.slice(i, j + 1))
}

const lista = (v: any) => (Array.isArray(v) ? v : [])
const str = (v: any) => (typeof v === 'string' ? v.trim() : v == null ? '' : String(v))

/**
 * Lê o JSON da correção, confere com a rubrica e com o banco de repertório.
 * Sugestões fora do banco, repetidas ou presas a um trecho que não existe no texto são descartadas e listadas.
 */
export function lerCorrecao(txt: string, redacao: Redacao, repertorio: Repertorio[], recentes: string[]): Leitura {
  const erros: string[] = [], avisos: string[] = []
  let j: any
  try { j = extrairJSON(txt) } catch (e: any) { return { correcao: null, erros: ['JSON inválido: ' + e.message], avisos } }
  const r = RUBRICAS[redacao.rubrica]
  const crit = lista(j.criterios)
  const criterios = r.criterios.map(c => {
    const v = crit.find((x: any) => x?.id === c.id)
    if (!v) { erros.push(`Falta a nota do critério "${c.id}" (${c.nome}).`); return { id: c.id, nome: c.nome, nota: 0, max: c.max, descontos: [] } }
    let n = Number(String(v.nota).replace(',', '.'))
    if (!Number.isFinite(n)) { erros.push(`Nota inválida no critério "${c.id}".`); n = 0 }
    if (n < 0 || n > c.max + 1e-9) { avisos.push(`A nota de "${c.nome}" (${n}) estava fora de 0 a ${c.max} e foi ajustada.`); n = Math.max(0, Math.min(c.max, n)) }
    return { id: c.id, nome: c.nome, nota: n, max: c.max, descontos: lista(v.descontos).map((d: any) => ({ motivo: str(d?.motivo), trecho: str(d?.trecho) })).filter((d: any) => d.motivo) }
  })
  const notas = Object.fromEntries(criterios.map(c => [c.id, c.nota]))
  const total = notaTexto(r.id, notas)

  const textoNorm = norm(redacao.texto)
  const pars = paragrafos(redacao.texto)
  const ids = new Map(repertorio.map(x => [x.id, x]))
  const descartadas: string[] = []
  const vistos = new Set<string>()
  const aqui = lista(j.aqui_cabia).flatMap((a: any) => {
    const id = str(a?.repertorio_id)
    const ref = ids.get(id)
    if (!ref) { descartadas.push(`"${id || str(a?.cabia) || 'sem id'}": não está no banco de repertório conferido.`); return [] }
    if (recentes.includes(id)) { descartadas.push(`"${id}": já foi sugerida nas últimas cinco redações.`); return [] }
    if (vistos.has(id)) return []
    const depois = str(a?.depois_de)
    if (!depois) { descartadas.push(`"${id}": não veio presa a um trecho do texto.`); return [] }
    if (!textoNorm.includes(norm(depois).slice(0, 60))) { descartadas.push(`"${id}": o trecho "${depois.slice(0, 60)}" não foi encontrado no texto.`); return [] }
    vistos.add(id)
    let p = Math.round(Number(a?.paragrafo))
    if (!(p >= 1 && p <= pars.length)) p = Math.max(1, pars.findIndex(x => norm(x).includes(norm(depois).slice(0, 60))) + 1)
    const tipo: 'parafrase' | 'citacao' = a?.tipo === 'citacao' && ref.citacao && !ref.protegida ? 'citacao' : 'parafrase'
    return [{ paragrafo: p, depois_de: depois, repertorio_id: id, por_que_agrega: str(a?.por_que_agrega), como_encaixar: str(a?.como_encaixar), tipo }]
  })
  const motivoMenos = str(j.aqui_cabia_menos_motivo) || null
  if (aqui.length > 5) { avisos.push('Vieram mais de 5 sugestões de repertório; ficaram as 5 primeiras.'); aqui.length = 5 }
  if (aqui.length < 3 && !motivoMenos) avisos.push(`Só ${aqui.length} sugestão(ões) de repertório válida(s) e nenhuma explicação para menos de 3.`)
  const prioridades = lista(j.prioridades).map(str).filter(Boolean).slice(0, 3)
  if (prioridades.length < 3) avisos.push('Vieram menos de três prioridades.')
  const ex = j.exercicio ?? {}
  let exP = Math.round(Number(ex.paragrafo))
  if (!(exP >= 1 && exP <= pars.length)) { exP = 1; if (pars.length) avisos.push('O exercício não indicou um parágrafo válido; ficou o 1º.') }

  if (erros.length) return { correcao: null, erros, avisos }
  return {
    erros, avisos,
    correcao: {
      rubrica: r.id, criterios, total, max: r.max,
      distancia_nivel_maximo: lista(j.distancia_nivel_maximo).map((x: any) => ({ ponto: str(x?.ponto), o_que_falta: str(x?.o_que_falta) })).filter((x: any) => x.ponto || x.o_que_falta),
      paragrafos: lista(j.paragrafos).map((x: any) => ({ n: Math.round(Number(x?.n)) || 0, funcionou: str(x?.funcionou), enfraqueceu: str(x?.enfraqueceu), versao_melhorada: str(x?.versao_melhorada) })).filter((x: any) => x.n >= 1),
      aqui_cabia: aqui,
      aqui_cabia_menos_motivo: aqui.length < 3 ? (motivoMenos ?? (descartadas.length ? 'Algumas sugestões foram descartadas por não estarem no banco conferido ou por repetição.' : null)) : null,
      argumentos_faltantes: lista(j.argumentos_faltantes).map((x: any) => ({ angulo: str(x?.angulo), como_entraria: str(x?.como_entraria) })).filter((x: any) => x.angulo).slice(0, 5),
      erros_lingua: lista(j.erros_lingua).map((x: any) => ({ trecho: str(x?.trecho), correcao: str(x?.correcao), regra: str(x?.regra) })).filter((x: any) => x.trecho),
      citacoes_erradas: lista(j.citacoes_erradas).map((x: any) => ({ trecho: str(x?.trecho), problema: str(x?.problema), correcao: str(x?.correcao) })).filter((x: any) => x.trecho),
      prioridades,
      exercicio: { paragrafo: exP, instrucao: str(ex.instrucao) },
      exercicio_resposta: null,
      descartadas
    }
  }
}

function norm(s: string) {
  return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[“”"'‘’«»]/g, '').replace(/\s+/g, ' ').trim()
}

// ---------- Exercício imediato (7.2, item 7) ----------
export function montarPedidoExercicio(original: string, nova: string, instrucao: string, tema: TemaRedacao, rubricaId: string): string {
  const r = RUBRICAS[rubricaId]
  return `Você é examinador de redação de concurso (${r.nome}). O candidato reescreveu um parágrafo da redação sobre "${tema.titulo}" seguindo esta instrução: "${instrucao}".
Compare as duas versões com rigor, sem elogio vazio. Responda SOMENTE com JSON válido:
{ "melhorou": true, "avaliacao": "2 a 4 frases: o que melhorou, o que ainda falta, e se a instrução foi cumprida", "erros_lingua": [{ "trecho": "...", "correcao": "...", "regra": "..." }] }

Versão original:
${original}

Versão nova:
${nova}`
}

export function lerExercicio(txt: string): { melhorou: boolean | null; avaliacao: string; erros: { trecho: string; correcao: string; regra: string }[] } {
  const j = extrairJSON(txt)
  if (!str(j.avaliacao)) throw new Error('Faltou o campo "avaliacao".')
  return {
    melhorou: typeof j.melhorou === 'boolean' ? j.melhorou : null,
    avaliacao: str(j.avaliacao),
    erros: lista(j.erros_lingua).map((x: any) => ({ trecho: str(x?.trecho), correcao: str(x?.correcao), regra: str(x?.regra) })).filter((x: any) => x.trecho)
  }
}

/** Ids de repertório sugeridos nas últimas cinco redações corrigidas (para não repetir). */
export function repertorioRecente(correcoes: Correcao[], redacoes: Redacao[], excetoRedacao?: string): string[] {
  const quando = new Map(redacoes.map(r => [r.id, r.criado_em]))
  const ult = correcoes.filter(c => c.redacao_id !== excetoRedacao)
    .sort((a, b) => (quando.get(b.redacao_id) ?? b.criado_em).localeCompare(quando.get(a.redacao_id) ?? a.criado_em))
  const porRed = new Map<string, Correcao>()
  for (const c of ult) if (!porRed.has(c.redacao_id)) porRed.set(c.redacao_id, c)
  return [...new Set([...porRed.values()].slice(0, 5).flatMap(c => c.aqui_cabia.map(a => a.repertorio_id)))]
}

/** A correção mais recente de cada redação. */
export function ultimaCorrecao(correcoes: Correcao[], redacaoId: string): Correcao | null {
  return correcoes.filter(c => c.redacao_id === redacaoId).sort((a, b) => b.atualizado_em.localeCompare(a.atualizado_em))[0] ?? null
}
