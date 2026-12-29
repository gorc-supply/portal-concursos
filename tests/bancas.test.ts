// Qualquer banca (Fase 5): preferência pela banca da prova, filtro "só a banca da minha prova",
// simulado completado com outra banca (contado), Certo/Errado e multipla_4 fora, estatística por banca.
import { describe, expect, it } from 'vitest'
import { CONFIG, disciplinasDoConcurso } from '../src/lib/config'
import type { EstadoParticipacao } from '../src/lib/participacao'
import { montarBloco, montarSimulado, montarAvaliacao } from '../src/lib/selecao'
import { bancaDaResposta, certoErrado, disciplinaPorBanca, notaProjetada, porBanca, primeiras } from '../src/lib/estatistica'
import { questaoTeste, respostaTeste } from './fixtures'

const ex = { reservadas: new Set<string>(), bloqueadas: new Set<string>() }
const agora = new Date('2027-01-05T10:00:00-03:00')
const hoje = '2027-01-05'
const est = (opcao: EstadoParticipacao['opcao']): EstadoParticipacao => ({ opcao, inscrito: opcao === 'presencial', pago: false, nao_compareceu: false, historico: [] })
const bacen = CONFIG.concursos.find(c => c.id === 'bacen')!
const DISC = disciplinasDoConcurso(bacen)
const lote = (banca: string, ini: number, n = DISC.length * 6, extra = {}) =>
  Array.from({ length: n }, (_, i) => questaoTeste(ini + i, { banca, disciplina: DISC[i % DISC.length], serve_para: ['bacen'], ...extra }))

describe('treino diário com várias bancas', () => {
  const estados = { bacen: est('presencial'), 'dpe-pb': est('nao_vou'), 'crc-pe': est('nao_vou') }
  it('entre as inéditas, a banca da prova-alvo vem primeiro', () => {
    const qs = [...lote('Cebraspe', 1), ...lote('FGV', 5000)]
    const b = montarBloco({ questoes: qs, respostas: [], estados, ex, hoje, agora, semente: 2 })
    const prox = b.itens.filter(i => i.motivo === 'prova_proxima')
    expect(prox.length).toBe(10)
    expect(prox.every(i => i.questao.banca === 'FGV')).toBe(true)
  })
  it('sem inédita da banca da prova, usa outra banca em vez de repetir', () => {
    const qs = lote('Cebraspe', 1)
    const b = montarBloco({ questoes: qs, respostas: [], estados, ex, hoje, agora, semente: 2 })
    expect(b.itens.length).toBe(20)
    expect(b.itens.every(i => !i.repetida)).toBe(true)
  })
  it('"só a banca da minha prova" tira as outras bancas', () => {
    const qs = [...lote('Cebraspe', 1), ...lote('FGV', 5000)]
    const b = montarBloco({ questoes: qs, respostas: [], estados, ex, hoje, agora, semente: 2, soBancaProva: true })
    expect(b.itens.length).toBe(20)
    expect(b.itens.every(i => i.questao.banca === 'FGV')).toBe(true)
  })
})

describe('simulado e avaliação', () => {
  it('banca da prova primeiro; o que falta vem de outra banca de 5 alternativas, contado', () => {
    const n = bacen.objetiva.questoes
    const fgv = lote('FGV', 1, Math.floor(n / 2))
    const outras = lote('Vunesp', 3000, n * 2)
    const ce = lote('Cebraspe', 6000, n, { formato: 'certo_errado', alternativas: { C: 'Certo', E: 'Errado' }, gabarito: 'C' })
    const q4 = lote('IBFC', 8000, n, { formato: 'multipla_4', alternativas: { A: 'a', B: 'b', C: 'c', D: 'd' } })
    const qs = [...fgv, ...outras, ...ce, ...q4]
    const p = montarSimulado(bacen, n, qs, [], ex, 1)
    const escolhidas = p.questoes.map(x => x.questao)
    expect(escolhidas.every(q => q.formato === 'multipla_5')).toBe(true)
    const daFgv = escolhidas.filter(q => q.banca === 'FGV').length
    expect(p.outraBanca).toBe(escolhidas.length - daFgv)
    // usa toda a FGV que cabe nas cotas antes de recorrer a outra banca
    expect(daFgv).toBeGreaterThan(0)
    expect(p.outraBanca).toBeGreaterThan(0)
  })
  it('avaliação não usa Certo/Errado nem 4 alternativas', () => {
    const qs = [...lote('Cebraspe', 1, 300, { formato: 'certo_errado', alternativas: { C: 'Certo', E: 'Errado' }, gabarito: 'C' }), ...lote('FGV', 1000, 300)]
    const a = montarAvaliacao(qs, [], ex, 60)
    const mapa = new Map(qs.map(q => [q.id, q]))
    expect(a.ids.every(id => mapa.get(id)!.formato === 'multipla_5')).toBe(true)
  })
})

describe('estatística por banca', () => {
  it('respostas antigas sem banca recuperam a banca pelo prefixo do id', () => {
    expect(bancaDaResposta(respostaTeste('fgv-tjrn-2023-x-q10', hoje, true))).toBe('FGV')
    expect(bancaDaResposta(respostaTeste('quadrix-crcrs-2023-x-q1', hoje, true))).toBe('Quadrix')
    expect(bancaDaResposta(respostaTeste('qualquer', hoje, true, { banca: 'Cebraspe' }))).toBe('Cebraspe')
  })
  it('Certo/Errado fica fora das primeiras tentativas e tem conta própria', () => {
    const rs = [
      respostaTeste('a1', hoje, true, { banca: 'FGV' }),
      respostaTeste('a2', hoje, false, { banca: 'Vunesp' }),
      respostaTeste('a3', hoje, true, { banca: 'Cebraspe', formato: 'certo_errado', contexto: 'certo_errado' })
    ]
    expect(primeiras(rs).length).toBe(2)
    expect(certoErrado(rs)).toEqual({ acertos: 1, n: 1, pct: 1 })
    const pb = porBanca(rs)
    expect(pb.map(x => x.banca)).toEqual(['Vunesp', 'FGV'])
    const cruz = disciplinaPorBanca(rs)
    expect(cruz.bancas).toEqual(['FGV', 'Vunesp'])
    expect(cruz.linhas[0].total.n).toBe(2)
  })
  it('nota projetada usa a banca da prova quando há respostas suficientes', () => {
    const rs = [
      ...Array.from({ length: 25 }, (_, i) => respostaTeste(`f${i}`, hoje, true, { banca: 'FGV', disciplina: 'portugues' })),
      ...Array.from({ length: 25 }, (_, i) => respostaTeste(`v${i}`, hoje, false, { banca: 'Vunesp', disciplina: 'portugues' }))
    ]
    const np = notaProjetada(bacen, rs)
    expect(np.detalhe['portugues']?.pct).toBe(1)
  })
})
