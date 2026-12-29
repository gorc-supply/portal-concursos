// Caderno de erros (seção 5): o que volta hoje, o que vem depois, motivos e revisão com alternativas embaralhadas.
import { useMemo, useState } from 'react'
import { nomeDisciplina } from '../lib/config'
import { useExclusoes, useRespostas, useTodasQuestoes } from '../lib/estado'
import { todasRevisoes, vencidas, INTERVALOS } from '../lib/revisao'
import { motivosErro } from '../lib/estatistica'
import { elegivel, misturar } from '../lib/selecao'
import { dataBR, diaRecife } from '../lib/tempo'
import { Sessao, OpcoesDoTreino, type ItemSessao } from '../componentes/Sessao'
import { Cartao, Vazio } from '../componentes/ui'

const MOTIVO: Record<string, string> = { nao_sabia: 'Não sabia', confundi: 'Confundi', li_errado: 'Li errado', faltou_tempo: 'Faltou tempo', sem_motivo: 'Sem motivo marcado' }

export function Caderno() {
  const respostas = useRespostas()
  const todas = useTodasQuestoes()
  const ex = useExclusoes()
  const [sessao, setSessao] = useState<ItemSessao[] | null>(null)
  const hoje = diaRecife()
  const estados = useMemo(() => todasRevisoes(respostas), [respostas])
  const qs = useMemo(() => new Map((todas ?? []).map(q => [q.id, q])), [todas])

  if (!todas || !ex) return <p className="sutil">Carregando…</p>
  const ok = (id: string) => { const q = qs.get(id); return !!q && elegivel(q, ex) }
  const hojeL = vencidas(estados, hoje).filter(s => ok(s.questao_id))
  const caderno = [...estados.values()].filter(s => s.no_caderno && ok(s.questao_id))
  const futuras = [...estados.values()].filter(s => s.em_revisao && s.proxima && s.proxima > hoje && ok(s.questao_id)).sort((a, b) => a.proxima!.localeCompare(b.proxima!))
  const sairam = [...estados.values()].filter(s => s.origem === 'erro' && !s.no_caderno).length
  const mot = motivosErro(respostas.filter(r => !r.acerto))
  const porDisc = new Map<string, number>()
  for (const s of caderno) { const d = qs.get(s.questao_id)!.disciplina; porDisc.set(d, (porDisc.get(d) ?? 0) + 1) }

  function revisar(ids: string[]) {
    const l = misturar(ids.map(id => qs.get(id)!).map(q => ({ ...q })))
    setSessao(l.map(q => ({ questao: q, repetida: true, revisao: true, embaralhar: true })))
  }

  if (sessao) return (
    <div className="space-y-4">
      <Sessao inicial={sessao} rotuloEncerrar="Encerrar revisão" topo={<OpcoesDoTreino />} />
      <button className="btn-texto" onClick={() => setSessao(null)}>Voltar ao caderno</button>
    </div>
  )

  return (
    <div className="space-y-4">
      <h1>Caderno de erros</h1>
      <p className="sutil">Questão errada volta em {INTERVALOS.join(', ')} dias. Errou de novo, o ciclo reinicia. Sai do caderno depois de três acertos seguidos em dias diferentes. Na repetição, as alternativas vêm embaralhadas.</p>

      <Cartao titulo={`Para hoje: ${hojeL.length}`}>
        {hojeL.length ? <button className="btn-primario min-h-12 px-8 w-full sm:w-auto" onClick={() => revisar(hojeL.map(s => s.questao_id))}>Revisar agora</button>
          : <p className="sutil">Nada vencido hoje. As revisões também entram sozinhas no treino diário (5 por bloco).</p>}
      </Cartao>

      <div className="grid grid-cols-3 gap-3 text-center">
        <Cartao><div className="text-2xl font-bold">{caderno.length}</div><div className="sutil text-sm">no caderno</div></Cartao>
        <Cartao><div className="text-2xl font-bold">{futuras.length}</div><div className="sutil text-sm">agendadas</div></Cartao>
        <Cartao><div className="text-2xl font-bold">{sairam}</div><div className="sutil text-sm">saíram do caderno</div></Cartao>
      </div>

      {caderno.length === 0 && futuras.length === 0 ? <Vazio>O caderno está vazio. Os erros do treino aparecem aqui.</Vazio> : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 items-start">
          <Cartao titulo="Por disciplina">
            <table className="w-full text-sm"><tbody>
              {[...porDisc].sort((a, b) => b[1] - a[1]).map(([d, n]) => (
                <tr key={d} className="border-t border-slate-100 dark:border-slate-800 first:border-0">
                  <td className="py-1.5">{nomeDisciplina(d)}</td><td className="text-right">{n}</td>
                  <td className="text-right w-28"><button className="btn-texto text-sm" onClick={() => revisar(caderno.filter(s => qs.get(s.questao_id)!.disciplina === d).map(s => s.questao_id))}>Revisar</button></td>
                </tr>
              ))}
            </tbody></table>
          </Cartao>
          <Cartao titulo="Próximas revisões">
            <ul className="text-sm space-y-1">
              {futuras.slice(0, 30).map(s => { const q = qs.get(s.questao_id)!; return <li key={s.questao_id}>{dataBR(s.proxima)}: {nomeDisciplina(q.disciplina)}, {q.banca} {q.orgao} {q.ano} q{q.numero}{s.origem === 'chute' ? ' (acerto no chute)' : ''}{!s.no_caderno && s.origem === 'erro' ? ' (manutenção)' : ''}</li> })}
            </ul>
          </Cartao>
        </div>
      )}

      <Cartao titulo="Por que você errou">
        <table className="w-full text-sm"><tbody>
          {Object.entries(mot).filter(([, n]) => n > 0).map(([k, n]) => <tr key={k} className="border-t border-slate-100 dark:border-slate-800 first:border-0"><td className="py-1.5">{MOTIVO[k]}</td><td className="text-right">{n}</td></tr>)}
        </tbody></table>
        {Object.values(mot).every(n => n === 0) && <p className="sutil">Sem erros registrados.</p>}
      </Cartao>
    </div>
  )
}
