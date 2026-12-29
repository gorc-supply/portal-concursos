// Tela Concursos (seção 3.2 e 2.3): um cartão por prova, participação, taxas e radar.
import { useState } from 'react'
import { Circle, CircleDot } from 'lucide-react'
import { Link } from 'react-router-dom'
import { CONFIG, inicioProva, provaJaPassou, type Concurso, type Campo } from '../lib/config'
import { useParticipacoes } from '../lib/estado'
import { alertasPrazo, inscricaoEncerrada, isencaoAberta, opcoesDisponiveis, perguntarEmCasa, ROTULO_PARTICIPACAO, totalTaxas, type EstadoParticipacao } from '../lib/participacao'
import { deviceId, gravar } from '../lib/db'
import { agoraISO, contagem, dataBR, dataHoraBR, uuid } from '../lib/tempo'
import { Abas, Alerta, Cartao, Numero, Selo, brl } from '../componentes/ui'
import type { Participacao, ParticipacaoRegistro } from '../lib/tipos'

async function registrar(c: Concurso, e: EstadoParticipacao, mudanca: Partial<ParticipacaoRegistro>) {
  const r: ParticipacaoRegistro = {
    id: uuid(), device: await deviceId(), em: agoraISO(), concurso: c.id,
    opcao: e.opcao, inscrito: e.inscrito, pago: e.pago, nao_compareceu: e.nao_compareceu, ...mudanca
  }
  await gravar('participacoes', r)
}

function Fonte({ campo }: { campo: { fonte: string; verificado_em: string | null } }) {
  const f = CONFIG.fontes[campo.fonte]
  const titulo = `${f?.titulo ?? campo.fonte}${campo.verificado_em ? `, conferido em ${dataBR(campo.verificado_em)}` : ''}`
  return f?.url ? <a href={f.url} target="_blank" rel="noreferrer" className="text-xs" title={titulo}>fonte</a> : <span className="text-xs sutil" title={titulo}>fonte: {f?.titulo ?? campo.fonte}</span>
}

function Linha({ nome, campo, children }: { nome: string; campo?: Campo | { fonte: string; verificado_em: string | null }; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-3 py-1.5 border-b border-slate-100 dark:border-slate-800 last:border-0">
      <dt className="sutil shrink-0">{nome}</dt>
      <dd className="text-right">{children} {campo && <Fonte campo={campo} />}</dd>
    </div>
  )
}

const SELO_PARTICIPACAO: Record<Participacao, string> = { a_decidir: 'A decidir', presencial: 'Presencial', em_casa: 'Em casa', nao_vou: 'Não vou' }

function Fato({ nome, forte, children }: { nome: string; forte: string; children?: React.ReactNode }) {
  return <div className="min-w-0"><dt className="sutil">{nome}</dt><dd className="font-semibold leading-snug">{forte}</dd>{children && <dd className="sutil leading-snug">{children}</dd>}</div>
}

