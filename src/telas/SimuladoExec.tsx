// Execução de simulado/avaliação com regras de prova real (seção 6) e o resultado (6.2).
import { CorpoTextoApoio, Marcado } from '../componentes/TextoMarcado'
import { Figuras } from '../componentes/Figuras'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, gravar } from '../lib/db'
import { CONFIG, nomeDisciplina } from '../lib/config'
import { useTodasQuestoes, useCorrecoes, useRedacoes } from '../lib/estado'
import { entregar, resultado, responderQuestao, restanteMs } from '../lib/simulado'
import { notaFinal } from '../lib/nota'
import { sincronizar } from '../lib/sync'
import { agoraISO, formatarTempo, dataHoraBR } from '../lib/tempo'
import { LETRAS, type Letra, type ProvaEmCasa, type Questao, type Simulado } from '../lib/tipos'
import { Clock } from 'lucide-react'
import { Alerta, Cartao, Situacao, pct } from '../componentes/ui'
import { QuestaoRevisao } from '../componentes/QuestaoRevisao'
import { EditorRedacao } from '../componentes/EditorRedacao'

function nomeSim(s: Simulado) {
  if (s.formato === 'avaliacao') return 'Avaliação de evolução'
  const c = CONFIG.concursos.find(x => x.id === s.concurso)
  return `Simulado ${c?.sigla ?? s.concurso}, ${s.formato === 'completo' ? 'completo' : s.formato}${s.formato === 'prova_em_casa' ? ' (prova em casa)' : ''}`
}

