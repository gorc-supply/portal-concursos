// Componentes visuais pequenos e reutilizáveis.
import type { ReactNode } from 'react'
import { Check, CircleAlert, Info, TriangleAlert, X } from 'lucide-react'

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
    ? <span className="selo bg-green-100 text-green-800 dark:bg-green-900/50 dark:text-green-200" aria-label={sim}><Check size={14} strokeWidth={3} aria-hidden /> {sim}</span>
    : <span className="selo bg-red-100 text-red-800 dark:bg-red-900/50 dark:text-red-200" aria-label={nao}><X size={14} strokeWidth={3} aria-hidden /> {nao}</span>
}

export function Alerta({ nivel, children }: { nivel: 'amarelo' | 'vermelho' | 'info'; children: ReactNode }) {
  const cls = nivel === 'vermelho' ? 'bg-red-50 border-red-200 text-red-950 dark:bg-red-950/40 dark:border-red-900 dark:text-red-100'
    : nivel === 'amarelo' ? 'bg-amber-50 border-amber-200 text-amber-950 dark:bg-amber-950/30 dark:border-amber-900/70 dark:text-amber-100'
      : 'bg-slate-100 border-slate-200 text-slate-700 dark:bg-slate-800/60 dark:border-slate-800 dark:text-slate-200'
  const Icone = nivel === 'vermelho' ? CircleAlert : nivel === 'amarelo' ? TriangleAlert : Info
  const cor = nivel === 'vermelho' ? 'text-red-600 dark:text-red-400' : nivel === 'amarelo' ? 'text-amber-600 dark:text-amber-400' : 'text-slate-500 dark:text-slate-400'
  const palavra = nivel === 'vermelho' ? 'Urgente:' : nivel === 'amarelo' ? 'Atenção:' : ''
  return (
    <div role="alert" className={`border rounded-xl px-3 py-2.5 text-sm flex gap-2.5 ${cls}`}>
      <Icone size={18} aria-hidden className={`shrink-0 mt-px ${cor}`} />
      <div className="min-w-0 wrap-anywhere">{palavra && <strong>{palavra} </strong>}{children}</div>
    </div>
  )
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
    <div role="tablist" className="flex gap-1 overflow-x-auto border-b border-slate-200 dark:border-slate-800">
      {abas.map(a => (
        <button key={a.id} role="tab" aria-selected={a.id === atual} onClick={() => mudar(a.id)}
          className={`px-4 min-h-11 cursor-pointer whitespace-nowrap font-semibold border-b-3 ${a.id === atual ? 'border-acento text-acento dark:text-blue-400' : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'}`}>{a.nome}</button>
      ))}
    </div>
  )
}

export function Vazio({ children }: { children: ReactNode }) {
  return <div className="cartao text-center sutil py-10">{children}</div>
}

/** Folha de respostas do dia: uma bolha por questão do mínimo, preenchida como no gabarito. */
export function Bolhas({ feitas, minimo }: { feitas: number; minimo: number }) {
  if (minimo > 60) return <Barra valor={feitas} max={minimo} rotulo="Questões de hoje" />
  return (
    <div role="progressbar" aria-label="Questões de hoje" aria-valuenow={Math.min(feitas, minimo)} aria-valuemax={minimo} className="grid grid-cols-10 gap-x-2 gap-y-2.5 w-full max-w-md">
      {Array.from({ length: minimo }, (_, i) => (
        <span key={i} aria-hidden className={`aspect-square w-full max-w-9 rounded-full border-2 grid place-items-center text-xs tabular-nums ${i < feitas ? 'bg-acento border-acento text-white font-semibold' : i === feitas ? 'border-acento text-acento dark:text-blue-400 font-semibold' : 'border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400'}`}>{i + 1}</span>
      ))}
    </div>
  )
}

/** Anel de acerto, com o percentual no centro. */
export function Anel({ valor, texto, legenda, tamanho = 112 }: { valor: number | null; texto: string; legenda?: string; tamanho?: number }) {
  const raio = 44, volta = 2 * Math.PI * raio
  return (
    <div className="relative shrink-0" style={{ width: tamanho, height: tamanho }} role="img" aria-label={`${texto}${legenda ? `, ${legenda}` : ''}`}>
      <svg viewBox="0 0 100 100" className="size-full -rotate-90" aria-hidden>
        <circle cx="50" cy="50" r={raio} fill="none" strokeWidth="10" className="stroke-slate-200 dark:stroke-slate-800" />
        {!!valor && <circle cx="50" cy="50" r={raio} fill="none" strokeWidth="10" strokeLinecap="round" className="stroke-acento" strokeDasharray={`${valor * volta} ${volta}`} />}
      </svg>
      <div aria-hidden className="absolute inset-0 grid place-content-center text-center"><span className="text-2xl font-bold tabular-nums">{texto}</span></div>
    </div>
  )
}

/** Número com rótulo, para faixas de resumo. */
export function Numero({ valor, rotulo }: { valor: ReactNode; rotulo: ReactNode }) {
  return <div><div className="text-2xl font-bold leading-tight">{valor}</div><div className="sutil">{rotulo}</div></div>
}

export const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
export const pct = (v: number | null | undefined) => (v == null ? '—' : `${Math.round(v * 100)}%`)
