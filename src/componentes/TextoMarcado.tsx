// Texto de questão com as marcações recuperadas do PDF original:
// __trecho__ = sublinhado, **trecho** = negrito, linhas que começam com "|" = tabela (a 1ª linha é o cabeçalho).
// Texto de apoio com linhas numeradas (quando a prova numera as linhas): mostra o número de cada linha;
// uma linha que começa com tabulação abre parágrafo (recuo).
import { Fragment, type ReactNode } from 'react'
import type { TextoApoio } from '../lib/tipos'

const RE_INLINE = /(__[^_\n]+?__|\*\*[^*\n]+?\*\*)/g

export function inline(t: string): ReactNode[] {
  return t.split(RE_INLINE).filter(x => x !== '').map((p, i) => {
    if (p.startsWith('__') && p.endsWith('__') && p.length > 4) return <u key={i} className="decoration-2 underline-offset-2">{p.slice(2, -2)}</u>
    if (p.startsWith('**') && p.endsWith('**') && p.length > 4) return <strong key={i}>{p.slice(2, -2)}</strong>
    return <Fragment key={i}>{p}</Fragment>
  })
}

const celulas = (ln: string) => ln.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim())

/** Separa o texto em blocos de texto corrido e de tabela. */
export function blocos(t: string): ({ tipo: 'texto'; texto: string } | { tipo: 'tabela'; linhas: string[][] })[] {
  const out: ({ tipo: 'texto'; texto: string } | { tipo: 'tabela'; linhas: string[][] })[] = []
  for (const ln of t.split('\n')) {
    const ehTab = ln.trim().startsWith('|')
    const ult = out[out.length - 1]
    if (ehTab) {
      if (/^\|?[\s:|-]+\|?$/.test(ln.trim())) continue // linha separadora do formato markdown
      if (ult?.tipo === 'tabela') ult.linhas.push(celulas(ln)); else out.push({ tipo: 'tabela', linhas: [celulas(ln)] })
    } else if (ult?.tipo === 'texto') ult.texto += '\n' + ln
    else out.push({ tipo: 'texto', texto: ln })
  }
  return out
}

export function Marcado({ texto, className = '' }: { texto: string; className?: string }) {
  const bs = blocos(texto)
  if (bs.length === 1 && bs[0].tipo === 'texto') return <span className={`whitespace-pre-line ${className}`}>{inline(bs[0].texto)}</span>
  return (
    <span className={`block ${className}`}>
      {bs.map((b, i) => b.tipo === 'texto'
        ? <span key={i} className="block whitespace-pre-line">{inline(b.texto)}</span>
        : (
          <span key={i} className="block overflow-x-auto my-2">
            <table className="text-sm border-collapse min-w-full">
              <thead><tr>{b.linhas[0].map((c, j) => <th key={j} className="border border-slate-300 dark:border-slate-700 px-2 py-1 text-left">{inline(c)}</th>)}</tr></thead>
              <tbody>{b.linhas.slice(1).map((l, k) => <tr key={k}>{l.map((c, j) => <td key={j} className="border border-slate-300 dark:border-slate-700 px-2 py-1">{inline(c)}</td>)}</tr>)}</tbody>
            </table>
          </span>
        ))}
    </span>
  )
}

/** Corpo do texto de apoio: com numeração de linhas quando a prova numera, senão parágrafos. */
export function CorpoTextoApoio({ texto }: { texto: TextoApoio }) {
  if (texto.linhas?.length) {
    return (
      <ol className="mt-2 leading-relaxed" aria-label="Texto com linhas numeradas">
        {texto.linhas.map((l, i) => (
          <li key={i} className="grid grid-cols-[2.25rem_1fr] gap-1">
            <span className="sutil text-xs tabular-nums text-right pr-1 pt-0.5" aria-hidden="true">{i + 1}</span>
            <span className={l.startsWith('\t') ? 'pl-5' : ''}><span className="sr-only">Linha {i + 1}: </span>{inline(l.replace(/^\t/, ''))}</span>
          </li>
        ))}
      </ol>
    )
  }
  return <div className="mt-2 leading-relaxed"><Marcado texto={texto.texto} /></div>
}
