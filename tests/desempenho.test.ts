// Gráficos de desempenho (8.2) e honestidade estatística (8.3).
import { describe, expect, it } from 'vitest'
import { CONFIG } from '../src/lib/config'
import { g1Semanal, g2Disciplinas, g4Projecao, g5PorDia, g8Motivos, minimoPct } from '../src/lib/desempenho'
import { respostaTeste } from './fixtures'

const c = (id: string) => CONFIG.concursos.find(x => x.id === id)!

describe('desempenho', () => {
  it('mínimo de cada prova em % da objetiva', () => {
    expect(minimoPct(c('dpe-pb'))).toBe(60)
    expect(minimoPct(c('crc-pe'))).toBe(50)
    expect(minimoPct(c('bacen'))).toBe(50)
  })

  it('só chama de fraca com 20 respostas e mostra a quantidade', () => {
    const rs = [
      ...Array.from({ length: 28 }, (_, i) => respostaTeste('afo' + i, '2027-01-04', i < 11, { disciplina: 'afo' })),
      ...Array.from({ length: 5 }, (_, i) => respostaTeste('inf' + i, '2027-01-04', false, { disciplina: 'informatica' }))
    ]
    const g = g2Disciplinas(rs)
    expect(g.frase).toContain('11 de 28')
    expect(g.dados.find(d => d.id === 'informatica')!.poucos).toBe(true)
    expect(g2Disciplinas(rs.slice(28)).frase).toMatch(/^Poucos dados/)
  })

  it('conta só a primeira tentativa', () => {
    const rs = [
      ...Array.from({ length: 20 }, (_, i) => respostaTeste('q' + i, '2027-01-04', false)),
      ...Array.from({ length: 20 }, (_, i) => respostaTeste('q' + i, '2027-01-05', true, { primeira: false }))
    ]
    const g = g1Semanal(rs, '2027-01-06')
    const s = g.dados[g.dados.length - 1]
    expect(s.n).toBe(20)
    expect(s.pct).toBe(0)
    expect(g.frase).toContain('Atingir o mínimo não é ser classificado')
  })

  it('projeção nunca fala em chance de aprovação; meta por dia e motivos', () => {
    const rs = Array.from({ length: 25 }, (_, i) => respostaTeste('q' + i, '2027-01-04', i % 2 === 0, { motivo_erro: i % 2 ? 'confundi' : null }))
    const p = g4Projecao(rs, '2027-01-06')
    expect(p.frase).toContain('não é chance de aprovação')
    expect(p.frase).toContain('projeção não calculada') // disciplinas sem resposta não contam como zero
    expect(p.dados.every(x => x['dpe-pb'] == null)).toBe(true)
    expect(g5PorDia(rs, 20, '2027-01-06').frase).toContain('batida em 1 dos últimos 30')
    expect(g8Motivos(rs, '2027-01-06').frase).toContain('Confundi, 12 de 12')
  })
})
