// Desempenho (seção 8.2 e 8.3): oito gráficos, cada um com a frase de conclusão.
import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import {
  Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis, Cell
} from 'recharts'
import { CONFIG } from '../lib/config'
import { useCorrecoes, useRedacoes, useRespostas } from '../lib/estado'
import { usePrefs } from '../lib/prefs'
import { MIN_RESPOSTAS, certoErrado, disciplinaPorBanca, fmtTaxa, porBanca, type Taxa } from '../lib/estatistica'
import { nomeDisciplina } from '../lib/config'
import { g1Semanal, g2Disciplinas, g3Calor, g4Projecao, g5PorDia, g6Tempo, g7Redacoes, g8Motivos, MOTIVOS } from '../lib/desempenho'
import { Cartao } from '../componentes/ui'

const COR_CONC: Record<string, string> = { 'dpe-pb': '#2563eb', 'crc-pe': '#16a34a', bacen: '#d97706' }
const CORES = ['#2563eb', '#16a34a', '#d97706', '#9333ea', '#dc2626', '#0891b2']
const eixo = { fontSize: 11 }

function Grafico({ n, titulo, frase, children, altura = 'h-64' }: { n: number; titulo: string; frase: string; children: React.ReactNode; altura?: string }) {
  return (
    <Cartao titulo={`${n}. ${titulo}`}>
      <p className="text-sm font-medium mb-2">{frase}</p>
      <div className={altura} role="img" aria-label={`${titulo}. ${frase}`}>{children}</div>
    </Cartao>
  )
}

