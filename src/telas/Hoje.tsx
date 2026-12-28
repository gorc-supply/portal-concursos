// Tela inicial (seção 3.1): contagens, botão principal, contador do dia, sequência e próximo simulado.
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { CONFIG, inicioProva } from '../lib/config'
import { db } from '../lib/db'
import { useAvaliacoes, useParticipacoes, useRespostas, useSimulados, useRedacoes, useCorrecoes } from '../lib/estado'
import { meuRepertorio, paraRevisarHoje } from '../lib/repertorio'
import { alertasPrazo, perguntarEmCasa } from '../lib/participacao'
import { calendarioAtual, proximoSimulado, provaAmanha } from '../lib/calendario'
import { contagemPorDia, sequencia, semanaDe } from '../lib/estatistica'
import { todasRevisoes, vencidas } from '../lib/revisao'
import { precisaLembrarBackup } from '../lib/backup'
import { conectado } from '../lib/sync'
import { contagem, dataBR, dataHoraBR, diaRecife } from '../lib/tempo'
import { usePrefs } from '../lib/prefs'
import { Alerta, Barra, Cartao } from '../componentes/ui'
import type { MudancaCalendario, Repertorio } from '../lib/tipos'

const FORMATO_NOME: Record<string, string> = { '2h': '2h', '3h': '3h', completo: 'completo' }

