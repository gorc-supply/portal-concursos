// Meus resultados (seção 8.4) e Prova em casa (seção 2.3).
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, deviceId, gravar } from '../lib/db'
import { CONFIG, concurso, type Concurso } from '../lib/config'
import { useParticipacoes, useSimulados, useTodasQuestoes } from '../lib/estado'
import { agoraISO, dataBR, dataHoraBR, diaRecife, uuid } from '../lib/tempo'
import { lerGabarito, lerPdf, lerSequencia, separarQuestoes, type QuestaoExtraida } from '../lib/importar'
import { criarProvaEmCasa } from '../lib/simulado'
import {
  cruzamento, euTeriaPassado, mediasSeparadas, mapaPadrao, notaQueVale, previsaoDe, viesPrevisao, eAnulada
} from '../lib/resultado'
import { enviarImportacao, idImportacao, paraQuestoes } from '../componentes/Importador'
import { Alerta, Cartao, Selo, Situacao, Vazio } from '../componentes/ui'
import type { PrevisaoCongelada, ProvaEmCasa, Questao, ResultadoReal } from '../lib/tipos'

const f2 = (n: number | null | undefined) => (n == null ? '—' : (Math.round(n * 100) / 100).toLocaleString('pt-BR'))
const SITUACOES = ['eliminado', 'habilitado', 'classificado', 'nomeado'] as const

function useResultados() { return (useLiveQuery(() => db.resultados_reais.toArray(), [], []) ?? []) as ResultadoReal[] }
function usePrevisoes() { return (useLiveQuery(() => db.previsoes_congeladas.toArray(), [], []) ?? []) as PrevisaoCongelada[] }
function useProvasEmCasa() { return (useLiveQuery(() => db.provas_em_casa.toArray(), [], []) ?? []) as ProvaEmCasa[] }

export function SeloModalidade({ m }: { m: 'presencial' | 'em_casa' }) {
  return m === 'presencial' ? <Selo cor="azul">● Presencial</Selo> : <Selo cor="ambar">⌂ Em casa</Selo>
}

export function Resultados() {
  const [sp, setSp] = useSearchParams()
  const id = sp.get('concurso') ?? ''
  const c = CONFIG.concursos.find(x => x.id === id) ?? null
  return (
    <div className="space-y-4">
      <h1>Meus resultados</h1>
      <label className="block"><span className="rotulo">Concurso</span>
        <select className="campo" value={id} onChange={e => setSp(e.target.value ? { concurso: e.target.value } : {})}>
          <option value="">Visão geral</option>
          {CONFIG.concursos.map(x => <option key={x.id} value={x.id}>{x.sigla} · prova em {dataBR(x.prova_data.valor)}</option>)}
        </select>
      </label>
      {c ? <DoConcurso c={c} /> : <Geral />}
    </div>
  )
}

// ---------------- Visão geral: evolução entre provas, médias separadas, viés ----------------
function Geral() {
  const resultados = useResultados()
  const previsoes = usePrevisoes()
  const linhas = resultados.map(r => {
    const c = concurso(r.concurso); const v = notaQueVale(r); const max = (c.regra_nota as any).maximo_objetiva ?? 10
    return { r, c, v, pct: v.objetiva != null ? v.objetiva / max : null }
  }).sort((a, b) => a.c.prova_data.valor.localeCompare(b.c.prova_data.valor))
  const { presencial: mp, em_casa: mc } = mediasSeparadas(resultados)
  return (
    <div className="space-y-3">
      <Cartao titulo="Evolução entre as provas">
        {!linhas.length ? <p className="sutil">Nenhum resultado lançado. Depois da data de cada prova, escolha o concurso acima e lance o resultado.</p> : (
          <ul className="space-y-2">{linhas.map(({ r, c, v, pct }) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-2">
              <span><Link to={`/resultados?concurso=${c.id}`}>{c.sigla}</Link> · {dataBR(c.prova_data.valor)} <SeloModalidade m={r.modalidade} /></span>
              <span className="text-sm">{v.objetiva != null ? <>objetiva <strong>{f2(v.objetiva)}</strong> ({pct != null ? Math.round(pct * 100) : '—'}% do máximo, {v.origem})</> : <span className="sutil">sem nota ainda</span>}</span>
            </li>
          ))}</ul>
        )}
      </Cartao>
      <Cartao titulo="Médias, sempre separadas">
        <p className="text-sm"><SeloModalidade m="presencial" /> {mp ? `${Math.round(mp.pct * 100)}% do máximo da objetiva, em ${mp.n} ${mp.n === 1 ? 'prova' : 'provas'}` : 'nenhuma prova lançada'}</p>
        <p className="text-sm mt-1"><SeloModalidade m="em_casa" /> {mc ? `${Math.round(mc.pct * 100)}% do máximo da objetiva, em ${mc.n} ${mc.n === 1 ? 'prova' : 'provas'}` : 'nenhuma prova lançada'}</p>
        <p className="sutil text-xs mt-2">Em casa não há nervosismo, deslocamento nem fiscal: as duas médias nunca se misturam.</p>
      </Cartao>
      <Cartao titulo="As previsões do portal">
        <p className="text-sm">{viesPrevisao(resultados, previsoes)}</p>
      </Cartao>
    </div>
  )
}

