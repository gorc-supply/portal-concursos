// Editor de redação (seção 7): cronômetro de 60 min, contador de linhas, aviso fora de 20 a 30, modo "escrevi à mão".
import { useEffect, useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, deviceId, gravar } from '../lib/db'
import { CONFIG } from '../lib/config'
import { rubricaDaBanca } from '../lib/nota'
import { usePrefs } from '../lib/prefs'
import { agoraISO, formatarTempo, uuid } from '../lib/tempo'
import { Alerta, Cartao, Selo } from './ui'
import type { Redacao, Simulado, TemaRedacao } from '../lib/tipos'

export function contarLinhas(texto: string, porLinha: number): number {
  const pars = texto.replace(/\s+$/, '').split('\n')
  if (!texto.trim()) return 0
  return pars.reduce((s, p) => s + Math.max(1, Math.ceil(p.trim().length / porLinha)), 0)
}

/** Reduz a foto para caber no aparelho e no repositório. */
async function comprimir(arq: File): Promise<string> {
  const url = URL.createObjectURL(arq)
  const img = new Image()
  await new Promise((ok, erro) => { img.onload = ok; img.onerror = erro; img.src = url })
  const max = 1600
  const k = Math.min(1, max / Math.max(img.width, img.height))
  const cv = document.createElement('canvas')
  cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k)
  cv.getContext('2d')!.drawImage(img, 0, 0, cv.width, cv.height)
  URL.revokeObjectURL(url)
  return cv.toDataURL('image/jpeg', 0.8)
}

export const PEDIDO_TRANSCRICAO = 'Transcreva exatamente o texto manuscrito da foto anexada, linha por linha, sem corrigir nada: mantenha erros de grafia, de pontuação e de acentuação como estão. Separe os parágrafos com uma linha em branco. Onde não der para ler, escreva [ilegível]. Responda só com a transcrição.'

function linhaMinMax(concursoId?: string | null) {
  const c = CONFIG.concursos.find(x => x.id === concursoId)
  return { min: c?.texto.linhas_min ?? 20, max: c?.texto.linhas_max ?? 30 }
}

interface Props {
  simulado?: Simulado
  banca: string
  concursoId?: string | null
  tema?: TemaRedacao | null
  versaoDe?: Redacao | null
  redacaoId?: string | null
  onEnviada?: (r: Redacao) => void
}

