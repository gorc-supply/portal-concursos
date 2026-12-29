// Redação (seção 7): Escrever, Temas, Minhas redações e Evolução; correção pelo modo "Copiar para o Claude";
// "Aqui cabia..." só com repertório conferido; exercício imediato; comparação de versões; Meu repertório.
import { useMemo, useState } from 'react'
import { Link, Route, Routes, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { db, deviceId, gravar, gravarKV } from '../lib/db'
import { buscarCorrecaoAPI, conectado, enviarParaCorrecaoAPI } from '../lib/sync'
import { CONFIG } from '../lib/config'
import { RUBRICAS, rubricaDaBanca } from '../lib/nota'
import { usePrefs } from '../lib/prefs'
import { useCorrecoes, useKV, useRedacoes, useRespostas, useSimulados } from '../lib/estado'
import { agoraISO, dataBR, dataHoraBR, diaRecife, uuid } from '../lib/tempo'
import {
  escolherReferencias, lerCorrecao, lerExercicio, margemCalibracao, montarPedido, montarPedidoExercicio, paragrafos,
  repertorioRecente, ultimaCorrecao, type Calibracao, type Modelo
} from '../lib/correcao'
import { meuRepertorio, paraRevisarHoje, pergunta, PREFIXO, type ItemMeuRepertorio } from '../lib/repertorio'
import { contarLinhas, EditorRedacao } from '../componentes/EditorRedacao'
import { Abas, Alerta, Cartao, Selo, Situacao, Vazio } from '../componentes/ui'
import type { Correcao, Redacao, Repertorio, Resposta, TemaRedacao } from '../lib/tipos'

const BANCAS = ['FCC', 'FGV', 'Quadrix'] as const
const CONCURSO_DA_BANCA: Record<string, string> = Object.fromEntries(CONFIG.concursos.map(c => [c.banca.valor, c.id]))

function useTemas(): TemaRedacao[] | undefined {
  return useLiveQuery(async () => {
    const [a, pecs] = await Promise.all([db.temas_redacao.toArray(), db.provas_em_casa.toArray()])
    // a proposta do caderno real só aparece depois que a prova em casa termina
    return [...a, ...pecs.filter((p: any) => p.tema && p.concluida_em).map((p: any) => p.tema)] as TemaRedacao[]
  }, [])
}
function useRepertorio(): Repertorio[] { return (useLiveQuery(() => db.repertorios.toArray(), [], []) ?? []) as Repertorio[] }
function useModelos(): Modelo[] { return (useLiveQuery(() => db.redacoes_modelo.toArray(), [], []) ?? []) as Modelo[] }

const fmt = (n: number) => (Math.round(n * 100) / 100).toLocaleString('pt-BR')

export function RedacaoTela() {
  return (
    <Routes>
      <Route index element={<Inicio />} />
      <Route path="escrever" element={<Escrever />} />
      <Route path="r/:id" element={<VerRedacao />} />
      <Route path="comparar" element={<Comparar />} />
      <Route path="repertorio" element={<MeuRepertorio />} />
      <Route path="*" element={<Inicio />} />
    </Routes>
  )
}

type Aba = 'escrever' | 'temas' | 'minhas' | 'evolucao'

function Inicio() {
  const [sp, setSp] = useSearchParams()
  const aba = (sp.get('aba') as Aba) || 'escrever'
  return (
    <div className="space-y-4">
      <h1>Redação</h1>
      <Abas<Aba> abas={[{ id: 'escrever', nome: 'Escrever' }, { id: 'temas', nome: 'Temas' }, { id: 'minhas', nome: 'Minhas redações' }, { id: 'evolucao', nome: 'Evolução' }]}
        atual={aba} mudar={a => setSp({ aba: a }, { replace: true })} />
      {aba === 'escrever' && <AbaEscrever />}
      {aba === 'temas' && <AbaTemas />}
      {aba === 'minhas' && <AbaMinhas />}
      {aba === 'evolucao' && <AbaEvolucao />}
    </div>
  )
}

// ---------------- Escrever ----------------
function AbaEscrever() {
  const temas = useTemas()
  const redacoes = useRedacoes()
  const prefs = usePrefs()
  const nav = useNavigate()
  const [banca, setBanca] = useState<string>('FCC')
  const [enem, setEnem] = useState(false)
  const [temaId, setTemaId] = useState('')
  if (!temas) return <p className="sutil">Carregando…</p>
  if (!temas.length) return <Alerta nivel="amarelo">Ainda não há temas neste aparelho. Eles vêm do repositório de dados (base/temas.json): conecte e sincronize na tela <Link to="/conexao">Conexão</Link>.</Alerta>
  const feitos = new Set(redacoes.filter(r => r.status !== 'rascunho').map(r => r.tema_id))
  const daBanca = temas.filter(t => t.banca === banca)
  const rascunhos = redacoes.filter(r => r.status === 'rascunho' && !r.simulado_id)
  const semana = redacoes.filter(r => r.status !== 'rascunho' && !r.simulado_id && diaRecife(r.criado_em) >= somarSemana()).length

  function sortear() {
    const ineditos = daBanca.filter(t => !feitos.has(t.id))
    const pool = ineditos.length ? ineditos : daBanca
    const t = pool[Math.floor(Math.random() * pool.length)]
    if (t) setTemaId(t.id)
  }
  function comecar() {
    const q = new URLSearchParams({ tema: temaId })
    if (enem) q.set('rubrica', 'enem')
    nav(`/redacao/escrever?${q}`)
  }
  const tema = temas.find(t => t.id === temaId)
  return (
    <div className="space-y-3">
      <p className="sutil">Esta semana: {semana} de {prefs.redacoes_semana} {prefs.redacoes_semana === 1 ? 'redação sugerida' : 'redações sugeridas'}, fora as dos simulados. Pode escrever quantas quiser, em qualquer dia.</p>
      {rascunhos.length > 0 && (
        <Cartao titulo="Rascunhos">
          <ul className="space-y-1">{rascunhos.map(r => <li key={r.id}><Link to={`/redacao/escrever?id=${r.id}`}>{temas.find(t => t.id === r.tema_id)?.titulo ?? r.tema_id}</Link> <span className="sutil text-xs">· {dataHoraBR(r.atualizado_em)}</span></li>)}</ul>
        </Cartao>
      )}
      <Cartao>
        <label className="block"><span className="rotulo">Concurso e banca</span>
          <select className="campo" value={banca} onChange={e => { setBanca(e.target.value); setTemaId('') }}>
            {BANCAS.map(b => { const c = CONFIG.concursos.find(x => x.banca.valor === b); return <option key={b} value={b}>{c ? `${c.sigla} (${b})` : b}</option> })}
          </select>
        </label>
        <label className="block mt-3"><span className="rotulo">Tema</span>
          <select className="campo" value={temaId} onChange={e => setTemaId(e.target.value)}>
            <option value="">Escolha um tema…</option>
            {daBanca.map(t => <option key={t.id} value={t.id}>{feitos.has(t.id) ? '✓ ' : ''}{t.titulo} ({t.origem === 'oficial' ? 'oficial' : 'inspirado'})</option>)}
          </select>
        </label>
        <button className="btn-texto mt-1" onClick={sortear}>Sortear um tema que ainda não fiz</button>
        <label className="flex items-center gap-3 min-h-11 mt-2"><input type="checkbox" className="size-5" checked={enem} onChange={e => setEnem(e.target.checked)} /> Corrigir pela rubrica do Enem (treino opcional)</label>
        {tema && <p className="text-sm mt-2"><strong>{tema.titulo}</strong> <Selo cor={tema.origem === 'oficial' ? 'azul' : 'roxo'}>{tema.origem === 'oficial' ? 'Oficial' : 'Inspirado'}</Selo> <span className="sutil">{tema.assunto}</span></p>}
        <button className="btn-primario w-full mt-3" disabled={!temaId} onClick={comecar}>Começar (60 minutos)</button>
      </Cartao>
      <p className="sutil text-sm">A prova é manuscrita: dê preferência ao modo "Escrevi à mão" (foto da folha + transcrição conferida).</p>
    </div>
  )
}

function somarSemana() {
  const hoje = diaRecife()
  const d = new Date(hoje + 'T12:00:00')
  const dow = (d.getDay() + 6) % 7 // segunda = 0
  d.setDate(d.getDate() - dow)
  return d.toISOString().slice(0, 10)
}

function Escrever() {
  const [sp] = useSearchParams()
  const nav = useNavigate()
  const temas = useTemas()
  const redacoes = useRedacoes()
  const id = sp.get('id')
  const existente = id ? redacoes.find(r => r.id === id) : null
  const versaoDe = sp.get('versao_de') ? redacoes.find(r => r.id === sp.get('versao_de')) ?? null : null
  const temaId = existente?.tema_id ?? versaoDe?.tema_id ?? sp.get('tema')
  if (!temas) return <p className="sutil">Carregando…</p>
  const tema = temas.find(t => t.id === temaId)
  if (!tema) return <Vazio>Tema não encontrado. <Link to="/redacao">Voltar à Redação</Link></Vazio>
  const rubrica = existente?.rubrica ?? versaoDe?.rubrica ?? (sp.get('rubrica') === 'enem' ? 'enem' : rubricaDaBanca(tema.banca).id)
  const banca = rubrica === 'enem' ? 'Enem' : tema.banca
  return (
    <div className="space-y-3">
      <Link to="/redacao" className="sutil">← Redação</Link>
      {versaoDe && <Alerta nivel="info">Reescrita da versão {versaoDe.versao}. Ao terminar, compare as duas em Minhas redações.</Alerta>}
      <EditorRedacao key={existente?.id ?? versaoDe?.id ?? tema.id} banca={banca} concursoId={tema.concurso ?? CONCURSO_DA_BANCA[tema.banca]} tema={tema}
        versaoDe={versaoDe} redacaoId={existente?.id ?? null} onEnviada={r => nav(`/redacao/r/${r.id}`, { replace: true })} />
    </div>
  )
}

// ---------------- Temas ----------------
function AbaTemas() {
  const temas = useTemas()
  const redacoes = useRedacoes()
  const [banca, setBanca] = useState('')
  const [assunto, setAssunto] = useState('')
  const [naoFiz, setNaoFiz] = useState(false)
  if (!temas) return <p className="sutil">Carregando…</p>
  if (!temas.length) return <Alerta nivel="amarelo">Ainda não há temas neste aparelho. Sincronize na tela <Link to="/conexao">Conexão</Link>.</Alerta>
  const feitos = new Set(redacoes.filter(r => r.status !== 'rascunho').map(r => r.tema_id))
  const assuntos = [...new Set(temas.map(t => t.assunto))].sort()
  const lista = temas.filter(t => (!banca || t.banca === banca) && (!assunto || t.assunto === assunto) && (!naoFiz || !feitos.has(t.id)))
  const cont = (b: string) => temas.filter(t => t.banca === b)
  return (
    <div className="space-y-3">
      <p className="sutil text-sm">{temas.length} temas: {BANCAS.map(b => `${b} ${cont(b).length} (${cont(b).filter(t => t.origem === 'oficial').length} oficiais)`).join(' · ')}.</p>
      <div className="grid grid-cols-2 gap-2">
        <label><span className="rotulo">Banca</span><select className="campo" value={banca} onChange={e => setBanca(e.target.value)}><option value="">Todas</option>{BANCAS.map(b => <option key={b}>{b}</option>)}</select></label>
        <label><span className="rotulo">Assunto</span><select className="campo" value={assunto} onChange={e => setAssunto(e.target.value)}><option value="">Todos</option>{assuntos.map(a => <option key={a}>{a}</option>)}</select></label>
      </div>
      <label className="flex items-center gap-3 min-h-11"><input type="checkbox" className="size-5" checked={naoFiz} onChange={e => setNaoFiz(e.target.checked)} /> Só os que ainda não fiz</label>
      {!lista.length && <Vazio>Nenhum tema com esses filtros.</Vazio>}
      {lista.map(t => (
        <Cartao key={t.id} titulo={<span>{t.titulo}</span>} acao={<Selo cor={t.origem === 'oficial' ? 'azul' : 'roxo'}>{t.origem === 'oficial' ? 'Oficial' : 'Inspirado'}</Selo>}>
          <p className="sutil text-sm">{t.banca} · {t.assunto}{feitos.has(t.id) ? ' · ✓ já fiz' : ''}</p>
          <p className="text-sm mt-1 line-clamp-3 whitespace-pre-line">{t.proposta}</p>
          {t.fonte && <p className="sutil text-xs mt-1">Fonte: {t.fonte.url ? <a href={t.fonte.url} target="_blank" rel="noreferrer">{t.fonte.descricao}</a> : t.fonte.descricao}</p>}
          <Link to={`/redacao/escrever?tema=${encodeURIComponent(t.id)}`} className="btn-secundario no-underline mt-2 inline-flex">Escrever sobre este tema</Link>
        </Cartao>
      ))}
    </div>
  )
}

// ---------------- Minhas redações ----------------
function raiz(r: Redacao) { return r.versao_de ?? r.id }

function AbaMinhas() {
  const temas = useTemas() ?? []
  const redacoes = useRedacoes()
  const correcoes = useCorrecoes()
  const feitas = redacoes.filter(r => r.status !== 'rascunho').sort((a, b) => b.criado_em.localeCompare(a.criado_em))
  if (!feitas.length) return <Vazio>Nenhuma redação ainda. Comece pela aba Escrever.</Vazio>
  const grupos = new Map<string, Redacao[]>()
  for (const r of feitas) { const k = raiz(r); grupos.set(k, [...(grupos.get(k) ?? []), r]) }
  return (
    <div className="space-y-3">
      {[...grupos.entries()].map(([k, vs]) => {
        const ordem = [...vs].sort((a, b) => a.versao - b.versao)
        const tema = temas.find(t => t.id === vs[0].tema_id)
        return (
          <Cartao key={k} titulo={tema?.titulo ?? vs[0].tema_id}>
            <ul className="space-y-2">
              {ordem.map(r => {
                const c = ultimaCorrecao(correcoes, r.id)
                return (
                  <li key={r.id} className="flex flex-wrap items-center gap-2 justify-between">
                    <Link to={`/redacao/r/${r.id}`}>Versão {r.versao} · {dataBR(diaRecife(r.criado_em))}{r.simulado_id ? ' · simulado' : ''}{r.manuscrita ? ' · à mão' : ''}</Link>
                    <span className="text-sm">{c ? <strong>{fmt(c.total)}/{fmt(c.max)}</strong> : <span className="sutil">sem correção</span>} <span className="sutil text-xs">{RUBRICAS[r.rubrica]?.banca}</span></span>
                  </li>
                )
              })}
            </ul>
            <div className="flex flex-wrap gap-2 mt-3">
              <Link className="btn-secundario no-underline" to={`/redacao/escrever?versao_de=${ordem[ordem.length - 1].id}`}>Reescrever</Link>
              {ordem.length > 1 && <Link className="btn-secundario no-underline" to={`/redacao/comparar?a=${ordem[0].id}&b=${ordem[ordem.length - 1].id}`}>Comparar 1ª e última</Link>}
            </div>
          </Cartao>
        )
      })}
    </div>
  )
}

// ---------------- Página da redação e correção ----------------
function VerRedacao() {
  const { id } = useParams()
  const redacoes = useRedacoes()
  const correcoes = useCorrecoes()
  const simulados = useSimulados()
  const temas = useTemas()
  const red = redacoes.find(r => r.id === id)
  if (!temas) return <p className="sutil">Carregando…</p>
  if (!red) return <Vazio>Redação não encontrada neste aparelho. <Link to="/redacao?aba=minhas">Minhas redações</Link></Vazio>
  const tema = temas.find(t => t.id === red.tema_id)
  const sim = red.simulado_id ? simulados.find(s => s.id === red.simulado_id) : null
  const bloqueada = !!sim && !sim.entregue_em
  const c = ultimaCorrecao(correcoes, red.id)
  const pars = paragrafos(red.texto)
  return (
    <div className="space-y-4">
      <Link to="/redacao?aba=minhas" className="sutil">← Minhas redações</Link>
      <h1>{tema?.titulo ?? 'Redação'}</h1>
      <p className="sutil text-sm">Versão {red.versao} · {dataHoraBR(red.criado_em)} · {RUBRICAS[red.rubrica]?.nome}{red.manuscrita ? ' · escrita à mão' : ''}</p>
      {red.status === 'rascunho' && <Alerta nivel="info">Rascunho. <Link to={`/redacao/escrever?id=${red.id}`}>Continuar escrevendo</Link></Alerta>}
      <Cartao titulo="Texto">
        {red.foto && <img src={red.foto} alt="Foto da folha" className="mb-2 rounded-xl max-h-96 w-full object-contain bg-slate-100 dark:bg-slate-800" />}
        <ol className="space-y-2">{pars.map((p, i) => <li key={i} className="font-serif leading-relaxed"><span className="sutil text-xs mr-1">§{i + 1}</span>{p}</li>)}</ol>
      </Cartao>
      {bloqueada
        ? <Alerta nivel="info">Esta redação é de um simulado em andamento. A correção abre depois da entrega.</Alerta>
        : red.status !== 'rascunho' && tema && <>
          {c && <ExibirCorrecao c={c} red={red} tema={tema} />}
          <PainelCorrigir red={red} tema={tema} jaTem={!!c} />
        </>}
      {red.status !== 'rascunho' && <Link className="btn-secundario no-underline inline-flex" to={`/redacao/escrever?versao_de=${red.id}`}>Reescrever este tema</Link>}
    </div>
  )
}

function PainelCorrigir({ red, tema, jaTem }: { red: Redacao; tema: TemaRedacao; jaTem: boolean }) {
  const repertorio = useRepertorio()
  const modelos = useModelos()
  const correcoes = useCorrecoes()
  const redacoes = useRedacoes()
  const prefs = usePrefs()
  const cal = useKV<Calibracao[] | null>('calibracao', null)
  const [aberto, setAberto] = useState(!jaTem)
  const [colado, setColado] = useState('')
  const [copiado, setCopiado] = useState(false)
  const [msg, setMsg] = useState<{ erros: string[]; avisos: string[] } | null>(null)
  const apiAtiva = useKV<boolean>('correcao_api_ativa', false)
  const pedidoAPI = useKV<{ pedido_id: string; em: string } | null>('pedido_api:' + red.id, null)
  const [estadoAPI, setEstadoAPI] = useState<string | null>(null)
  const margem = margemCalibracao(cal, red.rubrica)
  const recentes = repertorioRecente(correcoes, redacoes, red.id)

  if (!aberto) return <button className="btn-texto" onClick={() => setAberto(true)}>Corrigir de novo</button>
  if (!margem.liberada) return <Alerta nivel="amarelo">A correção fica bloqueada até a calibração ser baixada (base/calibracao.json). Sincronize na tela <Link to="/conexao">Conexão</Link>.</Alerta>
  if (!repertorio.length) return <Alerta nivel="amarelo">O banco de repertório conferido ainda não foi baixado. Sincronize na tela <Link to="/conexao">Conexão</Link>.</Alerta>

  function pedido() {
    const { modelo, espelho } = escolherReferencias(modelos, red.rubrica, red.id)
    const ajusteCalibracao = cal?.find(c => c.rubrica === 'enem')?.ajustes ?? null
    return montarPedido({ redacao: red, tema, repertorio, recentes, modelo, espelho, ajusteCalibracao, caracteresPorLinha: prefs.caracteres_por_linha, linhas: contarLinhas(red.texto, prefs.caracteres_por_linha) })
  }
  async function copiar() {
    await navigator.clipboard.writeText(pedido())
    setCopiado(true); setTimeout(() => setCopiado(false), 2500)
  }
  async function pedirAPI() {
    setEstadoAPI('Enviando…')
    try {
      const p = { pedido_id: uuid(), em: agoraISO() }
      await enviarParaCorrecaoAPI({ id: red.id, redacao_id: red.id, pedido_id: p.pedido_id, rubrica: red.rubrica, criado_em: p.em, pedido: pedido() })
      await gravarKV('pedido_api:' + red.id, p)
      setEstadoAPI('Enviado. A correção leva alguns minutos; depois toque em "Buscar a correção".')
    } catch (e: any) { setEstadoAPI('Não foi possível enviar: ' + (e?.message ?? e)) }
  }
  async function buscarAPI() {
    setEstadoAPI('Buscando…')
    try {
      const r = await buscarCorrecaoAPI(red.id)
      if (!r || r.pedido_id !== pedidoAPI?.pedido_id) { setEstadoAPI('A correção ainda não chegou. Tente de novo em alguns minutos (o andamento aparece em Actions, no repositório privado).'); return }
      if (r.erro || !r.resposta) { setEstadoAPI(r.erro ?? 'Resposta vazia.'); return }
      setEstadoAPI(null)
      await registrar(r.resposta, 'api')
    } catch (e: any) { setEstadoAPI('Não foi possível buscar: ' + (e?.message ?? e)) }
  }
  async function ler() { await registrar(colado, 'copiar_claude') }
  async function registrar(textoJSON: string, modo: Correcao['modo']) {
    const l = lerCorrecao(textoJSON, red, repertorio, recentes)
    setMsg({ erros: l.erros, avisos: l.avisos })
    if (!l.correcao) return
    const agora = agoraISO()
    const c: Correcao = { ...l.correcao, id: uuid(), device: await deviceId(), criado_em: agora, atualizado_em: agora, redacao_id: red.id, modo }
    await gravar('correcoes', c)
    if (red.status !== 'corrigida') await gravar('redacoes', { ...red, status: 'corrigida' })
    setColado(''); setAberto(false)
  }
  return (
    <Cartao titulo={jaTem ? 'Nova correção' : 'Corrigir'}>
      <ol className="list-decimal pl-5 text-sm space-y-1">
        <li>Toque em <strong>Copiar para o Claude</strong>. O pedido leva o tema, o seu texto, a rubrica da banca, uma referência de nível máximo, o banco de repertório conferido e todas as regras.</li>
        <li>Abra o Claude (claude.ai ou o app), cole e envie.</li>
        <li>Copie a resposta inteira (o JSON) e cole aqui embaixo.</li>
      </ol>
      <button className="btn-primario w-full mt-3" onClick={copiar}>{copiado ? '✓ Pedido copiado' : 'Copiar para o Claude'}</button>
      <label className="block mt-3"><span className="rotulo">Resposta do Claude (JSON)</span>
        <textarea className="campo min-h-40 font-mono text-xs" value={colado} onChange={e => setColado(e.target.value)} placeholder='{ "criterios": [ … ] }' />
      </label>
      <button className="btn-secundario w-full mt-2" disabled={!colado.trim()} onClick={ler}>Ler a correção</button>
      {msg?.erros.map((e, i) => <div key={i} className="mt-2"><Alerta nivel="vermelho">{e}</Alerta></div>)}
      {msg?.avisos.map((e, i) => <div key={i} className="mt-2"><Alerta nivel="amarelo">{e}</Alerta></div>)}
      {apiAtiva && conectado() && (
        <div className="mt-4 pt-3 border-t border-slate-200 dark:border-slate-800">
          <p className="text-sm font-semibold">Ou corrigir pela API</p>
          <p className="sutil text-xs">O pedido vai para o repositório privado e o Action chama a API com a chave guardada lá. A resposta passa pelas mesmas checagens do modo cópia.</p>
          <div className="grid sm:grid-cols-2 gap-2 mt-2">
            <button className="btn-secundario" onClick={pedirAPI}>Corrigir pela API</button>
            <button className="btn-secundario" disabled={!pedidoAPI} onClick={buscarAPI}>Buscar a correção</button>
          </div>
          {estadoAPI && <p className="text-sm mt-2" role="status">{estadoAPI}</p>}
        </div>
      )}
    </Cartao>
  )
}

function ExibirCorrecao({ c, red, tema }: { c: Correcao; red: Redacao; tema: TemaRedacao }) {
  const repertorio = useRepertorio()
  const cal = useKV<Calibracao[] | null>('calibracao', null)
  const rub = RUBRICAS[c.rubrica]
  const margem = margemCalibracao(cal, c.rubrica)
  const pars = paragrafos(red.texto)
  const refs = new Map(repertorio.map(r => [r.id, r]))
  const abaixo = rub.minimo != null && c.total < rub.minimo
  return (
    <div className="space-y-3">
      <Cartao titulo="1. Nota">
        <div className="flex flex-wrap items-baseline gap-2">
          <span className="text-3xl font-bold">{fmt(c.total)}</span><span className="sutil">de {fmt(c.max)}</span>
          <Selo cor="ambar">nota estimada por IA</Selo>
        </div>
        <p className="sutil text-sm mt-1">Nota da banca (estimada), {rub.nome}; {margem.texto}.</p>
        {rub.minimo != null && <p className="mt-1">{abaixo ? <Situacao ok={false} nao={`Abaixo do mínimo de ${fmt(rub.minimo)}`} /> : <Situacao ok sim={`Acima do mínimo de ${fmt(rub.minimo)}`} />}</p>}
        <table className="w-full text-sm mt-3"><tbody>
          {c.criterios.map(k => (
            <tr key={k.id} className="border-t border-slate-200 dark:border-slate-800 align-top">
              <td className="py-2 pr-2">{k.nome}{k.descontos.length > 0 && <ul className="sutil text-xs mt-1 space-y-1">{k.descontos.map((d, i) => <li key={i}>− {d.motivo}{d.trecho && <> — “{d.trecho}”</>}</li>)}</ul>}</td>
              <td className="py-2 text-right whitespace-nowrap font-semibold">{fmt(k.nota)}/{fmt(k.max)}</td>
            </tr>
          ))}
        </tbody></table>
        {c.distancia_nivel_maximo.length > 0 && <>
          <h3 className="mt-3 font-semibold">Distância do nível máximo</h3>
          <ul className="list-disc pl-5 text-sm space-y-1">{c.distancia_nivel_maximo.map((d, i) => <li key={i}><strong>{d.ponto}:</strong> {d.o_que_falta}</li>)}</ul>
        </>}
      </Cartao>

      <Cartao titulo="2. Texto comentado">
        <div className="space-y-3">{c.paragrafos.map(p => (
          <div key={p.n} className="text-sm">
            <p className="font-serif sutil">§{p.n} {pars[p.n - 1]}</p>
            {p.funcionou && <p><span aria-hidden>✓</span> <strong>Funcionou:</strong> {p.funcionou}</p>}
            {p.enfraqueceu && <p><span aria-hidden>✗</span> <strong>Enfraqueceu:</strong> {p.enfraqueceu}</p>}
            {p.versao_melhorada && <p><strong>Versão melhorada:</strong> <span className="font-serif">{p.versao_melhorada}</span></p>}
          </div>
        ))}</div>
      </Cartao>

      <Cartao titulo="3. Aqui cabia…">
        {c.citacoes_erradas.map((x, i) => <div key={i} className="mb-2"><Alerta nivel="vermelho">Citação errada: “{x.trecho}”. {x.problema} Correção: {x.correcao}</Alerta></div>)}
        <div className="space-y-3">{c.aqui_cabia.map((a, i) => {
          const r = refs.get(a.repertorio_id)
          if (!r) return <p key={i} className="sutil text-sm">Referência {a.repertorio_id} não está mais no banco conferido.</p>
          return (
            <blockquote key={i} className="pl-3 border-l-4 border-acento text-sm space-y-1">
              <p><strong>{a.paragrafo}º parágrafo, depois de “{a.depois_de}”</strong></p>
              <p><strong>Cabia:</strong> {[r.autor, r.obra].filter(Boolean).join(', ')}{r.autor || r.obra ? ', ' : ''}{r.ideia}{a.tipo === 'citacao' && r.citacao ? <> “{r.citacao}” ({r.capitulo})</> : null}</p>
              <p><strong>Por que agrega:</strong> {a.por_que_agrega}</p>
              <p><strong>Como encaixar:</strong> <span className="font-serif">{a.como_encaixar}</span></p>
              <p><strong>Tipo:</strong> {a.tipo === 'citacao' ? 'citação' : 'paráfrase'}. <strong>Fonte conferida:</strong> <a href={r.fonte_url} target="_blank" rel="noreferrer">{r.fonte_descricao}</a></p>
            </blockquote>
          )
        })}</div>
        {c.aqui_cabia.length < 3 && <p className="sutil text-sm mt-2">Menos de 3 sugestões: {c.aqui_cabia_menos_motivo ?? 'sem explicação na resposta.'}</p>}
        {!!c.descartadas?.length && <details className="mt-2 text-xs sutil"><summary>{c.descartadas.length} sugestão(ões) descartada(s) pelo portal</summary><ul className="list-disc pl-5">{c.descartadas.map((d, i) => <li key={i}>{d}</li>)}</ul></details>}
      </Cartao>

      <Cartao titulo="4. Argumentos que faltaram">
        <ul className="list-disc pl-5 text-sm space-y-1">{c.argumentos_faltantes.map((a, i) => <li key={i}><strong>{a.angulo}:</strong> {a.como_entraria}</li>)}</ul>
      </Cartao>

      <Cartao titulo="5. Erros de língua">
        {c.erros_lingua.length ? <ul className="text-sm space-y-1">{c.erros_lingua.map((e, i) => <li key={i}>“{e.trecho}” → <strong>{e.correcao}</strong> <span className="sutil">({e.regra})</span></li>)}</ul> : <p className="sutil text-sm">Nenhum apontado.</p>}
      </Cartao>

      <Cartao titulo="6. Três prioridades para a próxima">
        <ol className="list-decimal pl-5 text-sm space-y-1">{c.prioridades.map((p, i) => <li key={i}>{p}</li>)}</ol>
      </Cartao>

      <Exercicio c={c} red={red} tema={tema} />
    </div>
  )
}

function Exercicio({ c, red, tema }: { c: Correcao; red: Redacao; tema: TemaRedacao }) {
  const pars = paragrafos(red.texto)
  const original = pars[c.exercicio.paragrafo - 1] ?? ''
  const [nova, setNova] = useState(c.exercicio_resposta?.texto ?? original)
  const [colado, setColado] = useState('')
  const [copiado, setCopiado] = useState(false)
  const [erro, setErro] = useState('')
  const resp = c.exercicio_resposta
  async function copiar() {
    await navigator.clipboard.writeText(montarPedidoExercicio(original, nova, c.exercicio.instrucao, tema, c.rubrica))
    setCopiado(true); setTimeout(() => setCopiado(false), 2500)
  }
  async function ler() {
    try {
      const l = lerExercicio(colado)
      await gravar('correcoes', { ...c, exercicio_resposta: { texto: nova, avaliacao: l.avaliacao + (l.erros.length ? ' Erros: ' + l.erros.map(e => `“${e.trecho}” → ${e.correcao} (${e.regra})`).join('; ') : ''), melhorou: l.melhorou } })
      setColado(''); setErro('')
    } catch (e: any) { setErro('Não consegui ler: ' + e.message) }
  }
  return (
    <Cartao titulo="7. Exercício imediato">
      <p className="text-sm"><strong>{c.exercicio.paragrafo}º parágrafo:</strong> {c.exercicio.instrucao}</p>
      <label className="block mt-2"><span className="rotulo">Sua nova versão</span>
        <textarea className="campo min-h-32 font-serif" value={nova} onChange={e => setNova(e.target.value)} />
      </label>
      <button className="btn-primario w-full mt-2" disabled={!nova.trim() || nova.trim() === original.trim()} onClick={copiar}>{copiado ? '✓ Pedido copiado' : 'Copiar a comparação para o Claude'}</button>
      <label className="block mt-2"><span className="rotulo">Resposta do Claude (JSON)</span>
        <textarea className="campo min-h-24 font-mono text-xs" value={colado} onChange={e => setColado(e.target.value)} />
      </label>
      <button className="btn-secundario w-full mt-2" disabled={!colado.trim()} onClick={ler}>Ler a avaliação</button>
      {erro && <div className="mt-2"><Alerta nivel="vermelho">{erro}</Alerta></div>}
      {resp?.avaliacao && (
        <div className="mt-3 grid md:grid-cols-2 gap-3 text-sm">
          <div><h3 className="font-semibold">Antes</h3><p className="font-serif">{original}</p></div>
          <div><h3 className="font-semibold">Depois</h3><p className="font-serif">{resp.texto}</p></div>
          <div className="md:col-span-2">{resp.melhorou != null && <Situacao ok={!!resp.melhorou} sim="Melhorou" nao="Não melhorou" />} <span>{resp.avaliacao}</span></div>
        </div>
      )}
    </Cartao>
  )
}

// ---------------- Comparar versões ----------------
function Comparar() {
  const [sp] = useSearchParams()
  const redacoes = useRedacoes()
  const correcoes = useCorrecoes()
  const temas = useTemas() ?? []
  const a = redacoes.find(r => r.id === sp.get('a')), b = redacoes.find(r => r.id === sp.get('b'))
  if (!a || !b) return <Vazio>Versões não encontradas. <Link to="/redacao?aba=minhas">Minhas redações</Link></Vazio>
  const ca = ultimaCorrecao(correcoes, a.id), cb = ultimaCorrecao(correcoes, b.id)
  const tema = temas.find(t => t.id === a.tema_id)
  return (
    <div className="space-y-4">
      <Link to="/redacao?aba=minhas" className="sutil">← Minhas redações</Link>
      <h1>{tema?.titulo ?? 'Comparar versões'}</h1>
      {ca && cb && ca.rubrica === cb.rubrica && (
        <Cartao titulo="Notas">
          <table className="w-full text-sm"><thead><tr><th className="text-left">Critério</th><th>v{a.versao}</th><th>v{b.versao}</th><th>Diferença</th></tr></thead><tbody>
            {ca.criterios.map(k => { const kb = cb.criterios.find(x => x.id === k.id); const d = (kb?.nota ?? 0) - k.nota; return (
              <tr key={k.id} className="border-t border-slate-200 dark:border-slate-800"><td className="py-1">{k.nome}</td><td className="text-center">{fmt(k.nota)}</td><td className="text-center">{fmt(kb?.nota ?? 0)}</td><td className="text-center">{d > 0 ? `▲ +${fmt(d)}` : d < 0 ? `▼ ${fmt(d)}` : '='}</td></tr>) })}
            <tr className="border-t font-semibold"><td className="py-1">Total</td><td className="text-center">{fmt(ca.total)}</td><td className="text-center">{fmt(cb.total)}</td><td className="text-center">{cb.total - ca.total > 0 ? `▲ +${fmt(cb.total - ca.total)}` : cb.total - ca.total < 0 ? `▼ ${fmt(cb.total - ca.total)}` : '='}</td></tr>
          </tbody></table>
          <p className="sutil text-xs mt-1">Notas estimadas por IA.</p>
        </Cartao>
      )}
      <div className="grid md:grid-cols-2 gap-3">
        {[a, b].map(r => (
          <Cartao key={r.id} titulo={`Versão ${r.versao} · ${dataBR(diaRecife(r.criado_em))}`}>
            <ol className="space-y-2 text-sm">{paragrafos(r.texto).map((p, i) => <li key={i} className="font-serif"><span className="sutil text-xs mr-1">§{i + 1}</span>{p}</li>)}</ol>
          </Cartao>
        ))}
      </div>
    </div>
  )
}

// ---------------- Evolução ----------------
function AbaEvolucao() {
  const redacoes = useRedacoes()
  const correcoes = useCorrecoes()
  const repertorio = useRepertorio()
  const respostas = useRespostas()
  const porRub = useMemo(() => {
    const m = new Map<string, { red: Redacao; c: Correcao }[]>()
    for (const r of redacoes) {
      const c = ultimaCorrecao(correcoes, r.id)
      if (!c) continue
      m.set(c.rubrica, [...(m.get(c.rubrica) ?? []), { red: r, c }])
    }
    for (const l of m.values()) l.sort((x, y) => x.red.criado_em.localeCompare(y.red.criado_em))
    return m
  }, [redacoes, correcoes])
  const meu = useMemo(() => meuRepertorio(repertorio, correcoes, redacoes, respostas), [repertorio, correcoes, redacoes, respostas])
  const hoje = paraRevisarHoje(meu)

  const erros = new Map<string, number>()
  for (const l of porRub.values()) for (const { c } of l) {
    for (const e of c.erros_lingua) { const k = e.regra.trim().toLowerCase().slice(0, 80); if (k) erros.set(k, (erros.get(k) ?? 0) + 1) }
    for (const k of c.criterios) for (const d of k.descontos) { const m = `${k.nome}: ${d.motivo}`.slice(0, 100); erros.set(m, (erros.get(m) ?? 0) + 1) }
  }
  const repetidos = [...erros.entries()].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, 10)

  return (
    <div className="space-y-3">
      <Cartao titulo="Meu repertório" acao={<Link to="/redacao/repertorio">Abrir</Link>}>
        <p className="text-sm">{meu.length} {meu.length === 1 ? 'referência guardada' : 'referências guardadas'} das correções · {hoje.length} para revisar hoje.</p>
        {hoje.length > 0 && <Link to="/redacao/repertorio?revisar=1" className="btn-primario no-underline inline-flex mt-2">Revisar {hoje.length} agora</Link>}
      </Cartao>
      {!porRub.size && <Vazio>A evolução aparece depois da primeira redação corrigida.</Vazio>}
      {[...porRub.entries()].map(([rid, l]) => {
        const rub = RUBRICAS[rid]
        const dados = l.map(({ red, c }, i) => ({ n: `${i + 1}`, dia: dataBR(diaRecife(red.criado_em)), ...Object.fromEntries(c.criterios.map(k => [k.id, Math.round((k.nota / k.max) * 100)])), total: Math.round((c.total / c.max) * 100) }))
        return (
          <Cartao key={rid} titulo={rub.nome}>
            <p className="sutil text-sm">{l.length} {l.length === 1 ? 'redação corrigida' : 'redações corrigidas'}. Valores em % do máximo de cada critério (notas estimadas por IA).</p>
            {l.length >= 2 ? (
              <div className="h-64 mt-2" aria-label={`Nota por critério ao longo do tempo, ${rub.nome}`}>
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={dados} margin={{ left: -20, right: 8, top: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                    <XAxis dataKey="dia" fontSize={11} />
                    <YAxis domain={[0, 100]} fontSize={11} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    {rub.criterios.map((k, i) => <Line key={k.id} dataKey={k.id} name={k.nome.replace(/^.*?: /, '')} stroke={CORES[i % CORES.length]} strokeWidth={2} dot />)}
                    <Line dataKey="total" name="Total" stroke="currentColor" strokeWidth={3} dot />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            ) : <p className="sutil text-sm">O gráfico aparece a partir de duas redações corrigidas nesta rubrica.</p>}
            <table className="w-full text-sm mt-2"><thead><tr><th className="text-left">Critério</th><th>Última</th><th>Média</th></tr></thead><tbody>
              {rub.criterios.map(k => {
                const vals = l.map(x => x.c.criterios.find(y => y.id === k.id)?.nota ?? 0)
                return <tr key={k.id} className="border-t border-slate-200 dark:border-slate-800"><td className="py-1">{k.nome}</td><td className="text-center">{fmt(vals[vals.length - 1])}/{fmt(k.max)}</td><td className="text-center">{fmt(vals.reduce((s, v) => s + v, 0) / vals.length)}</td></tr>
              })}
            </tbody></table>
          </Cartao>
        )
      })}
      {porRub.size > 0 && (
        <Cartao titulo="Erros que mais se repetem">
          {repetidos.length ? <ol className="list-decimal pl-5 text-sm space-y-1">{repetidos.map(([k, n]) => <li key={k}>{k} <span className="sutil">({n} vezes)</span></li>)}</ol>
            : <p className="sutil text-sm">Nenhum erro apareceu em mais de uma correção.</p>}
        </Cartao>
      )}
    </div>
  )
}
const CORES = ['#2563eb', '#16a34a', '#d97706', '#9333ea', '#dc2626', '#0891b2']

// ---------------- Meu repertório ----------------
function MeuRepertorio() {
  const [sp, setSp] = useSearchParams()
  const repertorio = useRepertorio()
  const correcoes = useCorrecoes()
  const redacoes = useRedacoes()
  const respostas = useRespostas()
  const temas = useTemas() ?? []
  const meu = useMemo(() => meuRepertorio(repertorio, correcoes, redacoes, respostas), [repertorio, correcoes, redacoes, respostas])
  const hoje = paraRevisarHoje(meu)
  const revisando = sp.get('revisar') === '1'
  const filaIds = hoje.map(i => i.ref.id)
  if (revisando) return <RevisaoRepertorio ids={filaIds} meu={meu} banco={repertorio} redacoes={redacoes} sair={() => setSp({}, { replace: true })} />
  const titulo = (id: string) => temas.find(t => t.id === redacoes.find(r => r.id === id)?.tema_id)?.titulo ?? 'redação'
  return (
    <div className="space-y-3">
      <Link to="/redacao?aba=evolucao" className="sutil">← Evolução</Link>
      <h1>Meu repertório</h1>
      <p className="sutil text-sm">Cada referência sugerida nas correções entra aqui e volta como pergunta em 1, 3, 7 e 21 dias.</p>
      {hoje.length > 0 && <button className="btn-primario w-full" onClick={() => setSp({ revisar: '1' })}>Revisar {hoje.length} {hoje.length === 1 ? 'referência' : 'referências'} de hoje</button>}
      {!meu.length && <Vazio>Nenhuma referência ainda. Elas aparecem depois da primeira correção.</Vazio>}
      {meu.map(it => (
        <Cartao key={it.ref.id} titulo={[it.ref.autor, it.ref.obra].filter(Boolean).join(', ') || it.ref.area}>
          <p className="text-sm">{it.ref.ideia}</p>
          <p className="sutil text-xs mt-1">Serve para: {it.ref.temas.join(', ')} · <a href={it.ref.fonte_url} target="_blank" rel="noreferrer">fonte conferida</a></p>
          <p className="sutil text-xs mt-1">Sugerida em: {it.sugestoes.map(s => titulo(s.redacao_id)).join('; ')}{it.usou_em.length ? ` · Você usou em ${it.usou_em.length} ${it.usou_em.length === 1 ? 'redação' : 'redações'}` : ' · Ainda não usou'}</p>
          <p className="sutil text-xs mt-1">{it.proxima ? `Próxima revisão: ${dataBR(it.proxima)}` : '✓ Fixada (passou pelas 4 revisões)'} · {it.acertos} acertos, {it.erros} erros</p>
        </Cartao>
      ))}
    </div>
  )
}

function RevisaoRepertorio({ ids, meu, banco, redacoes, sair }: { ids: string[]; meu: ItemMeuRepertorio[]; banco: Repertorio[]; redacoes: Redacao[]; sair: () => void }) {
  const [lista] = useState(ids)
  const [i, setI] = useState(0)
  const [resp, setResp] = useState<string | null>(null)
  const [inicio, setInicio] = useState(Date.now())
  const it = meu.find(m => m.ref.id === lista[i])
  const q = useMemo(() => it ? pergunta(it, banco, redacoes) : null, [it?.ref.id, i]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!it || !q) return (
    <div className="space-y-3"><h1>Meu repertório</h1><Cartao><p>✓ Revisão de hoje concluída.</p><button className="btn-secundario mt-2" onClick={sair}>Voltar</button></Cartao></div>
  )
  async function responder(letra: string) {
    if (resp) return
    setResp(letra)
    const agora = new Date()
    const r: Resposta = {
      id: uuid(), device: await deviceId(), questao_id: PREFIXO + it!.ref.id, em: agoraISO(agora), dia: diaRecife(agora),
      alternativa: letra, acerto: letra === q!.certa, tempo_s: Math.round((Date.now() - inicio) / 1000), confianca: null,
      contexto: 'repertorio', contexto_id: null, primeira: false, motivo_erro: null, disciplina: 'repertorio', assunto: it!.ref.area
    }
    await gravar('respostas', r)
  }
  return (
    <div className="space-y-3">
      <div className="flex justify-between items-center"><h1>Meu repertório</h1><span className="sutil">{i + 1} de {lista.length}</span></div>
      <Cartao>
        <p className="font-semibold">{q.enunciado}</p>
        <p className="mt-2 enunciado">{q.contexto}</p>
        <div className="mt-3 space-y-2">
          {q.opcoes.map(o => {
            const marcada = resp === o.letra, certa = o.letra === q.certa
            const cls = !resp ? 'bg-slate-100 dark:bg-slate-800' : certa ? 'bg-green-100 dark:bg-green-900/50' : marcada ? 'bg-red-100 dark:bg-red-900/50' : 'bg-slate-100 dark:bg-slate-800 opacity-70'
            return <button key={o.letra} disabled={!!resp} onClick={() => responder(o.letra)} className={`btn w-full text-left justify-start items-start h-auto py-3 ${cls}`}><strong className="mr-2">{o.letra})</strong><span>{o.texto}</span>{resp && certa && <span className="ml-auto pl-2">✓</span>}{resp && marcada && !certa && <span className="ml-auto pl-2">✗</span>}</button>
          })}
        </div>
        {resp && <div className="mt-3 text-sm space-y-1">
          <Situacao ok={resp === q.certa} />
          <p>{q.explicacao}</p>
          <p className="sutil text-xs"><a href={it.ref.fonte_url} target="_blank" rel="noreferrer">{it.ref.fonte_descricao}</a></p>
          <button className="btn-primario w-full mt-2" onClick={() => { setResp(null); setI(i + 1); setInicio(Date.now()) }}>Próxima</button>
        </div>}
      </Cartao>
      <button className="btn-texto" onClick={sair}>Parar por hoje</button>
    </div>
  )
}
