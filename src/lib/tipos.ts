// Tipos centrais do portal. Os nomes seguem a seção 9.5 do super prompt.

export type Letra = 'A' | 'B' | 'C' | 'D' | 'E'
export const LETRAS: Letra[] = ['A', 'B', 'C', 'D', 'E']

export type StatusQuestao = 'extraida' | 'validada' | 'revisar' | 'anulada' | 'desatualizada'
export type Formato = 'multipla_5' | 'multipla_4' | 'certo_errado'
export type Origem = 'oficial' | 'ia' | 'prova_em_casa' | 'importada'

export interface BaseLegal { norma: string; dispositivo?: string; url?: string; trecho?: string }

export interface Questao {
  id: string
  origem: Origem
  banca: string
  orgao: string
  cargo: string
  ano: number
  tipo_prova: string
  numero: number
  formato: Formato
  disciplina: string
  assunto: string
  dificuldade: number // 1 a 5
  texto_apoio_id: string | null
  enunciado: string
  imagens: string[]
  alternativas: Partial<Record<Letra, string>> & { C?: string; E?: string }
  gabarito: Letra | 'C' | 'E' | null
  explicacao: {
    correta: string
    curta?: string
    por_alternativa: Partial<Record<Letra, string>>
    base_legal: BaseLegal[]
    calculo?: string[]
  } | null
  pegadinha?: string | null
  serve_para: string[]
  embaralhavel: boolean
  status: StatusQuestao
  fonte: { url_prova: string; url_gabarito: string; sha256: string; baixado_em: string; gabarito_status?: string }
  bloqueada_ate_fim_de?: string | null // id de prova em casa
}

export interface TextoApoio { id: string; titulo?: string; texto: string; linhas?: string[] | null; fonte?: string }

export type Contexto = 'treino' | 'simulado' | 'avaliacao' | 'revisao' | 'certo_errado' | 'repertorio'
export type Confianca = 'certeza' | 'duvida' | 'chute' | null
export type MotivoErro = 'nao_sabia' | 'confundi' | 'li_errado' | 'faltou_tempo' | null

// Registro gravado a cada resposta (tabela "respostas").
export interface Resposta {
  id: string
  device: string
  questao_id: string
  em: string // ISO com fuso
  dia: string // AAAA-MM-DD em America/Recife
  alternativa: string | null // letra ORIGINAL marcada (antes do embaralhamento)
  acerto: boolean
  tempo_s: number
  confianca: Confianca
  contexto: Contexto
  contexto_id?: string | null
  primeira: boolean
  motivo_erro: MotivoErro
  riscadas?: string[] // letras originais eliminadas
  riscou_certa?: boolean
  disciplina: string
  assunto: string
  pegadinha?: string | null
  ia?: boolean
  banca?: string // gravado a partir de 29/12/2026; antes disso sai do prefixo do id da questão
  formato?: Formato
}

export type Participacao = 'a_decidir' | 'presencial' | 'em_casa' | 'nao_vou'

export interface ParticipacaoRegistro {
  id: string
  device: string
  em: string
  concurso: string
  opcao: Participacao
  inscrito: boolean
  pago: boolean
  nao_compareceu?: boolean
}

export interface SimuladoQuestao { questao_id: string; ordem: number; resposta: string | null; marcada: boolean; tempo_s: number; trocas: string[]; repetida: boolean; bloco?: string | null; disciplina?: string | null }

export interface Simulado {
  id: string
  device: string
  criado_em: string
  atualizado_em: string
  concurso: string
  formato: '2h' | '3h' | 'completo' | 'prova_em_casa' | 'avaliacao'
  inicio: string // ISO: o tempo corre a partir daqui, mesmo com o navegador fechado
  duracao_min: number
  questoes: SimuladoQuestao[]
  com_texto: boolean
  redacao_id?: string | null
  tema_id?: string | null
  entregue_em?: string | null
  entrega_automatica?: boolean
  prova_casa_id?: string | null
  avaliacao_id?: string | null
  repetidas?: number
  outra_banca?: number // questões que não são da banca da prova (faltou questão dela)
  desempate?: number
}

export interface Avaliacao {
  id: string
  device: string
  criado_em: string
  atualizado_em: string
  indice: number // 0 = dia 0, 1 = dia 7, 2.. = a cada 28 dias
  previsto_para: string // AAAA-MM-DD
  questoes: string[]
  outra_banca?: number
  simulado_id?: string | null
  concluida_em?: string | null
}

export interface TemaRedacao {
  id: string
  banca: string
  concurso?: string | null
  origem: 'oficial' | 'inspirado'
  titulo: string
  proposta: string
  textos_apoio?: string[]
  assunto: string
  fonte?: { descricao: string; url?: string } | null
}