function Prova({ s: s0, qs }: { s: Simulado; qs: Map<string, Questao> }) {
  const [s, setS] = useState(s0)
  const pec = useLiveQuery(async () => (s0.prova_casa_id ? ((await db.provas_em_casa.get(s0.prova_casa_id)) ?? null) : null), [s0.prova_casa_id]) as ProvaEmCasa | null | undefined
  const [idx, setIdx] = useState(0)
  const [aba, setAba] = useState<'questao' | 'folha' | 'texto'>('questao')
  const [agora, setAgora] = useState(Date.now())
  const [avisos, setAvisos] = useState<string[]>([])
  const entrando = useRef(Date.now())
  const atual = useRef(s)
  async function salvar(m: Partial<Simulado>) {
    // o estado local muda na hora; a gravação vai em seguida, sempre na ordem dos toques
    const n: Simulado = { ...atual.current, ...m, atualizado_em: agoraISO() }
    atual.current = n; setS(n)
    fila.current = fila.current.then(() => gravar('simulados', n)).then(() => undefined)
    await fila.current
  }
  const fila = useRef<Promise<void>>(Promise.resolve())
  const resta = restanteMs(s, agora)

  useEffect(() => { const t = setInterval(() => setAgora(Date.now()), 1000); return () => clearInterval(t) }, [])

  // avisos aos 30 e 10 minutos; entrega automática no fim
  useEffect(() => {
    const min = resta / 60000
    for (const m of [30, 10]) {
      const k = `${m} minutos`
      if (min <= m && min > m - 1 && !avisos.includes(k)) {
        setAvisos(a => [...a, k])
        try { navigator.vibrate?.(300) } catch { /* sem vibração */ }
      }
    }
    if (resta <= 0) { const q = acumular(); fila.current.then(() => entregar({ ...atual.current, questoes: q }, true)).then(() => sincronizar()) }
  }, [Math.floor(resta / 1000)]) // eslint-disable-line react-hooks/exhaustive-deps

  // tempo por questão: soma enquanto a questão está na tela
  function acumular(proxIdx?: number) {
    const dt = (Date.now() - entrando.current) / 1000
    entrando.current = Date.now()
    if (aba !== 'questao' || dt <= 0) return atual.current.questoes
    const qsN = atual.current.questoes.map((q, i) => (i === idx ? { ...q, tempo_s: q.tempo_s + dt } : q))
    if (proxIdx != null) setIdx(proxIdx)
    return qsN
  }
  async function ir(i: number) { const qsN = acumular(i); await salvar({ questoes: qsN }); setIdx(i); setAba('questao') }
  async function marcar(i: number, l: Letra | null) {
    const base = { ...atual.current, questoes: acumular() }
    await salvar({ questoes: responderQuestao(base, i, l) })
  }
  async function revisar(i: number) {
    await salvar({ questoes: atual.current.questoes.map((q, j) => (j === i ? { ...q, marcada: !q.marcada } : q)) })
  }
  async function entregarAgora() {
    const brancos = s.questoes.filter(q => !q.resposta).length
    if (!confirm(`Entregar agora?${brancos ? ` ${brancos} em branco.` : ''} Depois de entregar não dá para mudar.`)) return
    const qsN = acumular()
    await fila.current
    await entregar({ ...atual.current, questoes: qsN })
    sincronizar()
  }

  // teclado: A a E marca, setas navegam
  useEffect(() => {
    function tecla(e: KeyboardEvent) {
      const t = e.target as HTMLElement
      if (aba !== 'questao' || (t && (t.tagName === 'TEXTAREA' || t.tagName === 'INPUT'))) return
      const k = e.key.toUpperCase()
      if (LETRAS.includes(k as Letra)) { e.preventDefault(); marcar(idx, k as Letra) }
      else if (e.key === 'ArrowRight' || e.key === 'Enter') { if (idx + 1 < s.questoes.length) ir(idx + 1) }
      else if (e.key === 'ArrowLeft') { if (idx > 0) ir(idx - 1) }
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  })

  const sq = s.questoes[idx]
  const q = sq ? qs.get(sq.questao_id) : undefined
  const texto = useLiveQuery(() => (q?.texto_apoio_id ? db.textos_apoio.get(q.texto_apoio_id) : undefined), [q?.texto_apoio_id])
  const respondidas = s.questoes.filter(x => x.resposta).length

  return (
    <div className="space-y-3">
      <div className="sticky top-0 z-20 -mx-4 px-4 md:-mx-8 md:px-8 py-2.5 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center justify-between gap-2">
          <span className={`flex items-center gap-2 text-2xl font-bold tabular-nums ${resta < 600_000 ? 'text-red-700 dark:text-red-400' : ''}`} aria-live="off" data-testid="cronometro"><Clock size={20} aria-hidden />{formatarTempo(Math.max(0, Math.round(resta / 1000)))}</span>
          <span className="sutil">{respondidas}/{s.questoes.length}</span>
          <button className="btn-primario min-h-10" onClick={entregarAgora}>Entregar</button>
        </div>
        <div className="flex gap-1 mt-2" role="tablist">
          <button role="tab" aria-selected={aba === 'questao'} className={`flex-1 min-h-10 ${aba === 'questao' ? 'btn-opcao-ligada' : 'btn-opcao'}`} onClick={() => { acumular(); setAba('questao'); entrando.current = Date.now() }}>Questão</button>
          <button role="tab" aria-selected={aba === 'folha'} className={`flex-1 min-h-10 ${aba === 'folha' ? 'btn-opcao-ligada' : 'btn-opcao'}`} onClick={async () => { await salvar({ questoes: acumular() }); setAba('folha') }}>Folha de respostas</button>
          {s.com_texto && <button role="tab" aria-selected={aba === 'texto'} className={`flex-1 min-h-10 ${aba === 'texto' ? 'btn-opcao-ligada' : 'btn-opcao'}`} onClick={async () => { await salvar({ questoes: acumular() }); setAba('texto') }}>{s.concurso === 'crc-pe' ? 'Discursiva' : 'Redação'}</button>}
        </div>
      </div>
      {avisos.map(a => <Alerta key={a} nivel={a.startsWith('10') ? 'vermelho' : 'amarelo'}>Faltam {a}. Ao zerar, a prova é entregue sozinha.</Alerta>)}
      <p className="sutil text-sm">{nomeSim(s)}. O cronômetro não pausa: fechar o navegador não para o tempo, e as respostas ficam salvas. Sem gabarito até entregar.</p>

      {aba === 'questao' && sq && q && (
        <article className="cartao sm:p-6 space-y-5">
          <div className="flex items-center justify-between">
            <span className="font-semibold">Questão {sq.ordem} <span className="sutil font-normal">· {nomeDisciplina(sq.disciplina ?? q.disciplina)}</span></span>
            <label className="flex items-center gap-2 min-h-11"><input type="checkbox" className="size-5" checked={sq.marcada} onChange={() => revisar(idx)} /> Revisar depois</label>
          </div>
          {texto && <details className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 px-4 pb-3" open><summary className="cursor-pointer font-semibold min-h-11 flex items-center">Texto de apoio</summary><CorpoTextoApoio texto={texto} /></details>}
          <div className="enunciado"><Marcado texto={q.enunciado} /></div>
          <Figuras imagens={q.imagens} />
          <ol className="space-y-2">
            {LETRAS.filter(l => q.alternativas[l] != null).map(l => (
              <li key={l}>
                <button className={`w-full text-left rounded-xl border p-3 min-h-13 flex items-start gap-3 cursor-pointer transition-colors ${sq.resposta === l ? 'border-acento bg-blue-50 dark:bg-blue-950/60' : 'border-slate-200 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-600'}`}
                  aria-pressed={sq.resposta === l} onClick={() => marcar(idx, sq.resposta === l ? null : l)}>
                  <span className={`size-7 shrink-0 rounded-full border-2 grid place-items-center text-sm font-bold ${sq.resposta === l ? 'border-acento bg-acento text-white' : 'border-slate-400 dark:border-slate-500'}`}>{l}</span><span className="flex-1 min-w-0 pt-0.5"><Marcado texto={q.alternativas[l]!} /></span>
                </button>
              </li>
            ))}
          </ol>
          <div className="flex gap-2">
            <button className="btn-secundario flex-1" disabled={idx === 0} onClick={() => ir(idx - 1)}>← Anterior</button>
            <button className="btn-secundario flex-1" disabled={idx + 1 >= s.questoes.length} onClick={() => ir(idx + 1)}>Próxima →</button>
          </div>
        </article>
      )}

      {aba === 'folha' && (
        <Cartao titulo="Folha de respostas">
          <p className="sutil mb-2">Toque no número para abrir a questão, ou marque a letra direto aqui. ⚑ = marcada para revisar.</p>
          <ol className="divide-y divide-slate-100 dark:divide-slate-800">
            {s.questoes.map((x, i) => (
              <li key={x.questao_id} className="flex items-center gap-2 py-1">
                <button className="btn-texto w-14 justify-start" onClick={() => ir(i)}>{x.ordem}{x.marcada ? ' ⚑' : ''}</button>
                <div className="flex gap-1 flex-1 justify-end">
                  {LETRAS.filter(l => qs.get(x.questao_id)?.alternativas[l] != null).map(l => (
                    <button key={l} aria-label={`Questão ${x.ordem}, ${l}`} aria-pressed={x.resposta === l}
                      className={`size-10 rounded-full border-2 font-bold ${x.resposta === l ? 'bg-acento text-white border-acento' : 'border-slate-300 dark:border-slate-700'}`}
                      onClick={() => marcar(i, x.resposta === l ? null : l)}>{l}</button>
                  ))}
                </div>
              </li>
            ))}
          </ol>
        </Cartao>
      )}

      {aba === 'texto' && s.com_texto && (!s.prova_casa_id || pec !== undefined) && <EditorRedacao simulado={s} banca={CONFIG.concursos.find(c => c.id === s.concurso)?.banca.valor ?? ''} concursoId={s.concurso} tema={pec?.tema ?? null} />}
    </div>
  )
}

function Resultado({ s, qs }: { s: Simulado; qs: Map<string, Questao> }) {
  const nav = useNavigate()
  const r = useMemo(() => resultado(s, qs), [s, qs])
  const c = CONFIG.concursos.find(x => x.id === s.concurso)
  const redacoes = useRedacoes()
  const correcoes = useCorrecoes()
  const red = redacoes.find(x => x.simulado_id === s.id)
  const cor = red ? correcoes.filter(x => x.redacao_id === red.id).sort((a, b) => b.criado_em.localeCompare(a.criado_em))[0] : undefined
  const final = c && r.objetiva ? notaFinal(c, r.objetiva.nota, cor ? cor.total : null) : null
  const mapa = new Map(s.questoes.map(x => [x.questao_id, x]))

  return (
    <div className="space-y-4">
      <h1>{nomeSim(s)}</h1>
      <p className="sutil">Entregue em {dataHoraBR(s.entregue_em!)}{s.entrega_automatica ? ' (automaticamente, no fim do tempo)' : ''}.{s.repetidas ? ` ${s.repetidas} questões repetidas (já vistas antes).` : ''}{s.outra_banca ? ` ${s.outra_banca} questões de outra banca (faltou questão da banca da prova).` : ''}</p>

      <Cartao titulo="Nota">
        {r.objetiva ? (
          <>
            <p className="text-2xl font-bold">{r.objetiva.nota.toLocaleString('pt-BR')} <span className="text-base font-normal sutil">({r.objetiva.escala})</span></p>
            <p className="mt-1"><Situacao ok={r.objetiva.aprovado} sim="Acima do mínimo do edital" nao="Abaixo do mínimo do edital" /></p>
            <p className="sutil text-sm mt-1">{c?.regra_nota.descricao} Atingir o mínimo não é ser classificado. {s.formato !== 'completo' ? 'Simulado reduzido: cada bloco foi convertido para o tamanho da prova real.' : ''}</p>
            <table className="w-full text-sm mt-3">
              <thead><tr className="sutil text-left"><th>Bloco</th><th className="text-right">Acertos</th><th className="text-right">Nota</th><th className="text-right">Mínimo</th></tr></thead>
              <tbody>{r.objetiva.blocos.map(b => (
                <tr key={b.id} className="border-t border-slate-100 dark:border-slate-800"><td className="py-1.5">{b.nome}</td><td className="text-right">{b.acertos}/{b.total}</td><td className="text-right">{b.nota.toLocaleString('pt-BR')}</td><td className="text-right">{b.minimo == null ? '—' : <>{b.minimo.toLocaleString('pt-BR')} {b.ok ? '✓' : '✗'}</>}</td></tr>
              ))}</tbody>
            </table>
            {s.com_texto && (
              <p className="mt-3">{cor ? <>Texto: {cor.total.toLocaleString('pt-BR')} de {cor.max} (nota estimada por IA). {final?.valor != null && <>Total: <strong>{final.valor.toLocaleString('pt-BR')}</strong> ({final.descricao}).</>}</>
                : red ? <>Texto ainda sem correção. <Link to={`/redacao/r/${red.id}`}>Corrigir a redação</Link></> : 'O texto não foi escrito.'}</p>
            )}
          </>
        ) : <p className="text-2xl font-bold">{r.acertos} de {r.total} ({pct(r.acertos / Math.max(1, r.total))})</p>}
      </Cartao>

      <Cartao titulo="Acerto por disciplina">
        <table className="w-full text-sm"><tbody>{r.porDisciplina.map(d => (
          <tr key={d.id} className="border-t border-slate-100 dark:border-slate-800 first:border-0"><td className="py-1.5">{nomeDisciplina(d.id)}</td><td className="text-right">{d.taxa.acertos} de {d.taxa.n}</td><td className="text-right w-14">{pct(d.taxa.pct)}</td></tr>
        ))}</tbody></table>
      </Cartao>

      <Cartao titulo="Tempo e trocas">
        <ul className="space-y-1">
          <li>Tempo médio por questão: {formatarTempo(Math.round(r.tempoMedio))} (na prova real: {formatarTempo(r.tempoLimite ?? 0)}).</li>
          <li>Passou do tempo em {r.estouradas.length} {r.estouradas.length === 1 ? 'questão' : 'questões'}.</li>
          <li>Trocou de certo para errado: {r.certoParaErrado.length}. De errado para certo: {r.erradoParaCerto.length}.</li>
          <li>Em branco: {r.emBranco}.</li>
        </ul>
      </Cartao>

      {r.erradas.length > 0 && <button className="btn-primario w-full" onClick={() => nav(`/treinar?ids=${r.erradas.join(',')}&titulo=${encodeURIComponent('Treinar o que errei no simulado')}`)}>Treinar o que errei ({r.erradas.length})</button>}

      <h2>Todas as questões, comentadas</h2>
      <div className="space-y-2">
        {s.questoes.map(x => { const q = qs.get(x.questao_id); return q ? <QuestaoRevisao key={x.questao_id} q={q} numero={x.ordem} marcada={x.resposta} tempo_s={Math.round(x.tempo_s)} estourou={r.estouradas.includes(q.id)} trocas={mapa.get(q.id)?.trocas} /> : null })}
      </div>
    </div>
  )
}

export function SimuladoExec() {
  const { id } = useParams()
  const s = useLiveQuery(() => db.simulados.get(id!), [id]) as Simulado | undefined
  const todas = useTodasQuestoes()
  const qs = useMemo(() => new Map((todas ?? []).map(q => [q.id, q])), [todas])
  // ao abrir depois do fim, entrega sozinho
  useEffect(() => { if (s && !s.entregue_em && restanteMs(s) <= 0) entregar(s, true).then(() => sincronizar()) }, [s?.id, s?.entregue_em]) // eslint-disable-line react-hooks/exhaustive-deps
  if (s === undefined || !todas) return <p className="sutil">Carregando…</p>
  if (!s) return <p>Simulado não encontrado. <Link to="/simulado">Voltar</Link></p>
  return s.entregue_em ? <Resultado s={s} qs={qs} /> : <Prova s={s} qs={qs} />
}
