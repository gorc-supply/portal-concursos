// Simulados de fim de semana (seção 6): calendário editável, começar agora e histórico.
import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, deviceId, gravar } from '../lib/db'
import { CONFIG, concurso } from '../lib/config'
import { useParticipacoes, useSimulados, useTodasQuestoes } from '../lib/estado'
import { calendarioAtual, formato, provaAmanha, type FormatoSim } from '../lib/calendario'
import { criarSimulado, resultado } from '../lib/simulado'
import { agoraISO, dataBR, dataHoraBR, diaRecife, formatarTempo, uuid } from '../lib/tempo'
import { Alerta, Cartao, Selo } from '../componentes/ui'
import type { MudancaCalendario, Simulado } from '../lib/tipos'

const FORMATOS: FormatoSim[] = ['2h', '3h', 'completo']
const nomeFormato = (f: string) => (f === 'completo' ? 'Completo' : f)

function descricao(cid: string, f: FormatoSim) {
  const fm = formato(cid, f)
  const c = concurso(cid)
  const texto = c.id === 'crc-pe' ? 'discursiva' : 'redação'
  return `${fm.questoes} questões${fm.texto ? ` + ${texto}` : ''}, ${formatarTempo(fm.minutos * 60).replace(/:00$/, '')}`
}

export function SimuladoTela() {
  const nav = useNavigate()
  const estados = useParticipacoes()
  const simulados = useSimulados()
  const todas = useTodasQuestoes()
  const mudancas = (useLiveQuery(() => db.calendario.toArray(), [], []) ?? []) as MudancaCalendario[]
  const cal = calendarioAtual(estados, mudancas, simulados)
  const hoje = diaRecife()
  const vesp = provaAmanha(estados, hoje)
  const aberto = simulados.find(s => !s.entregue_em && s.formato !== 'avaliacao')
  const [cid, setCid] = useState(CONFIG.concursos[0].id)
  const [fmt, setFmt] = useState<FormatoSim>('2h')
  const [msg, setMsg] = useState<string | null>(null)
  const [editando, setEditando] = useState<string | null>(null)
  const [novaData, setNovaData] = useState('')
  const qs = useMemo(() => new Map((todas ?? []).map(q => [q.id, q])), [todas])

  async function comecar(c: string, f: FormatoSim) {
    if (aberto) { nav(`/simulado/${aberto.id}`); return }
    const fm = formato(c, f)
    if (!confirm(`Começar agora o simulado ${concurso(c).sigla} ${nomeFormato(f)} (${descricao(c, f)})? O cronômetro começa e não pausa.`)) return
    const { sim, faltaram } = await criarSimulado(c, f)
    if (!sim.questoes.length) { setMsg('Não há questões suficientes neste aparelho para montar o simulado.'); await gravar('simulados', { ...sim, entregue_em: agoraISO() }); return }
    if (faltaram > 0) alert(`Faltaram ${faltaram} questões para completar as ${fm.questoes}: o simulado tem ${sim.questoes.length}.`)
    if (sim.repetidas) alert(`${sim.repetidas} questões são repetidas (já vistas). Acabaram as inéditas de algumas disciplinas.`)
    if (sim.outra_banca) alert(`${sim.outra_banca} questões são de outra banca (5 alternativas): faltou questão inédita da ${concurso(c).banca.valor} em algumas disciplinas.`)
    nav(`/simulado/${sim.id}`)
  }

  async function editar(inicio: string, mud: Partial<MudancaCalendario>) {
    const atual = cal.find(e => e.inicio === inicio)
    await gravar('calendario', { id: uuid(), device: await deviceId(), em: agoraISO(), inicio, concurso: mud.concurso ?? atual?.concurso ?? cid, formato: mud.formato ?? atual?.formato ?? '2h', removido: mud.removido ?? false })
    setEditando(null)
  }

  // simulados e provas numa linha do tempo só
  const linhas: { dia: string; e?: (typeof cal)[number]; c?: (typeof CONFIG.concursos)[number] }[] = [
    ...cal.map(e => ({ dia: e.inicio, e })), ...CONFIG.concursos.map(c => ({ dia: c.prova_data.valor, c }))
  ].sort((x, y) => x.dia.localeCompare(y.dia))
  const feitos = simulados.filter(s => s.entregue_em && s.formato !== 'avaliacao' && s.questoes.length).sort((a, b) => b.criado_em.localeCompare(a.criado_em))

  return (
    <div className="space-y-4">
      <h1>Simulados</h1>
      {msg && <Alerta nivel="amarelo">{msg}</Alerta>}
      {aberto && <Alerta nivel="amarelo">Simulado em andamento: o tempo está correndo. <Link to={`/simulado/${aberto.id}`}>Voltar ao simulado</Link></Alerta>}
      {vesp && <Alerta nivel="info">Amanhã é a prova {vesp.sigla}: hoje não tem simulado. Se quiser, faça as 15 questões leves no treino do dia.</Alerta>}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] items-start">
      <div className="space-y-5">
      <Cartao titulo="Começar agora">
        <div className="grid gap-3">
          <label><span className="rotulo">Concurso</span>
            <select className="campo" value={cid} onChange={e => setCid(e.target.value)}>{CONFIG.concursos.map(c => <option key={c.id} value={c.id}>{c.sigla}</option>)}</select></label>
          <label><span className="rotulo">Formato</span>
            <select className="campo" value={fmt} onChange={e => setFmt(e.target.value as FormatoSim)}>{FORMATOS.map(f => <option key={f} value={f}>{nomeFormato(f)}: {descricao(cid, f)}</option>)}</select></label>
        </div>
        <p className="sutil text-sm mt-2">Regras de prova real: cronômetro que não pausa, sem gabarito até o fim, avisos aos 30 e 10 minutos e entrega automática. Faça no turno da prova ({concurso(cid).turno.valor}).</p>
        <button className="btn-primario w-full mt-3" disabled={!!vesp || !todas?.length} onClick={() => comecar(cid, fmt)}>{aberto ? 'Voltar ao simulado em andamento' : 'Começar'}</button>
      </Cartao>

      <Cartao titulo="Feitos">
        {feitos.length ? (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {feitos.map((s: Simulado) => {
              const r = resultado(s, qs)
              return <li key={s.id} className="py-2 flex justify-between gap-2"><Link to={`/simulado/${s.id}`}>{concurso(s.concurso).sigla} {nomeFormato(s.formato)}, {dataHoraBR(s.criado_em)}</Link><span>{r.objetiva ? `${r.objetiva.nota.toLocaleString('pt-BR')} (${r.objetiva.aprovado ? '✓ acima do mínimo' : '✗ abaixo do mínimo'})` : `${r.acertos}/${r.total}`}</span></li>
            })}
          </ul>
        ) : <p className="sutil">Nenhum simulado feito ainda.</p>}
      </Cartao>
      </div>

      <Cartao titulo="Calendário">
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {linhas.map(({ e, c }) => c ? (
            <li key={c.id} className="py-2.5 font-bold"><span className="bg-marca text-slate-950 rounded px-1.5">{dataBR(c.prova_data.valor)}</span>: PROVA {c.sigla.toUpperCase()}{estados[c.id]?.opcao === 'em_casa' ? ' (em casa)' : estados[c.id]?.opcao === 'nao_vou' ? ' (não vou)' : ''}</li>
          ) : e && (
            <li key={e.inicio} className="py-2">
              <div className="flex items-center justify-between gap-2">
                <span className="min-w-0"><strong>{dataBR(e.inicio)} e {dataBR(e.fim)}</strong>: {concurso(e.concurso).sigla}, {nomeFormato(e.formato)} {estados[e.concurso]?.opcao === 'em_casa' && <Selo cor="ambar">em casa</Selo>}</span>
                {e.feito ? <Link to={`/simulado/${e.feito.id}`} className="text-sm">✓ Feito: ver resultado</Link>
                  : e.inicio <= hoje && e.fim >= hoje && !vesp ? <button className="btn-primario min-h-10" onClick={() => comecar(e.concurso, e.formato)}>Fazer agora</button>
                    : e.fim < hoje ? <span className="sutil text-sm">não feito</span> : null}
                {!e.feito && e.fim >= hoje && editando !== e.inicio && <button className="btn-texto text-sm ml-auto shrink-0" onClick={() => setEditando(e.inicio)}>Editar</button>}
              </div>
              {!e.feito && editando === e.inicio && (
                <div className="flex flex-wrap gap-2 mt-2">
                  <select className="campo w-auto" defaultValue={e.concurso} onChange={x => editar(e.inicio, { concurso: x.target.value })}>{CONFIG.concursos.map(c => <option key={c.id} value={c.id}>{c.sigla}</option>)}</select>
                  <select className="campo w-auto" defaultValue={e.formato} onChange={x => editar(e.inicio, { formato: x.target.value })}>{FORMATOS.map(f => <option key={f} value={f}>{nomeFormato(f)}</option>)}</select>
                  <button className="btn-secundario" onClick={() => editar(e.inicio, { removido: true })}>Tirar do calendário</button>
                  <button className="btn-texto" onClick={() => setEditando(null)}>Fechar</button>
                </div>
              )}
            </li>
          ))}
        </ul>
        <div className="flex gap-2 mt-3 items-end">
          <label className="flex-1"><span className="rotulo">Acrescentar fim de semana (sábado)</span><input type="date" className="campo" value={novaData} onChange={e => setNovaData(e.target.value)} /></label>
          <button className="btn-secundario" disabled={!novaData} onClick={() => { editar(novaData, { concurso: cid, formato: fmt }); setNovaData('') }}>Acrescentar</button>
        </div>
        <p className="sutil text-xs mt-1">Usa o concurso e o formato escolhidos em "Começar agora". O calendário se refaz conforme a participação, sem apagar o que já foi feito.</p>
      </Cartao>
      </div>
    </div>
  )
}
