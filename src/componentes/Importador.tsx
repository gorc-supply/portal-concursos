// Importador de PDF na tela: separa as questões e manda prova + texto para o repositório privado,
// onde o pipeline resolve às cegas, compara com o gabarito e escreve as explicações antes de publicar.
import { useRef, useState } from 'react'
import { deviceId, gravar } from '../lib/db'
import { CONFIG } from '../lib/config'
import { arquivoBase64, lerGabarito, lerPdf, separarQuestoes, type QuestaoExtraida } from '../lib/importar'
import { conectado, enviarArquivoBinario } from '../lib/sync'
import { agoraISO, uuid } from '../lib/tempo'
import { Alerta, Cartao } from './ui'
import type { Questao } from '../lib/tipos'

export interface Metadados { banca: string; orgao: string; cargo: string; ano: number; tipo_prova: string }

export function idImportacao(m: Metadados) {
  const slug = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  return `usr-${slug(m.banca)}-${slug(m.orgao)}-${m.ano}-${slug(m.cargo)}-t${slug(m.tipo_prova || '1')}`
}

/** Questões extraídas → registros locais (status "extraida": não entram no treino até ganharem explicação). */
export function paraQuestoes(m: Metadados, qs: QuestaoExtraida[], gab: Record<number, string>, origem: Questao['origem'], servePara: string[]): Questao[] {
  const base = idImportacao(m)
  return qs.map(q => ({
    id: `${base}-q${q.numero}`, origem, banca: m.banca, orgao: m.orgao, cargo: m.cargo, ano: m.ano, tipo_prova: m.tipo_prova, numero: q.numero,
    formato: 'multipla_5', disciplina: 'nao_classificada', assunto: 'nao_classificado', dificuldade: 3, texto_apoio_id: null,
    enunciado: q.enunciado, imagens: [], alternativas: q.alternativas, gabarito: (gab[q.numero] && gab[q.numero] !== 'ANULADA' ? gab[q.numero] : null) as any,
    explicacao: null, serve_para: servePara, embaralhavel: false, status: gab[q.numero] === 'ANULADA' ? 'anulada' : 'extraida',
    fonte: { url_prova: 'enviado pelo Gabriel', url_gabarito: 'colado pelo Gabriel', sha256: '', baixado_em: agoraISO() }
  }))
}

export async function enviarImportacao(id: string, pdf: File, qs: Questao[], extra: Record<string, unknown> = {}) {
  if (!conectado()) return false
  await enviarArquivoBinario(`importados/${id}/prova.pdf`, await arquivoBase64(pdf), `importacao ${id}: pdf`)
  const json = new TextEncoder().encode(JSON.stringify({ id, enviado_em: agoraISO(), ...extra, questoes: qs }, null, 1))
  await enviarArquivoBinario(`importados/${id}/questoes.json`, await arquivoBase64(new Blob([json])), `importacao ${id}: questoes`)
  return true
}