// ---------------- Um concurso ----------------
function DoConcurso({ c }: { c: Concurso }) {
  const estados = useParticipacoes()
  const resultados = useResultados()
  const previsoes = usePrevisoes()
  const e = estados[c.id]
  const modalidade: 'presencial' | 'em_casa' = e?.opcao === 'em_casa' ? 'em_casa' : 'presencial'
  const hoje = diaRecife()
  const passou = hoje >= c.prova_data.valor
  const r = resultados.filter(x => x.concurso === c.id && x.modalidade === modalidade).sort((a, b) => b.atualizado_em.localeCompare(a.atualizado_em))[0] ?? null
  const prev = previsaoDe(previsoes, c.id)
  const datas = c.datas.filter(d => d.data >= c.prova_data.valor)
  return (
    <div className="space-y-3">
      <p><SeloModalidade m={modalidade} /> <span className="sutil text-sm">Participação: {e?.opcao === 'em_casa' ? 'farei em casa' : e?.opcao === 'presencial' ? 'presencial' : e?.opcao === 'nao_vou' ? 'não vou fazer' : 'a decidir'} (muda em <Link to="/concursos">Concursos</Link>). O resultado nunca muda o tipo de participação.</span></p>
      <Cartao titulo="Datas depois da prova">
        <ul className="text-sm space-y-1">{datas.map((d, i) => <li key={i} className={d.data < hoje ? 'sutil' : ''}><strong>{dataBR(d.data)}{d.fim ? ` a ${dataBR(d.fim)}` : ''}</strong>: {d.evento} <span className="sutil text-xs">({CONFIG.fontes[d.fonte]?.titulo ?? d.fonte})</span></li>)}</ul>
        {c.prazo_recurso && <p className="text-sm mt-2"><strong>Prazo de recurso:</strong> {c.prazo_recurso.valor}</p>}
      </Cartao>
      <Cartao titulo="Previsão congelada na véspera">
        {prev ? <p className="text-sm">Congelada em {dataHoraBR(prev.em)}: objetiva {f2(prev.nota_objetiva)}{prev.nota_redacao != null ? `, redação ${f2(prev.nota_redacao)} (estimada por IA)` : ''}{prev.tempo_medio_s ? `, ${prev.tempo_medio_s} s por questão` : ''}. Não muda depois do resultado.</p>
          : <p className="sutil text-sm">{hoje < c.prova_data.valor ? `O portal congela a previsão sozinho na véspera (${dataBR(c.prova_data.valor).slice(0, 5)} − 1 dia), quando aberto.` : 'Não houve previsão congelada para esta prova.'}</p>}
      </Cartao>
      {modalidade === 'em_casa' && <ProvaEmCasaPassos c={c} />}
      {!passou && modalidade === 'presencial'
        ? <Alerta nivel="info">"Lançar meu resultado" abre a partir de {dataBR(c.prova_data.valor)}, data da prova.</Alerta>
        : <LancarResultado c={c} modalidade={modalidade} atual={r} />}
      {r && <Cruzamento r={r} prev={prev} />}
    </div>
  )
}

