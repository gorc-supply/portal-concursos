// Importador de PDF no navegador (seção 9.1, item 3, e Prova em casa): extrai o texto, separa questões e lê o gabarito.
// O texto do PDF é tratado como dado: nada dele é executado ou interpretado como instrução.
import type { Letra } from './tipos'

export interface QuestaoExtraida { numero: number; enunciado: string; alternativas: Partial<Record<Letra, string>> }

/** Texto do PDF, linha a linha (agrupa itens pela altura na página). Duas colunas: esquerda e depois direita. */
export async function lerPdf(arquivo: File): Promise<string[]> {
  const pdfjs = await import('pdfjs-dist')
  const worker = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default
  pdfjs.GlobalWorkerOptions.workerSrc = worker
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await arquivo.arrayBuffer()) }).promise
  const linhas: string[] = []
  for (let p = 1; p <= doc.numPages; p++) {
    const pg = await doc.getPage(p)
    const larg = pg.getViewport({ scale: 1 }).width
    const cont = await pg.getTextContent()
    const itens = (cont.items as any[]).filter(i => typeof i.str === 'string' && i.str.trim())
    // detecta duas colunas: muitos itens começando depois do meio
    const meio = larg / 2
    const direita = itens.filter(i => i.transform[4] > meio + 5).length
    const duasColunas = direita > itens.length * 0.3
    const grupos = new Map<string, { x: number; y: number; col: number; partes: { x: number; s: string }[] }>()
    for (const i of itens) {
      const x = i.transform[4], y = Math.round(i.transform[5])
      const col = duasColunas && x > meio - 5 ? 1 : 0
      const k = `${col}:${y}`
      const g = grupos.get(k) ?? { x, y, col, partes: [] as { x: number; s: string }[] }
      g.partes.push({ x, s: i.str }); grupos.set(k, g)
    }
    const ord = [...grupos.values()].sort((a, b) => a.col - b.col || b.y - a.y)
    for (const g of ord) linhas.push(g.partes.sort((a, b) => a.x - b.x).map(x => x.s).join(' ').replace(/\s+/g, ' ').trim())
  }
  return linhas
}

const RE_Q = /^\s*(?:QUEST[ÃA]O\s+)?(\d{1,3})\s*(?:[.\-–)]\s+|$)(.*)$/i
const RE_ALT = /^\s*\(?([A-E])\)\s*(.*)$/

/** Separa questões numeradas em sequência (1, 2, 3...) com alternativas (A) a (E). */
export function separarQuestoes(linhas: string[]): QuestaoExtraida[] {
  const out: QuestaoExtraida[] = []
  let atual: (QuestaoExtraida & { letra: Letra | null }) | null = null
  const ANTERIOR: Record<string, string> = { A: '', B: 'A', C: 'B', D: 'C', E: 'D' }
  const fechar = () => { if (atual) { const { letra: _l, ...q } = atual; out.push(q) } }
  for (const ln of linhas) {
    const prox: number = atual ? (atual as QuestaoExtraida).numero + 1 : 1
    const m = ln.match(RE_Q)
    // nova questão: o número esperado, depois de a anterior ter chegado à última alternativa
    if (m && Number(m[1]) === prox && (!atual || atual.letra === 'E' || atual.letra === 'D')) {
      fechar()
      atual = { numero: prox, enunciado: m[2] ?? '', alternativas: {}, letra: null }
      continue
    }
    if (!atual) continue
    const a = ln.match(RE_ALT)
    if (a && (atual.letra ?? '') === ANTERIOR[a[1]]) {
      atual.letra = a[1] as Letra
      atual.alternativas[atual.letra] = a[2]
    } else if (atual.letra) atual.alternativas[atual.letra] = `${atual.alternativas[atual.letra]} ${ln}`.trim()
    else atual.enunciado = `${atual.enunciado}\n${ln}`.trim()
  }
  fechar()
  return out.map(q => ({ ...q, enunciado: q.enunciado.replace(/-\n/g, '').replace(/\n(?=[a-zà-ú])/g, ' ') }))
}

/** Gabarito colado: "1-A 2-B ..." ou só a sequência de letras "ABCDE...". X, * ou ANULADA = anulada. */
export function lerGabarito(texto: string): Record<number, string> {
  const out: Record<number, string> = {}
  const pares = [...texto.matchAll(/(\d{1,3})\s*[-–:.)]?\s*(ANULADA|[A-E]|X|\*)(?![a-z])/gi)]
  if (pares.length) {
    for (const p of pares) out[Number(p[1])] = /^(X|\*|ANULADA)$/i.test(p[2]) ? 'ANULADA' : p[2].toUpperCase()
    return out
  }
  const letras = texto.toUpperCase().replace(/[^A-EX*]/g, '')
  ;[...letras].forEach((l, i) => (out[i + 1] = l === 'X' || l === '*' ? 'ANULADA' : l))
  return out
}

/** Sequência de respostas digitada ("ABCD...", com "-" ou "." para em branco). */
export function lerSequencia(texto: string): Record<number, string> {
  const out: Record<number, string> = {}
  const pares = [...texto.matchAll(/(\d{1,3})\s*[-–:.)]?\s*([A-E])(?![a-z])/gi)]
  if (pares.length) { for (const p of pares) out[Number(p[1])] = p[2].toUpperCase(); return out }
  ;[...texto.toUpperCase().replace(/[^A-E.\-_]/g, '')].forEach((l, i) => { if (/[A-E]/.test(l)) out[i + 1] = l })
  return out
}

export async function arquivoBase64(f: File | Blob): Promise<string> {
  const b = new Uint8Array(await f.arrayBuffer())
  let s = ''
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000))
  return btoa(s)
}
