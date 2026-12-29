// Tema claro/escuro. Fica no aparelho (preferência visual, não é histórico).
import { useEffect, useState } from 'react'

export type Tema = 'sistema' | 'claro' | 'escuro'
const CHAVE = 'portal.tema'
const EVENTO = 'portal-tema'

export function lerTema(): Tema {
  try { return (localStorage.getItem(CHAVE) as Tema) || 'sistema' } catch { return 'sistema' }
}

const sistemaEscuro = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: dark)').matches
export const temaEscuro = (t: Tema = lerTema()) => t === 'escuro' || (t === 'sistema' && sistemaEscuro())

export function aplicarTema(t: Tema = lerTema()) {
  const escuro = temaEscuro(t)
  document.documentElement.classList.toggle('dark', escuro)
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', escuro ? '#0f1424' : '#ffffff')
}

export function salvarTema(t: Tema) {
  try { localStorage.setItem(CHAVE, t) } catch { /* sem armazenamento: vale só nesta visita */ }
  aplicarTema(t)
  window.dispatchEvent(new CustomEvent<Tema>(EVENTO, { detail: t }))
}

/** Tema atual, igual no botão do topo e em Preferências, acompanhando também a mudança do sistema. */
export function useTema(): { tema: Tema; escuro: boolean; mudar: (t: Tema) => void } {
  const [tema, setTema] = useState<Tema>(lerTema)
  const [escuro, setEscuro] = useState(() => temaEscuro())
  useEffect(() => {
    const aoMudar = (e: Event) => { const t = (e as CustomEvent<Tema>).detail; setTema(t); setEscuro(temaEscuro(t)) }
    const mq = matchMedia('(prefers-color-scheme: dark)')
    const aoSistema = () => { aplicarTema(); setEscuro(temaEscuro()) }
    window.addEventListener(EVENTO, aoMudar); mq.addEventListener('change', aoSistema)
    return () => { window.removeEventListener(EVENTO, aoMudar); mq.removeEventListener('change', aoSistema) }
  }, [])
  return { tema, escuro, mudar: salvarTema }
}