export function EditorRedacao(p: Props) {
  const prefs = usePrefs()
  const temas = (useLiveQuery(() => db.temas_redacao.toArray(), [], []) ?? []) as TemaRedacao[]
  const existente = useLiveQuery(async () => {
    if (p.redacaoId) return (await db.redacoes.get(p.redacaoId)) ?? null
    if (p.simulado) return ((await db.redacoes.toArray()) as Redacao[]).find(r => r.simulado_id === p.simulado!.id) ?? null
    return null
  }, [p.redacaoId, p.simulado?.id]) as Redacao | null | undefined
  const [red, setRed] = useState<Redacao | null>(null)
  const [agora, setAgora] = useState(Date.now())
  const [copiado, setCopiado] = useState(false)
  const salvarT = useRef<number | undefined>(undefined)
  const foto = useRef<HTMLInputElement>(null)
  const { min, max } = linhaMinMax(p.concursoId)
  const rubrica = rubricaDaBanca(p.banca)

  useEffect(() => { const t = setInterval(() => setAgora(Date.now()), 1000); return () => clearInterval(t) }, [])

  // escolhe o tema no simulado: da banca, de preferência um que ainda não fez
  const temaSim = useMemo(() => {
    if (!p.simulado || p.tema) return null
    const daBanca = temas.filter(t => t.banca === p.banca && (!t.concurso || t.concurso === p.concursoId))
    if (!daBanca.length) return null
    const semente = [...p.simulado.id].reduce((s, c) => s + c.charCodeAt(0), 0)
    return daBanca[semente % daBanca.length]
  }, [temas, p.simulado, p.tema, p.banca, p.concursoId])

  useEffect(() => {
    if (existente === undefined || red) return
    if (existente) { setRed(existente); return }
    const tema = p.tema ?? temaSim
    if (!tema) return
    ;(async () => {
      const agoraI = agoraISO()
      setRed({
        id: uuid(), device: await deviceId(), criado_em: agoraI, atualizado_em: agoraI, tema_id: tema.id, banca: p.banca, rubrica: rubrica.id,
        texto: '', versao: p.versaoDe ? p.versaoDe.versao + 1 : 1, versao_de: p.versaoDe ? (p.versaoDe.versao_de ?? p.versaoDe.id) : null,
        manuscrita: false, foto: null, transcricao_conferida: false, tempo_s: 0, simulado_id: p.simulado?.id ?? null, status: 'rascunho'
      })
    })()
  }, [existente, temaSim, p.tema]) // eslint-disable-line react-hooks/exhaustive-deps

  const tema = temas.find(t => t.id === red?.tema_id) ?? p.tema ?? temaSim
  if (!red || !tema) {
    if (existente === undefined) return <p className="sutil">Carregando…</p>
    return <Alerta nivel="amarelo">Não há temas de {p.banca} neste aparelho. Os temas vêm do repositório de dados (base/temas.json); sincronize na tela Conexão.</Alerta>
  }

  function mudar(m: Partial<Redacao>) {
    const n = { ...red!, ...m, atualizado_em: agoraISO() }
    setRed(n)
    window.clearTimeout(salvarT.current)
    salvarT.current = window.setTimeout(() => gravar('redacoes', n), 800)
  }

  async function enviar() {
    if (red!.manuscrita && !red!.transcricao_conferida) return
    const decorrido = Math.round((Date.now() - new Date(red!.criado_em).getTime()) / 1000)
    const n: Redacao = { ...red!, status: 'enviada', tempo_s: p.simulado ? red!.tempo_s : decorrido, atualizado_em: agoraISO() }
    window.clearTimeout(salvarT.current)
    await gravar('redacoes', n)
    setRed(n)
    p.onEnviada?.(n)
  }

  async function aoFoto(f: File) {
    const d = await comprimir(f)
    mudar({ foto: d, manuscrita: true, transcricao_conferida: false })
  }

  async function copiarPedido() {
    await navigator.clipboard.writeText(PEDIDO_TRANSCRICAO)
    setCopiado(true); setTimeout(() => setCopiado(false), 2000)
  }

  const linhas = contarLinhas(red.texto, prefs.caracteres_por_linha)
  const fora = linhas > 0 && (linhas < min || linhas > max)
  const decorrido = (agora - new Date(red.criado_em).getTime()) / 1000
  const restam = 3600 - decorrido
  const enviada = red.status !== 'rascunho'

  return (
    <div className="space-y-3">
      <Cartao titulo={tema.titulo} acao={<Selo cor={tema.origem === 'oficial' ? 'azul' : 'roxo'}>{tema.origem === 'oficial' ? 'Oficial' : 'Inspirado'}</Selo>}>
        <div className="whitespace-pre-line">{tema.proposta}</div>
        {tema.textos_apoio?.map((t, i) => <blockquote key={i} className="mt-2 pl-3 border-l-4 border-slate-300 dark:border-slate-700 text-sm whitespace-pre-line">{t}</blockquote>)}
        {tema.fonte && <p className="sutil text-xs mt-2">Fonte: {tema.fonte.url ? <a href={tema.fonte.url} target="_blank" rel="noreferrer">{tema.fonte.descricao}</a> : tema.fonte.descricao}</p>}
        <p className="sutil text-xs mt-2">Rubrica: {rubrica.nome}. {min} a {max} linhas.</p>
      </Cartao>

      {!p.simulado && !enviada && (
        <div className={`sutil ${restam < 0 ? 'text-red-700 dark:text-red-400' : ''}`}>⏱ {restam >= 0 ? `Restam ${formatarTempo(Math.round(restam))} dos 60 minutos` : `Passou ${formatarTempo(Math.round(-restam))} dos 60 minutos`}</div>
      )}

      <div className="flex gap-2" role="group" aria-label="Modo">
        <button className={`btn flex-1 ${!red.manuscrita ? 'bg-acento text-white' : 'bg-slate-200 dark:bg-slate-800'}`} disabled={enviada} onClick={() => mudar({ manuscrita: false })}>Digitar</button>
        <button className={`btn flex-1 ${red.manuscrita ? 'bg-acento text-white' : 'bg-slate-200 dark:bg-slate-800'}`} disabled={enviada} onClick={() => mudar({ manuscrita: true })}>Escrevi à mão</button>
      </div>
      {red.manuscrita && (
        <Cartao>
          <p className="text-sm">A prova é manuscrita: treine assim. Escreva na folha, fotografe e envie. Depois transcreva (ou peça a transcrição ao Claude) e confira linha por linha antes de corrigir.</p>
          {red.foto && <img src={red.foto} alt="Foto da folha" className="mt-2 rounded-xl max-h-96 w-full object-contain bg-slate-100 dark:bg-slate-800" />}
          {!enviada && <>
            <button className="btn-secundario w-full mt-2" onClick={() => foto.current?.click()}>{red.foto ? 'Trocar a foto' : 'Enviar foto da folha'}</button>
            <input ref={foto} type="file" accept="image/*" capture="environment" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) aoFoto(f); e.target.value = '' }} />
            <button className="btn-texto mt-1" onClick={copiarPedido}>{copiado ? '✓ Copiado' : 'Copiar o pedido de transcrição (cole no Claude junto com a foto)'}</button>
          </>}
        </Cartao>
      )}

      <label className="block">
        <span className="rotulo">{red.manuscrita ? 'Transcrição' : 'Texto'}</span>
        <textarea className="campo min-h-[60vh] py-3 leading-relaxed text-base font-serif" value={red.texto} readOnly={enviada}
          onChange={e => mudar({ texto: e.target.value, transcricao_conferida: false })} spellCheck={false}
          placeholder={red.manuscrita ? 'Cole ou digite aqui a transcrição da folha.' : 'Escreva aqui. Separe os parágrafos com Enter.'} />
      </label>
      <div className={`flex justify-between text-sm ${fora ? 'text-amber-800 dark:text-amber-300 font-semibold' : 'sutil'}`}>
        <span>{linhas} {linhas === 1 ? 'linha' : 'linhas'} (≈{prefs.caracteres_por_linha} caracteres por linha)</span>
        <span>{fora ? `⚠ Fora da faixa de ${min} a ${max}` : `Faixa: ${min} a ${max}`}</span>
      </div>
      {red.manuscrita && !enviada && (
        <label className="flex items-center gap-3 min-h-11"><input type="checkbox" className="size-5" checked={!!red.transcricao_conferida} onChange={e => mudar({ transcricao_conferida: e.target.checked })} /> Conferi a transcrição com a folha, linha por linha</label>
      )}
      {!enviada
        ? <button className="btn-primario w-full" disabled={!red.texto.trim() || (red.manuscrita && !red.transcricao_conferida)} onClick={enviar}>{p.simulado ? 'Concluir o texto' : 'Terminei: corrigir'}</button>
        : <p className="sutil">{p.simulado ? 'Texto concluído. A correção fica disponível depois de entregar o simulado.' : 'Texto enviado para correção.'}</p>}
    </div>
  )
}