function CartaoConcurso({ c, e }: { c: Concurso; e: EstadoParticipacao }) {
  const agora = new Date()
  const ops = opcoesDisponiveis(c, e, agora)
  const alertas = alertasPrazo(c, e, agora)
  const isen = isencaoAberta(c, agora)
  const passou = provaJaPassou(c, agora)
  const arquivado = e.opcao === 'nao_vou'
  const [verHist, setVerHist] = useState(false)

  return (
    <Cartao className={`flex flex-col ${arquivado ? 'opacity-70' : ''}`} titulo={<span className="text-xl">{c.sigla} <span className="sutil font-normal">· {c.banca.valor}</span></span>}
      acao={<Selo cor={e.opcao === 'presencial' ? 'azul' : e.opcao === 'em_casa' ? 'ambar' : 'cinza'}>{SELO_PARTICIPACAO[e.opcao]}</Selo>}>
      <p className="sutil -mt-2">{c.cargo.valor}</p>
      <p className="text-3xl font-bold tracking-tight mt-3">{brl(c.salario.valor)}</p>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 my-4 py-4 border-y border-slate-200 dark:border-slate-800">
        <Fato nome="Prova" forte={passou ? 'já passou' : contagem(inicioProva(c), agora)}>{dataBR(c.prova_data.valor)}, {c.turno.valor}</Fato>
        <Fato nome="Inscrição até" forte={inscricaoEncerrada(c, agora) ? 'encerrada' : contagem(c.inscricao_fim.valor, agora)}>{dataHoraBR(c.inscricao_fim.valor)}</Fato>
        <Fato nome="Taxa" forte={brl(c.taxa.valor)}>pagar até {dataBR(c.pagamento_fim.valor.slice(0, 10))}</Fato>
        <Fato nome="Vagas" forte={String(c.vagas.valor).split(' ')[0]}>{String(c.vagas.valor).split(' ').slice(1).join(' ')}</Fato>
      </dl>
      {alertas.map((a, i) => <div key={i} className="mb-2"><Alerta nivel={a.nivel}>{a.texto} em {dataHoraBR(a.prazo)} ({contagem(a.prazo, agora)}).</Alerta></div>)}
      {perguntarEmCasa(c, e, agora) && (
        <div className="mb-2"><Alerta nivel="amarelo">
          O prazo de inscrição passou e "me inscrevi" não está marcado. A prova passa para "em casa"?
          <div className="flex gap-2 mt-2">
            <button className="btn-primario" onClick={() => registrar(c, e, { opcao: 'em_casa' })}>Sim, farei em casa</button>
            <button className="btn-secundario" onClick={() => registrar(c, e, { inscrito: true })}>Eu me inscrevi</button>
          </div>
        </Alerta></div>
      )}
      <div>
        <div className="rotulo">Participação</div>
        <div className="grid gap-2">
          {ops.map(o => (
            <button key={o} aria-pressed={e.opcao === o} onClick={() => o !== e.opcao && registrar(c, e, { opcao: o as Participacao, nao_compareceu: false })}
              className={`rounded-lg border min-h-11 px-3 py-2 flex items-center gap-2.5 text-left text-sm font-semibold cursor-pointer transition-colors ${e.opcao === o ? 'border-acento bg-blue-50 text-acento-forte dark:bg-blue-950 dark:text-blue-200' : 'border-slate-200 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-600'}`}>
              {e.opcao === o ? <CircleDot size={18} aria-hidden className="shrink-0" /> : <Circle size={18} aria-hidden className="shrink-0 text-slate-400" />}{ROTULO_PARTICIPACAO[o as Participacao]}
            </button>
          ))}
        </div>
        {inscricaoEncerrada(c, agora) && !e.inscrito && <p className="sutil mt-1">"Vou presencial" só aparece depois do prazo se "me inscrevi" estiver marcado.</p>}
      </div>

      {e.opcao === 'presencial' && (
        <div className="mt-3 grid gap-2">
          <label className="flex items-center gap-3 min-h-11"><input type="checkbox" className="size-5" checked={e.inscrito} onChange={ev => registrar(c, e, { inscrito: ev.target.checked })} /> Me inscrevi</label>
          <label className="flex items-center gap-3 min-h-11"><input type="checkbox" className="size-5" checked={e.pago} onChange={ev => registrar(c, e, { pago: ev.target.checked })} /> Paguei a taxa</label>
          <a href={c.links.inscricao} target="_blank" rel="noreferrer" className="btn-secundario no-underline">Abrir a página de inscrição</a>
        </div>
      )}

      <div className="mt-4">
      {c.alertas.map((a, i) => <div key={i} className="mb-2"><Alerta nivel="info">{a}</Alerta></div>)}
      {!c.caderno_publicado.valor && (
        <div className="mb-2"><Alerta nivel="amarelo">
          A banca não publica o caderno de questões. {c.caderno_publicado.texto} Por isso "farei em casa" depende de conseguir uma cópia do caderno (por exemplo, de quem saiu com ele no fim da prova); sem ela, a prova em casa não acontece.
        </Alerta></div>
      )}
      </div>
      {isen !== 'encerrada' && (
        <div className="mb-2"><Alerta nivel={isen === 'aberta' ? 'amarelo' : 'info'}>
          {isen === 'aberta' ? 'Isenção aberta agora. ' : 'Isenção de taxa: '}{c.isencao.texto} <a href={c.isencao.link} target="_blank" rel="noreferrer">Regras</a>
        </Alerta></div>
      )}

      <details className="mb-1">
        <summary className="cursor-pointer min-h-11 flex items-center font-semibold">Ficha completa do edital</summary>
      <dl className="text-sm">
        <Linha nome="Inscrição" campo={c.inscricao_fim}>{c.inscricao_fim.texto ?? dataHoraBR(c.inscricao_fim.valor)}</Linha>
        <Linha nome="Pagamento" campo={c.pagamento_fim}>{c.pagamento_fim.texto ?? dataHoraBR(c.pagamento_fim.valor)}</Linha>
        <Linha nome="Taxa" campo={c.taxa}>{brl(c.taxa.valor)}</Linha>
        <Linha nome="Prova" campo={c.prova_data}>{dataBR(c.prova_data.valor)}, {c.turno.valor}{c.prova_data.texto ? ` (${c.prova_data.texto})` : ''}</Linha>
        <Linha nome="Horário" campo={c.prova_inicio}>{c.prova_inicio.texto ?? c.prova_inicio.valor ?? 'a definir'}</Linha>
        <Linha nome="Duração" campo={c.duracao_min}>{Math.floor(c.duracao_min.valor / 60)}h{c.duracao_min.valor % 60 ? String(c.duracao_min.valor % 60).padStart(2, '0') : ''}</Linha>
        <Linha nome="Cidade" campo={c.cidade}>{c.cidade.valor}</Linha>
        <Linha nome="Salário" campo={c.salario}>{c.salario.texto ?? brl(c.salario.valor)}</Linha>
        <Linha nome="Vagas" campo={c.vagas}>{c.vagas.valor}</Linha>
        <Linha nome="Objetiva" campo={{ fonte: c.objetiva.fonte, verificado_em: c.objetiva.verificado_em }}>{c.objetiva.questoes} questões, {c.objetiva.alternativas} alternativas{c.objetiva.desconto_por_erro ? ', com desconto' : ', sem desconto por erro'}</Linha>
        <Linha nome="Texto" campo={{ fonte: c.texto.fonte, verificado_em: c.texto.verificado_em }}>{c.texto.tipo}, {c.texto.linhas_min} a {c.texto.linhas_max} linhas</Linha>
        <Linha nome="Recurso" campo={c.prazo_recurso}>{c.prazo_recurso.valor}</Linha>
      </dl>
      </details>

      {passou && e.opcao === 'presencial' && e.inscrito && (
        <button className="btn-secundario mt-3 w-full" onClick={() => registrar(c, e, { opcao: 'em_casa', nao_compareceu: true })}>Não compareci: passar para "em casa"</button>
      )}
      {e.nao_compareceu && <p className="sutil mt-2">Marcado como "não compareci".</p>}

      {passou && e.opcao !== 'nao_vou' && (
        <Link to={`/resultados?concurso=${c.id}`} className="btn-primario no-underline mt-3 w-full">{e.opcao === 'em_casa' ? 'Prova em casa e resultado' : 'Lançar meu resultado'}</Link>
      )}

      <details>
        <summary className="cursor-pointer min-h-11 flex items-center font-semibold">Datas do edital</summary>
        <ul className="text-sm space-y-1">
          {c.datas.map((d, i) => <li key={i}><strong>{dataBR(d.data)}{d.fim ? ` a ${dataBR(d.fim)}` : ''}</strong>: {d.evento} <Fonte campo={{ fonte: d.fonte, verificado_em: null }} /></li>)}
        </ul>
        <p className="text-sm mt-2"><strong>Caderno de questões:</strong> {c.caderno_publicado.texto}</p>
      </details>

      {e.historico.length > 0 && (
        <div className="mt-2">
          <button className="btn-texto text-sm" onClick={() => setVerHist(v => !v)}>{verHist ? 'Esconder' : 'Ver'} as mudanças ({e.historico.length})</button>
          {verHist && <ul className="text-sm sutil">{e.historico.map(h => <li key={h.id}>{dataHoraBR(h.em)}: {ROTULO_PARTICIPACAO[h.opcao]}{h.inscrito ? ', inscrito' : ''}{h.pago ? ', pago' : ''}{h.nao_compareceu ? ', não compareceu' : ''}</li>)}</ul>}
        </div>
      )}
    </Cartao>
  )
}

