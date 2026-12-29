// Atualização do banco do aparelho (versão 1 → 2, tabela de figuras): o histórico de respostas fica intacto.
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { describe, expect, it } from 'vitest'
import { BancoPortal } from '../src/lib/db'

describe('migração do banco local', () => {
  it('abrir a versão nova mantém respostas, simulados e preferências da versão 1', async () => {
    const nome = 'migracao-' + Math.random()
    const v1 = new Dexie(nome)
    v1.version(1).stores({ respostas: 'id, questao_id, dia, contexto, disciplina', simulados: 'id, concurso', kv: 'chave' })
    await v1.open()
    await v1.table('respostas').bulkPut([{ id: 'r1', questao_id: 'fgv-x-q1', dia: '2026-12-28', acerto: true }, { id: 'r2', questao_id: 'quadrix-y-q2', dia: '2026-12-28', acerto: false }])
    await v1.table('simulados').put({ id: 's1', concurso: 'bacen' })
    await v1.table('kv').put({ chave: 'opcoes_treino', valor: { antesDeVer: true } })
    v1.close()

    const v2 = new BancoPortal(nome)
    await v2.open()
    expect(v2.verno).toBe(2)
    expect(await v2.respostas.count()).toBe(2)
    expect((await v2.respostas.get('r2'))?.questao_id).toBe('quadrix-y-q2')
    expect(await v2.simulados.count()).toBe(1)
    expect((await v2.kv.get('opcoes_treino'))?.valor).toEqual({ antesDeVer: true })
    await v2.imagens.put({ caminho: 'base/imagens/x.png', sha: 'abc', blob: new Blob(['x']) })
    expect(await v2.imagens.count()).toBe(1)
    v2.close()
  })
})