export function Desempenho() {
  const rs = useRespostas()
  const redacoes = useRedacoes()
  const correcoes = useCorrecoes()
  const prefs = usePrefs()
  const d = useMemo(() => ({
    g1: g1Semanal(rs), g2: g2Disciplinas(rs), g3: g3Calor(rs), g4: g4Projecao(rs), g5: g5PorDia(rs, prefs.questoes_dia),
    g6: g6Tempo(rs), g7: g7Redacoes(redacoes, correcoes), g8: g8Motivos(rs)
  }), [rs, redacoes, correcoes, prefs.questoes_dia])
  const alvo = prefs.alvo_interno_pct
  // inéditas criadas por IA: estatística separada, fora dos gráficos e da projeção (seção 9.4)
  const ia = useMemo(() => {
    const p = rs.filter(r => r.ia && r.primeira && r.contexto !== 'certo_errado')
    return { n: p.length, acertos: p.filter(r => r.acerto).length }
  }, [rs])
  const bancas = useMemo(() => porBanca(rs), [rs])
  const cruz = useMemo(() => disciplinaPorBanca(rs), [rs])
  const ce = useMemo(() => certoErrado(rs), [rs])

  return (
    <div className="space-y-4">
      <h1>Desempenho</h1>
      <p className="sutil text-sm">Percentuais contam só a primeira tentativa de cada questão, sempre com a quantidade ao lado. Disciplina com menos de {MIN_RESPOSTAS} respostas aparece como "poucos dados". Atingir o mínimo do edital não é ser classificado: a DPE-PB tem 1 vaga. Seu alvo interno é {alvo}% (meta editável em <Link to="/conexao">Conexão</Link>, não é nota de corte).</p>

      <Grafico n={1} titulo="Acerto por semana" frase={d.g1.frase}>
        <ResponsiveContainer>
          <LineChart data={d.g1.dados} margin={{ left: -20, right: 8, top: 8 }}>
            <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
            <XAxis dataKey="semana" tick={eixo} /><YAxis domain={[0, 100]} tick={eixo} unit="%" />
            <Tooltip formatter={(v: any, _n: any, p: any) => [`${v}% (${p.payload.acertos} de ${p.payload.n})`, 'Acerto']} />
            {d.g1.minimos.map(m => <ReferenceLine key={m.id} y={m.pct} stroke={COR_CONC[m.id]} strokeDasharray="4 4" label={{ value: `mín. ${m.sigla} ${m.pct}%`, fontSize: 10, position: 'insideTopRight', fill: COR_CONC[m.id] }} />)}
            <ReferenceLine y={alvo} stroke="currentColor" strokeDasharray="2 6" label={{ value: `meta ${alvo}%`, fontSize: 10, position: 'insideBottomRight' }} />
            <Line dataKey="pct" name="Acerto" stroke="#64748b" strokeWidth={3} connectNulls dot />
          </LineChart>
        </ResponsiveContainer>
      </Grafico>

      <Grafico n={2} titulo="Acerto por disciplina" frase={d.g2.frase} altura="">
        <div style={{ height: Math.max(160, d.g2.dados.length * 34) }}>
          <ResponsiveContainer>
            <BarChart data={d.g2.dados} layout="vertical" margin={{ left: 0, right: 40 }}>
              <XAxis type="number" domain={[0, 100]} tick={eixo} unit="%" /><YAxis type="category" dataKey="nome" width={130} tick={{ fontSize: 10 }} />
              <Tooltip formatter={(v: any, _n: any, p: any) => [`${v}% (${p.payload.acertos} de ${p.payload.n})${p.payload.poucos ? ' · poucos dados' : ''}`, 'Acerto']} />
              <ReferenceLine x={alvo} stroke="currentColor" strokeDasharray="2 6" />
              <Bar dataKey="pct" label={{ position: 'right', fontSize: 10, formatter: (v: any) => `${v}%` } as any}>
                {d.g2.dados.map(x => <Cell key={x.id} fill={x.poucos ? '#94a3b8' : '#2563eb'} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Grafico>
      {d.g2.dados.some(x => x.poucos) && <p className="sutil text-xs -mt-3 px-1">Barras cinza: poucos dados (menos de {MIN_RESPOSTAS} respostas): {d.g2.dados.filter(x => x.poucos).map(x => `${x.nome} ${x.acertos}/${x.n}`).join(', ')}.</p>}

      <Cartao titulo="Acerto por banca">
        {bancas.length ? (
          <>
            <ul className="grid gap-1">
              {bancas.map(b => <li key={b.banca} className="flex justify-between gap-3 text-sm"><span>{b.banca}</span><span>{celula(b.taxa)}</span></li>)}
            </ul>
            <div className="overflow-x-auto mt-3">
              <table className="text-xs min-w-full" aria-label="Acerto por disciplina e banca">
                <thead><tr><th className="text-left pr-2">Disciplina</th>{cruz.bancas.map(b => <th key={b} className="px-1 font-normal sutil">{b}</th>)}<th className="px-1">Total</th></tr></thead>
                <tbody>{cruz.linhas.sort((a, b) => nomeDisciplina(a.disciplina).localeCompare(nomeDisciplina(b.disciplina))).map(l => (
                  <tr key={l.disciplina} className="border-t border-slate-200 dark:border-slate-700">
                    <td className="pr-2 py-1">{nomeDisciplina(l.disciplina)}</td>
                    {cruz.bancas.map(b => <td key={b} className="px-1 text-center">{l.celulas[b] ? celula(l.celulas[b]) : <span className="sutil">·</span>}</td>)}
                    <td className="px-1 text-center font-medium">{celula(l.total)}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            <p className="sutil text-xs mt-1">Primeira tentativa de múltipla escolha. Com menos de {MIN_RESPOSTAS} respostas, só a contagem.</p>
          </>
        ) : <p className="sutil text-sm">Sem respostas ainda.</p>}
      </Cartao>

      <Cartao titulo="3. Assunto por semana">
        <p className="text-sm font-medium mb-2">{d.g3.frase}</p>
        {d.g3.linhas.length ? (
          <div className="overflow-x-auto">
            <table className="text-xs border-separate border-spacing-0.5 min-w-full">
              <thead><tr><th className="text-left">Assunto</th>{d.g3.semanas.map(s => <th key={s} className="font-normal sutil">{s}</th>)}</tr></thead>
              <tbody>{d.g3.linhas.map(l => (
                <tr key={l.assunto}><td className="pr-2 max-w-40 truncate" title={l.assunto}>{l.assunto}</td>
                  {l.celulas.map((t, i) => <td key={i} className="text-center rounded w-12 h-8" style={{ background: t.n ? calor(t.pct!) : 'transparent' }} title={t.n ? `${Math.round(t.pct! * 100)}% (${t.acertos} de ${t.n})` : 'sem respostas'}>{t.n ? <span className="text-slate-900">{Math.round(t.pct! * 100)}<span className="opacity-70">/{t.n}</span></span> : <span className="sutil">·</span>}</td>)}
                </tr>
              ))}</tbody>
            </table>
            <p className="sutil text-xs mt-1">Cada célula: % de acerto / respostas. Vermelho = abaixo de 50%, amarelo = 50–79%, verde = 80% ou mais.</p>
          </div>
        ) : <p className="sutil text-sm">Sem respostas ainda.</p>}
      </Cartao>

      <Grafico n={4} titulo="Nota projetada (% do máximo)" frase={d.g4.frase}>
        <ResponsiveContainer>
          <LineChart data={d.g4.dados} margin={{ left: -20, right: 8, top: 8 }}>
            <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
            <XAxis dataKey="semana" tick={eixo} /><YAxis domain={[0, 100]} tick={eixo} unit="%" />
            <Tooltip formatter={(v: any, n: any, p: any) => [`${v}% (${p.payload[p.dataKey + '_n']} respostas)`, n]} />
            <Legend wrapperStyle={{ fontSize: 11 }} />
            {CONFIG.concursos.map(c => <Line key={c.id} dataKey={c.id} name={c.sigla} stroke={COR_CONC[c.id]} strokeWidth={2} connectNulls dot />)}
          </LineChart>
        </ResponsiveContainer>
      </Grafico>

      <Grafico n={5} titulo="Questões por dia e meta" frase={d.g5.frase}>
        <ResponsiveContainer>
          <BarChart data={d.g5.dados} margin={{ left: -20, right: 8, top: 8 }}>
            <CartesianGrid strokeDasharray="3 3" opacity={0.3} vertical={false} />
            <XAxis dataKey="dia" tick={{ fontSize: 9 }} interval={4} /><YAxis tick={eixo} allowDecimals={false} />
            <Tooltip />
            <ReferenceLine y={prefs.questoes_dia} stroke="#dc2626" strokeDasharray="4 4" label={{ value: `meta ${prefs.questoes_dia}`, fontSize: 10, position: 'insideTopLeft' }} />
            <Bar dataKey="questoes" name="Questões" fill="#2563eb" />
          </BarChart>
        </ResponsiveContainer>
      </Grafico>

      <Grafico n={6} titulo="Tempo por questão e acerto, por disciplina" frase={d.g6.frase}>
        <ResponsiveContainer>
          <ScatterChart margin={{ left: -10, right: 16, top: 8, bottom: 8 }}>
            <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
            <XAxis type="number" dataKey="tempo" name="Tempo" unit=" s" tick={eixo} />
            <YAxis type="number" dataKey="pct" name="Acerto" unit="%" domain={[0, 100]} tick={eixo} />
            <ZAxis type="number" dataKey="n" range={[40, 300]} name="Respostas" />
            <Tooltip formatter={(v: any, n: any) => [v, n]} labelFormatter={() => ''} content={({ payload }) => payload?.[0] ? <div className="cartao text-xs p-2">{(payload[0].payload as any).nome}: {(payload[0].payload as any).tempo} s, {(payload[0].payload as any).pct}% ({(payload[0].payload as any).acertos} de {(payload[0].payload as any).n})</div> : null} />
            <Scatter data={d.g6.dados} fill="#2563eb">{d.g6.dados.map((x, i) => <Cell key={x.id} fill={CORES[i % CORES.length]} />)}</Scatter>
          </ScatterChart>
        </ResponsiveContainer>
      </Grafico>

      <Cartao titulo="7. Nota das redações por critério">
        <p className="text-sm font-medium mb-2">{d.g7.frase}</p>
        {d.g7.series.map(s => (
          <div key={s.rubrica.id} className="mt-2">
            <p className="sutil text-xs">{s.rubrica.nome} · % do máximo de cada critério</p>
            {s.dados.length >= 2 ? (
              <div className="h-56" role="img" aria-label={`Nota por critério, ${s.rubrica.nome}`}>
                <ResponsiveContainer>
                  <LineChart data={s.dados} margin={{ left: -20, right: 8, top: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                    <XAxis dataKey="dia" tick={eixo} /><YAxis domain={[0, 100]} tick={eixo} />
                    <Tooltip /><Legend wrapperStyle={{ fontSize: 10 }} />
                    {s.rubrica.criterios.map((k, i) => <Line key={k.id} dataKey={k.id} name={k.nome.replace(/^.*?: /, '')} stroke={CORES[i % CORES.length]} dot />)}
                    <Line dataKey="total" name="Total" stroke="#64748b" strokeWidth={3} dot />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            ) : <p className="sutil text-sm">O gráfico aparece a partir de duas redações corrigidas nesta rubrica.</p>}
          </div>
        ))}
        <Link to="/redacao?aba=evolucao" className="text-sm">Ver a evolução completa da redação</Link>
      </Cartao>

      <Grafico n={8} titulo="Motivo dos erros por semana" frase={d.g8.frase}>
        <ResponsiveContainer>
          <BarChart data={d.g8.dados} margin={{ left: -20, right: 8, top: 8 }}>
            <CartesianGrid strokeDasharray="3 3" opacity={0.3} vertical={false} />
            <XAxis dataKey="semana" tick={eixo} /><YAxis tick={eixo} allowDecimals={false} />
            <Tooltip /><Legend wrapperStyle={{ fontSize: 11 }} />
            {MOTIVOS.map(m => <Bar key={m.id} dataKey={m.id} name={m.nome} stackId="m" fill={m.cor} />)}
          </BarChart>
        </ResponsiveContainer>
      </Grafico>

      {ce.n > 0 && (
        <Cartao titulo="Certo ou Errado, à parte">
          <p>{fmtTaxa(ce)}.</p>
          <p className="sutil text-sm mt-1">Itens no estilo Cebraspe, só do treino extra. Não entram nos gráficos acima, nos simulados nem na nota projetada.</p>
        </Cartao>
      )}

      {ia.n > 0 && (
        <Cartao titulo="Questões inéditas (IA), à parte">
          <p>{ia.acertos} de {ia.n} certas na primeira tentativa{ia.n >= MIN_RESPOSTAS ? ` (${Math.round(ia.acertos / ia.n * 100)}%)` : ', poucos dados'}.</p>
          <p className="sutil text-sm mt-1">Não entram nos gráficos acima nem na nota projetada: não são questões de prova.</p>
        </Cartao>
      )}
    </div>
  )
}

function celula(t: Taxa): string {
  if (!t.n) return '·'
  return t.n >= MIN_RESPOSTAS ? `${Math.round(t.pct! * 100)}% (${t.acertos}/${t.n})` : `${t.acertos}/${t.n}`
}

function calor(p: number): string {
  if (p < 0.5) return '#fecaca'
  if (p < 0.8) return '#fde68a'
  return '#bbf7d0'
}
