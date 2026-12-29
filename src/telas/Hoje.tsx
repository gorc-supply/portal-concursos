// Tela inicial (seção 3.1): contagens, botão principal, contador do dia, sequência e próximo simulado.
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChartColumn, Landmark, ListChecks, NotebookPen, PenLine, Timer } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { CONFIG, inicioProva, nomeDisciplina } from '../lib/config'
import { db } from '../lib/db'
import { useAvaliacoes, useParticipacoes, useRespostas, useSimulados, useRedacoes, useCorrecoes } from '../lib/estado'
import { meuRepertorio, paraRevisarHoje } from '../lib/repertorio'
import { alertasPrazo, perguntarEmCasa } from '../lib/participacao'
import { calendarioAtual, provaAmanha } from '../lib/calendario'
import { MIN_RESPOSTAS, contagemPorDia, porDisciplina, primeiras, sequencia, semanaDe, taxa } from '../lib/estatistica'
import { todasRevisoes, vencidas } from '../lib/revisao'
import { precisaLembrarBackup } from '../lib/backup'
import { conectado } from '../lib/sync'
import { contagem, dataBR, dataHoraBR, diaRecife, diaSemana, somarDias } from '../lib/tempo'
import { usePrefs } from '../lib/prefs'
import { Alerta, Anel, Bolhas, Cartao, Numero } from '../componentes/ui'
import type { MudancaCalendario, Repertorio } from '../lib/tipos'

const FORMATO_NOME: Record<string, string> = { '2h': '2h', '3h': '3h', completo: 'completo' }

const SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
const ATALHOS = [
  { para: '/treinar', nome: 'Escolher assunto', icone: ListChecks },
  { para: '/simulado', nome: 'Simulado', icone: Timer },
  { para: '/redacao', nome: 'Redação', icone: PenLine },
  { para: '/caderno', nome: 'Caderno de erros', icone: NotebookPen },
  { para: '/desempenho', nome: 'Desempenho', icone: ChartColumn },
  { para: '/concursos', nome: 'Concursos', icone: Landmark }
]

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

  // últimos 7 dias e disciplinas: só primeira tentativa, sempre com a quantidade
  const porDia = contagemPorDia(respostas)
  const dias7 = Array.from({ length: 7 }, (_, i) => somarDias(hoje, i - 6))
  const pico = Math.max(prefs.questoes_dia, ...dias7.map(d => porDia.get(d) ?? 0))
  const prim = useMemo(() => primeiras(respostas), [respostas])
  const semana7 = prim.filter(r => r.dia >= dias7[0])
  const t7 = taxa(semana7.filter(r => r.acerto).length, semana7.length)
  const fracas = useMemo(() => [...porDisciplina(prim)].filter(([, t]) => t.n >= MIN_RESPOSTAS).sort((a, b) => a[1].pct! - b[1].pct!).slice(0, 4), [prim])
  const agenda = [
    ...cal.filter(e => !e.feito && e.fim >= hoje).slice(0, 4).map(e => ({ dia: e.inicio, prova: false, nome: `Simulado ${CONFIG.concursos.find(c => c.id === e.concurso)?.sigla}`, detalhe: `${FORMATO_NOME[e.formato]}, no fim de semana` })),
    ...provas.map(p => ({ dia: p.c.prova_data.valor, prova: true, nome: `Prova ${p.c.sigla}`, detalhe: estados[p.c.id]?.opcao === 'em_casa' ? 'em casa' : `${p.c.turno.valor}, ${p.c.cidade.valor}` }))
  ].sort((a, b) => a.dia.localeCompare(b.dia)).slice(0, 5)
  const [, mesN, diaN] = hoje.split('-').map(Number)

  return (
    <div className="space-y-5">
      <h1>Hoje, {SEMANA[diaSemana(hoje)]}, {diaN} de {MESES[mesN - 1]}</h1>

      {!conectado() && nQuestoes === 0 && (
        <Alerta nivel="info">Este aparelho ainda não está conectado ao repositório de dados, então não há questões. <Link to="/conexao">Conectar agora</Link>.</Alerta>
      )}
      {alertas.map((a, i) => <Alerta key={i} nivel={a.nivel}>{a.c.sigla}: {a.texto} em {dataHoraBR(a.prazo)} ({contagem(a.prazo, agora)}). <Link to="/concursos">Abrir concursos</Link></Alerta>)}
      {perguntas.map(c => <Alerta key={c.id} nivel="amarelo">{c.sigla}: o prazo de inscrição passou sem "me inscrevi". A prova passa para "em casa"? <Link to="/concursos">Decidir</Link></Alerta>)}
      {lembrarBackup && <Alerta nivel="info">Faz 7 dias ou mais sem backup. <Link to="/conexao">Exportar agora</Link>.</Alerta>}
      {vesp && <Alerta nivel="info">Amanhã é a prova {vesp.sigla}. Hoje não tem simulado: só 15 questões leves, se quiser.</Alerta>}

      {simAberto && (
        <Alerta nivel="amarelo">Há um simulado em andamento: o tempo continua correndo. <Link to={`/simulado/${simAberto.id}`}>Voltar ao simulado</Link></Alerta>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <section className="cartao lg:col-span-2 lg:p-7 flex flex-col">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 mb-5">
            <h2 className="text-xl">Questões hoje: {feitasHoje}</h2>
            <span className="sutil">{feitasHoje >= prefs.questoes_dia ? 'Mínimo do dia feito. Daqui em diante é lucro.' : `Faltam ${prefs.questoes_dia - feitasHoje} para o mínimo de ${prefs.questoes_dia}`}</span>
          </div>
          <Bolhas feitas={feitasHoje} minimo={prefs.questoes_dia} />
          <div className="flex flex-wrap gap-3 mt-6">
            <Link to="/treino" className="btn-primario no-underline text-lg min-h-13 px-6 grow sm:grow-0">{feitasHoje > 0 ? 'Continuar as questões de hoje' : 'Começar as questões de hoje'}</Link>
            <Link to="/redacao" className="btn-secundario no-underline min-h-13 px-5 grow sm:grow-0">Fazer redação</Link>
          </div>
          <div className="grid grid-cols-3 gap-3 mt-auto pt-6">
            <Numero valor={seq} rotulo={seq === 1 ? 'dia seguido' : 'dias seguidos'} />
            <Numero valor={revisoesHoje} rotulo="revisões para hoje" />
            <Numero valor={`${redacoesSemana}/${prefs.redacoes_semana}`} rotulo="redações na semana" />
          </div>
          {repertorioHoje > 0 && <Link to="/redacao/repertorio?revisar=1" className="block mt-4 text-sm">Repertório para revisar hoje: {repertorioHoje}</Link>}
        </section>

        <section className="rounded-2xl bg-acento-forte dark:bg-blue-950 text-white p-5 lg:p-7 flex flex-col">
          <div className="text-blue-100">Próxima prova</div>
          {provas[0] ? (
            <>
              <div className="text-5xl font-bold tracking-tight mt-2">{contagem(provas[0].quando, agora)}</div>
              <div className="mt-2 text-lg font-semibold">{provas[0].c.sigla}</div>
              <div className="text-blue-100">{dataBR(provas[0].c.prova_data.valor)}{estados[provas[0].c.id]?.opcao === 'em_casa' ? ', em casa' : `, ${provas[0].c.turno.valor}`}</div>
            </>
          ) : <p className="mt-2">Nenhuma prova à frente.</p>}
          <div className="mt-auto pt-6">
            <div className="border-t border-white/25 pt-4">
              <div className="text-blue-100">Próximo prazo</div>
              {prazos[0] ? <div className="font-semibold"><span className="bg-marca text-slate-950 rounded px-1.5">{contagem(prazos[0].quando, agora)}</span> {prazos[0].texto}<div className="text-sm font-normal text-blue-100 mt-1">{dataHoraBR(prazos[0].quando)}</div></div> : <div>Nenhum prazo aberto no plano.</div>}
            </div>
          </div>
        </section>
      </div>

      {!diag?.concluida_em && nQuestoes > 0 && (
        <section className="cartao flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0 flex-1 basis-72">
            <h2>Diagnóstico do dia 0</h2>
            <p className="sutil mt-1">60 questões em 2h30, de todas as disciplinas das três provas. É o ponto de partida para medir a evolução.</p>
          </div>
          <Link to="/avaliacoes" className="btn-primario no-underline grow sm:grow-0">{diag ? 'Continuar o diagnóstico' : 'Fazer o diagnóstico'}</Link>
        </section>
      )}

      <nav aria-label="Atalhos" className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {ATALHOS.map(a => (
          <Link key={a.para} to={a.para} className="no-underline cartao p-4 sm:p-4 flex items-center lg:flex-col lg:items-start gap-3 font-semibold text-slate-800 dark:text-slate-100 hover:border-acento dark:hover:border-blue-400 transition-colors">
            <a.icone size={22} aria-hidden className="text-acento dark:text-blue-400 shrink-0" />{a.nome}
          </Link>
        ))}
      </nav>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <Cartao titulo="Últimos 7 dias">
          <div className="flex items-center gap-4">
            <Anel valor={t7.pct} texto={t7.pct == null ? '—' : `${Math.round(t7.pct * 100)}%`} legenda="de acerto em 7 dias" />
            <div><div className="font-semibold">{t7.n ? 'de acerto' : 'Sem respostas'}</div><div className="sutil">{t7.n ? `${t7.acertos} de ${t7.n} na primeira tentativa` : 'O acerto aparece depois do primeiro treino.'}</div></div>
          </div>
          <div className="flex items-end gap-2 h-24 mt-5" role="img" aria-label={`Questões por dia: ${dias7.map(d => `${SEMANA[diaSemana(d)]} ${porDia.get(d) ?? 0}`).join(', ')}`}>
            {dias7.map(d => {
              const n = porDia.get(d) ?? 0
              return (
                <div key={d} className="flex-1 h-full flex flex-col justify-end items-center gap-1 text-xs text-slate-500 dark:text-slate-400" aria-hidden>
                  <span className="tabular-nums">{n || ''}</span>
                  <div className={`w-full rounded-t ${n >= prefs.questoes_dia ? 'bg-acento' : 'bg-slate-300 dark:bg-slate-700'}`} style={{ height: `${Math.max(3, (n / pico) * 56)}px` }} />
                  <span>{SEMANA[diaSemana(d)].slice(0, 3)}</span>
                </div>
              )
            })}
          </div>
        </Cartao>

        <Cartao titulo="Onde você mais erra" acao={<Link to="/desempenho" className="text-sm">Ver tudo</Link>}>
          {fracas.length ? (
            <ul className="space-y-3.5">
              {fracas.map(([d, t]) => (
                <li key={d}>
                  <Link to={`/treinar?disciplina=${d}`} className="no-underline text-inherit dark:text-inherit block group">
                    <div className="flex justify-between gap-3 text-sm mb-1.5"><span className="font-semibold group-hover:underline line-clamp-1">{nomeDisciplina(d)}</span><span className="sutil whitespace-nowrap">{Math.round(t.pct! * 100)}% de {t.n}</span></div>
                    <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden"><div className="h-full rounded-full bg-acento" style={{ width: `${t.pct! * 100}%` }} /></div>
                  </Link>
                </li>
              ))}
            </ul>
          ) : <p className="sutil">Cada disciplina entra aqui depois de {MIN_RESPOSTAS} respostas. Antes disso, os números ainda enganam.</p>}
        </Cartao>

        <Cartao titulo="Agenda" acao={<Link to="/simulado" className="text-sm">Calendário</Link>}>
          {agenda.length ? (
            <ol>
              {agenda.map((e, i) => (
                <li key={i} className="flex gap-3 py-2 first:pt-0 border-b last:border-0 border-slate-100 dark:border-slate-800">
                  <span className={`shrink-0 w-12 self-start text-center rounded-lg py-1 leading-tight text-sm font-bold tabular-nums ${e.prova ? 'bg-marca text-slate-950' : 'bg-slate-100 dark:bg-slate-800'}`}>{e.dia.slice(8)}<span className="block text-xs font-normal">{MESES[Number(e.dia.slice(5, 7)) - 1].slice(0, 3)}</span></span>
                  <span className="min-w-0"><span className="font-semibold block">{e.nome}</span><span className="sutil">{e.detalhe}</span></span>
                </li>
              ))}
            </ol>
          ) : <p className="sutil">Nada à frente no calendário.</p>}
        </Cartao>
      </div>
    </div>
  )
}
