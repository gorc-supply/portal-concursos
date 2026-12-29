// Sessão contínua de questões: uma por vez, sem limite, com "Encerrar" sempre visível e resumo no fim.
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { QuestaoView, type OpcoesTreino } from './QuestaoView'
import { Alerta, Anel, Barra, Cartao, Situacao, Vazio, pct } from './ui'
import { gravarKV } from '../lib/db'
import { useKV, useRespostas } from '../lib/estado'
import { nomeDisciplina } from '../lib/config'
import { sincronizar } from '../lib/sync'
import { contagemPorDia, taxa } from '../lib/estatistica'
import { diaRecife } from '../lib/tempo'
import { usePrefs } from '../lib/prefs'
import type { Contexto, Questao, Resposta } from '../lib/tipos'

export interface ItemSessao { questao: Questao; repetida: boolean; revisao?: boolean; embaralhar?: boolean }

interface Props {
  inicial: ItemSessao[]
  carregarMais?: (jaNaSessao: Set<string>) => Promise<{ itens: ItemSessao[]; aviso?: string | null }>
  contexto?: Contexto
  tempoAlvoDe?: (q: Questao) => number | null
  rotuloEncerrar?: string
  topo?: ReactNode
  aoEncerrar?: () => void
}

export const OPCOES_PADRAO: OpcoesTreino = { antesDeVer: false, eliminar: true, confianca: true }

export function OpcoesDoTreino() {
  const op = useKV<OpcoesTreino>('opcoes_treino', OPCOES_PADRAO)
  const mudar = (k: keyof OpcoesTreino) => gravarKV('opcoes_treino', { ...op, [k]: !op[k] })
  return (
    <details className="cartao">
      <summary className="cursor-pointer font-semibold">Recursos de raciocínio</summary>
      <div className="grid gap-2 mt-3 text-sm">
        <label className="flex items-center gap-3 min-h-11"><input type="checkbox" className="size-5 shrink-0" checked={op.antesDeVer} onChange={() => mudar('antesDeVer')} /> Responda antes de ver: enunciado primeiro, alternativas depois</label>
        <label className="flex items-center gap-3 min-h-11"><input type="checkbox" className="size-5 shrink-0" checked={op.eliminar} onChange={() => mudar('eliminar')} /> Elimine: riscar alternativas</label>
        <label className="flex items-center gap-3 min-h-11"><input type="checkbox" className="size-5 shrink-0" checked={op.confianca} onChange={() => mudar('confianca')} /> Perguntar "certeza, dúvida ou chute"</label>
      </div>
    </details>
  )
}

