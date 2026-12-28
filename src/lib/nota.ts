// Regras de nota de cada edital (conferidas em 28/12/2026; ver config/concursos.json).
import type { Concurso } from './config'

export interface AcertoBloco { acertos: number; total: number }
export interface ResultadoObjetiva {
  nota: number // DPE-PB: 0 a 10; CRC-PE: pontos (0 a 60); Banco Central: pontos (0 a 90)
  maximo: number
  minimo: number | null
  aprovado: boolean
  blocos: { id: string; nome: string; acertos: number; total: number; nota: number; minimo: number | null; ok: boolean }[]
  escala: string
}

const r2 = (n: number) => Math.round(n * 100) / 100

/**
 * Nota da objetiva pela regra do edital. Em simulados reduzidos, cada bloco é convertido
 * proporcionalmente para o tamanho da prova real (mesma escala).
 */
export function notaObjetiva(c: Concurso, porBloco: Record<string, AcertoBloco>): ResultadoObjetiva {
  const blocos = c.objetiva.blocos
  if (c.regra_nota.tipo === 'dpe') {
    let soma = 0, pesos = 0
    const det = blocos.map(b => {
      const a = porBloco[b.id] ?? { acertos: 0, total: b.questoes }
      const nb = a.total > 0 ? (a.acertos / a.total) * 10 : 0
      soma += nb * b.peso; pesos += b.peso
      return { id: b.id, nome: b.nome, acertos: a.acertos, total: a.total, nota: r2(nb), minimo: null, ok: true }
    })
    const nota = r2(soma / pesos)
    const min = c.regra_nota.minimo_objetiva as number
    return { nota, maximo: 10, minimo: min, aprovado: nota >= min - 1e-9, blocos: det, escala: '0 a 10' }
  }
  // tipo "pontos": acerto × peso, convertido para o tamanho real do bloco
  let total = 0, maximo = 0
  const minAc = (c.regra_nota.minimo_acertos_bloco ?? {}) as Record<string, number>
  let todosOk = true
  const det = blocos.map(b => {
    const a = porBloco[b.id] ?? { acertos: 0, total: b.questoes }
    const equivalente = a.total > 0 ? (a.acertos / a.total) * b.questoes : 0
    const pts = equivalente * b.peso
    total += pts; maximo += b.questoes * b.peso
    const minimoBloco = minAc[b.id] != null ? (minAc[b.id] * a.total) / b.questoes : null
    const ok = minimoBloco == null || a.acertos >= minimoBloco - 1e-9
    if (!ok) todosOk = false
    return { id: b.id, nome: b.nome, acertos: a.acertos, total: a.total, nota: r2(pts), minimo: minimoBloco == null ? null : r2(minimoBloco), ok }
  })
  const minGeral = (c.regra_nota.minimo_objetiva as number | undefined) ?? null
  const nota = r2(total)
  const aprovado = todosOk && (minGeral == null || nota >= minGeral - 1e-9)
  return { nota, maximo: r2(maximo), minimo: minGeral, aprovado, blocos: det, escala: `0 a ${r2(maximo)} pontos` }
}

// ---------- Rubricas de redação (seção 7.1) ----------
export interface CriterioRubrica { id: string; nome: string; max: number; peso?: number; desconto_por_erro?: number; descricao: string }
export interface Rubrica { id: string; banca: string; nome: string; max: number; minimo: number | null; criterios: CriterioRubrica[]; formula: string; fonte: string }