// ---------------- Prova em casa, passo a passo ----------------
function ProvaEmCasaPassos({ c }: { c: Concurso }) {
  const pecs = useProvasEmCasa()
  const simulados = useSimulados()
  const resultados = useResultados()
  const nav = useNavigate()
  const pec = pecs.filter(p => p.concurso === c.id).sort((a, b) => b.criado_em.localeCompare(a.criado_em))[0] ?? null
  const sim = pec?.simulado_id ? simulados.find(s => s.id === pec.simulado_id) ?? null : null
  const hoje = diaRecife()
  const qsLocais = (useLiveQuery(async () => pec ? (await db.questoes_usuario.bulkGet(pec.questoes)).filter(Boolean) : [], [pec?.id, pec?.questoes.length], []) ?? []) as Questao[]

  // terminou a prova: libera as questões e lança o resultado em casa (com o gabarito disponível)
  useEffect(() => {
    if (!pec || !sim?.entregue_em || pec.concluida_em) return
    ;(async () => {
      const porId = new Map(qsLocais.map(q => [q.id, q]))
      const respostas: Record<number, string> = {}
      for (const sq of sim.questoes) { const q = porId.get(sq.questao_id); if (q && sq.resposta) respostas[q.numero] = sq.resposta }
      const agora = agoraISO()
      const red = sim.redacao_id ?? (await db.redacoes.where('tema_id').equals(`pec-${pec.id}`).first())?.id ?? null
      await gravar('provas_em_casa', { ...pec, concluida_em: sim.entregue_em, atualizado_em: agora })
      if (!resultados.some(r => r.concurso === c.id && r.modalidade === 'em_casa')) {
        await gravar('resultados_reais', {
          id: uuid(), device: await deviceId(), criado_em: agora, atualizado_em: agora, concurso: c.id, modalidade: 'em_casa', tipo_caderno: pec.tipo_caderno ?? '',
          respostas, gabarito_preliminar: pec.gabarito_preliminar, gabarito_definitivo: pec.gabarito_definitivo, mapa_questoes: null, redacao_ia: !!red, oficial: null, como_foi: null
        } as ResultadoReal)
      }
    })()
  }, [pec?.id, sim?.entregue_em, qsLocais.length]) // eslint-disable-line react-hooks/exhaustive-deps

  const passos = [
    { feito: !!pec, t: 'Buscar o caderno e o gabarito no site da banca' },
    { feito: !!pec, t: 'Enviar o PDF e o gabarito: o portal monta a prova' },
    { feito: !!sim?.entregue_em, t: 'Fazer como simulado completo, com a redação, no turno da prova real' },
    { feito: !!pec?.concluida_em, t: 'Corrigir pelo gabarito (preliminar ou definitivo) e lançar o resultado' },
    { feito: !!pec?.concluida_em, t: 'As questões entram na base pelo pipeline (resolução às cegas e explicação)' }
  ]
  return (
    <Cartao titulo="Prova em casa">
      <ol className="text-sm space-y-1 mb-3">{passos.map((p, i) => <li key={i}>{p.feito ? '✓' : '○'} {i + 1}. {p.t}</li>)}</ol>
      {hoje < c.prova_data.valor && <Alerta nivel="info">A prova é em {dataBR(c.prova_data.valor)}. Depois dela, este cartão lembra de buscar o caderno.</Alerta>}
      {hoje >= c.prova_data.valor && !pec && (
        <>
          <div className="mb-3">{c.caderno_publicado.valor
            ? <Alerta nivel="amarelo">Busque o caderno e o gabarito: <a href={c.caderno_publicado.link} target="_blank" rel="noreferrer">{c.caderno_publicado.link}</a>. {c.caderno_publicado.texto}</Alerta>
            : <Alerta nivel="amarelo">A banca não publica o caderno: {c.caderno_publicado.texto} A pendência fica aberta até alguém conseguir o caderno (por exemplo, quem levou nos minutos finais). <a href={c.caderno_publicado.link} target="_blank" rel="noreferrer">Página da banca</a>.</Alerta>}</div>
          <EnviarProva c={c} />
        </>
      )}
      {pec && !sim && (
        <div className="space-y-2">
          <p className="text-sm">{pec.questoes.length} questões prontas e bloqueadas no treino (sem gabarito, comentário ou tema à vista) até você terminar.</p>
          <p className="text-sm">Duração: {c.duracao_min.valor} min, cronômetro sem pausa, redação junto. Faça no turno da prova real ({c.turno.valor}).</p>
          <button className="btn-primario w-full" onClick={async () => { const s = await criarProvaEmCasa(pec, qsLocais); nav(`/simulado/${s.id}`) }}>Começar a prova em casa agora</button>
        </div>
      )}
      {pec && sim && !sim.entregue_em && <Link className="btn-primario no-underline w-full" to={`/simulado/${sim.id}`}>Continuar a prova em casa</Link>}
      {pec?.concluida_em && <p className="text-sm">✓ Feita em {dataHoraBR(pec.concluida_em)}. O resultado está no cartão abaixo; quando sair o gabarito definitivo, cole-o lá para recalcular.</p>}
    </Cartao>
  )
}

