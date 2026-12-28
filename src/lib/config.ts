// Leitura do config/concursos.json (editável sem mexer no código).
import bruto from '../../config/concursos.json'
import { diaRecife, somarDias } from './tempo'

export interface Campo<T = any> { valor: T; texto?: string; fonte: string; verificado_em: string | null; [k: string]: any }
export interface DisciplinaConcurso { id: string; nome: string; questoes: number; estimativa: boolean; base: string[] }
export interface Bloco { id: string; nome: string; questoes: number; peso: number; disciplinas: DisciplinaConcurso[] }
export interface Concurso {
  id: string; sigla: string; orgao: string
  banca: Campo<string>; cargo: Campo<string>; salario: Campo<number>; vagas: Campo<string>; taxa: Campo<number>
  inscricao_inicio: Campo<string>; inscricao_fim: Campo<string>; pagamento_fim: Campo<string>
  isencao: { inicio: string; fim: string; texto: string; link: string; fonte: string; verificado_em: string }
  prova_data: Campo<string>; prova_inicio: Campo<string | null> & { inicio_estimado: string }
  turno: Campo<string>; cidade: Campo<string>; duracao_min: Campo<number>
  objetiva: { questoes: number; alternativas: number; desconto_por_erro: boolean; blocos: Bloco[]; fonte: string; verificado_em: string }
  regra_nota: { tipo: 'dpe' | 'pontos'; descricao: string; fonte: string; verificado_em: string; [k: string]: any }
  texto: { tipo: string; linhas_min: number; linhas_max: number; nota_max: number; minimo: number; rubrica: string; corrigidas: string; fonte: string; verificado_em: string; [k: string]: any }
  caderno_publicado: { valor: boolean; texto: string; link: string; fonte: string; verificado_em: string }
  prazo_recurso: Campo<string>
  datas: { data: string; fim?: string; evento: string; tipo?: string; fonte: string }[]
  alertas: string[]
  links: { banca: string; inscricao: string }
}
export interface Config {
  versao: number; atualizado_em: string
  fontes: Record<string, { titulo: string; url: string | null }>
  concursos: Concurso[]
  disciplinas_base: { id: string; nome: string; comum?: boolean }[]
  radar: { concurso: string; salario: number; situacao: string; fonte: string; verificado_em: string | null }[]
  calendario_simulados: { inicio: string; fim: string; concurso: string; formato: '2h' | '3h' | 'completo' }[]
  formatos_simulado: Record<string, Record<string, { questoes: number; minutos: number; texto: boolean }>>
  metas_padrao: { questoes_dia: number; alvo_interno_pct: number; peso_em_casa: number; caracteres_por_linha: number; redacoes_semana: number }
}

export const CONFIG = bruto as unknown as Config

export function concurso(id: string): Concurso {
  const c = CONFIG.concursos.find(c => c.id === id)
  if (!c) throw new Error('Concurso desconhecido: ' + id)
  return c
}

export function nomeDisciplina(id: string): string {
  return CONFIG.disciplinas_base.find(d => d.id === id)?.nome ?? id.replace(/_/g, ' ')
}

/** Início da prova em ISO (usa o horário estimado do turno quando o edital ainda não fixou). */
export function inicioProva(c: Concurso): string {
  const h = c.prova_inicio.valor ?? c.prova_inicio.inicio_estimado ?? '08:00'
  return `${c.prova_data.valor}T${h}:00-03:00`
}
export function vespera(c: Concurso): string { return somarDias(c.prova_data.valor, -1) }

export function provaJaPassou(c: Concurso, agora = new Date()): boolean {
  const fim = new Date(inicioProva(c)).getTime() + c.duracao_min.valor * 60000
  return agora.getTime() > fim
}

/** Disciplinas base que caem neste concurso. */
export function disciplinasDoConcurso(c: Concurso): string[] {
  const s = new Set<string>()
  for (const b of c.objetiva.blocos) for (const d of b.disciplinas) d.base.forEach(x => s.add(x))
  return [...s]
}

/** Disciplinas comuns a mais de uma prova (prioridade da seção 4). */
export function disciplinasComuns(): Set<string> {
  const cont = new Map<string, number>()
  for (const c of CONFIG.concursos) for (const d of disciplinasDoConcurso(c)) cont.set(d, (cont.get(d) ?? 0) + 1)
  const s = new Set<string>()
  for (const [d, n] of cont) if (n > 1) s.add(d)
  for (const d of CONFIG.disciplinas_base) if (d.comum) s.add(d.id)
  return s
}

export function hoje(): string { return diaRecife() }