export const RUBRICAS: Record<string, Rubrica> = {
  'fcc-dpepb': {
    id: 'fcc-dpepb', banca: 'FCC', nome: 'FCC — DPE-PB (Edital 01/2026, item 14.4)', max: 10, minimo: 6,
    formula: 'Soma dos critérios (0 a 10). Até 7 linhas escritas = nota zero; fora de 20 a 30 linhas perde pontos no critério Tema.',
    fonte: 'https://www.concursosfcc.com.br/concursos/dpepb126/edital_de_abertura_dpepb_16_09_2026.pdf',
    criterios: [
      { id: 'recorte', nome: 'Tema: recorte temático', max: 2, descricao: 'Recorte claro do tema proposto.' },
      { id: 'interpretacao', nome: 'Tema: interpretação crítica dos textos de apoio', max: 2, descricao: 'Uso crítico, não cópia, dos textos de apoio.' },
      { id: 'progressao', nome: 'Tema: progressão textual', max: 3, descricao: 'Avanço das ideias, sem repetição nem circularidade.' },
      { id: 'vocabulario', nome: 'Norma-padrão: propriedade vocabular', max: 0.8, descricao: 'Palavra precisa e adequada ao registro formal.' },
      { id: 'coesao', nome: 'Norma-padrão: coesão textual', max: 1.6, descricao: 'Conectivos e retomadas corretos entre frases e parágrafos.' },
      { id: 'morfossintaxe', nome: 'Norma-padrão: morfossintaxe', max: 0.6, descricao: 'Concordância, regência, pontuação, ortografia.' }
    ]
  },
  'quadrix-crcpe': {
    id: 'quadrix-crcpe', banca: 'Quadrix', nome: 'Quadrix — CRC-PE (Edital nº 2 de 21/12/2026, item 12.3.4)', max: 10, minimo: 5,
    formula: '[(CAC × 7,5) + (OT × 1,5) + (DLP × 1)] ÷ 3, cada critério de 0 a 3. Menos de 20 linhas = nota zero.',
    fonte: 'https://anexos-r2.selecao.net.br/uploads/861/concursos/3074/anexos/4cf993fc-0089-40f7-b50c-4d25e41c8298.pdf',
    criterios: [
      { id: 'cac', nome: 'Conteúdo e Atendimento ao Comando (CAC)', max: 3, peso: 7.5, descricao: 'Responde a cada item do comando com conceito certo e norma aplicável.' },
      { id: 'ot', nome: 'Organização Textual (OT)', max: 3, peso: 1.5, descricao: 'Estrutura, paragrafação e encadeamento.' },
      { id: 'dlp', nome: 'Domínio da Modalidade Escrita (DLP)', max: 3, peso: 1, descricao: 'Norma-padrão da língua.' }
    ]
  },
  'fgv-bacen': {
    id: 'fgv-bacen', banca: 'FGV', nome: 'FGV — Banco Central, Técnico (Edital nº 2/2026, item 11.6)', max: 60, minimo: 30,
    formula: 'Soma dos critérios (0 a 60). Seleção vocabular: −0,6 por erro; Norma culta: −1,2 por erro.',
    fonte: 'https://conhecimento.fgv.br/sites/default/files/concursos/edital-tecnico_bcn-2026.pdf',
    criterios: [
      { id: 'abordagem', nome: 'Estrutura textual: abordagem do tema', max: 21, descricao: 'Atende ao tema sem tangenciar; diluição e colagem reduzem a nota.' },
      { id: 'progressao', nome: 'Estrutura textual: progressão textual', max: 21, descricao: 'Ideias que avançam com coesão e coerência.' },
      { id: 'vocabular', nome: 'Correção gramatical: seleção vocabular', max: 6, desconto_por_erro: 0.6, descricao: 'Desconto de 0,6 por erro.' },
      { id: 'norma', nome: 'Correção gramatical: norma culta', max: 12, desconto_por_erro: 1.2, descricao: 'Desconto de 1,2 por erro.' }
    ]
  },
  'enem': {
    id: 'enem', banca: 'Enem', nome: 'Enem — cinco competências (treino opcional)', max: 1000, minimo: null,
    formula: 'Soma das cinco competências, de 0 a 200 cada.',
    fonte: 'https://www.gov.br/inep/pt-br/areas-de-atuacao/avaliacao-e-exames-educacionais/enem/outros-documentos',
    criterios: [
      { id: 'c1', nome: 'C1: domínio da escrita formal', max: 200, descricao: '' },
      { id: 'c2', nome: 'C2: compreensão da proposta e repertório', max: 200, descricao: '' },
      { id: 'c3', nome: 'C3: seleção e organização de argumentos', max: 200, descricao: '' },
      { id: 'c4', nome: 'C4: mecanismos de coesão', max: 200, descricao: '' },
      { id: 'c5', nome: 'C5: proposta de intervenção', max: 200, descricao: '' }
    ]
  }
}

export function rubricaDaBanca(banca: string): Rubrica {
  if (banca === 'FCC') return RUBRICAS['fcc-dpepb']
  if (banca === 'Quadrix') return RUBRICAS['quadrix-crcpe']
  if (banca === 'FGV') return RUBRICAS['fgv-bacen']
  return RUBRICAS.enem
}

/** Nota do texto a partir das notas de cada critério, pela fórmula da rubrica. */
export function notaTexto(rubricaId: string, notas: Record<string, number>): number {
  const r = RUBRICAS[rubricaId]
  if (!r) throw new Error('Rubrica desconhecida: ' + rubricaId)
  const lim = (c: CriterioRubrica) => Math.max(0, Math.min(c.max, notas[c.id] ?? 0))
  if (rubricaId === 'quadrix-crcpe') {
    const soma = r.criterios.reduce((s, c) => s + lim(c) * (c.peso ?? 1), 0)
    return r2(soma / 3)
  }
  return r2(r.criterios.reduce((s, c) => s + lim(c), 0))
}

/** Conta oficial da nota final, para exibição. */
export function notaFinal(c: Concurso, objetiva: number, texto: number | null): { valor: number | null; descricao: string } {
  if (texto == null) return { valor: null, descricao: 'Falta a nota do texto.' }
  if (c.id === 'dpe-pb') return { valor: r2(objetiva + texto), descricao: 'Objetivas (0 a 10) + redação (0 a 10), item 15.1.' }
  if (c.id === 'crc-pe') return { valor: r2(objetiva + texto), descricao: 'Objetiva + discursiva (os títulos, até 10 pontos, não entram aqui).' }
  return { valor: r2(objetiva + texto), descricao: 'Objetiva (até 90) + redação (até 60).' }
}
