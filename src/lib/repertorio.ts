// "Meu repertório" (seção 7.3): cada referência sugerida entra num banco pessoal e volta como pergunta,
// em 1, 3, 7 e 21 dias, como os erros. O estado é recalculado das respostas (contexto "repertorio").
import type { Correcao, Redacao, Repertorio, Resposta } from './tipos'
import { paragrafos } from './correcao'
import { INTERVALOS } from './revisao'
import { diaRecife, somarDias } from './tempo'

export const PREFIXO = 'rep:'

export interface ItemMeuRepertorio {
  ref: Repertorio
  entrou_em: string // dia AAAA-MM-DD
  sugestoes: { redacao_id: string; paragrafo: number; depois_de: string; por_que_agrega: string; como_encaixar: string }[]
  usou_em: string[] // redações em que o Gabriel citou o autor ou a obra
  estagio: number // 0..3; 4 = fixada
  proxima: string | null
  acertos: number
  erros: number
}

function mencao(texto: string, ref: Repertorio): boolean {
  const t = semAcento(texto)
  const termos = [ref.obra, ref.autor].filter(Boolean).map(x => semAcento(x!))
    .flatMap(x => [x, x.split(/[ ,]+/).filter(p => p.length > 4).pop() ?? x])
  return termos.some(x => x.length > 3 && t.includes(x))
}
const semAcento = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')

export function meuRepertorio(banco: Repertorio[], correcoes: Correcao[], redacoes: Redacao[], respostas: Resposta[]): ItemMeuRepertorio[] {
  const porId = new Map(banco.map(r => [r.id, r]))
  const itens = new Map<string, ItemMeuRepertorio>()
  const ordenadas = [...correcoes].sort((a, b) => a.criado_em.localeCompare(b.criado_em))
  for (const c of ordenadas) {
    for (const a of c.aqui_cabia) {
      const ref = porId.get(a.repertorio_id)
      if (!ref) continue
      let it = itens.get(ref.id)
      if (!it) {
        it = { ref, entrou_em: diaRecife(c.criado_em), sugestoes: [], usou_em: [], estagio: 0, proxima: null, acertos: 0, erros: 0 }
        itens.set(ref.id, it)
      }
      if (!it.sugestoes.some(s => s.redacao_id === c.redacao_id))
        it.sugestoes.push({ redacao_id: c.redacao_id, paragrafo: a.paragrafo, depois_de: a.depois_de, por_que_agrega: a.por_que_agrega, como_encaixar: a.como_encaixar })
    }
  }
  for (const it of itens.values()) {
    it.usou_em = redacoes.filter(r => r.criado_em.slice(0, 10) >= it.entrou_em && mencao(r.texto, it.ref)).map(r => r.id)
    // ciclo de revisão
    const rs = respostas.filter(r => r.contexto === 'repertorio' && r.questao_id === PREFIXO + it.ref.id).sort((a, b) => a.em.localeCompare(b.em))
    let estagio = 0, proxima: string | null = somarDias(it.entrou_em, INTERVALOS[0]), ultimoDia = ''
    for (const r of rs) {
      if (r.dia === ultimoDia) continue // só a primeira resposta do dia conta
      ultimoDia = r.dia
      if (r.acerto) { it.acertos++; estagio++; proxima = estagio >= 4 ? null : somarDias(r.dia, INTERVALOS[estagio]) }
      else { it.erros++; estagio = 0; proxima = somarDias(r.dia, INTERVALOS[0]) }
    }
    it.estagio = estagio; it.proxima = proxima
  }
  return [...itens.values()].sort((a, b) => (a.proxima ?? '9999').localeCompare(b.proxima ?? '9999'))
}

export function paraRevisarHoje(itens: ItemMeuRepertorio[], hoje = diaRecife()): ItemMeuRepertorio[] {
  return itens.filter(i => i.proxima != null && i.proxima <= hoje)
}

export interface PerguntaRepertorio {
  tipo: 'ideia' | 'paragrafo'
  enunciado: string
  contexto: string
  opcoes: { letra: string; texto: string }[]
  certa: string
  explicacao: string
}

function hash(s: string) { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0 }
function embaralhar<T>(xs: T[], semente: string): T[] {
  const a = [...xs]; let h = hash(semente)
  for (let i = a.length - 1; i > 0; i--) { h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0; const j = h % (i + 1); [a[i], a[j]] = [a[j], a[i]] }
  return a
}
const LETRAS = ['A', 'B', 'C', 'D', 'E']

/** Monta a pergunta do dia: alterna "qual ideia sustenta" e "em qual parágrafo cabe". */
export function pergunta(it: ItemMeuRepertorio, banco: Repertorio[], redacoes: Redacao[], dia = diaRecife()): PerguntaRepertorio {
  const sug = it.sugestoes[it.sugestoes.length - 1]
  const red = redacoes.find(r => r.id === sug?.redacao_id)
  const pars = red ? paragrafos(red.texto) : []
  const quem = [it.ref.autor, it.ref.obra].filter(Boolean).join(', ')
  const semente = it.ref.id + dia
  if ((it.estagio % 2 === 1) && pars.length >= 3 && sug) {
    const idx = Math.min(pars.length, Math.max(1, sug.paragrafo)) - 1
    const cand = pars.map((p, i) => ({ i, p })).filter(x => x.i !== idx)
    const outros = embaralhar(cand, semente).slice(0, 3)
    const ops = embaralhar([{ i: idx, p: pars[idx] }, ...outros], semente + 'o')
    return {
      tipo: 'paragrafo', enunciado: 'Em qual parágrafo da sua redação esta referência cabe?',
      contexto: `${quem ? quem + ': ' : ''}${it.ref.ideia}`,
      opcoes: ops.map((o, k) => ({ letra: LETRAS[k], texto: `${o.i + 1}º parágrafo: “${o.p.slice(0, 110)}${o.p.length > 110 ? '…' : ''}”` })),
      certa: LETRAS[ops.findIndex(o => o.i === idx)],
      explicacao: `Cabia no ${idx + 1}º parágrafo, depois de “${sug.depois_de}”. ${sug.por_que_agrega}`
    }
  }
  const distratores = embaralhar(banco.filter(b => b.id !== it.ref.id && b.area !== 'dados'), semente).slice(0, 3)
  const ops = embaralhar([it.ref, ...distratores], semente + 'o')
  return {
    tipo: 'ideia', enunciado: 'Qual destas ideias sustenta melhor este argumento?',
    contexto: sug ? `“${sug.depois_de}”` : it.ref.temas.join(', '),
    opcoes: ops.map((o, k) => ({ letra: LETRAS[k], texto: `${[o.autor, o.obra].filter(Boolean).join(', ')}${o.autor || o.obra ? ': ' : ''}${o.ideia}` })),
    certa: LETRAS[ops.findIndex(o => o.id === it.ref.id)],
    explicacao: sug ? `${sug.por_que_agrega} Como encaixar: ${sug.como_encaixar}` : it.ref.ideia
  }
}
