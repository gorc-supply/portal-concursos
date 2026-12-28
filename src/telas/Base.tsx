// Tela Base (seção 3.9 e 9.3): quantas questões há, onde falta, fila de revisão, reportes, provas de origem e importador.
import { useMemo } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../lib/db'
import { CONFIG, nomeDisciplina } from '../lib/config'
import { useExclusoes, useKV, useRespostas, useTodasQuestoes } from '../lib/estado'
import { elegivel } from '../lib/selecao'
import { mediaDiaria } from '../lib/estatistica'
import { usePrefs } from '../lib/prefs'
import { dataHoraBR } from '../lib/tempo'
import { Cartao, Vazio } from '../componentes/ui'
import { Importador } from '../componentes/Importador'
import type { Reporte } from '../lib/tipos'

const MINIMO = 10

export function Base() {
  const todas = useTodasQuestoes()
  const ex = useExclusoes()
  const respostas = useRespostas()
  const prefs = usePrefs()
  const fila = useKV<any[] | null>('fila_revisao', null)
  const indice = useKV<any | null>('indice', null)
  const provas = (useLiveQuery(() => db.provas_fonte.toArray(), [], []) ?? []) as any[]
  const reportes = (useLiveQuery(() => db.reportes.toArray(), [], []) ?? []) as Reporte[]

  const d = useMemo(() => {
    if (!todas || !ex) return null
    const ativas = todas.filter(q => elegivel(q, ex) && q.formato !== 'certo_errado')
    const ce = todas.filter(q => q.formato === 'certo_errado' && elegivel(q, ex, 'certo_errado')).length
    const bancas = [...new Set(ativas.map(q => q.banca))].sort()
    const porDisc = new Map<string, Record<string, number>>()
    for (const q of ativas) { const m = porDisc.get(q.disciplina) ?? {}; m[q.banca] = (m[q.banca] ?? 0) + 1; porDisc.set(q.disciplina, m) }
    const vistas = new Set(respostas.map(r => r.questao_id))
    const ineditas = ativas.filter(q => !vistas.has(q.id)).length
    return { ativas, ce, bancas, porDisc, ineditas, reservadas: ex.reservadas.size, bloqueadas: ex.bloqueadas.size }
  }, [todas, ex, respostas])

  if (!d) return <p className="sutil">Carregando…</p>
  const ritmo = Math.max(mediaDiaria(respostas), prefs.questoes_dia)
  const dias = Math.floor(d.ineditas / ritmo)
  const total = (m?: Record<string, number>) => Object.values(m ?? {}).reduce((s, x) => s + x, 0)

  return (
    <div className="space-y-4">
      <h1>Base de questões</h1>
      {d.ativas.length === 0 && <Vazio>Sem questões neste aparelho. Conecte ao repositório de dados na tela Conexão.</Vazio>}
      <div className="grid grid-cols-2 gap-3">
        <Cartao><div className="text-2xl font-bold">{d.ativas.length}</div><div className="sutil">questões validadas ativas</div></Cartao>
        <Cartao><div className="text-2xl font-bold">{dias}</div><div className="sutil">dias de inéditas no ritmo atual ({d.ineditas} inéditas, {Math.round(ritmo)}/dia)</div></Cartao>
      </div>
      <p className="sutil text-sm">Meta da primeira entrega: 300 validadas e pelo menos {MINIMO} por disciplina. Depois: 1.500 e 5.000. {d.reservadas} reservadas para avaliações{d.bloqueadas ? `, ${d.bloqueadas} bloqueadas por prova em casa` : ''}{d.ce ? `, mais ${d.ce} itens de certo ou errado (treino à parte)` : ''}.</p>

      <Cartao titulo="Por banca e disciplina">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="sutil text-left"><th className="py-1">Disciplina</th>{d.bancas.map(b => <th key={b} className="text-right px-1">{b}</th>)}<th className="text-right px-1">Total</th></tr></thead>
            <tbody>
              {CONFIG.disciplinas_base.map(x => {
                const m = d.porDisc.get(x.id); const t = total(m)
                return (
                  <tr key={x.id} className="border-t border-slate-100 dark:border-slate-800">
                    <td className="py-1.5">{x.nome}</td>
                    {d.bancas.map(b => <td key={b} className="text-right px-1">{m?.[b] ?? 0}</td>)}
                    <td className={`text-right px-1 font-semibold ${t < MINIMO ? 'text-red-700 dark:text-red-400' : ''}`}>{t}{t < MINIMO ? ' ✗ falta' : ''}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </Cartao>

      <Cartao titulo="Onde falta questão, por concurso">
        {CONFIG.concursos.map(c => {
          const faltas = c.objetiva.blocos.flatMap(b => b.disciplinas).map(di => {
            const n = d.ativas.filter(q => q.serve_para.includes(c.id) && di.base.includes(q.disciplina)).length
            return { di, n }
          }).filter(x => x.n < Math.max(MINIMO, x.di.questoes * 3))
          return (
            <div key={c.id} className="mb-3">
              <strong>{c.sigla}</strong>
              {faltas.length ? <ul className="text-sm list-disc ml-5">{faltas.map(f => <li key={f.di.id}>{f.di.nome}: {f.n} {f.n === 1 ? 'questão' : 'questões'} (a prova tem {f.di.questoes}{f.di.estimativa ? ', estimativa' : ''})</li>)}</ul>
                : <p className="text-sm sutil">Todas as disciplinas com pelo menos 3 vezes o número de questões da prova.</p>}
            </div>
          )
        })}
      </Cartao>

      <Cartao titulo={`Fila de revisão${fila ? ` (${fila.length})` : ''}`}>
        <p className="sutil text-sm mb-2">Questões que não foram publicadas: extração com problema, resolução divergente do gabarito, artigo de lei não encontrado ou gabarito não definitivo.</p>
        {fila?.length ? (
          <details><summary className="cursor-pointer min-h-11 flex items-center">Ver a fila</summary>
            <ul className="text-sm space-y-1 mt-2">{fila.slice(0, 300).map((f: any, i: number) => <li key={i}><span className="font-mono text-xs">{f.id}</span>: {f.motivo}</li>)}</ul>
          </details>
        ) : <p className="sutil text-sm">{fila ? 'Vazia.' : 'Ainda não baixada.'}</p>}
        {indice?.contagem && <p className="text-xs sutil mt-2">Na última validação: {Object.entries(indice.contagem).map(([k, v]) => `${k.replace(/_/g, ' ')} ${v}`).join(' · ')}.</p>}
      </Cartao>

      <Cartao titulo={`Erros reportados (${reportes.length})`}>
        {reportes.length ? <ul className="text-sm space-y-1">{reportes.sort((a, b) => b.em.localeCompare(a.em)).map(r => <li key={r.id}>{dataHoraBR(r.em)}, <span className="font-mono text-xs">{r.questao_id}</span>: {r.descricao}</li>)}</ul>
          : <p className="sutil text-sm">Nenhum. Use "Reportar erro" depois de responder uma questão; ela sai do treino até ser revista.</p>}
      </Cartao>

      <Importador />

      <Cartao titulo={`Provas de origem (${provas.length})`}>
        <ul className="text-sm space-y-1">
          {provas.sort((a, b) => a.id.localeCompare(b.id)).map(p => (
            <li key={p.id}>{p.banca} · {p.orgao} {p.ano} · {p.cargo} (tipo {p.tipo_prova}): <a href={p.url_prova} target="_blank" rel="noreferrer">prova</a>, <a href={p.url_gabarito} target="_blank" rel="noreferrer">gabarito {p.gabarito_status ?? ''}</a></li>
          ))}
        </ul>
      </Cartao>
    </div>
  )
}
