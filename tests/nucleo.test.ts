import 'fake-indexeddb/auto'
import { describe, it, expect, beforeEach } from 'vitest'
import { concurso, CONFIG } from '../src/lib/config'
import { notaObjetiva, notaTexto } from '../src/lib/nota'
import { totalTaxas, estadoParticipacao, alertasPrazo, opcoesDisponiveis, perguntarEmCasa, type EstadoParticipacao } from '../src/lib/participacao'
import { estadoRevisao } from '../src/lib/revisao'
import { ordemEmbaralhada, podeEmbaralhar, remapearTexto } from '../src/lib/embaralhar'
import { diaRecife, somarDias } from '../src/lib/tempo'
import { montarBloco, maiorResto, montarSimulado, elegivel, montarAvaliacao } from '../src/lib/selecao'
import { sequencia } from '../src/lib/estatistica'
import { questaoTeste, respostaTeste } from './fixtures'
import { BancoPortal, usarBanco, gravar } from '../src/lib/db'
import { exportarBackup, importarBackup, apagarHistorico } from '../src/lib/backup'

const est = (opcao: any, extra: Partial<EstadoParticipacao> = {}): EstadoParticipacao => ({ opcao, inscrito: false, pago: false, nao_compareceu: false, historico: [], ...extra })

describe('T02 notas pela regra do edital', () => {
  it('DPE-PB: 12 de 20 e 24 de 40 dão 6,00', () => {
    const r = notaObjetiva(concurso('dpe-pb'), { gerais: { acertos: 12, total: 20 }, especificos: { acertos: 24, total: 40 } })
    expect(r.nota).toBe(6)
    expect(r.aprovado).toBe(true)
  })
  it('Banco Central: 30 de 30 e 50 de 50 dão 90 pontos', () => {
    const r = notaObjetiva(concurso('bacen'), { gerais: { acertos: 30, total: 30 }, especificos: { acertos: 50, total: 50 } })
    expect(r.nota).toBe(90)
  })
  it('Banco Central: mínimo é em acertos (15 e 25)', () => {
    const r = notaObjetiva(concurso('bacen'), { gerais: { acertos: 14, total: 30 }, especificos: { acertos: 50, total: 50 } })
    expect(r.aprovado).toBe(false)
  })
  it('CRC-PE: CAC, OT e DLP iguais a 3 dão 10 (fórmula retificada)', () => {
    expect(notaTexto('quadrix-crcpe', { cac: 3, ot: 3, dlp: 3 })).toBe(10)
    expect(notaTexto('quadrix-crcpe', { cac: 2, ot: 2, dlp: 2 })).toBeCloseTo(6.67, 2)
  })
  it('CRC-PE: eliminado abaixo de 30 pontos', () => {
    const c = concurso('crc-pe')
    expect(notaObjetiva(c, { basicos: { acertos: 10, total: 20 }, complementares: { acertos: 5, total: 10 }, especificos: { acertos: 14, total: 30 } }).aprovado).toBe(false)
    expect(notaObjetiva(c, { basicos: { acertos: 10, total: 20 }, complementares: { acertos: 5, total: 10 }, especificos: { acertos: 15, total: 30 } }).aprovado).toBe(true)
  })
  it('rubricas FCC e FGV somam no máximo 10 e 60', () => {
    expect(notaTexto('fcc-dpepb', { recorte: 2, interpretacao: 2, progressao: 3, vocabulario: 0.8, coesao: 1.6, morfossintaxe: 0.6 })).toBe(10)
    expect(notaTexto('fgv-bacen', { abordagem: 21, progressao: 21, vocabular: 6, norma: 12 })).toBe(60)
  })
})

describe('T12 participação e taxas', () => {
  const cs = CONFIG.concursos
  it('as três presenciais somam R$ 268', () => {
    expect(totalTaxas(cs, { 'dpe-pb': est('presencial'), 'crc-pe': est('presencial'), bacen: est('presencial') }).total).toBe(268)
  })
  it('só CRC-PE e Banco Central presenciais somam R$ 145', () => {
    const t = totalTaxas(cs, { 'dpe-pb': est('em_casa'), 'crc-pe': est('presencial'), bacen: est('presencial', { pago: true }) })
    expect(t.total).toBe(145)
    expect(t.pago).toBe(70)
    expect(t.falta).toBe(75)
  })
  it('"farei em casa" para os alertas de pagamento', () => {
    const c = concurso('crc-pe')
    const perto = new Date('2027-01-18T12:00:00-03:00')
    expect(alertasPrazo(c, est('presencial'), perto).length).toBeGreaterThan(0)
    expect(alertasPrazo(c, est('em_casa'), perto)).toEqual([])
  })
  it('alerta amarelo a 7 dias e vermelho a 2 dias', () => {
    const c = concurso('crc-pe')
    expect(alertasPrazo(c, est('presencial', { inscrito: true }), new Date('2027-01-14T12:00:00-03:00'))[0].nivel).toBe('amarelo')
    expect(alertasPrazo(c, est('presencial', { inscrito: true }), new Date('2027-01-18T12:00:00-03:00'))[0].nivel).toBe('vermelho')
  })
  it('depois do prazo, "Vou presencial" só aparece com "me inscrevi"', () => {
    const c = concurso('dpe-pb')
    const depois = new Date('2027-01-10T12:00:00-03:00')
    expect(opcoesDisponiveis(c, est('a_decidir'), depois)).not.toContain('presencial')
    expect(opcoesDisponiveis(c, est('presencial', { inscrito: true }), depois)).toContain('presencial')
    expect(perguntarEmCasa(c, est('presencial'), depois)).toBe(true)
  })
  it('guarda a data de cada mudança e usa a última', () => {
    const regs = [
      { id: '1', device: 'a', em: '2026-12-28T10:00:00-03:00', concurso: 'bacen', opcao: 'presencial' as const, inscrito: false, pago: false },
      { id: '2', device: 'a', em: '2026-12-29T10:00:00-03:00', concurso: 'bacen', opcao: 'em_casa' as const, inscrito: false, pago: false }
    ]
    const e = estadoParticipacao(regs, 'bacen')
    expect(e.opcao).toBe('em_casa')
    expect(e.historico.length).toBe(2)
  })
})