export function Hoje() {
  const respostas = useRespostas()
  const estados = useParticipacoes()
  const simulados = useSimulados()
  const avaliacoes = useAvaliacoes()
  const redacoes = useRedacoes()
  const correcoes = useCorrecoes()
  const repertorio = (useLiveQuery(() => db.repertorios.toArray(), [], []) ?? []) as Repertorio[]
  const prefs = usePrefs()
  const nQuestoes = useLiveQuery(() => db.questoes.count(), [], 0)
  const mudancas = (useLiveQuery(() => db.calendario.toArray(), [], []) ?? []) as MudancaCalendario[]
  const [agora, setAgora] = useState(new Date())
  const [lembrarBackup, setLembrarBackup] = useState(false)
  useEffect(() => { const t = setInterval(() => setAgora(new Date()), 30_000); return () => clearInterval(t) }, [])
  useEffect(() => { precisaLembrarBackup().then(setLembrarBackup) }, [respostas.length])

  const hoje = diaRecife(agora)
  const feitasHoje = contagemPorDia(respostas).get(hoje) ?? 0
  const seq = sequencia(respostas, hoje)
  const revisoesHoje = useMemo(() => vencidas(todasRevisoes(respostas), hoje).length, [respostas, hoje])
  const cal = calendarioAtual(estados, mudancas, simulados)
  const prox = proximoSimulado(cal, hoje)
  const vesp = provaAmanha(estados, hoje)
  const simAberto = simulados.find(s => !s.entregue_em)
  const diag = avaliacoes.find(a => a.indice === 0)
  const redacoesSemana = redacoes.filter(r => r.status !== 'rascunho' && r.criado_em && diaRecife(r.criado_em) >= semanaDe(hoje)).length
  const repertorioHoje = useMemo(() => paraRevisarHoje(meuRepertorio(repertorio, correcoes, redacoes, respostas), hoje).length, [repertorio, correcoes, redacoes, respostas, hoje])

  // próximo prazo (inscrição/pagamento) e próxima prova, só do que está no plano
  const ativos = CONFIG.concursos.filter(c => estados[c.id]?.opcao !== 'nao_vou')
  const prazos = ativos.flatMap(c => {
    const e = estados[c.id]
    const l: { quando: string; texto: string }[] = []
    if (e?.opcao === 'em_casa') return l
    if (!e?.inscrito) l.push({ quando: c.inscricao_fim.valor, texto: `Fim da inscrição ${c.sigla}` })
    if (!e?.pago && e?.opcao === 'presencial') l.push({ quando: c.pagamento_fim.valor, texto: `Pagamento ${c.sigla}` })
    return l
  }).filter(p => new Date(p.quando) > agora).sort((a, b) => a.quando.localeCompare(b.quando))
  const provas = ativos.map(c => ({ c, quando: inicioProva(c) })).filter(p => new Date(p.quando) > agora).sort((a, b) => a.quando.localeCompare(b.quando))
  const alertas = CONFIG.concursos.flatMap(c => alertasPrazo(c, estados[c.id], agora).map(a => ({ ...a, c })))
  const perguntas = CONFIG.concursos.filter(c => perguntarEmCasa(c, estados[c.id], agora))

  return (
    <div className="space-y-4">
      <h1>Hoje, {dataBR(hoje)}</h1>

      {!conectado() && nQuestoes === 0 && (
        <Alerta nivel="info">Este aparelho ainda não está conectado ao repositório de dados, então não há questões. <Link to="/conexao">Conectar agora</Link>.</Alerta>
      )}
      {alertas.map((a, i) => <Alerta key={i} nivel={a.nivel}>{a.c.sigla}: {a.texto} em {dataHoraBR(a.prazo)} ({contagem(a.prazo, agora)}). <Link to="/concursos">Abrir concursos</Link></Alerta>)}
      {perguntas.map(c => <Alerta key={c.id} nivel="amarelo">{c.sigla}: o prazo de inscrição passou sem "me inscrevi". A prova passa para "em casa"? <Link to="/concursos">Decidir</Link></Alerta>)}
      {lembrarBackup && <Alerta nivel="info">Faz 7 dias ou mais sem backup. <Link to="/conexao">Exportar agora</Link>.</Alerta>}
      {vesp && <Alerta nivel="info">Amanhã é a prova {vesp.sigla}. Hoje não tem simulado: só 15 questões leves, se quiser.</Alerta>}

      <div className="grid grid-cols-2 gap-3">
        <Cartao>
          <div className="sutil">Próximo prazo</div>
          {prazos[0] ? <><div className="text-xl font-bold">{contagem(prazos[0].quando, agora)}</div><div className="text-sm">{prazos[0].texto}, {dataHoraBR(prazos[0].quando)}</div></> : <div className="text-sm">Nenhum prazo aberto no plano.</div>}
        </Cartao>
        <Cartao>
          <div className="sutil">Próxima prova</div>
          {provas[0] ? <><div className="text-xl font-bold">{contagem(provas[0].quando, agora)}</div><div className="text-sm">{provas[0].c.sigla}, {dataBR(provas[0].c.prova_data.valor)}{estados[provas[0].c.id]?.opcao === 'em_casa' ? ' (em casa)' : ''}</div></> : <div className="text-sm">Nenhuma prova à frente.</div>}
        </Cartao>
      </div>

      {simAberto && (
        <Alerta nivel="amarelo">Há um simulado em andamento: o tempo continua correndo. <Link to={`/simulado/${simAberto.id}`}>Voltar ao simulado</Link></Alerta>
      )}

      {!diag?.concluida_em && nQuestoes > 0 && (
        <Cartao titulo="Diagnóstico do dia 0">
          <p className="mb-3">60 questões em 2h30, de todas as disciplinas das três provas, sem redação. É o ponto de partida para medir a evolução.</p>
          <Link to="/avaliacoes" className="btn-primario no-underline w-full">{diag ? 'Continuar o diagnóstico' : 'Fazer o diagnóstico'}</Link>
        </Cartao>
      )}

      <Cartao>
        <div className="flex items-baseline justify-between mb-2">
          <span className="font-semibold">Questões hoje: {feitasHoje}</span>
          <span className="sutil">{feitasHoje >= prefs.questoes_dia ? '✓ Mínimo do dia feito' : `Faltam ${prefs.questoes_dia - feitasHoje} para o mínimo`}</span>
        </div>
        <Barra valor={feitasHoje} max={prefs.questoes_dia} rotulo="Questões de hoje" />
        <div className="grid gap-2 mt-4">
          <Link to="/treino" className="btn-primario no-underline text-lg min-h-14">{feitasHoje > 0 ? 'Continuar as questões de hoje' : 'Começar as questões de hoje'}</Link>
          <Link to="/redacao" className="btn-secundario no-underline">Fazer redação</Link>
        </div>
        <div className="grid grid-cols-3 gap-2 mt-4 text-center">
          <div><div className="text-xl font-bold">{seq}</div><div className="sutil">{seq === 1 ? 'dia seguido' : 'dias seguidos'}</div></div>
          <div><div className="text-xl font-bold">{revisoesHoje}</div><div className="sutil">revisões para hoje</div></div>
          <div><div className="text-xl font-bold">{redacoesSemana}/{prefs.redacoes_semana}</div><div className="sutil">redações na semana</div></div>
        </div>
        {repertorioHoje > 0 && <Link to="/redacao/repertorio?revisar=1" className="block mt-3 text-sm">Repertório para revisar hoje: {repertorioHoje} →</Link>}
      </Cartao>

      <Cartao titulo="Próximo simulado" acao={<Link to="/simulado" className="text-sm">Calendário</Link>}>
        {prox ? (
          <p>{CONFIG.concursos.find(c => c.id === prox.concurso)?.sigla}, {FORMATO_NOME[prox.formato]}: fim de semana de {dataBR(prox.inicio)} e {dataBR(prox.fim)}.
            {' '}Faça no turno da prova real ({CONFIG.concursos.find(c => c.id === prox.concurso)?.turno.valor}).</p>
        ) : <p className="sutil">Nenhum simulado à frente no calendário.</p>}
      </Cartao>
    </div>
  )
}
