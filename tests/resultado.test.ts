// Resultado real e cruzamento (8.4): T14, T15, T16 e "Eu teria passado?".
import { describe, expect, it } from 'vitest'
import { CONFIG } from '../src/lib/config'
import { corrigirFolha, cruzamento, deveCongelar, euTeriaPassado, mapaPadrao, mediasSeparadas, notaQueVale, previsaoDe, reforcoDisciplinas, viesPrevisao } from '../src/lib/resultado'
import type { PrevisaoCongelada, ResultadoReal } from '../src/lib/tipos'
import { elegivel } from '../src/lib/selecao'
import { questaoTeste } from './fixtures'

const c = (id: string) => CONFIG.concursos.find(x => x.id === id)!
const seq = (n: number, l: string) => Object.fromEntries(Array.from({ length: n }, (_, i) => [i + 1, l]))

function res(extra: Partial<ResultadoReal>): ResultadoReal {
  return { id: 'r', device: 'ap', criado_em: '2027-03-01T10:00:00-03:00', atualizado_em: '2027-03-01T10:00:00-03:00', concurso: 'dpe-pb', modalidade: 'presencial', respostas: {}, ...extra }
}

describe('resultado real', () => {
  it('nota pela folha: DPE-PB 12 de 20 e 24 de 40 dão 6,00', () => {
    const dpe = c('dpe-pb')
    const gab = seq(60, 'A')
    const resp: Record<number, string> = {}
    for (let i = 1; i <= 12; i++) resp[i] = 'A'
    for (let i = 21; i <= 44; i++) resp[i] = 'A'
    const k = corrigirFolha(dpe, resp, gab)
    expect(k.nota.nota).toBe(6)
    expect(k.nota.aprovado).toBe(true)
    expect(Object.keys(mapaPadrao(dpe))).toHaveLength(60)
  })

  it('T14: trocar o preliminar pelo definitivo recalcula e guarda as duas; anulada vale para todos', () => {
    const pre = seq(60, 'A'), def = { ...seq(60, 'A'), 1: 'X', 2: 'B' }
    const r = res({ respostas: { 1: 'C', 2: 'A', 3: 'A' }, gabarito_preliminar: pre, gabarito_definitivo: def })
    const v = notaQueVale(r)
    expect(v.pre!.nota.blocos[0].acertos).toBe(2) // 2 e 3
    expect(v.def!.nota.blocos[0].acertos).toBe(2) // 1 (anulada) e 3
    expect(v.def!.anuladas).toEqual([1])
    expect(v.origem).toBe('definitivo')
    // oficial prevalece e a diferença aparece
    const o = notaQueVale({ ...r, oficial: { blocos: { gerais: 1, especificos: 0 } } })
    expect(o.origem).toBe('oficial')
    expect(o.divergencia).not.toBeNull()
  })

  it('T15: a previsão congelada não muda depois', () => {
    const dpe = c('dpe-pb')
    const p1: PrevisaoCongelada = { id: 'p1', device: 'a', em: '2027-02-27T20:00:00-03:00', concurso: 'dpe-pb', nota_objetiva: 7, por_disciplina: {}, nota_redacao: null, tempo_medio_s: null, simulados_recentes: [] }
    const p2 = { ...p1, id: 'p2', em: '2027-02-28T08:00:00-03:00', nota_objetiva: 9 }
    expect(deveCongelar(dpe, [], '2027-02-27')).toBe(dpe.prova_data.valor === '2027-02-28')
    expect(deveCongelar(dpe, [p1], dpe.prova_data.valor)).toBe(false)
    expect(previsaoDe([p2, p1], 'dpe-pb')!.nota_objetiva).toBe(7)
  })

  it('T16: em casa e presencial nunca na mesma média', () => {
    const a = res({ id: 'a', gabarito_definitivo: seq(60, 'A'), respostas: seq(60, 'A') })
    const b = res({ id: 'b', concurso: 'crc-pe', modalidade: 'em_casa', gabarito_definitivo: seq(60, 'A'), respostas: {} })
    const m = mediasSeparadas([a, b])
    expect(m.presencial).toEqual({ pct: 1, n: 1 })
    expect(m.em_casa).toEqual({ pct: 0, n: 1 })
  })

  it('"Eu teria passado?" só para prova em casa e nunca diz aprovado', () => {
    const r = res({ modalidade: 'em_casa', respostas: seq(60, 'A'), gabarito_definitivo: seq(60, 'A'), oficial: { redacao: 8 }, redacao_ia: true })
    const x = euTeriaPassado(r, 17)!
    expect(x.texto).toContain('ficaria acima da nota do último classificado')
    expect(x.texto).toContain('estimativa')
    expect(x.texto.toLowerCase()).not.toContain('aprovado')
    expect(euTeriaPassado({ ...r, modalidade: 'presencial' }, 17)).toBeNull()
    expect(euTeriaPassado({ ...r, gabarito_definitivo: null }, 17)!.ok).toBeNull()
  })

  it('cruzamento diz onde a previsão errou e reforça a disciplina', () => {
    const dpe = c('dpe-pb')
    const primeira = dpe.objetiva.blocos[0].disciplinas[0]
    const prev: PrevisaoCongelada = { id: 'p', device: 'a', em: '2027-02-27T20:00:00-03:00', concurso: 'dpe-pb', nota_objetiva: 7, por_disciplina: { [primeira.id]: { pct: 0.7, n: 40 } }, nota_redacao: null, tempo_medio_s: null, simulados_recentes: [] }
    const r = res({ respostas: {}, gabarito_definitivo: seq(60, 'A') })
    const x = cruzamento(r, prev)
    expect(x.frase).toBe(`Previ 70% em ${primeira.nome}, você fez 0%.`)
    expect(reforcoDisciplinas([r], [prev])).toEqual(primeira.base)
    expect(viesPrevisao([r], [prev])).toMatch(/^Poucos dados/)
  })
})

describe('prova em casa', () => {
  it('T13: questões da prova em casa ficam fora do treino até terminar', () => {
    const q = questaoTeste(1)
    const ex = { reservadas: new Set<string>(), bloqueadas: new Set([q.id]) }
    expect(elegivel(q, { reservadas: new Set(), bloqueadas: new Set() })).toBe(true)
    expect(elegivel(q, ex)).toBe(false)
    expect(elegivel({ ...q, bloqueada_ate_fim_de: 'pec-1' }, { reservadas: new Set(), bloqueadas: new Set() })).toBe(false)
  })
})