function EnviarProva({ c }: { c: Concurso }) {
  const [pdf, setPdf] = useState<File | null>(null)
  const [qs, setQs] = useState<QuestaoExtraida[] | null>(null)
  const [gab, setGab] = useState('')
  const [tipoGab, setTipoGab] = useState<'preliminar' | 'definitivo'>('preliminar')
  const [tipoCad, setTipoCad] = useState('1')
  const [temaT, setTemaT] = useState('')
  const [msg, setMsg] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const inp = useRef<HTMLInputElement>(null)
  const g = lerGabarito(gab)
  async function ler(f: File) {
    setPdf(f); setOcupado(true); setMsg(null)
    try { const q = separarQuestoes(await lerPdf(f)); setQs(q); if (!q.length) setMsg('Não encontrei questões numeradas com alternativas. Se o PDF for escaneado, ele precisa de OCR: registre como pendência e importe em Base quando tiver o texto.') }
    catch (e: any) { setMsg('Não consegui ler o PDF: ' + e.message) }
    setOcupado(false)
  }
  async function salvar() {
    if (!pdf || !qs?.length) return
    setOcupado(true)
    const pecId = uuid()
    const m = { banca: c.banca.valor, orgao: c.orgao, cargo: c.cargo.valor, ano: Number(c.prova_data.valor.slice(0, 4)), tipo_prova: tipoCad }
    const gabN: Record<number, string> = Object.fromEntries(Object.entries(g).map(([k, v]) => [Number(k), v]))
    const lista = paraQuestoes(m, qs, gabN, 'prova_em_casa', [c.id]).map(q => ({ ...q, bloqueada_ate_fim_de: pecId }))
    const dev = await deviceId(), agora = agoraISO()
    for (const q of lista) await gravar('questoes_usuario', { ...q, device: dev, em: agora })
    const tema = temaT.trim() ? { id: `pec-${pecId}`, banca: c.banca.valor, concurso: c.id, origem: 'oficial' as const, titulo: `Redação da prova ${c.sigla} ${m.ano}`, proposta: temaT.trim(), assunto: 'prova real', fonte: { descricao: `Caderno da prova ${c.sigla} ${m.ano}, enviado pelo Gabriel`, url: c.caderno_publicado.link } } : null
    const pec: ProvaEmCasa & { tipo_caderno: string; tema: typeof tema } = {
      id: pecId, device: dev, criado_em: agora, atualizado_em: agora, concurso: c.id, questoes: lista.map(q => q.id),
      gabarito_preliminar: tipoGab === 'preliminar' && Object.keys(gabN).length ? gabN : null, gabarito_definitivo: tipoGab === 'definitivo' && Object.keys(gabN).length ? gabN : null,
      simulado_id: null, concluida_em: null, fonte_url: c.caderno_publicado.link, tipo_caderno: tipoCad, tema
    }
    await gravar('provas_em_casa', pec)
    try { await enviarImportacao(idImportacao(m), pdf, lista, { metadados: m, prova_em_casa: pecId, gabarito: gabN, gabarito_status: tipoGab }) } catch { /* fica no aparelho; o envio pode ser refeito */ }
    setOcupado(false)
  }
  return (
    <div className="space-y-2">
      {msg && <Alerta nivel="amarelo">{msg}</Alerta>}
      <label className="block"><span className="rotulo">Tipo ou cor do caderno</span><input className="campo" value={tipoCad} onChange={e => setTipoCad(e.target.value)} /></label>
      <button className="btn-secundario w-full" disabled={ocupado} onClick={() => inp.current?.click()}>{pdf ? `Trocar o PDF (${pdf.name})` : 'Enviar o PDF do caderno'}</button>
      <input ref={inp} type="file" accept="application/pdf" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) ler(f); e.target.value = '' }} />
      {qs && qs.length > 0 && <>
        <p className="text-sm">{qs.length} questões encontradas (o edital prevê {c.objetiva.questoes}). Elas ficam escondidas até você terminar.</p>
        <label className="block"><span className="rotulo">Gabarito (cole "1-A 2-B…" ou "ABCD…"; X = anulada)</span><textarea className="campo min-h-20 font-mono" value={gab} onChange={e => setGab(e.target.value)} /></label>
        <div className="flex gap-2">{(['preliminar', 'definitivo'] as const).map(t => <label key={t} className="flex items-center gap-2 min-h-11"><input type="radio" checked={tipoGab === t} onChange={() => setTipoGab(t)} /> {t}</label>)}</div>
        <p className="sutil text-sm">{Object.keys(g).length} respostas no gabarito.</p>
        <label className="block"><span className="rotulo">Proposta da redação do caderno (copie do PDF)</span><textarea className="campo min-h-24" value={temaT} onChange={e => setTemaT(e.target.value)} /></label>
        <button className="btn-primario w-full" disabled={ocupado} onClick={salvar}>Montar a prova em casa</button>
      </>}
    </div>
  )
}