export interface Redacao {
  id: string
  device: string
  criado_em: string
  atualizado_em: string
  tema_id: string
  banca: string
  rubrica: string
  texto: string
  versao: number
  versao_de?: string | null // redação original (para "reescrever")
  manuscrita: boolean
  foto?: string | null // dataURL da foto (fica no aparelho e no repositório privado)
  transcricao_conferida?: boolean
  tempo_s: number
  simulado_id?: string | null
  status: 'rascunho' | 'enviada' | 'corrigida'
}

export interface CriterioNota { id: string; nome: string; nota: number; max: number; descontos: { motivo: string; trecho: string }[] }

export interface Correcao {
  id: string
  device: string
  criado_em: string
  atualizado_em: string
  redacao_id: string
  modo: 'copiar_claude' | 'api'
  rubrica: string
  criterios: CriterioNota[]
  total: number
  max: number
  distancia_nivel_maximo: { ponto: string; o_que_falta: string }[]
  paragrafos: { n: number; funcionou: string; enfraqueceu: string; versao_melhorada: string }[]
  aqui_cabia: { paragrafo: number; depois_de: string; repertorio_id: string; por_que_agrega: string; como_encaixar: string; tipo: 'parafrase' | 'citacao' }[]
  aqui_cabia_menos_motivo?: string | null
  argumentos_faltantes: { angulo: string; como_entraria: string }[]
  erros_lingua: { trecho: string; correcao: string; regra: string }[]
  citacoes_erradas: { trecho: string; problema: string; correcao: string }[]
  prioridades: string[]
  exercicio: { paragrafo: number; instrucao: string }
  exercicio_resposta?: { texto: string; avaliacao?: string; melhorou?: boolean | null } | null
  descartadas?: string[] // sugestões sem fonte conferida, descartadas
}

export interface Repertorio {
  id: string
  area: string
  autor?: string
  obra?: string
  ideia: string
  tipo: 'parafrase' | 'citacao' | 'dado' | 'norma'
  citacao?: string | null
  capitulo?: string | null
  temas: string[]
  fonte_url: string
  fonte_descricao: string
  conferido_em: string
  protegida?: boolean
}

export interface RepertorioUso { id: string; device: string; em: string; repertorio_id: string; redacao_id: string; usado_pelo_gabriel: boolean }

export interface ResultadoReal {
  id: string
  device: string
  criado_em: string
  atualizado_em: string
  concurso: string
  modalidade: 'presencial' | 'em_casa'
  tipo_caderno?: string
  respostas: Record<number, string> // número da questão → letra marcada
  gabarito_preliminar?: Record<number, string> | null
  gabarito_definitivo?: Record<number, string> | null
  mapa_questoes?: Record<number, { bloco: string; disciplina: string }> | null
  nota_previa_preliminar?: number | null
  nota_previa_definitiva?: number | null
  oficial?: {
    blocos?: Record<string, number>
    redacao?: number | null
    total?: number | null
    classificacao?: number | null
    situacao?: 'eliminado' | 'habilitado' | 'classificado' | 'nomeado' | null
    nota_ultimo_classificado?: number | null
    link?: string | null
  } | null
  como_foi?: { tempo_sobrando_min?: number | null; chutadas?: number | null; surpresa?: string | null } | null
  redacao_ia?: boolean
}

export interface PrevisaoCongelada {
  id: string
  device: string
  em: string
  concurso: string
  nota_objetiva: number
  por_disciplina: Record<string, { pct: number; n: number }>
  nota_redacao: number | null
  tempo_medio_s: number | null
  simulados_recentes: { nota: number; em: string }[]
}

export interface ProvaEmCasa {
  id: string
  device: string
  criado_em: string
  atualizado_em: string
  concurso: string
  questoes: string[] // ids das questões importadas (bloqueadas)
  gabarito_preliminar: Record<number, string> | null
  gabarito_definitivo: Record<number, string> | null
  simulado_id: string | null
  concluida_em: string | null
  fonte_url?: string | null
  tipo_caderno?: string
  tema?: TemaRedacao | null // proposta de redação do caderno real
}

export interface Meta { id: string; device: string; em: string; chave: string; valor: number | string }

export interface Reporte { id: string; device: string; em: string; questao_id: string; descricao: string }

export interface MudancaCalendario { id: string; device: string; em: string; inicio: string; concurso: string; formato: string; removido?: boolean }

// Tabelas sincronizadas entre aparelhos (histórico).
export const TABELAS_HISTORICO = [
  'respostas', 'participacoes', 'simulados', 'avaliacoes', 'redacoes', 'correcoes', 'repertorio_uso',
  'resultados_reais', 'previsoes_congeladas', 'metas', 'provas_em_casa', 'reportes', 'calendario', 'questoes_usuario'
] as const
export type TabelaHistorico = typeof TABELAS_HISTORICO[number]
