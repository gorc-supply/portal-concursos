// Embaralhamento das alternativas na repetição (seção 5), com ajuste das letras citadas na explicação.
import type { Letra, Questao } from './tipos'
import { LETRAS } from './tipos'

// Uma alternativa que cita outra ("A e B estão corretas", "todas as anteriores") impede o embaralhamento.
const CITA_OUTRA = /(\b[A-E]\s*(,|e|ou)\s*[A-E]\b)|\b([Aa]lternativas?|[Ll]etras?|[Oo]p[çc](ão|ões)|[Ii]tens?)\s+\(?[A-E]\)?(?![a-zà-ú])|\(\s*[A-E]\s*\)|[Aa]nteriores|[Aa]cima|[Nn]enhuma das|[Tt]odas as alternativas|[Tt]odas estão/

export function podeEmbaralhar(q: Questao): boolean {
  if (!q.embaralhavel) return false
  if (q.formato === 'certo_errado') return false
  const alts = Object.values(q.alternativas).filter(Boolean) as string[]
  return !alts.some(t => CITA_OUTRA.test(t))
}

function hash(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) }
  return h >>> 0
}
function rng(seed: number) {
  let t = seed
  return () => { t += 0x6d2b79f5; let r = Math.imul(t ^ (t >>> 15), 1 | t); r ^= r + Math.imul(r ^ (r >>> 7), 61 | r); return ((r ^ (r >>> 14)) >>> 0) / 4294967296 }
}

export interface Ordem {
  exibida: Letra[] // exibida[i] = letra ORIGINAL mostrada na posição i (A, B, C...)
  paraExibida: Record<string, Letra> // letra original → letra na tela
  paraOriginal: Record<string, Letra> // letra na tela → letra original
  embaralhada: boolean
}

export function ordemIdentidade(q: Questao): Ordem {
  const letras = LETRAS.filter(l => q.alternativas[l] != null)
  const m: Record<string, Letra> = {}
  letras.forEach(l => (m[l] = l))
  return { exibida: letras, paraExibida: { ...m }, paraOriginal: { ...m }, embaralhada: false }
}

/** Ordem embaralhada e estável para a semente dada (ex.: id da questão + número da repetição). */
export function ordemEmbaralhada(q: Questao, semente: string): Ordem {
  if (!podeEmbaralhar(q)) return ordemIdentidade(q)
  const letras = LETRAS.filter(l => q.alternativas[l] != null)
  const r = rng(hash(semente))
  const emb = [...letras]
  for (let i = emb.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [emb[i], emb[j]] = [emb[j], emb[i]] }
  const paraExibida: Record<string, Letra> = {}, paraOriginal: Record<string, Letra> = {}
  emb.forEach((orig, i) => { paraExibida[orig] = letras[i]; paraOriginal[letras[i]] = orig })
  return { exibida: emb, paraExibida, paraOriginal, embaralhada: emb.some((l, i) => l !== letras[i]) }
}

/** Troca, num texto de explicação, as letras citadas (alternativa B, letra C, (D)) pelas letras da tela. */
export function remapearTexto(texto: string, ord: Ordem): string {
  if (!ord.embaralhada || !texto) return texto
  const troca = (l: string) => ord.paraExibida[l] ?? l
  // Uma passada só, para não trocar a mesma letra duas vezes.
  const re = /(\b(?:[Aa]lternativas?|[Ll]etras?|[Oo]p[çc](?:ão|ões)|[Aa]ssertivas?)\s+)((?:\(?[A-E]\)?)(?:\s*(?:,|e|ou)\s*\(?[A-E]\)?)*)(?![a-zà-ú])|\(([A-E])\)/g
  return texto.replace(re, (_m, pal: string | undefined, lista: string | undefined, solta: string | undefined) =>
    pal != null && lista != null ? pal + lista.replace(/[A-E]/g, troca) : `(${troca(solta!)})`)
}
