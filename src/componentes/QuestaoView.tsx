// Uma questão: enunciado, alternativas, resposta e o que aparece depois (seção 4.1 e 4.2).
import { useEffect, useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Check, Clock, Flag, Scissors, Undo2, X } from 'lucide-react'
import { CorpoTextoApoio, Marcado } from './TextoMarcado'
import { Figuras } from './Figuras'
import type { Confianca, Letra, MotivoErro, Questao, Resposta, Contexto } from '../lib/tipos'
import { ordemEmbaralhada, ordemIdentidade, remapearTexto, type Ordem } from '../lib/embaralhar'
import { db, gravar, deviceId } from '../lib/db'
import { agoraISO, diaRecife, formatarTempo, uuid } from '../lib/tempo'
import { nomeDisciplina } from '../lib/config'
import { Selo, Situacao } from './ui'

export const ROTULO_PEGADINHA: Record<string, string> = {
  exceto: '"exceto" / "incorreta"', somente: '"somente" / "apenas"', troca_conceito: 'troca de conceito', excecao_lei: 'exceção da lei',
  literalidade: 'literalidade da norma', calculo: 'armadilha de cálculo', interpretacao: 'interpretação do texto'
}
const MOTIVOS: { id: Exclude<MotivoErro, null>; nome: string }[] = [
  { id: 'nao_sabia', nome: 'Não sabia' }, { id: 'confundi', nome: 'Confundi' }, { id: 'li_errado', nome: 'Li errado' }, { id: 'faltou_tempo', nome: 'Faltou tempo' }
]

export interface OpcoesTreino { antesDeVer: boolean; eliminar: boolean; confianca: boolean }

interface Props {
  questao: Questao
  contexto: Contexto
  contextoId?: string | null
  embaralhar?: boolean
  semente?: string
  repetida?: boolean
  opcoes: OpcoesTreino
  tempoAlvo?: number | null
  onRespondida?: (r: Resposta) => void
  onProxima?: () => void
  rotuloProxima?: string
}