// ---------------- Lançar resultado ----------------
function LancarResultado({ c, modalidade, atual }: { c: Concurso; modalidade: 'presencial' | 'em_casa'; atual: ResultadoReal | null }) {
  const [r, setR] = useState<ResultadoReal | null>(atual)
  const [seq, setSeq] = useState('')
  const [gp, setGp] = useState('')
  const [gd, setGd] = useState('')
  const [salvo, setSalvo] = useState(false)
  const [folha, setFolha] = useState(false)
  useEffect(() => { if (atual && !r) setR(atual) }, [atual]) // eslint-disable-line react-hooks/exhaustive-deps
  const base: ResultadoReal = r ?? { id: '', device: '', criado_em: '', atualizado_em: '', concurso: c.id, modalidade, respostas: {}, gabarito_preliminar: null, gabarito_definitivo: null, mapa_questoes: null, oficial: null, como_foi: null }
  const v = notaQueVale(base)
  const mapa = mapaPadrao(c)

  function mudar(m: Partial<ResultadoReal>) { setR({ ...base, ...m }); setSalvo(false) }
  async function salvar() {
    const agora = agoraISO()
    const n: ResultadoReal = { ...base, id: base.id || uuid(), device: base.device || await deviceId(), criado_em: base.criado_em || agora, atualizado_em: agora,
      nota_previa_preliminar: v.pre?.nota.nota ?? null, nota_previa_definitiva: v.def?.nota.nota ?? null }
    await gravar('resultados_reais', n); setR(n); setSalvo(true)
  }
  const nResp = Object.keys(base.respostas).length
  const of = base.oficial ?? {}
  const cf = base.como_foi ?? {}
  return (
    <Cartao titulo={atual ? 'Meu resultado' : 'Lançar meu resultado'} acao={<SeloModalidade m={modalidade} />}>
      <p className="sutil text-sm mb-2">Pode lançar aos poucos: salve o que tiver e volte para completar.</p>
      <h3 className="font-semibold">1. Minhas respostas</h3>
      <label className="block mt-1"><span className="rotulo">Tipo do caderno</span><input className="campo" value={base.tipo_caderno ?? ''} onChange={e => mudar({ tipo_caderno: e.target.value })} /></label>
      <label className="block mt-2"><span className="rotulo">Sequência de letras (ex.: "ABCDE…", "-" para em branco, ou "1-A 2-B…")</span>
        <textarea className="campo min-h-16 font-mono" value={seq} onChange={e => setSeq(e.target.value)} placeholder={nResp ? `${nResp} respostas já lançadas` : ''} /></label>
      <div className="flex flex-wrap gap-2 mt-1">
        <button className="btn-secundario" disabled={!seq.trim()} onClick={() => { mudar({ respostas: lerSequencia(seq) }); setSeq('') }}>Usar esta sequência</button>
        <button className="btn-texto" onClick={() => setFolha(!folha)}>{folha ? 'Fechar a folha' : 'Tocar numa folha de respostas'}</button>
      </div>
      <p className="sutil text-xs mt-1">Foto da folha: peça ao Claude para ler as letras e cole aqui a sequência; confira antes de salvar.</p>
      {folha && <FolhaRespostas n={c.objetiva.questoes} respostas={base.respostas} mudar={x => mudar({ respostas: x })} />}
      {nResp > 0 && <p className="text-sm mt-1">{nResp} de {c.objetiva.questoes} respostas: {Object.entries(base.respostas).slice(0, 12).map(([k, l]) => `${k}${l}`).join(' ')}{nResp > 12 ? '…' : ''}</p>}

      <h3 className="font-semibold mt-4">2. Nota prévia</h3>
      <div className="grid sm:grid-cols-2 gap-2 mt-1">
        <label><span className="rotulo">Gabarito preliminar</span><textarea className="campo min-h-16 font-mono" value={gp} onChange={e => setGp(e.target.value)} placeholder={base.gabarito_preliminar ? `${Object.keys(base.gabarito_preliminar).length} lançadas` : ''} /></label>
        <label><span className="rotulo">Gabarito definitivo</span><textarea className="campo min-h-16 font-mono" value={gd} onChange={e => setGd(e.target.value)} placeholder={base.gabarito_definitivo ? `${Object.keys(base.gabarito_definitivo).length} lançadas` : ''} /></label>
      </div>
      <div className="flex flex-wrap gap-2 mt-1">
        <button className="btn-secundario" disabled={!gp.trim()} onClick={() => { mudar({ gabarito_preliminar: lerGabarito(gp) }); setGp('') }}>Usar o preliminar</button>
        <button className="btn-secundario" disabled={!gd.trim()} onClick={() => { mudar({ gabarito_definitivo: lerGabarito(gd) }); setGd('') }}>Usar o definitivo</button>
      </div>
      {(v.pre || v.def) && (
        <table className="w-full text-sm mt-2"><thead><tr><th className="text-left">Bloco</th>{v.pre && <th>Preliminar</th>}{v.def && <th>Definitivo</th>}</tr></thead><tbody>
          {c.objetiva.blocos.map((b, i) => <tr key={b.id} className="border-t border-slate-200 dark:border-slate-800"><td className="py-1">{b.nome}</td>
            {v.pre && <td className="text-center">{v.pre.nota.blocos[i].acertos} de {v.pre.nota.blocos[i].total} · {f2(v.pre.nota.blocos[i].nota)}</td>}
            {v.def && <td className="text-center">{v.def.nota.blocos[i].acertos} de {v.def.nota.blocos[i].total} · {f2(v.def.nota.blocos[i].nota)}</td>}</tr>)}
          <tr className="border-t font-semibold"><td className="py-1">Objetiva ({v.pre?.nota.escala ?? v.def?.nota.escala})</td>{v.pre && <td className="text-center">{f2(v.pre.nota.nota)}</td>}{v.def && <td className="text-center">{f2(v.def.nota.nota)}</td>}</tr>
          <tr><td className="py-1">Situação calculada</td>{v.pre && <td className="text-center"><Situacao ok={v.pre.nota.aprovado} sim="Acima do mínimo" nao="Abaixo do mínimo" /></td>}{v.def && <td className="text-center"><Situacao ok={v.def.nota.aprovado} sim="Acima do mínimo" nao="Abaixo do mínimo" /></td>}</tr>
        </tbody></table>
      )}
      {v.pre && v.def && <p className="sutil text-xs mt-1">As duas notas ficam guardadas. Anuladas no definitivo: {v.def.anuladas.length ? v.def.anuladas.join(', ') : 'nenhuma'}; o ponto vai para todos. Questões que mudaram de gabarito: {Object.keys(base.gabarito_definitivo!).filter(k => base.gabarito_preliminar![Number(k)] && base.gabarito_preliminar![Number(k)] !== base.gabarito_definitivo![Number(k)] && !eAnulada(base.gabarito_definitivo![Number(k)])).join(', ') || 'nenhuma'}.</p>}
      {(v.calc && nResp > 0 && mapa) && <p className="sutil text-xs mt-1">A divisão por disciplina segue a ordem do edital ({c.objetiva.blocos.map(b => `${b.nome}: ${b.questoes}`).join('; ')}); se o caderno vier em outra ordem, a nota do bloco não muda.</p>}

      <h3 className="font-semibold mt-4">3. Resultado oficial</h3>
      <div className="grid grid-cols-2 gap-2 mt-1">
        {c.objetiva.blocos.map(b => <label key={b.id}><span className="rotulo">Objetiva: {b.nome}</span><input className="campo" inputMode="decimal" value={of.blocos?.[b.id] ?? ''} onChange={e => mudar({ oficial: { ...of, blocos: { ...(of.blocos ?? {}), [b.id]: num(e.target.value) as number } } })} /></label>)}
        <label><span className="rotulo">Redação</span><input className="campo" inputMode="decimal" value={of.redacao ?? ''} onChange={e => mudar({ oficial: { ...of, redacao: num(e.target.value) } })} /></label>
        <label><span className="rotulo">Classificação</span><input className="campo" inputMode="numeric" value={of.classificacao ?? ''} onChange={e => mudar({ oficial: { ...of, classificacao: num(e.target.value) } })} /></label>
        <label><span className="rotulo">Situação</span><select className="campo" value={of.situacao ?? ''} onChange={e => mudar({ oficial: { ...of, situacao: (e.target.value || null) as any } })}><option value="">—</option>{SITUACOES.map(s => <option key={s}>{s}</option>)}</select></label>
        <label><span className="rotulo">Nota do último classificado</span><input className="campo" inputMode="decimal" value={of.nota_ultimo_classificado ?? ''} onChange={e => mudar({ oficial: { ...of, nota_ultimo_classificado: num(e.target.value) } })} /></label>
        <label className="col-span-2"><span className="rotulo">Link do documento oficial</span><input className="campo" value={of.link ?? ''} onChange={e => mudar({ oficial: { ...of, link: e.target.value || null } })} /></label>
      </div>
      {modalidade === 'em_casa' && <p className="sutil text-xs mt-1">Prova em casa: a "situação" fica em branco; ela nunca aparece como aprovação.</p>}
      {v.divergencia != null && Math.abs(v.divergencia) > 0.001 && <div className="mt-2"><Alerta nivel="amarelo">A nota oficial da objetiva ({f2(v.objetiva)}) diverge da calculada pelo gabarito ({f2(v.calc!.nota.nota)}): diferença de {f2(v.divergencia)}. Prevalece a oficial; confira, porque pode render recurso. {c.prazo_recurso?.valor ? `Prazo: ${c.prazo_recurso.valor}` : ''}</Alerta></div>}

      <h3 className="font-semibold mt-4">4. Como foi (opcional)</h3>
      <div className="grid grid-cols-2 gap-2 mt-1">
        <label><span className="rotulo">Tempo sobrando (min)</span><input className="campo" inputMode="numeric" value={cf.tempo_sobrando_min ?? ''} onChange={e => mudar({ como_foi: { ...cf, tempo_sobrando_min: num(e.target.value) } })} /></label>
        <label><span className="rotulo">Questões chutadas</span><input className="campo" inputMode="numeric" value={cf.chutadas ?? ''} onChange={e => mudar({ como_foi: { ...cf, chutadas: num(e.target.value) } })} /></label>
        <label className="col-span-2"><span className="rotulo">O que surpreendeu</span><textarea className="campo min-h-16" value={cf.surpresa ?? ''} onChange={e => mudar({ como_foi: { ...cf, surpresa: e.target.value || null } })} /></label>
      </div>
      <label className="flex items-center gap-3 min-h-11 mt-2"><input type="checkbox" className="size-5" checked={!!base.redacao_ia} onChange={e => mudar({ redacao_ia: e.target.checked })} /> A nota da redação lançada é estimativa por IA (não oficial)</label>
      <button className="btn-primario w-full mt-3" onClick={salvar}>{salvo ? '✓ Salvo' : 'Salvar'}</button>
    </Cartao>
  )
}
const num = (s: string) => { const t = s.replace(',', '.').trim(); if (!t) return null; const n = Number(t); return Number.isFinite(n) ? n : null }

