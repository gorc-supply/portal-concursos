// Componentes visuais pequenos e reutilizáveis.
import type { ReactNode } from 'react'

export function Cartao({ children, className = '', titulo, acao }: { children: ReactNode; className?: string; titulo?: ReactNode; acao?: ReactNode }) {
  return (
    <section className={`cartao ${className}`}>
      {(titulo || acao) && <div className="flex items-center justify-between gap-2 mb-3">{titulo && <h2>{titulo}</h2>}{acao}</div>}
      {children}
    </section>
  )
}

/** Verde e vermelho sempre com ícone e palavra (seção 11). */
export function Situacao({ ok, sim = 'Certa', nao = 'Errada' }: { ok: boolean; sim?: string; nao?: string }) {
  return ok
    ? <span className="selo bg-green-100 text-green-800 dark:bg-green-900/50 dark:text-green-200" aria-label={sim}>✓ {sim}</span>
    : <span className="selo bg-red-100 text-red-800 dark:bg-red-900/50 dark:text-red-200" aria-label={nao}>✗ {nao}</span>
}

export function Alerta({ nivel, children }: { nivel: 'amarelo' | 'vermelho' | 'info'; children: ReactNode }) {
  const cls = nivel === 'vermelho' ? 'bg-red-50 border-red-300 text-red-900 dark:bg-red-950/60 dark:border-red-800 dark:text-red-100'
    : nivel === 'amarelo' ? 'bg-amber-50 border-amber-300 text-amber-900 dark:bg-amber-950/50 dark:border-amber-800 dark:text-amber-100'
      : 'bg-blue-50 border-blue-200 text-blue-900 dark:bg-blue-950/50 dark:border-blue-900 dark:text-blue-100'
  const icone = nivel === 'vermelho' ? '⛔' : nivel === 'amarelo' ? '⚠️' : 'ℹ️'
  const palavra = nivel === 'vermelho' ? 'Urgente:' : nivel === 'amarelo' ? 'Atenção:' : ''
  return <div role="alert" className={`border rounded-xl p-3 text-sm ${cls}`}><span aria-hidden>{icone}</span> {palavra && <strong>{palavra} </strong>}{children}</div>
}

export function Selo({ children, cor = 'cinza' }: { children: ReactNode; cor?: 'cinza' | 'azul' | 'roxo' | 'ambar' | 'verde' | 'vermelho' }) {
  const m = {
    cinza: 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200',
    azul: 'bg-blue-100 text-blue-900 dark:bg-blue-900/60 dark:text-blue-100',
    roxo: 'bg-purple-100 text-purple-900 dark:bg-purple-900/60 dark:text-purple-100',
    ambar: 'bg-amber-100 text-amber-900 dark:bg-amber-900/60 dark:text-amber-100',
    verde: 'bg-green-100 text-green-900 dark:bg-green-900/60 dark:text-green-100',
    vermelho: 'bg-red-100 text-red-900 dark:bg-red-900/60 dark:text-red-100'
  }[cor]
  return <span className={`selo ${m}`}>{children}</span>
}

export function Barra({ valor, max, rotulo }: { valor: number; max: number; rotulo?: string }) {
  const pct = max > 0 ? Math.min(100, (valor / max) * 100) : 0
  return (
    <div aria-label={rotulo} role="progressbar" aria-valuenow={valor} aria-valuemax={max} className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
      <div className="h-full bg-acento" style={{ width: `${pct}%` }} />
    </div>
  )
}

export function Abas<T extends string>({ abas, atual, mudar }: { abas: { id: T; nome: string }[]; atual: T; mudar: (t: T) => void }) {
  return (
    <div role="tablist" className="flex gap-1 overflow-x-auto pb-1 -mx-1 px-1">
      {abas.map(a => (
        <button key={a.id} role="tab" aria-selected={a.id === atual} onClick={() => mudar(a.id)}
          className={`btn whitespace-nowrap ${a.id === atual ? 'bg-acento text-white' : 'bg-slate-200 dark:bg-slate-800'}`}>{a.nome}</button>
      ))}
    </div>
  )
}

export function Vazio({ children }: { children: ReactNode }) {
  return <div className="cartao text-center sutil py-8">{children}</div>
}

export const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
export const pct = (v: number | null | undefined) => (v == null ? '—' : `${Math.round(v * 100)}%`)
