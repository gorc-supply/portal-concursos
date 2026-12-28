// Casca do portal: navegação (barra inferior no celular, lateral no computador), sincronização e rotas.
import { useEffect, useState } from 'react'
import { NavLink, Route, Routes, useLocation } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from './lib/db'
import { conectado, sincronizar, baixarBase } from './lib/sync'
import { congelarPrevisoes } from './lib/congelar'
import { useKV } from './lib/estado'
import { dataHoraBR } from './lib/tempo'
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

interface ItemNav { para: string; nome: string; icone: string; celular?: boolean }
const NAV: ItemNav[] = [
  { para: '/', nome: 'Hoje', icone: '◉', celular: true },
  { para: '/treinar', nome: 'Treinar', icone: '✎', celular: true },
  { para: '/simulado', nome: 'Simulado', icone: '⏱', celular: true },
  { para: '/redacao', nome: 'Redação', icone: '¶', celular: true },
  { para: '/concursos', nome: 'Concursos', icone: '▤' },
  { para: '/caderno', nome: 'Caderno de erros', icone: '↻' },
  { para: '/desempenho', nome: 'Desempenho', icone: '▥' },
  { para: '/resultados', nome: 'Meus resultados', icone: '★' },
  { para: '/avaliacoes', nome: 'Avaliações', icone: '◎' },
  { para: '/certo-errado', nome: 'Certo ou errado', icone: '±' },
  { para: '/base', nome: 'Base', icone: '☰' },
  { para: '/conexao', nome: 'Conexão e backup', icone: '⇅' }
]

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
  if (!conectado()) return <NavLink to="/conexao" className="text-xs">Não conectado</NavLink>
  return (
    <span className="text-xs sutil" title={sync?.mensagem}>
      {!online ? 'Sem internet · ' : ''}
      {pendentes ? `${pendentes} a enviar` : sync?.ok ? `Sincronizado ${dataHoraBR(sync.em).slice(-5)}` : sync ? '⚠ Falha na sincronização' : ''}
    </span>
  )
}

export function App() {
  useSincronizacaoAutomatica()
  const [menu, setMenu] = useState(false)
  const loc = useLocation()
  useEffect(() => { setMenu(false); window.scrollTo(0, 0) }, [loc.pathname])
  const emProva = /^\/simulado\/[^/]+$/.test(loc.pathname)

  return (
    <div className="min-h-dvh md:flex">
      {/* lateral no computador */}
      <aside className="hidden md:flex md:flex-col md:w-56 md:shrink-0 border-r border-slate-200 dark:border-slate-800 p-3 gap-1 sticky top-0 h-dvh overflow-y-auto">
        <div className="font-bold px-3 py-2">Concursos 2027</div>
        {NAV.map(n => (
          <NavLink key={n.para} to={n.para} end={n.para === '/'}
            className={({ isActive }) => `no-underline rounded-xl px-3 min-h-11 flex items-center gap-2 text-slate-800 dark:text-slate-200 ${isActive ? 'bg-blue-100 dark:bg-blue-950 font-semibold' : 'hover:bg-slate-100 dark:hover:bg-slate-900'}`}>
            <span aria-hidden className="w-5 text-center">{n.icone}</span>{n.nome}
          </NavLink>
        ))}
        <div className="mt-auto px-3 py-2"><Estado /></div>
      </aside>

      <div className="flex-1 min-w-0">
        <header className="md:hidden sticky top-0 z-20 bg-slate-50/95 dark:bg-slate-950/95 backdrop-blur border-b border-slate-200 dark:border-slate-800 px-4 h-12 flex items-center justify-between">
          <span className="font-bold">Concursos 2027</span>
          <Estado />
        </header>
        <main className={`mx-auto max-w-3xl px-4 pt-4 ${emProva ? 'pb-8' : 'pb-28'} md:pb-10`}>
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
              className={({ isActive }) => `no-underline flex flex-col items-center justify-center min-h-14 text-xs ${isActive ? 'text-acento dark:text-blue-400 font-semibold' : 'text-slate-600 dark:text-slate-400'}`}>
              <span aria-hidden className="text-lg leading-none">{n.icone}</span>{n.nome}
            </NavLink>
          ))}
          <button onClick={() => setMenu(m => !m)} aria-expanded={menu} className="flex flex-col items-center justify-center min-h-14 text-xs text-slate-600 dark:text-slate-400">
            <span aria-hidden className="text-lg leading-none">≡</span>Mais
          </button>
        </nav>
      )}
      {menu && (
        <div className="md:hidden fixed inset-0 z-40 bg-black/40" onClick={() => setMenu(false)}>
          <div className="absolute bottom-0 inset-x-0 bg-white dark:bg-slate-900 rounded-t-2xl p-3 pb-6 grid grid-cols-2 gap-2" onClick={e => e.stopPropagation()}>
            {NAV.filter(n => !n.celular).map(n => (
              <NavLink key={n.para} to={n.para} className="no-underline btn-secundario justify-start"><span aria-hidden>{n.icone}</span>{n.nome}</NavLink>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