function FolhaRespostas({ n, respostas, mudar }: { n: number; respostas: Record<number, string>; mudar: (r: Record<number, string>) => void }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 mt-2" aria-label="Folha de respostas">
      {Array.from({ length: n }, (_, i) => i + 1).map(k => (
        <div key={k} className="flex items-center gap-1"><span className="w-7 text-right text-sm sutil">{k}</span>
          {['A', 'B', 'C', 'D', 'E'].map(l => <button key={l} aria-label={`Questão ${k}, letra ${l}`} aria-pressed={respostas[k] === l} onClick={() => { const x = { ...respostas }; if (x[k] === l) delete x[k]; else x[k] = l; mudar(x) }}
            className={`size-9 rounded-full text-sm border ${respostas[k] === l ? 'bg-acento text-white border-acento' : 'border-slate-300 dark:border-slate-700'}`}>{l}</button>)}
        </div>
      ))}
    </div>
  )
}

// ---------------- Cruzamento ----------------
function Cruzamento({ r, prev }: { r: ResultadoReal; prev: PrevisaoCongelada | null }) {
  const todas = useTodasQuestoes()
  const c = concurso(r.concurso)
  const x = useMemo(() => cruzamento(r, prev), [r, prev])
  const v = notaQueVale(r)
  const ultimo = r.oficial?.nota_ultimo_classificado
  const passou = euTeriaPassado(r, ultimo)
  const erradas = v.calc ? [...v.calc.erradas, ...v.calc.emBranco].sort((a, b) => a - b) : []
  // questões desta prova que já estão validadas na base: treino só com o que errou
  const ano = Number(c.prova_data.valor.slice(0, 4))
  const ids = (todas ?? []).filter(q => q.status === 'validada' && q.banca === c.banca.valor && q.orgao === c.orgao && q.ano === ano && erradas.includes(q.numero)).map(q => q.id)
  return (
    <Cartao titulo="Cruzamento" acao={<SeloModalidade m={r.modalidade} />}>
      <p className="font-medium text-sm mb-2">{x.frase}</p>
      <div className="overflow-x-auto">
        <table className="w-full text-sm min-w-[520px]"><thead><tr className="text-left"><th>Medida</th><th>Previsto</th><th>Simulados recentes</th><th>Resultado</th><th>Diferença</th></tr></thead><tbody>
          {x.linhas.map((l, i) => <tr key={i} className="border-t border-slate-200 dark:border-slate-800"><td className="py-1 pr-2">{l.medida}</td><td>{l.previsto}</td><td>{l.simulados}</td><td>{l.resultado}</td><td>{l.diferenca}</td></tr>)}
        </tbody></table>
      </div>
      {x.abaixo.length > 0 && <p className="text-sm mt-2">Ficaram abaixo do previsto e ganharam peso no treino diário: {x.abaixo.join(', ')}.</p>}
      {erradas.length > 0 && (
        <div className="mt-2 text-sm">
          <p>Erradas ou em branco na prova: {erradas.join(', ')}.</p>
          {ids.length ? <Link className="btn-primario no-underline inline-flex mt-1" to={`/treinar?ids=${ids.join(',')}`}>Treinar só o que errei nesta prova ({ids.length})</Link>
            : <p className="sutil text-xs">O treino só com estas questões abre quando a prova entrar na base (gabarito definitivo + resolução às cegas + explicação).</p>}
        </div>
      )}
      {passou && <div className="mt-3"><h3 className="font-semibold">Eu teria passado?</h3><p className="text-sm">{passou.ok != null && <Situacao ok={passou.ok} sim="Acima" nao="Abaixo" />} {passou.texto}</p><p className="sutil text-xs">Comparação na mesma escala, com o gabarito definitivo. Prova em casa nunca conta como aprovação.</p></div>}
    </Cartao>
  )
}

