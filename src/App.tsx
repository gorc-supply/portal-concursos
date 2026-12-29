// Casca do portal: navegação (barra inferior no celular, lateral no computador), sincronização e rotas.
import { useEffect, useState } from 'react'
import { Link, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import {
  Award, ChartColumn, CircleCheck, Database, House, Landmark, ListChecks, Menu, Moon, NotebookPen, PenLine, RefreshCw, Sun, Target, Timer, X, type LucideIcon
} from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from './lib/db'
import { conectado, sincronizar, baixarBase } from './lib/sync'
import { congelarPrevisoes } from './lib/congelar'
import { useKV } from './lib/estado'
import { dataHoraBR } from './lib/tempo'
import { useTema } from './lib/tema'
import { Hoje } from './telas/Hoje'
import { Concursos } from './telas/Concursos'
import { Treinar } from './telas/Treinar'
import { TreinoDiario } from './telas/TreinoDiario'
import { Conexao } from './telas/Conexao'
import { SimuladoTela } from './telas/Simulado'
import { SimuladoExec } from './telas/SimuladoExec'
import { Avaliacoes } from './telas/Avaliacoes'
import { Base } from './telas/Base'
import { Caderno } from './telas/Caderno'
import { RedacaoTela } from './telas/Redacao'
import { Desempenho } from './telas/Desempenho'
import { Resultados } from './telas/Resultados'
import { CertoErrado } from './telas/CertoErrado'

interface ItemNav { para: string; nome: string; icone: LucideIcon; celular?: boolean }
const GRUPOS: { titulo: string; itens: ItemNav[] }[] = [
  { titulo: 'Estudar', itens: [
    { para: '/', nome: 'Hoje', icone: House, celular: true },
    { para: '/treinar', nome: 'Treinar', icone: ListChecks, celular: true },
    { para: '/simulado', nome: 'Simulado', icone: Timer, celular: true },
    { para: '/redacao', nome: 'Redação', icone: PenLine, celular: true },
    { para: '/caderno', nome: 'Caderno de erros', icone: NotebookPen }
  ] },
  { titulo: 'Acompanhar', itens: [
    { para: '/concursos', nome: 'Concursos', icone: Landmark },
    { para: '/desempenho', nome: 'Desempenho', icone: ChartColumn },
    { para: '/avaliacoes', nome: 'Avaliações', icone: Target },
    { para: '/resultados', nome: 'Meus resultados', icone: Award }
  ] },
  { titulo: 'Mais', itens: [
    { para: '/certo-errado', nome: 'Certo ou errado', icone: CircleCheck },
    { para: '/base', nome: 'Base', icone: Database },
    { para: '/conexao', nome: 'Conexão e backup', icone: RefreshCw }
  ] }
]
const NAV = GRUPOS.flatMap(g => g.itens)
// telas de painel usam a largura toda; as de leitura e formulário ficam mais estreitas
const LARGAS = ['/', '/concursos', '/desempenho', '/treino', '/treinar', '/caderno', '/simulado', '/certo-errado', '/base']

function useSincronizacaoAutomatica() {
  useEffect(() => { congelarPrevisoes().catch(() => {}) }, [])
  useEffect(() => {
    if (!conectado()) return
    let vivo = true
    ;(async () => {
      try { await baixarBase() } catch { /* o estado aparece na tela Conexão */ }
      if (vivo) await sincronizar()
    })()
    const aoVoltar = () => { sincronizar() }
    const aoEsconder = () => { if (document.visibilityState === 'hidden') sincronizar() }
    window.addEventListener('online', aoVoltar)
    document.addEventListener('visibilitychange', aoEsconder)
    return () => { vivo = false; window.removeEventListener('online', aoVoltar); document.removeEventListener('visibilitychange', aoEsconder) }
  }, [])
}

function Estado() {
  const sync = useKV<{ ok: boolean; mensagem: string; em: string } | null>('ultimo_sync', null)
  const pendentes = useLiveQuery(() => db.pendentes.count(), [], 0)
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine)
  useEffect(() => {
    const a = () => setOnline(true), b = () => setOnline(false)
    window.addEventListener('online', a); window.addEventListener('offline', b)
    return () => { window.removeEventListener('online', a); window.removeEventListener('offline', b) }
  }, [])
  if (!conectado()) return <NavLink to="/conexao" className="text-sm whitespace-nowrap">Não conectado</NavLink>
  return (
    <span className="sutil whitespace-nowrap" title={sync?.mensagem}>
      {!online ? 'Sem internet · ' : ''}
      {pendentes ? `${pendentes} a enviar` : sync?.ok ? `Sincronizado ${dataHoraBR(sync.em).slice(-5)}` : sync ? 'Falha na sincronização' : ''}
    </span>
  )
}

/** Um toque troca claro por escuro. "Igual ao sistema" continua em Conexão → Preferências. */
function BotaoTema() {
  const { escuro, mudar } = useTema()
  const rotulo = escuro ? 'Mudar para o tema claro' : 'Mudar para o tema escuro'
  return (
    <button type="button" onClick={() => mudar(escuro ? 'claro' : 'escuro')} aria-label={rotulo} title={rotulo}
      className="btn-secundario min-h-10 px-3 shrink-0">
      {escuro ? <Sun size={18} aria-hidden /> : <Moon size={18} aria-hidden />}
      <span className="hidden sm:inline text-sm">{escuro ? 'Claro' : 'Escuro'}</span>
    </button>
  )
}

