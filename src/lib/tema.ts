// Tema claro/escuro. Fica no aparelho (preferência visual, não é histórico).
export type Tema = 'sistema' | 'claro' | 'escuro'
const CHAVE = 'portal.tema'

export function lerTema(): Tema {
  try { return (localStorage.getItem(CHAVE) as Tema) || 'sistema' } catch { return 'sistema' }
}

export function aplicarTema(t: Tema = lerTema()) {
  const escuro = t === 'escuro' || (t === 'sistema' && typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.classList.toggle('dark', escuro)
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', escuro ? '#020617' : '#1d4ed8')
}

export function salvarTema(t: Tema) {
  localStorage.setItem(CHAVE, t)
  aplicarTema(t)
}
