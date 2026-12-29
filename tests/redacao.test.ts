// Testes da correção de redação (T17, T18, T19) e do Meu repertório.
import { describe, expect, it } from 'vitest'
import { escolherReferencias, lerCorrecao, margemCalibracao, montarPedido, repertorioRecente, type Calibracao, type Modelo } from '../src/lib/correcao'
import { meuRepertorio, paraRevisarHoje, pergunta, PREFIXO } from '../src/lib/repertorio'
import type { Correcao, Redacao, Repertorio, Resposta, TemaRedacao } from '../src/lib/tipos'

const banco: Repertorio[] = ['a', 'b', 'c', 'd', 'e', 'f'].map(x => ({
  id: 'ref-' + x, area: 'filosofia', autor: 'Autor ' + x.toUpperCase(), obra: 'Obra ' + x, ideia: 'Ideia ' + x, tipo: 'parafrase',
  citacao: x === 'a' ? 'trecho literal' : null, capitulo: x === 'a' ? 'cap. 1' : null, temas: ['transparência'], fonte_url: 'https://exemplo.gov.br/' + x,
  fonte_descricao: 'Fonte ' + x, conferido_em: '2026-12-28', protegida: x === 'b'
}))

const red: Redacao = {
  id: 'r1', device: 'ap', criado_em: '2027-01-02T10:00:00-03:00', atualizado_em: '2027-01-02T10:00:00-03:00', tema_id: 't1', banca: 'FCC', rubrica: 'fcc-dpepb',
  texto: 'A transparência é um dever do Estado.\nA lei existe, mas não é cumprida em muitos municípios.\nPor isso, o controle social depende de dados abertos.\nConclui-se que transparência sustenta a democracia.',
  versao: 1, manuscrita: false, tempo_s: 0, status: 'enviada'
}
const tema: TemaRedacao = { id: 't1', banca: 'FCC', origem: 'inspirado', titulo: 'Transparência', proposta: 'Discorra.', assunto: 'transparência', fonte: { descricao: 'Inspirado' } }

function json(extra: any = {}) {
  return JSON.stringify({
    criterios: [
      { id: 'recorte', nota: 1.5, descontos: [{ motivo: 'recorte amplo', trecho: 'A transparência é um dever' }] },
      { id: 'interpretacao', nota: 1 }, { id: 'progressao', nota: 2 }, { id: 'vocabulario', nota: 0.8 }, { id: 'coesao', nota: 1.2 }, { id: 'morfossintaxe', nota: 0.5 }
    ],
    aqui_cabia: [
      { paragrafo: 2, depois_de: 'a lei existe, mas não é cumprida', repertorio_id: 'ref-a', por_que_agrega: 'x', como_encaixar: 'y', tipo: 'citacao' },
      { paragrafo: 3, depois_de: 'o controle social depende de dados abertos', repertorio_id: 'ref-b', por_que_agrega: 'x', como_encaixar: 'y', tipo: 'citacao' },
      { paragrafo: 1, depois_de: 'dever do Estado', repertorio_id: 'inventada', por_que_agrega: 'x', como_encaixar: 'y' },
      { paragrafo: 4, depois_de: 'frase que não existe no texto', repertorio_id: 'ref-c', por_que_agrega: 'x', como_encaixar: 'y' },
      { paragrafo: 4, depois_de: 'transparência sustenta a democracia', repertorio_id: 'ref-d', por_que_agrega: 'x', como_encaixar: 'y' }
    ],
    prioridades: ['p1', 'p2', 'p3'], exercicio: { paragrafo: 2, instrucao: 'reescreva' },
    ...extra
  })
}