export function Concursos() {
  const estados = useParticipacoes()
  const [aba, setAba] = useState<'provas' | 'radar'>('provas')
  const tot = totalTaxas(CONFIG.concursos, estados)
  const ativos = CONFIG.concursos.filter(c => estados[c.id]?.opcao !== 'nao_vou')
  const arquivados = CONFIG.concursos.filter(c => estados[c.id]?.opcao === 'nao_vou')

  return (
    <div className="space-y-4">
      <h1>Concursos</h1>
      <Abas abas={[{ id: 'provas', nome: 'Minhas provas' }, { id: 'radar', nome: 'Radar' }]} atual={aba} mudar={setAba} />
      {aba === 'provas' ? (
        <>
          <Cartao titulo="Taxas das provas presenciais">
            <div className="grid grid-cols-3 gap-3 max-w-xl">
              <Numero valor={brl(tot.total)} rotulo="total" /><Numero valor={brl(tot.pago)} rotulo="pago" /><Numero valor={brl(tot.falta)} rotulo="falta" />
            </div>
            <p className="sutil mt-2">{tot.presenciais.length ? `Soma só as presenciais: ${tot.presenciais.join(', ')}.` : 'Nenhuma prova marcada como "Vou presencial".'} As três juntas dariam {brl(CONFIG.concursos.reduce((s, c) => s + c.taxa.valor, 0))}.</p>
          </Cartao>
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 xl:grid-cols-3 items-start">{ativos.map(c => <CartaoConcurso key={c.id} c={c} e={estados[c.id]} />)}</div>
          {arquivados.length > 0 && <>
            <h2>Arquivados</h2>
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 xl:grid-cols-3 items-start">{arquivados.map(c => <CartaoConcurso key={c.id} c={c} e={estados[c.id]} />)}</div>
          </>}
        </>
      ) : (
        <Cartao titulo="Radar (sem edital, só acompanhamento)">
          <p className="sutil mb-3">Situação em 12/2026 segundo o levantamento inicial do projeto, ainda não conferida em fonte oficial. Nenhum concurso da Bahia entra no portal.</p>
          <table className="w-full text-sm">
            <thead><tr className="text-left sutil"><th className="py-1">Concurso</th><th>Salário</th><th>Situação</th></tr></thead>
            <tbody>
              {CONFIG.radar.map(r => (
                <tr key={r.concurso} className="border-t border-slate-100 dark:border-slate-800 align-top">
                  <td className="py-2 pr-2">{r.concurso}</td><td className="pr-2 whitespace-nowrap">{brl(r.salario)}</td><td>{r.situacao}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Cartao>
      )}
    </div>
  )
}
