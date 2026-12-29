// Avaliações de evolução (seção 8.1): dia 0, dia 7 e a cada 28 dias, com "Antes e agora".
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { db } from '../lib/db'
import { nomeDisciplina } from '../lib/config'
import { useAvaliacoes, useSimulados, useTodasQuestoes } from '../lib/estado'
import { iniciarAvaliacao, reservarAvaliacao, resultado, MIN_AVALIACAO } from '../lib/simulado'
import { dataBR, diaRecife } from '../lib/tempo'
import { Alerta, Cartao, pct } from '../componentes/ui'
import type { Avaliacao } from '../lib/tipos'

const nomeAv = (i: number) => (i === 0 ? 'Dia 0 (diagnóstico)' : i === 1 ? 'Dia 7' : `Mês ${i - 1}`)

export function Avaliacoes() {
  const nav = useNavigate()
  const avs = useAvaliacoes()
  const simulados = useSimulados()
  const todas = useTodasQuestoes()
  const [reservando, setReservando] = useState(false)
  const hoje = diaRecife()
  const qs = useMemo(() => new Map((todas ?? []).map(q => [q.id, q])), [todas])

  // o dia 0 é a primeira coisa que o portal pede: reserva as 60 questões assim que há base
  useEffect(() => {
    if (!todas?.length || reservando) return
    db.avaliacoes.count().then(n => { if (n === 0) { setReservando(true); reservarAvaliacao(0, hoje).finally(() => setReservando(false)) } })
  }, [todas?.length]) // eslint-disable-line react-hooks/exhaustive-deps

  const ordenadas = [...avs].sort((a, b) => a.indice - b.indice)
  const concluidas = ordenadas.filter(a => a.concluida_em && a.simulado_id)
  const res = concluidas.map(a => { const s = simulados.find(x => x.id === a.simulado_id); return { a, r: s ? resultado(s, qs) : null } })
  const discs = [...new Set(res.flatMap(x => x.r?.porDisciplina.map(d => d.id) ?? []))].sort((a, b) => nomeDisciplina(a).localeCompare(nomeDisciplina(b)))

  async function comecar(a: Avaliacao) {
    if (!a.simulado_id && !confirm(`Começar agora? São ${a.questoes.length} questões em ${MIN_AVALIACAO / 60}h${MIN_AVALIACAO % 60 || ''}, sem pausa e sem gabarito até o fim.`)) return
    const s = await iniciarAvaliacao(a)
    nav(`/simulado/${s.id}`)
  }

  if (!todas) return <p className="sutil">Carregando…</p>
  if (!todas.length) return <div className="space-y-4"><h1>Avaliações</h1><Alerta nivel="info">Sem questões neste aparelho. <Link to="/conexao">Conecte ao repositório de dados</Link>.</Alerta></div>

  return (
    <div className="space-y-4">
      <h1>Avaliações de evolução</h1>
      <p className="sutil">60 questões de todas as disciplinas das três provas, sem redação, em 2h30. A mesma distribuição de disciplinas e de dificuldade, sempre com questões inéditas, para a comparação ser justa. Essas questões ficam reservadas e não aparecem no treino antes da avaliação.</p>
      {ordenadas.map(a => {
        const s = simulados.find(x => x.id === a.simulado_id)
        const liberada = a.previsto_para <= hoje
        return (
          <Cartao key={a.id} titulo={nomeAv(a.indice)}>
            {a.concluida_em ? (
              <p>✓ Feita em {dataBR(diaRecife(a.concluida_em))}. <Link to={`/simulado/${a.simulado_id}`}>Ver resultado</Link></p>
            ) : s && !s.entregue_em ? (
              <button className="btn-primario w-full" onClick={() => comecar(a)}>Continuar (o tempo está correndo)</button>
            ) : liberada ? (
              <>
                <p className="mb-2">{a.questoes.length} questões reservadas{a.questoes.length < 60 ? ` (faltaram ${60 - a.questoes.length} inéditas na base)` : ''}{a.outra_banca ? `; ${a.outra_banca} de outra banca, porque faltou questão da banca da prova` : ''}.</p>
                <button className="btn-primario w-full" onClick={() => comecar(a)}>Começar</button>
              </>
            ) : <p>Disponível a partir de {dataBR(a.previsto_para)}. {a.questoes.length} questões já reservadas.</p>}
          </Cartao>
        )
      })}

      <Cartao titulo="Antes e agora">
        {res.length < 2 ? <p className="sutil">A comparação aparece depois da segunda avaliação.{res.length === 1 ? ' A primeira já está feita.' : ''}</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="sutil text-left"><th className="py-1">Disciplina</th>{res.map(x => <th key={x.a.id} className="text-right px-1">{nomeAv(x.a.indice)}</th>)}</tr></thead>
              <tbody>
                <tr className="border-t border-slate-100 dark:border-slate-800 font-semibold"><td className="py-1.5">Total</td>{res.map(x => <td key={x.a.id} className="text-right px-1">{x.r ? `${x.r.acertos}/${x.r.total}` : '—'}</td>)}</tr>
                {discs.map(d => (
                  <tr key={d} className="border-t border-slate-100 dark:border-slate-800">
                    <td className="py-1.5">{nomeDisciplina(d)}</td>
                    {res.map(x => { const t = x.r?.porDisciplina.find(y => y.id === d)?.taxa; return <td key={x.a.id} className="text-right px-1">{t ? `${pct(t.pct)} (${t.acertos}/${t.n})` : '—'}</td> })}
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="sutil text-xs mt-2">Poucas questões por disciplina em cada avaliação: olhe a tendência, não um ponto isolado.</p>
          </div>
        )}
      </Cartao>
    </div>
  )
}
