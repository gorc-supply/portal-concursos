// Questão já respondida, comentada (resultado de simulado, prova em casa, resultado real).
import { CorpoTextoApoio, Marcado } from './TextoMarcado'
import { Figuras } from './Figuras'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../lib/db'
import { nomeDisciplina } from '../lib/config'
import { formatarTempo } from '../lib/tempo'
import { LETRAS, type Questao } from '../lib/tipos'
import { Explicacao } from './QuestaoView'
import { Selo, Situacao } from './ui'

export function QuestaoRevisao({ q, numero, marcada, tempo_s, estourou, trocas }: { q: Questao; numero: number; marcada: string | null; tempo_s?: number; estourou?: boolean; trocas?: string[] }) {
  const texto = useLiveQuery(() => (q.texto_apoio_id ? db.textos_apoio.get(q.texto_apoio_id) : undefined), [q.texto_apoio_id])
  const acerto = marcada != null && marcada === q.gabarito
  const ex = q.explicacao
  return (
    <details className="cartao">
      <summary className="cursor-pointer min-h-11 flex flex-wrap items-center gap-2">
        <strong>{numero}.</strong>
        {marcada == null ? <span className="selo bg-slate-200 dark:bg-slate-800">— em branco</span> : <Situacao ok={acerto} />}
        <span className="sutil">{nomeDisciplina(q.disciplina)}</span>
        {tempo_s != null && <span className="sutil">⏱ {formatarTempo(tempo_s)}{estourou ? ' (passou do tempo)' : ''}</span>}
        {trocas && trocas.length > 1 && <Selo cor="ambar">trocou {trocas.join(' → ')}</Selo>}
      </summary>
      <div className="mt-3 space-y-3">
        <div className="text-xs sutil">{q.banca} · {q.orgao} · {q.cargo} · {q.ano} · Questão {q.numero}</div>
        {texto && <details><summary className="cursor-pointer font-semibold">Texto de apoio</summary><CorpoTextoApoio texto={texto} /></details>}
        <div className="enunciado"><Marcado texto={q.enunciado} /></div>
          <Figuras imagens={q.imagens} />
        <ol className="space-y-1">
          {LETRAS.filter(l => q.alternativas[l] != null).map(l => (
            <li key={l} className={`rounded-xl border-2 p-2 ${l === q.gabarito ? 'border-green-600' : l === marcada ? 'border-red-600' : 'border-transparent'}`}>
              <strong>{l})</strong> <Marcado texto={q.alternativas[l]!} />
              {l === q.gabarito && <span className="font-semibold text-green-800 dark:text-green-300"> ✓ certa</span>}
              {l === marcada && l !== q.gabarito && <span className="font-semibold text-red-800 dark:text-red-300"> ✗ sua</span>}
            </li>
          ))}
        </ol>
        {ex && (
          <>
            {!acerto && marcada && <p className="font-bold">Não era a {marcada}. A resposta é a {q.gabarito}.</p>}
            <Explicacao q={q} remap={t => t ?? ''} />
            {marcada && marcada !== q.gabarito && ex.por_alternativa[marcada as 'A'] && <p><strong>Onde a {marcada} engana:</strong> {ex.por_alternativa[marcada as 'A']}</p>}
            <details><summary className="cursor-pointer sutil">Ver as outras</summary>
              <ul>{LETRAS.filter(l => l !== q.gabarito && l !== marcada && ex.por_alternativa[l]).map(l => <li key={l}><strong>{l}:</strong> {ex.por_alternativa[l]}</li>)}</ul>
            </details>
          </>
        )}
        {!ex && <p className="sutil">Sem explicação para esta questão (importada por você). Gabarito: {q.gabarito ?? 'não informado'}.</p>}
      </div>
    </details>
  )
}