describe('lerCorrecao', () => {
  it('calcula o total pela rubrica da banca e descarta referência fora do banco conferido', () => {
    const l = lerCorrecao('```json\n' + json() + '\n```', red, banco, [])
    expect(l.erros).toEqual([])
    const c = l.correcao!
    expect(c.total).toBe(7) // 1,5+1+2+0,8+1,2+0,5
    expect(c.max).toBe(10)
    expect(c.aqui_cabia.map(a => a.repertorio_id)).toEqual(['ref-a', 'ref-b', 'ref-d'])
    expect(c.descartadas!.some(d => d.includes('inventada'))).toBe(true)
    expect(c.descartadas!.some(d => d.includes('não foi encontrado'))).toBe(true)
    // citação só se o banco tem o trecho literal e a obra não é protegida
    expect(c.aqui_cabia[0].tipo).toBe('citacao')
    expect(c.aqui_cabia[1].tipo).toBe('parafrase')
    // T18: toda referência exibida existe no banco conferido e tem fonte
    for (const a of c.aqui_cabia) expect(banco.find(b => b.id === a.repertorio_id)?.fonte_url).toMatch(/^https:/)
  })

  it('não repete referência das últimas cinco redações e explica quando ficam menos de 3', () => {
    const l = lerCorrecao(json(), red, banco, ['ref-a', 'ref-d'])
    expect(l.correcao!.aqui_cabia.map(a => a.repertorio_id)).toEqual(['ref-b'])
    expect(l.correcao!.aqui_cabia_menos_motivo).toBeTruthy()
  })

  it('ajusta nota fora do máximo e recusa critério faltando', () => {
    const fora = JSON.parse(json()); fora.criterios[0].nota = 5
    const l = lerCorrecao(JSON.stringify(fora), red, banco, [])
    expect(l.correcao!.criterios[0].nota).toBe(2)
    expect(l.avisos.length).toBeGreaterThan(0)
    const falta = JSON.parse(json()); falta.criterios.pop()
    expect(lerCorrecao(JSON.stringify(falta), red, banco, []).correcao).toBeNull()
    expect(lerCorrecao('isto não é json', red, banco, []).correcao).toBeNull()
  })

  it('usa a fórmula do CRC-PE: CAC, OT e DLP iguais a 3 dão 10', () => {
    const rq = { ...red, rubrica: 'quadrix-crcpe', banca: 'Quadrix' }
    const j = JSON.parse(json()); j.criterios = [{ id: 'cac', nota: 3 }, { id: 'ot', nota: 3 }, { id: 'dlp', nota: 3 }]
    expect(lerCorrecao(JSON.stringify(j), rq, banco, []).correcao!.total).toBe(10)
  })
})

describe('pedido e calibração', () => {
  it('o pedido leva a rubrica da banca, o texto numerado, o banco conferido e as regras', () => {
    const p = montarPedido({ redacao: red, tema, repertorio: banco, recentes: ['ref-e'], caracteresPorLinha: 70, linhas: 4 })
    expect(p).toContain('FCC — DPE-PB')
    expect(p).toContain('[§2] A lei existe')
    expect(p).toContain('[ref-a]')
    expect(p).toContain('Nunca invente citação')
    expect(p).toContain('ref-e')
    expect(p).toContain('recorte, interpretacao, progressao, vocabulario, coesao, morfossintaxe')
  })
  it('mostra a margem na escala da rubrica e bloqueia sem calibração', () => {
    const cal: Calibracao[] = [{ rubrica: 'enem', n: 12, diferenca_media_absoluta: 60, percentual_da_nota_max: 6, feita_em: '2026-12-28' }]
    expect(margemCalibracao(cal, 'fgv-bacen').texto).toContain('±3,6')
    expect(margemCalibracao(cal, 'fgv-bacen').liberada).toBe(true)
    expect(margemCalibracao(null, 'fcc-dpepb').liberada).toBe(false)
    expect(margemCalibracao([{ ...cal[0], n: 9 }], 'enem').liberada).toBe(false)
  })
})