export function Importador() {
  const [m, setM] = useState<Metadados>({ banca: 'FGV', orgao: '', cargo: '', ano: new Date().getFullYear(), tipo_prova: '1' })
  const [pdf, setPdf] = useState<File | null>(null)
  const [qs, setQs] = useState<QuestaoExtraida[] | null>(null)
  const [gabTexto, setGabTexto] = useState('')
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const inp = useRef<HTMLInputElement>(null)
  const gab = lerGabarito(gabTexto)
  const nGab = Object.keys(gab).length

  async function ler(f: File) {
    setPdf(f); setOcupado(true); setMsg(null)
    try {
      const l = await lerPdf(f)
      const q = separarQuestoes(l)
      setQs(q)
      if (!q.length) setMsg({ ok: false, t: 'Não encontrei questões numeradas com alternativas (A) a (E). Se o PDF for imagem (escaneado), ele precisa de OCR: envie assim mesmo e o pipeline faz o OCR.' })
    } catch (e: any) { setMsg({ ok: false, t: 'Não consegui ler o PDF: ' + e.message }) }
    setOcupado(false)
  }

  async function salvar() {
    if (!pdf || !qs) return
    setOcupado(true)
    const lista = paraQuestoes(m, qs, gab, 'importada', CONFIG.concursos.map(c => c.id))
    for (const q of lista) await gravar('questoes_usuario', { ...q, device: await deviceId(), em: agoraISO() })
    try {
      const ok = await enviarImportacao(idImportacao(m), pdf, lista, { metadados: m, gabarito: gab, id_envio: uuid() })
      setMsg({ ok: true, t: ok ? `${lista.length} questões salvas e enviadas ao repositório privado (importados/). Elas entram no treino depois da resolução às cegas e da explicação, como as outras.` : `${lista.length} questões salvas neste aparelho. Conecte ao repositório para enviar o PDF ao pipeline.` })
      setQs(null); setPdf(null); setGabTexto('')
    } catch (e: any) { setMsg({ ok: false, t: 'Salvo no aparelho, mas o envio falhou: ' + e.message }) }
    setOcupado(false)
  }

  return (
    <Cartao titulo="Importar prova em PDF">
      <p className="sutil text-sm mb-3">Use PDFs oficiais (site da banca ou do órgão). As questões só entram no treino depois de resolvidas às cegas, conferidas com o gabarito definitivo e explicadas.</p>
      {msg && <div className="mb-3"><Alerta nivel={msg.ok ? 'info' : 'amarelo'}>{msg.t}</Alerta></div>}
      <div className="grid sm:grid-cols-2 gap-3">
        <label><span className="rotulo">Banca</span><input className="campo" value={m.banca} onChange={e => setM({ ...m, banca: e.target.value })} /></label>
        <label><span className="rotulo">Órgão</span><input className="campo" value={m.orgao} onChange={e => setM({ ...m, orgao: e.target.value })} placeholder="ex.: TJ-PE" /></label>
        <label><span className="rotulo">Cargo</span><input className="campo" value={m.cargo} onChange={e => setM({ ...m, cargo: e.target.value })} /></label>
        <div className="grid grid-cols-2 gap-2">
          <label><span className="rotulo">Ano</span><input type="number" className="campo" value={m.ano} onChange={e => setM({ ...m, ano: Number(e.target.value) })} /></label>
          <label><span className="rotulo">Tipo/cor</span><input className="campo" value={m.tipo_prova} onChange={e => setM({ ...m, tipo_prova: e.target.value })} /></label>
        </div>
      </div>
      <button className="btn-secundario w-full mt-3" disabled={ocupado || !m.orgao || !m.cargo} onClick={() => inp.current?.click()}>{pdf ? `Trocar o PDF (${pdf.name})` : 'Escolher o PDF da prova'}</button>
      <input ref={inp} type="file" accept="application/pdf" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) ler(f); e.target.value = '' }} />
      {ocupado && <p className="sutil mt-2">Lendo…</p>}
      {qs && qs.length > 0 && (
        <div className="mt-3 space-y-2">
          <p>{qs.length} questões encontradas ({qs.filter(q => Object.keys(q.alternativas).length === 5).length} com 5 alternativas). Confira o total com o caderno.</p>
          <details><summary className="cursor-pointer">Ver as 3 primeiras</summary>
            {qs.slice(0, 3).map(q => <div key={q.numero} className="text-sm mt-2"><strong>{q.numero}.</strong> {q.enunciado.slice(0, 300)}<ul>{Object.entries(q.alternativas).map(([l, t]) => <li key={l}>({l}) {t}</li>)}</ul></div>)}
          </details>
          <label className="block"><span className="rotulo">Gabarito definitivo do mesmo cargo e tipo (cole: "1-A 2-B…" ou "ABCD…"; X = anulada)</span>
            <textarea className="campo min-h-20 py-2 font-mono" value={gabTexto} onChange={e => setGabTexto(e.target.value)} /></label>
          <p className="sutil text-sm">{nGab} respostas lidas{nGab && nGab !== qs.length ? `: o caderno tem ${qs.length}, confira` : ''}.</p>
          <button className="btn-primario w-full" disabled={ocupado} onClick={salvar}>Salvar e enviar</button>
        </div>
      )}
    </Cartao>
  )
}