export function QuestaoView(p: Props) {
  const q = p.questao
  const ordem: Ordem = useMemo(() => (p.embaralhar ? ordemEmbaralhada(q, p.semente ?? q.id) : ordemIdentidade(q)), [q, p.embaralhar, p.semente])
  const texto = useLiveQuery(() => (q.texto_apoio_id ? db.textos_apoio.get(q.texto_apoio_id) : undefined), [q.texto_apoio_id])
  const [mostrarAlts, setMostrarAlts] = useState(!p.opcoes.antesDeVer)
  const [selecionada, setSelecionada] = useState<Letra | null>(null) // letra NA TELA
  const [riscadas, setRiscadas] = useState<Set<string>>(new Set()) // letras na tela
  const [confianca, setConfianca] = useState<Confianca>(null)
  const [resposta, setResposta] = useState<Resposta | null>(null)
  const [verOutras, setVerOutras] = useState(false)
  const [verCompleta, setVerCompleta] = useState(false)
  const [reportando, setReportando] = useState(false)
  const [textoReporte, setTextoReporte] = useState('')
  const inicio = useRef(Date.now())
  const [agora, setAgora] = useState(Date.now())

  useEffect(() => {
    setMostrarAlts(!p.opcoes.antesDeVer); setSelecionada(null); setRiscadas(new Set()); setConfianca(null)
    setResposta(null); setVerOutras(false); setVerCompleta(false); setReportando(false); inicio.current = Date.now()
  }, [q.id, p.semente]) // eslint-disable-line react-hooks/exhaustive-deps
  // as opções vêm do banco do aparelho depois da primeira pintura: aplica "responda antes de ver" enquanto nada foi escolhido
  useEffect(() => {
    if (!resposta && !selecionada) setMostrarAlts(!p.opcoes.antesDeVer)
  }, [p.opcoes.antesDeVer]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (resposta) return; const t = setInterval(() => setAgora(Date.now()), 1000); return () => clearInterval(t) }, [resposta])

  const telaDaCorreta = q.gabarito ? ordem.paraExibida[q.gabarito] : null
  // Certo/Errado mostra C e E; múltipla escolha mostra A, B, C… na ordem da tela
  const letrasTela = q.formato === 'certo_errado' ? ordem.exibida : ordem.exibida.map((_, i) => 'ABCDE'[i] as Letra)

  async function responder(letraTela: Letra) {
    if (resposta || !q.gabarito) return
    const original = ordem.paraOriginal[letraTela]
    const anteriores = await db.respostas.where('questao_id').equals(q.id).count()
    const acerto = original === q.gabarito
    const riscOrig = [...riscadas].map(l => ordem.paraOriginal[l])
    const r: Resposta = {
      id: uuid(), device: await deviceId(), questao_id: q.id, em: agoraISO(), dia: diaRecife(), alternativa: original, acerto,
      tempo_s: Math.round((Date.now() - inicio.current) / 1000), confianca, contexto: p.contexto, contexto_id: p.contextoId ?? null,
      primeira: anteriores === 0, motivo_erro: null, riscadas: riscOrig, riscou_certa: (riscOrig as string[]).includes(q.gabarito as string),
      disciplina: q.disciplina, assunto: q.assunto, pegadinha: q.pegadinha ?? null, ia: q.origem === 'ia', banca: q.banca, formato: q.formato
    }
    setSelecionada(letraTela)
    setResposta(r)
    await gravar('respostas', r)
    p.onRespondida?.(r)
  }

  async function marcarMotivo(m: MotivoErro) {
    if (!resposta) return
    const r = { ...resposta, motivo_erro: m }
    setResposta(r)
    await gravar('respostas', r)
  }

  async function reportar() {
    if (!textoReporte.trim()) return
    await gravar('reportes', { id: uuid(), device: await deviceId(), em: agoraISO(), questao_id: q.id, descricao: textoReporte.trim() })
    setReportando(false); setTextoReporte('')
  }

  // Atalhos: A a E responde, Enter avança
  useEffect(() => {
    function tecla(e: KeyboardEvent) {
      const alvo = e.target as HTMLElement
      if (alvo && (alvo.tagName === 'TEXTAREA' || alvo.tagName === 'INPUT' || alvo.isContentEditable)) return
      const k = e.key.toUpperCase()
      if (!resposta && mostrarAlts && letrasTela.includes(k as Letra)) { e.preventDefault(); responder(k as Letra) }
      else if (e.key === 'Enter') {
        if (resposta) { e.preventDefault(); p.onProxima?.() }
        else if (!mostrarAlts) { e.preventDefault(); setMostrarAlts(true) }
        else if (selecionada) { e.preventDefault(); responder(selecionada) }
      }
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  })

  const ex = q.explicacao
  const remap = (t?: string) => remapearTexto(t ?? '', ordem)
  const marcadaOrig = resposta?.alternativa ?? null
  const decorrido = Math.round((agora - inicio.current) / 1000)

  return (
    <article className="cartao sm:p-6 space-y-5" aria-label={`Questão ${q.numero}`}>
      <div className="flex flex-wrap items-center gap-2 pb-4 border-b border-slate-200 dark:border-slate-800">
        <Selo cor="azul">{nomeDisciplina(q.disciplina)}</Selo>
        {q.origem === 'ia' && <Selo cor="roxo">Inédita (IA)</Selo>}
        {q.origem === 'prova_em_casa' && <Selo cor="ambar">Prova em casa</Selo>}
        {p.repetida && <Selo cor="ambar">repetida</Selo>}
        {!resposta && (
          <span className="ml-auto sutil flex items-center gap-1.5 tabular-nums" aria-live="off">
            <Clock size={16} aria-hidden />{formatarTempo(decorrido)}
            {p.tempoAlvo != null && <span className={decorrido > p.tempoAlvo ? 'text-amber-700 dark:text-amber-400' : ''}> de {formatarTempo(p.tempoAlvo)}{decorrido > p.tempoAlvo ? ' (passou)' : ''}</span>}
          </span>
        )}
        <span className="sutil basis-full">{q.banca} · {q.orgao} · {q.cargo} · {q.ano} · Questão {q.numero}</span>
      </div>

      {texto && (
        <details className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 px-4 pb-3" open>
          <summary className="cursor-pointer font-semibold min-h-11 flex items-center">Texto de apoio</summary>
          <CorpoTextoApoio texto={texto} />
        </details>
      )}

      <div className="enunciado"><Marcado texto={q.enunciado} /></div>
      <Figuras imagens={q.imagens} />

      {!mostrarAlts ? (
        <div className="space-y-3">
          <p><strong>Responda antes de ver:</strong> pense na resposta sem olhar as alternativas.</p>
          <button className="btn-primario w-full" onClick={() => setMostrarAlts(true)}>Já pensei. Mostrar alternativas</button>
        </div>
      ) : (
        <ol className="space-y-2" aria-label="Alternativas">
          {letrasTela.map((lt, i) => {
            const orig = ordem.exibida[i]
            const txt = q.alternativas[orig]
            const risc = riscadas.has(lt)
            const ehCerta = resposta && lt === telaDaCorreta
            const ehMarcada = resposta && lt === selecionada
            const marcada = !resposta && selecionada === lt
            let cls = resposta ? 'border-transparent' : 'border-slate-200 dark:border-slate-800 cursor-pointer hover:border-slate-400 dark:hover:border-slate-600'
            let bolha = 'border-slate-400 dark:border-slate-500'
            if (marcada) { cls = 'border-acento bg-blue-50 dark:bg-blue-950/60 cursor-pointer'; bolha = 'border-acento bg-acento text-white' }
            if (ehCerta) { cls = 'border-green-600 bg-green-50 dark:bg-green-950/40'; bolha = 'border-green-700 bg-green-700 text-white' }
            if (ehMarcada && !ehCerta) { cls = 'border-red-600 bg-red-50 dark:bg-red-950/40'; bolha = 'border-red-600 bg-red-600 text-white' }
            return (
              <li key={lt} className="flex gap-2 items-stretch">
                <button
                  className={`flex-1 min-w-0 text-left rounded-xl border p-3 min-h-13 flex items-start gap-3 transition-colors ${cls} ${risc ? 'opacity-50 line-through' : ''}`}
                  onClick={() => (resposta ? null : setSelecionada(lt))}
                  aria-pressed={selecionada === lt}
                  disabled={!!resposta && false}
                >
                  <span className={`size-7 shrink-0 rounded-full border-2 grid place-items-center text-sm font-bold ${bolha}`}>{lt}</span>
                  <span className="flex-1 min-w-0 pt-0.5"><Marcado texto={txt ?? ""} /></span>
                  {ehCerta && <span className="shrink-0 font-semibold flex items-center gap-1 pt-0.5 text-green-800 dark:text-green-300"><Check size={16} strokeWidth={3} aria-hidden />certa</span>}
                  {ehMarcada && !ehCerta && <span className="shrink-0 font-semibold flex items-center gap-1 pt-0.5 text-red-800 dark:text-red-300"><X size={16} strokeWidth={3} aria-hidden />sua</span>}
                </button>
                {p.opcoes.eliminar && !resposta && (
                  <button className="grid place-items-center w-11 shrink-0 cursor-pointer rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label={`Riscar ${lt}`} aria-pressed={risc} title={risc ? 'Desfazer' : 'Riscar'}
                    onClick={() => setRiscadas(s => { const n = new Set(s); n.has(lt) ? n.delete(lt) : n.add(lt); return n })}>{risc ? <Undo2 size={18} aria-hidden /> : <Scissors size={18} aria-hidden />}</button>
                )}
              </li>
            )
          })}
        </ol>
      )}

      {!resposta && mostrarAlts && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          {p.opcoes.confianca && (
            <div className="flex gap-2 grow sm:grow-0" role="group" aria-label="Confiança">
              {(['certeza', 'duvida', 'chute'] as const).map(c => (
                <button key={c} className={`flex-1 ${confianca === c ? 'btn-opcao-ligada' : 'btn-opcao'}`} onClick={() => setConfianca(confianca === c ? null : c)}>
                  {c === 'certeza' ? 'Certeza' : c === 'duvida' ? 'Dúvida' : 'Chute'}
                </button>
              ))}
            </div>
          )}
          <button className="btn-primario min-h-12 px-8 grow sm:grow-0 sm:ml-auto" disabled={!selecionada} onClick={() => selecionada && responder(selecionada)}>Responder</button>
        </div>
      )}

      {resposta && ex && (
        <div className={`rounded-xl border-l-4 bg-slate-50 dark:bg-slate-950 p-4 sm:p-5 space-y-3 ${resposta.acerto ? 'border-green-600' : 'border-red-600'}`} aria-live="polite">
          {resposta.acerto ? (
            <>
              <p className="text-lg"><Situacao ok sim="Certa" /> {remap(ex.curta || ex.correta.split('. ')[0])}</p>
              {resposta.confianca === 'chute' && <p className="sutil">Acerto no chute: esta questão volta para revisão amanhã.</p>}
              <button className="btn-texto" onClick={() => setVerCompleta(v => !v)}>{verCompleta ? 'Esconder explicação' : 'Ver explicação completa'}</button>
              {verCompleta && <Explicacao q={q} remap={remap} />}
            </>
          ) : (
            <>
              <p className="text-lg font-bold"><Situacao ok={false} nao="Errada" /> Não era a {selecionada}. A resposta é a {telaDaCorreta}.</p>
              <Explicacao q={q} remap={remap} />
              {marcadaOrig && ex.por_alternativa[marcadaOrig as Letra] && (
                <p><strong>Onde a {selecionada} engana:</strong> {remap(ex.por_alternativa[marcadaOrig as Letra])}</p>
              )}
              {resposta.riscou_certa && <p className="sutil">Você riscou a alternativa certa antes de responder.</p>}
              <div>
                <p className="rotulo">Por que errou? (um toque)</p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {MOTIVOS.map(m => (
                    <button key={m.id} className={`${resposta.motivo_erro === m.id ? 'btn-opcao-ligada' : 'btn-opcao'}`} onClick={() => marcarMotivo(m.id)}>{m.nome}</button>
                  ))}
                </div>
              </div>
            </>
          )}
          {q.pegadinha && <p className="sutil">Padrão da banca: {ROTULO_PEGADINHA[q.pegadinha] ?? q.pegadinha}</p>}
          <button className="btn-texto" onClick={() => setVerOutras(v => !v)}>{verOutras ? 'Esconder as outras' : 'Ver as outras'}</button>
          {verOutras && (
            <ul className="space-y-1">
              {letrasTela.map((lt, i) => {
                const orig = ordem.exibida[i]
                if (orig === q.gabarito || orig === marcadaOrig) return null
                return <li key={lt}><strong>{lt}:</strong> {remap(ex.por_alternativa[orig])}</li>
              })}
            </ul>
          )}
          <div className="flex flex-wrap gap-2 pt-2">
            {p.onProxima && <button className="btn-primario min-h-12 px-8 grow sm:grow-0" onClick={p.onProxima}>{p.rotuloProxima ?? 'Próxima'} <span className="sutil text-blue-100 hidden md:inline">(Enter)</span></button>}
            <button className="btn-texto text-sm sm:ml-auto" onClick={() => setReportando(r => !r)}><Flag size={16} aria-hidden />Reportar erro</button>
          </div>
          {reportando && (
            <div className="space-y-2">
              <label className="rotulo" htmlFor={`rep-${q.id}`}>O que está errado nesta questão?</label>
              <textarea id={`rep-${q.id}`} className="campo min-h-24 py-2" value={textoReporte} onChange={e => setTextoReporte(e.target.value)} />
              <button className="btn-primario" onClick={reportar} disabled={!textoReporte.trim()}>Enviar reporte</button>
              <p className="sutil">A questão sai do treino até ser revisada.</p>
            </div>
          )}
        </div>
      )}
    </article>
  )
}

export function Explicacao({ q, remap }: { q: Questao; remap: (t?: string) => string }) {
  const ex = q.explicacao!
  return (
    <div className="space-y-2">
      <p><strong>Por quê:</strong> {remap(ex.correta)}</p>
      {ex.calculo && ex.calculo.length > 0 && (
        <div><strong>Conta passo a passo:</strong><ol className="list-decimal ml-6">{ex.calculo.map((c, i) => <li key={i}>{c}</li>)}</ol></div>
      )}
      {ex.base_legal?.length > 0 && (
        <div><strong>Base:</strong>
          <ul className="ml-4 list-disc">
            {ex.base_legal.map((b, i) => (
              <li key={i}>
                {b.url ? <a href={b.url} target="_blank" rel="noreferrer noopener">{b.norma}{b.dispositivo ? `, ${b.dispositivo}` : ''}</a> : <>{b.norma}{b.dispositivo ? `, ${b.dispositivo}` : ''}</>}
                {b.trecho && <details><summary className="cursor-pointer sutil">texto da norma (Planalto)</summary><p className="sutil">{b.trecho}</p></details>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