describe('T09 caderno de erros no fuso de Recife', () => {
  it('erro às 23h30 de Recife conta no dia de Recife, não no UTC', () => {
    expect(diaRecife('2027-01-10T23:30:00-03:00')).toBe('2027-01-10')
  })
  it('volta em 1, 3, 7 e 21 dias; sai após 3 acertos em dias diferentes; erro reinicia', () => {
    const d0 = '2027-01-10'
    const rs = [respostaTeste('q1', d0, false)]
    expect(estadoRevisao(rs)!.proxima).toBe('2027-01-11')
    rs.push(respostaTeste('q1', '2027-01-11', true))
    expect(estadoRevisao(rs)!.proxima).toBe('2027-01-14')
    rs.push(respostaTeste('q1', '2027-01-14', true))
    expect(estadoRevisao(rs)!.proxima).toBe('2027-01-21')
    rs.push(respostaTeste('q1', '2027-01-21', true))
    let st = estadoRevisao(rs)!
    expect(st.no_caderno).toBe(false)
    expect(st.proxima).toBe('2027-02-11') // manutenção em 21 dias
    rs.push(respostaTeste('q1', '2027-02-11', false))
    st = estadoRevisao(rs)!
    expect(st.no_caderno).toBe(true)
    expect(st.proxima).toBe('2027-02-12')
  })
  it('dois acertos no mesmo dia contam uma vez só', () => {
    const rs = [respostaTeste('q2', '2027-01-10', false), respostaTeste('q2', '2027-01-11', true), respostaTeste('q2', '2027-01-11', true)]
    expect(estadoRevisao(rs)!.acertos_seguidos).toBe(1)
  })
  it('acerto no chute volta para revisão', () => {
    const st = estadoRevisao([respostaTeste('q3', '2027-01-10', true, { confianca: 'chute' })])!
    expect(st.em_revisao).toBe(true)
    expect(st.proxima).toBe('2027-01-11')
  })
})

describe('T05 embaralhamento', () => {
  it('letras seguem corretas na questão e na explicação', () => {
    const q = questaoTeste(1)
    const o = ordemEmbaralhada(q, 'semente-1')
    expect(o.embaralhada).toBe(true)
    const telaDaCorreta = o.paraExibida['B']
    expect(o.paraOriginal[telaDaCorreta]).toBe('B')
    // a alternativa mostrada na posição da correta tem o texto original de B
    const pos = ['A', 'B', 'C', 'D', 'E'].indexOf(telaDaCorreta)
    expect(q.alternativas[o.exibida[pos]]).toBe('opção dois')
    const t = remapearTexto(q.explicacao!.correta, o)
    expect(t).toContain(`alternativa ${o.paraExibida['B']}`)
    expect(t).toContain(`(${o.paraExibida['D']})`)
  })
  it('não embaralha quando uma alternativa cita outra', () => {
    const q = questaoTeste(2, { alternativas: { A: 'x', B: 'y', C: 'A e B estão corretas', D: 'z', E: 'w' } })
    expect(podeEmbaralhar(q)).toBe(false)
    expect(ordemEmbaralhada(q, 's').embaralhada).toBe(false)
  })
  it('não troca a palavra "a" minúscula', () => {
    const o = ordemEmbaralhada(questaoTeste(3), 'x')
    expect(remapearTexto('a alternativa a seguir', o)).toBe('a alternativa a seguir')
  })
})

