// Figuras de uma questão, recortadas do PDF original e guardadas no aparelho (tabela imagens).
import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../lib/db'

function Figura({ caminho, n, total }: { caminho: string; n: number; total: number }) {
  const img = useLiveQuery(() => db.imagens.get('base/' + caminho), [caminho])
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!img?.blob) { setUrl(null); return }
    const u = URL.createObjectURL(img.blob)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [img])
  const rotulo = total > 1 ? `Figura ${n} da questão` : 'Figura da questão'
  if (img === undefined) return <p className="sutil text-sm">Carregando a figura…</p>
  if (!url) return <p className="sutil text-sm">{rotulo} ainda não baixada. Sincronize em Conexão.</p>
  return <img src={url} alt={rotulo + ', recortada da prova original'} className="max-w-full h-auto rounded border border-slate-200 dark:border-slate-700 bg-white" />
}

export function Figuras({ imagens }: { imagens?: string[] }) {
  if (!imagens?.length) return null
  return <div className="grid gap-2">{imagens.map((c, i) => <Figura key={c} caminho={c} n={i + 1} total={imagens.length} />)}</div>
}
