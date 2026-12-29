// 4.2: calibragem por confiança e ritmo (tempo-alvo só acima de 70% de acerto, caindo até o tempo da prova).
import { describe, expect, it } from 'vitest'
import { CONFIG } from '../src/lib/config'
import { calibragem, tempoAlvo, tempoProvaPorQuestao, taxa } from '../src/lib/estatistica'
import { respostaTeste } from './fixtures'

describe('calibragem', () => {
  it('conta o acerto real em cada nível de confiança e ignora respostas sem confiança', () => {
    const rs = [
      respostaTeste('q1', '2027-01-10', true, { confianca: 'certeza' }), respostaTeste('q2', '2027-01-10', false, { confianca: 'certeza' }),
      respostaTeste('q3', '2027-01-10', true, { confianca: 'chute' }), respostaTeste('q4', '2027-01-10', true)
    ]
    const c = calibragem(rs)
    expect(c.certeza).toEqual(taxa(1, 2))
    expect(c.chute).toEqual(taxa(1, 1))
    expect(c.duvida.n).toBe(0)
  })
})

describe('ritmo', () => {
  const c = CONFIG.concursos[0]
  const prova = tempoProvaPorQuestao(c)
  it('sem alvo com poucas respostas ou acerto até 70%', () => {
    expect(tempoAlvo(c, taxa(10, 10))).toBeNull()
    expect(tempoAlvo(c, taxa(14, 20))).toBeNull()
  })
  it('alvo cai de 1,5× até o tempo da prova conforme o acerto sobe', () => {
    const a75 = tempoAlvo(c, taxa(15, 20))!, a85 = tempoAlvo(c, taxa(17, 20))!, a95 = tempoAlvo(c, taxa(19, 20))!
    expect(a75).toBeGreaterThan(a85)
    expect(a85).toBeGreaterThan(a95)
    expect(a75).toBeLessThanOrEqual(Math.round(prova * 1.5))
    expect(a95).toBe(Math.round(prova))
  })
})