describe('T04/T08/T13 o que não pode aparecer', () => {
  const ex = { reservadas: new Set(['teste-q3']), bloqueadas: new Set(['teste-q4']) }
  it('anulada, desatualizada, reservada e bloqueada ficam fora do treino', () => {
    expect(elegivel(questaoTeste(1, { status: 'anulada' }), ex)).toBe(false)
    expect(elegivel(questaoTeste(2, { status: 'desatualizada' }), ex)).toBe(false)
    expect(elegivel(questaoTeste(3), ex)).toBe(false)
    expect(elegivel(questaoTeste(3), ex, 'avaliacao')).toBe(true)
    expect(elegivel(questaoTeste(4), ex)).toBe(false)
    expect(elegivel(questaoTeste(5, { explicacao: null }), ex)).toBe(false)
    expect(elegivel(questaoTeste(6), ex)).toBe(true)
  })
  it('bloco diário não traz reservada nem bloqueada', () => {
    const qs = Array.from({ length: 60 }, (_, i) => questaoTeste(i + 1, { disciplina: ['portugues', 'afo', 'auditoria'][i % 3] }))
    const { itens } = montarBloco({ questoes: qs, respostas: [], estados: {}, ex, hoje: '2027-01-05', agora: new Date('2027-01-05T10:00:00-03:00') })
    const ids = itens.map(i => i.questao.id)
    expect(ids).not.toContain('teste-q3')
    expect(ids).not.toContain('teste-q4')
    expect(itens.length).toBe(20)
  })
})

describe('T11 treino sem limite e sequência', () => {
  it('depois da 20ª o próximo bloco continua vindo', () => {
    const qs = Array.from({ length: 70 }, (_, i) => questaoTeste(i + 1))
    const ex = { reservadas: new Set<string>(), bloqueadas: new Set<string>() }
    const b1 = montarBloco({ questoes: qs, respostas: [], estados: {}, ex, hoje: '2027-01-05' })
    const rs = b1.itens.map(it => respostaTeste(it.questao.id, '2027-01-05', true))
    const b2 = montarBloco({ questoes: qs, respostas: rs, estados: {}, ex, hoje: '2027-01-05', jaNoDia: new Set(rs.map(r => r.questao_id)) })
    expect(b2.itens.length).toBe(20)
    expect(b2.itens.some(i => b1.itens.find(j => j.questao.id === i.questao.id))).toBe(false)
  })
  it('a sequência conta a partir de 20 respostas no dia (simulado também conta)', () => {
    const hoje = '2027-01-05'
    const rs = [
      ...Array.from({ length: 19 }, (_, i) => respostaTeste('a' + i, somarDias(hoje, -1), true)),
      ...Array.from({ length: 20 }, (_, i) => respostaTeste('b' + i, hoje, true, { contexto: i < 10 ? 'simulado' : 'treino' }))
    ]
    expect(sequencia(rs, hoje)).toBe(1)
    rs.push(respostaTeste('c', somarDias(hoje, -1), true))
    expect(sequencia(rs, hoje)).toBe(2)
  })
})

describe('simulados', () => {
  it('maior resto alterna empates pela semente', () => {
    const p = [{ id: 'a', peso: 1 }, { id: 'b', peso: 1 }, { id: 'c', peso: 1 }]
    expect(maiorResto(p, 2, 0)).toEqual({ a: 1, b: 1, c: 0 })
    expect(maiorResto(p, 2, 1)).toEqual({ a: 0, b: 1, c: 1 })
  })
  it('DPE-PB 2h: 40 questões na proporção dos blocos (13 + 27)', () => {
    const c = concurso('dpe-pb')
    const discs = ['portugues', 'legislacao_defensoria', 'direito_constitucional', 'direito_administrativo', 'contabilidade_publica', 'auditoria', 'afo']
    const qs = Array.from({ length: 140 }, (_, i) => questaoTeste(i + 1, { disciplina: discs[i % discs.length] }))
    const p = montarSimulado(c, 40, qs, [], { reservadas: new Set(), bloqueadas: new Set() })
    expect(p.questoes.length).toBe(40)
    expect(p.questoes.filter(x => x.bloco === 'gerais').length).toBe(13)
    expect(p.repetidas).toBe(0)
  })
  it('avaliação: 60 questões inéditas cobrindo as disciplinas', () => {
    const discs = ['portugues', 'afo', 'auditoria', 'informatica']
    const qs = Array.from({ length: 400 }, (_, i) => questaoTeste(i + 1, { disciplina: discs[i % 4] }))
    const a = montarAvaliacao(qs, [], { reservadas: new Set(), bloqueadas: new Set() })
    expect(a.ids.length + a.faltaram).toBe(60)
  })
})

describe('T10 backup', () => {
  beforeEach(() => { usarBanco(new BancoPortal('teste-' + Math.random())) })
  it('exportar, apagar e importar devolve o mesmo histórico', async () => {
    await gravar('respostas', respostaTeste('q9', '2027-01-05', false))
    await gravar('participacoes', { id: 'p1', device: 'ap', em: '2027-01-01T10:00:00-03:00', concurso: 'bacen', opcao: 'presencial', inscrito: true, pago: false })
    await gravar('redacoes', { id: 'red1', criado_em: '2027-01-02T10:00:00-03:00', tema_id: 't', texto: 'texto', status: 'rascunho' } as any)
    const b1 = await exportarBackup()
    await apagarHistorico()
    const vazio = await exportarBackup()
    expect(vazio.tabelas.respostas.length).toBe(0)
    await importarBackup(JSON.parse(JSON.stringify(b1)))
    const b2 = await exportarBackup()
    expect(b2.tabelas).toEqual(b1.tabelas)
  })
})
