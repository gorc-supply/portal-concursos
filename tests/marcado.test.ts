// Marcações recuperadas do PDF: sublinhado, negrito e tabela.
import { describe, expect, it } from 'vitest'
import { blocos, inline } from '../src/componentes/TextoMarcado'

describe('texto marcado', () => {
  it('separa sublinhado e negrito sem perder o resto do texto', () => {
    const p = inline('O termo __embora__ indica **concessão**.')
    expect(p).toHaveLength(5)
  })
  it('monta a tabela a partir das linhas com barra e ignora o separador', () => {
    const b = blocos('Considere a tabela:\n| Item | Custo |\n|---|---|\n| Pendrive | 30 |\nQual o total?')
    expect(b.map(x => x.tipo)).toEqual(['texto', 'tabela', 'texto'])
    expect((b[1] as any).linhas).toEqual([['Item', 'Custo'], ['Pendrive', '30']])
  })
  it('texto sem marcação fica igual', () => {
    expect(blocos('Linha 1\nLinha 2')).toEqual([{ tipo: 'texto', texto: 'Linha 1\nLinha 2' }])
  })
})
