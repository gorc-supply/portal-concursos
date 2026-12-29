// Bloco de 20 (seção 3.2) e prioridade pela participação (2.3): composição, presencial antes, peso "em casa", assuntos comuns.
import { describe, expect, it } from 'vitest'
import { CONFIG, disciplinasComuns, disciplinasDoConcurso } from '../src/lib/config'
import type { EstadoParticipacao } from '../src/lib/participacao'
import { montarBloco } from '../src/lib/selecao'
import { questaoTeste, respostaTeste } from './fixtures'

const ex = { reservadas: new Set<string>(), bloqueadas: new Set<string>() }
const agora = new Date('2027-01-05T10:00:00-03:00')
const hoje = '2027-01-05'
const est = (opcao: EstadoParticipacao['opcao']): EstadoParticipacao => ({ opcao, inscrito: opcao === 'presencial', pago: false, nao_compareceu: false, historico: [] })
const DISC = [...new Set(CONFIG.concursos.flatMap(disciplinasDoConcurso))]
const base = (serve: string[] = ['dpe-pb', 'crc-pe', 'bacen'], ini = 1) =>
  Array.from({ length: DISC.length * 8 }, (_, i) => questaoTeste(ini + i, { disciplina: DISC[i % DISC.length], serve_para: serve }))

describe('bloco de 20', () => {
  it('5 erros vencidos + 10 da prova mais próxima + 5 pontos fracos, e completa até 20', () => {
    const qs = base()
    const erros = qs.slice(0, 6).map(q => respostaTeste(q.id, '2027-01-04', false, { disciplina: q.disciplina }))
    const b = montarBloco({ questoes: qs, respostas: erros, estados: {}, ex, hoje, agora, semente: 7 })
    const n = (m: string) => b.itens.filter(i => i.motivo === m).length
    expect(b.itens.length).toBe(20)
    expect(n('revisao')).toBe(5)
    expect(n('prova_proxima')).toBe(10)
    expect(n('ponto_fraco')).toBe(5)
    expect(new Set(b.itens.map(i => i.questao.id)).size).toBe(20)
  })
  it('sem erros vencidos, as vagas da revisão vão para questões novas', () => {
    const b = montarBloco({ questoes: base(), respostas: [], estados: {}, ex, hoje, agora, semente: 7 })
    expect(b.itens.length).toBe(20)
    expect(b.itens.filter(i => i.motivo === 'revisao').length).toBe(0)
    expect(b.itens.filter(i => i.motivo === 'nova').length).toBe(5)
  })
})

describe('prioridade pela participação', () => {
  it('presencial vem antes da prova mais próxima a decidir', () => {
    const qs = base()
    const b = montarBloco({ questoes: qs, respostas: [], estados: { bacen: est('presencial') }, ex, hoje, agora, semente: 3 })
    const discBacen = new Set(disciplinasDoConcurso(CONFIG.concursos.find(c => c.id === 'bacen')!))
    const prox = b.itens.filter(i => i.motivo === 'prova_proxima')
    expect(prox.length).toBe(10)
    expect(prox.every(i => discBacen.has(i.questao.disciplina))).toBe(true)
  })
  it('peso "em casa" ajustável: 0 tira a prova do treino; 0,5 mantém', () => {
    const soDpe = base(['dpe-pb'], 1000)
    const outras = base(['crc-pe', 'bacen'], 2000)
    const estados = { 'dpe-pb': est('em_casa') }
    const zero = montarBloco({ questoes: [...soDpe, ...outras], respostas: [], estados, ex, hoje, agora, semente: 5, pesoEmCasa: 0 })
    expect(zero.itens.some(i => i.questao.serve_para.length === 1 && i.questao.serve_para[0] === 'dpe-pb')).toBe(false)
    const meio = montarBloco({ questoes: soDpe, respostas: [], estados, ex, hoje, agora, semente: 5, pesoEmCasa: 0.5 })
    expect(meio.itens.length).toBe(20)
  })
  it('entre as novas, disciplinas comuns a várias provas vêm primeiro', () => {
    const comuns = disciplinasComuns()
    const b = montarBloco({ questoes: base(), respostas: [], estados: {}, ex, hoje, agora, semente: 11 })
    const novas = b.itens.filter(i => i.motivo === 'nova').map(i => comuns.has(i.questao.disciplina))
    expect(novas.length).toBeGreaterThan(0)
    // nenhuma comum depois de uma não comum
    expect(novas.indexOf(false) === -1 || novas.slice(novas.indexOf(false)).every(x => !x)).toBe(true)
    expect(novas[0]).toBe(true)
  })
})