function Marca() {
  return (
    <Link to="/" className="no-underline flex items-center gap-2.5 text-slate-900 dark:text-white font-bold text-lg leading-none whitespace-nowrap">
      <span aria-hidden className="grid grid-cols-2 gap-1">
        <i className="size-2.5 rounded-full border-2 border-acento" /><i className="size-2.5 rounded-full bg-acento" />
        <i className="size-2.5 rounded-full bg-acento" /><i className="size-2.5 rounded-full border-2 border-acento" />
      </span>
      Concursos 2027
    </Link>
  )
}

export function App() {
  useSincronizacaoAutomatica()
  const [menu, setMenu] = useState(false)
  const loc = useLocation()
  useEffect(() => { setMenu(false); window.scrollTo(0, 0) }, [loc.pathname])
  useEffect(() => {
    if (!menu) return
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenu(false) }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [menu])
  // durante a prova o menu some; no resultado, volta
  const idSim = /^\/simulado\/([^/]+)$/.exec(loc.pathname)?.[1]
  const emProva = useLiveQuery(async () => {
    if (!idSim) return false
    const s = await db.simulados.get(decodeURIComponent(idSim))
    return !!s && !s.entregue_em
  }, [idSim], !!idSim)
  const larga = LARGAS.includes(loc.pathname)

  return (
    <div className="min-h-dvh md:flex">
      {!emProva && (
        <aside className="hidden md:flex md:flex-col md:w-60 md:shrink-0 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 px-3 pb-4 sticky top-0 h-dvh overflow-y-auto">
          <div className="h-16 shrink-0 flex items-center px-3"><Marca /></div>
          <nav aria-label="Menu lateral" className="space-y-5 mt-2">
            {GRUPOS.map(g => (
              <div key={g.titulo}>
                <div className="px-3 mb-1 text-sm text-slate-500 dark:text-slate-400">{g.titulo}</div>
                {g.itens.map(n => (
                  <NavLink key={n.para} to={n.para} end={n.para === '/'}
                    className={({ isActive }) => `no-underline rounded-lg px-3 min-h-10 flex items-center gap-3 ${isActive ? 'bg-blue-100 text-acento-forte dark:bg-blue-950 dark:text-blue-200 font-semibold' : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'}`}>
                    <n.icone size={18} aria-hidden className="shrink-0" />{n.nome}
                  </NavLink>
                ))}
              </div>
            ))}
          </nav>
        </aside>
      )}

      <div className="flex-1 min-w-0">
        <header className={`${emProva ? '' : 'sticky top-0'} z-20 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 md:px-8 h-14 flex items-center justify-between gap-3`}>
          <div className={emProva ? '' : 'md:invisible'}><Marca /></div>
          <div className="flex items-center gap-3 min-w-0"><span className="hidden sm:inline"><Estado /></span><BotaoTema /></div>
        </header>
        <main className={`mx-auto px-4 md:px-8 pt-5 md:pt-8 ${larga ? 'max-w-6xl' : 'max-w-4xl'} ${emProva ? 'pb-8' : 'pb-28'} md:pb-12`}>
          <Routes>
            <Route path="/" element={<Hoje />} />
            <Route path="/concursos" element={<Concursos />} />
            <Route path="/treinar" element={<Treinar />} />
            <Route path="/treino" element={<TreinoDiario />} />
            <Route path="/simulado" element={<SimuladoTela />} />
            <Route path="/simulado/:id" element={<SimuladoExec />} />
            <Route path="/avaliacoes" element={<Avaliacoes />} />
            <Route path="/redacao/*" element={<RedacaoTela />} />
            <Route path="/caderno" element={<Caderno />} />
            <Route path="/desempenho" element={<Desempenho />} />
            <Route path="/resultados/*" element={<Resultados />} />
            <Route path="/certo-errado" element={<CertoErrado />} />
            <Route path="/base" element={<Base />} />
            <Route path="/conexao" element={<Conexao />} />
            <Route path="*" element={<Hoje />} />
          </Routes>
        </main>
      </div>

      {/* barra inferior no celular */}
      {!emProva && (
        <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 grid grid-cols-5" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }} aria-label="Navegação principal">
          {NAV.filter(n => n.celular).map(n => (
            <NavLink key={n.para} to={n.para} end={n.para === '/'}
              className={({ isActive }) => `no-underline flex flex-col items-center justify-center gap-1 min-h-15 text-xs ${isActive ? 'text-acento dark:text-blue-400 font-semibold' : 'text-slate-600 dark:text-slate-400'}`}>
              <n.icone size={21} aria-hidden />{n.nome}
            </NavLink>
          ))}
          <button onClick={() => setMenu(m => !m)} aria-expanded={menu} className="flex flex-col items-center justify-center gap-1 min-h-15 text-xs text-slate-600 dark:text-slate-400">
            <Menu size={21} aria-hidden />Mais
          </button>
        </nav>
      )}
      {menu && (
        <div className="md:hidden fixed inset-0 z-40 bg-slate-950/50" onClick={() => setMenu(false)}>
          <div role="dialog" aria-label="Mais telas" className="absolute bottom-0 inset-x-0 bg-white dark:bg-slate-900 rounded-t-2xl p-4 pb-8" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-2"><Estado /><button className="btn-texto" aria-label="Fechar" onClick={() => setMenu(false)}><X size={20} aria-hidden /></button></div>
            {NAV.filter(n => !n.celular).map(n => (
              <NavLink key={n.para} to={n.para} className="no-underline flex items-center gap-3 min-h-12 px-2 border-t border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100"><n.icone size={20} aria-hidden />{n.nome}</NavLink>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