describe('Meu repertório', () => {
  const corr = (id: string, redId: string, em: string, refs: string[]): Correcao => ({
    id, device: 'ap', criado_em: em, atualizado_em: em, redacao_id: redId, modo: 'copiar_claude', rubrica: 'fcc-dpepb', criterios: [], total: 0, max: 10,
    distancia_nivel_maximo: [], paragrafos: [], aqui_cabia: refs.map(r => ({ paragrafo: 2, depois_de: 'a lei existe', repertorio_id: r, por_que_agrega: 'x', como_encaixar: 'y', tipo: 'parafrase' })),
    argumentos_faltantes: [], erros_lingua: [], citacoes_erradas: [], prioridades: [], exercicio: { paragrafo: 1, instrucao: '' }
  })
  const resp = (ref: string, dia: string, acerto: boolean): Resposta => ({
    id: ref + dia, device: 'ap', questao_id: PREFIXO + ref, em: dia + 'T09:00:00-03:00', dia, alternativa: 'A', acerto, tempo_s: 5, confianca: null,
    contexto: 'repertorio', primeira: false, motivo_erro: null, disciplina: 'repertorio', assunto: ''
  })

  it('volta em 1, 3, 7 e 21 dias e reinicia no erro', () => {
    const cs = [corr('c1', 'r1', '2027-01-02T10:00:00-03:00', ['ref-a'])]
    let m = meuRepertorio(banco, cs, [red], [])
    expect(m[0].proxima).toBe('2027-01-03')
    m = meuRepertorio(banco, cs, [red], [resp('ref-a', '2027-01-03', true)])
    expect(m[0].proxima).toBe('2027-01-06')
    m = meuRepertorio(banco, cs, [red], [resp('ref-a', '2027-01-03', true), resp('ref-a', '2027-01-06', true)])
    expect(m[0].proxima).toBe('2027-01-13')
    m = meuRepertorio(banco, cs, [red], [resp('ref-a', '2027-01-03', true), resp('ref-a', '2027-01-06', true), resp('ref-a', '2027-01-13', true)])
    expect(m[0].proxima).toBe('2027-02-03')
    m = meuRepertorio(banco, cs, [red], [resp('ref-a', '2027-01-03', true), resp('ref-a', '2027-01-06', true), resp('ref-a', '2027-01-13', true), resp('ref-a', '2027-02-03', true)])
    expect(m[0].proxima).toBeNull()
    m = meuRepertorio(banco, cs, [red], [resp('ref-a', '2027-01-03', true), resp('ref-a', '2027-01-06', false)])
    expect(m[0].proxima).toBe('2027-01-07')
    expect(paraRevisarHoje(m, '2027-01-07')).toHaveLength(1)
    expect(paraRevisarHoje(m, '2027-01-06')).toHaveLength(0)
  })

  it('detecta quando o Gabriel usou a referência e monta pergunta com a resposta certa entre as opções', () => {
    const r2 = { ...red, id: 'r2', criado_em: '2027-01-05T10:00:00-03:00', texto: 'Como lembra o Autor A, em Obra a, ...' }
    const m = meuRepertorio(banco, [corr('c1', 'r1', '2027-01-02T10:00:00-03:00', ['ref-a'])], [red, r2], [])
    expect(m[0].usou_em).toEqual(['r2'])
    const q = pergunta(m[0], banco, [red, r2], '2027-01-03')
    expect(q.opcoes).toHaveLength(4)
    expect(q.opcoes.find(o => o.letra === q.certa)!.texto).toContain('Ideia a')
    const q2 = pergunta({ ...m[0], estagio: 1 }, banco, [red, r2], '2027-01-06')
    expect(q2.tipo).toBe('paragrafo')
    expect(q2.opcoes.find(o => o.letra === q2.certa)!.texto).toMatch(/^2º parágrafo/)
  })

  it('lista as referências das últimas cinco redações', () => {
    const rs = [1, 2, 3, 4, 5, 6].map(i => ({ ...red, id: 'r' + i, criado_em: `2027-01-0${i}T10:00:00-03:00` }))
    const cs = rs.map((r, i) => corr('c' + i, r.id, r.criado_em, ['ref-' + 'abcdef'[i]]))
    expect(repertorioRecente(cs, rs).sort()).toEqual(['ref-b', 'ref-c', 'ref-d', 'ref-e', 'ref-f'])
  })
})

describe('referências do pedido de correção', () => {
  const base = { tema: 't', texto: 'x', fonte_descricao: 'f', fonte_url: 'https://www.gov.br/inep' }
  const modelos: Modelo[] = [
    { ...base, id: 'inep-1', tipo: 'enem_1000', uso: 'redacao', banca: 'Inep', nota: 1000, nota_max: 1000 },
    { ...base, id: 'inep-c', tipo: 'enem_comentada', uso: 'redacao', banca: 'Inep', nota: null, nota_max: 1000 },
    { ...base, id: 'fgv-tec', tipo: 'padrao_resposta', uso: 'discursiva', banca: 'FGV', nota: null, nota_max: 15 },
    { ...base, id: 'fgv-red', tipo: 'padrao_resposta', uso: 'redacao', banca: 'FGV', nota: null, nota_max: 30 },
  ]
  it('usa só redação nota 1000 como nível máximo e só espelho de redação da mesma banca', () => {
    const r = escolherReferencias(modelos, 'fgv-bacen', 'abc')
    expect(r.modelo?.id).toBe('inep-1')
    expect(r.espelho?.id).toBe('fgv-red')
    expect(escolherReferencias(modelos, 'fcc-dpepb', 'abc').espelho).toBeNull()
  })
  it('o pedido não chama de nota 1000 um texto sem nota comprovada', () => {
    const r = escolherReferencias(modelos.filter(m => m.id !== 'inep-1'), 'enem', 'abc')
    expect(r.modelo).toBeNull()
  })
})