export function Sessao(p: Props) {
  const [itens, setItens] = useState<ItemSessao[]>(p.inicial)
  const [idx, setIdx] = useState(0)
  const [feitas, setFeitas] = useState<Resposta[]>([])
  const [aviso, setAviso] = useState<string | null>(null)
  const [encerrada, setEncerrada] = useState(false)
  const [carregando, setCarregando] = useState(false)
  const [inicioSessao] = useState(() => Date.now())
  const op = useKV<OpcoesTreino>('opcoes_treino', OPCOES_PADRAO)
  const todas = useRespostas()
  const prefs = usePrefs()
  const hoje = diaRecife()
  const noDia = contagemPorDia(todas).get(hoje) ?? 0

  useEffect(() => { setItens(p.inicial); setIdx(0) }, [p.inicial])

  async function proxima() {
    if (idx + 1 < itens.length) { setIdx(idx + 1); return }
    if (!p.carregarMais) { encerrar(); return }
    setCarregando(true)
    const ja = new Set(itens.map(i => i.questao.id))
    const mais = await p.carregarMais(ja)
    setCarregando(false)
    setAviso(mais.aviso ?? null)
    if (!mais.itens.length) { setAviso(mais.aviso ?? 'Não há mais questões disponíveis com estes critérios.'); return }
    setItens([...itens, ...mais.itens]); setIdx(idx + 1)
  }

  function encerrar() {
    setEncerrada(true)
    sincronizar()
    p.aoEncerrar?.()
  }

  const resumo = useMemo(() => {
    const porD = new Map<string, { a: number; n: number }>()
    for (const r of feitas) { const x = porD.get(r.disciplina) ?? { a: 0, n: 0 }; x.n++; if (r.acerto) x.a++; porD.set(r.disciplina, x) }
    return [...porD].sort((a, b) => a[1].a / a[1].n - b[1].a / b[1].n)
  }, [feitas])

  if (encerrada) {
    const ac = feitas.filter(r => r.acerto).length
    const erros = feitas.filter(r => !r.acerto).length
    const chutes = feitas.filter(r => r.acerto && r.confianca === 'chute').length
    return (
      <div className="space-y-4 max-w-2xl mx-auto">
        <Cartao titulo="Resumo">
          <p className="text-lg">Nesta sessão: {feitas.length} questões, {ac} certas ({pct(taxa(ac, feitas.length).pct)}).</p>
          <p className="sutil">Hoje no total: {noDia} questões. {noDia >= prefs.questoes_dia ? 'Mínimo do dia feito.' : `Faltaram ${prefs.questoes_dia - noDia} para o mínimo de ${prefs.questoes_dia}.`}</p>
          {(erros > 0 || chutes > 0) && <p className="mt-2">{erros} {erros === 1 ? 'erro vai' : 'erros vão'} para o caderno de erros{chutes ? `, e ${chutes} ${chutes === 1 ? 'acerto no chute volta' : 'acertos no chute voltam'} para revisão` : ''}. Voltam amanhã.</p>}
          {resumo.length > 0 && (
            <table className="w-full text-sm mt-3">
              <tbody>{resumo.map(([d, x]) => <tr key={d} className="border-t border-slate-100 dark:border-slate-800"><td className="py-1.5">{nomeDisciplina(d)}</td><td className="text-right">{x.a} de {x.n}</td></tr>)}</tbody>
            </table>
          )}
        </Cartao>
        <div className="grid gap-2">
          <button className="btn-primario" onClick={() => { setEncerrada(false); proxima() }}>Continuar respondendo</button>
          <Link to="/" className="btn-secundario no-underline">Voltar para Hoje</Link>
        </div>
      </div>
    )
  }

  const atual = itens[idx]
  const certas = feitas.filter(r => r.acerto).length
  return (
    <div className="space-y-4">
      <div className="sticky top-14 z-10 -mx-4 px-4 md:mx-0 md:px-0 py-2.5 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center justify-between gap-3">
          <span>Hoje: <strong>{noDia}</strong>{noDia >= prefs.questoes_dia ? ' · Mínimo do dia feito' : ` · faltam ${prefs.questoes_dia - noDia}`}</span>
          <button className="btn-secundario min-h-10 text-sm" onClick={encerrar}>{p.rotuloEncerrar ?? 'Encerrar por hoje'}</button>
        </div>
        <div className="mt-2.5"><Barra valor={noDia} max={prefs.questoes_dia} rotulo="Mínimo do dia" /></div>
      </div>
      {aviso && <Alerta nivel="amarelo">{aviso}</Alerta>}
      {feitas.length > 0 && noDia === prefs.questoes_dia && (
        <div className="cartao border-green-300 dark:border-green-800"><Situacao ok sim="Mínimo do dia feito" /> A próxima já está pronta, continue quanto quiser.</div>
      )}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_17rem] items-start">
        {!atual ? <Vazio>Nenhuma questão disponível com estes critérios.</Vazio> : (
          <QuestaoView key={atual.questao.id + ':' + idx}
            questao={atual.questao} contexto={atual.revisao ? 'revisao' : (p.contexto ?? 'treino')}
            embaralhar={atual.embaralhar ?? (atual.repetida || !!atual.revisao)} semente={`${atual.questao.id}:${idx}:${inicioSessao}`}
            repetida={atual.repetida} opcoes={op} tempoAlvo={p.tempoAlvoDe?.(atual.questao) ?? null}
            onRespondida={r => setFeitas(f => [...f, r])} onProxima={proxima}
            rotuloProxima={carregando ? 'Carregando…' : 'Próxima'} />
        )}
        <aside className="space-y-4 lg:sticky lg:top-36" aria-label="Sessão">
          <Cartao titulo="Nesta sessão">
            <div className="flex items-center gap-4">
              <Anel tamanho={84} valor={taxa(certas, feitas.length).pct} texto={feitas.length ? pct(taxa(certas, feitas.length).pct) : '—'} legenda="de acerto na sessão" />
              <dl className="text-sm grid grid-cols-[auto_auto] gap-x-3 gap-y-1">
                <dt className="text-green-700 dark:text-green-400">Certas</dt><dd className="font-bold text-right">{certas}</dd>
                <dt className="text-red-700 dark:text-red-400">Erradas</dt><dd className="font-bold text-right">{feitas.length - certas}</dd>
              </dl>
            </div>
            <p className="sutil mt-4 hidden lg:block">Teclado: A a E responde, Enter avança.</p>
          </Cartao>
          {p.topo}
        </aside>
      </div>
    </div>
  )
}
