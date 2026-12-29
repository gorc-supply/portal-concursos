// Treinar com filtros (seção 3.3): concurso, banca, disciplina, assunto, ano, dificuldade, pegadinha, "só as que errei", "nunca vi".
import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CONFIG, nomeDisciplina } from '../lib/config'
import { useExclusoes, useRespostas, useTodasQuestoes } from '../lib/estado'
import { elegivel, filtrar, misturar, type Filtros } from '../lib/selecao'
import { Sessao, OpcoesDoTreino, type ItemSessao } from '../componentes/Sessao'
import { ROTULO_PEGADINHA } from '../componentes/QuestaoView'
import { Alerta, Cartao, Vazio } from '../componentes/ui'

const DIFICULDADE = ['', 'muito fácil', 'fácil', 'média', 'difícil', 'muito difícil']

export function Treinar() {
  const [sp, setSp] = useSearchParams()
  const questoes = useTodasQuestoes()
  const respostas = useRespostas()
  const ex = useExclusoes()
  const ids = sp.get('ids')?.split(',').filter(Boolean) ?? null
  const [f, setF] = useState<Filtros>(() => ({
    concurso: sp.get('concurso') ?? undefined, disciplina: sp.get('disciplina') ?? undefined, pegadinha: sp.get('pegadinha') ?? undefined,
    soErradas: sp.get('erradas') === '1'
  }))
  const [sessao, setSessao] = useState<ItemSessao[] | null>(null)
  const [soBancaProva, setSoBancaProva] = useState(false)
  // "só a banca da minha prova": a banca do concurso escolhido, ou as bancas das três provas
  const bancasProva = useMemo(() => new Set(CONFIG.concursos.filter(c => !f.concurso || c.id === f.concurso).map(c => c.banca.valor)), [f.concurso])

  const ativas = useMemo(() => (questoes && ex ? questoes.filter(q => elegivel(q, ex) && q.formato !== 'certo_errado') : []), [questoes, ex])
  const opcoes = useMemo(() => {
    const base = ativas.filter(q => (!f.concurso || q.serve_para.includes(f.concurso)) && (!f.banca || q.banca === f.banca) && (!f.disciplina || q.disciplina === f.disciplina))
    return {
      bancas: [...new Set(ativas.map(q => q.banca))].sort(),
      disciplinas: [...new Set(ativas.filter(q => !f.concurso || q.serve_para.includes(f.concurso)).map(q => q.disciplina))].sort((a, b) => nomeDisciplina(a).localeCompare(nomeDisciplina(b))),
      assuntos: [...new Set(base.map(q => q.assunto))].sort(),
      anos: [...new Set(base.map(q => q.ano))].sort((a, b) => b - a),
      pegadinhas: [...new Set(base.map(q => q.pegadinha).filter(Boolean) as string[])]
    }
  }, [ativas, f.concurso, f.banca, f.disciplina])

  const resultado = useMemo(() => (questoes && ex ? filtrar(questoes.filter(q => q.formato !== 'certo_errado' && (!soBancaProva || bancasProva.has(q.banca))), respostas, f, ex) : { lista: [], ineditas: 0 }), [questoes, respostas, f, ex, soBancaProva, bancasProva])
  const vistas = useMemo(() => new Set(respostas.map(r => r.questao_id)), [respostas])

  if (!questoes || !ex) return <p className="sutil">Carregando…</p>

  // "treinar o que errei" (simulado, prova real) chega com ?ids=
  if (ids) {
    const mapa = new Map(questoes.map(q => [q.id, q]))
    const l = misturar(ids.map(id => mapa.get(id)).filter(q => q && elegivel(q, ex)).map(q => ({ ...q!, disciplina: q!.disciplina })))
    const itens: ItemSessao[] = l.map(q => ({ questao: q, repetida: vistas.has(q.id), embaralhar: true }))
    return (
      <div className="space-y-4">
        <h1>{sp.get('titulo') ?? 'Treinar o que errei'}</h1>
        {itens.length ? <Sessao inicial={itens} rotuloEncerrar="Encerrar" /> : <Vazio>Nenhuma dessas questões está disponível para treino.</Vazio>}
        <button className="btn-texto" onClick={() => setSp({})}>Voltar aos filtros</button>
      </div>
    )
  }

  if (sessao) return (
    <div className="space-y-4">
      <Sessao inicial={sessao} rotuloEncerrar="Encerrar" aoEncerrar={() => {}} />
      <button className="btn-texto" onClick={() => setSessao(null)}>Voltar aos filtros</button>
    </div>
  )

  const mudar = (k: keyof Filtros, v: any) => setF(x => ({ ...x, [k]: v === '' ? undefined : v, ...(k === 'disciplina' || k === 'concurso' || k === 'banca' ? { assunto: undefined } : {}) }))
  const n = resultado.lista.length
  const comecar = () => setSessao(resultado.lista.map(q => ({ questao: q, repetida: vistas.has(q.id) })))

  return (
    <div className="space-y-4">
      <h1>Treinar</h1>
      <p className="sutil">O treino do dia já mistura tudo: <Link to="/treino">começar as questões de hoje</Link>. Aqui você escolhe o recorte.</p>
      <Cartao>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <label><span className="rotulo">Concurso</span>
            <select className="campo" value={f.concurso ?? ''} onChange={e => mudar('concurso', e.target.value)}>
              <option value="">Todos</option>{CONFIG.concursos.map(c => <option key={c.id} value={c.id}>{c.sigla}</option>)}
            </select></label>
          <label><span className="rotulo">Banca</span>
            <select className="campo" value={f.banca ?? ''} onChange={e => mudar('banca', e.target.value)}>
              <option value="">Todas</option>{opcoes.bancas.map(b => <option key={b}>{b}</option>)}
            </select></label>
          <label><span className="rotulo">Disciplina</span>
            <select className="campo" value={f.disciplina ?? ''} onChange={e => mudar('disciplina', e.target.value)}>
              <option value="">Todas</option>{opcoes.disciplinas.map(d => <option key={d} value={d}>{nomeDisciplina(d)}</option>)}
            </select></label>
          <label><span className="rotulo">Assunto</span>
            <select className="campo" value={f.assunto ?? ''} onChange={e => mudar('assunto', e.target.value)}>
              <option value="">Todos</option>{opcoes.assuntos.map(a => <option key={a} value={a}>{a.replace(/_/g, ' ')}</option>)}
            </select></label>
          <label><span className="rotulo">Ano</span>
            <select className="campo" value={f.ano ?? ''} onChange={e => mudar('ano', e.target.value ? Number(e.target.value) : '')}>
              <option value="">Todos</option>{opcoes.anos.map(a => <option key={a}>{a}</option>)}
            </select></label>
          <label><span className="rotulo">Dificuldade</span>
            <select className="campo" value={f.dificuldade ?? ''} onChange={e => mudar('dificuldade', e.target.value ? Number(e.target.value) : '')}>
              <option value="">Todas</option>{[1, 2, 3, 4, 5].map(d => <option key={d} value={d}>{DIFICULDADE[d]}</option>)}
            </select></label>
          <label><span className="rotulo">Pegadinha da banca</span>
            <select className="campo" value={f.pegadinha ?? ''} onChange={e => mudar('pegadinha', e.target.value)}>
              <option value="">Qualquer</option>{opcoes.pegadinhas.map(p => <option key={p} value={p}>{ROTULO_PEGADINHA[p] ?? p}</option>)}
            </select></label>
        </div>
        <div className="flex flex-wrap gap-x-8 gap-y-1 mt-4">
          <label className="flex items-center gap-3 min-h-11"><input type="checkbox" className="size-5" checked={!!f.soErradas} onChange={e => mudar('soErradas', e.target.checked)} /> Só as que errei</label>
          <label className="flex items-center gap-3 min-h-11"><input type="checkbox" className="size-5" checked={!!f.nuncaVi} onChange={e => mudar('nuncaVi', e.target.checked)} /> Nunca vi</label>
          <label className="flex items-center gap-3 min-h-11"><input type="checkbox" className="size-5" checked={soBancaProva} onChange={e => setSoBancaProva(e.target.checked)} /> Só a banca da minha prova ({[...bancasProva].sort().join(', ')})</label>
        </div>
        <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <p className="text-lg font-semibold">{n} {n === 1 ? 'questão' : 'questões'}, {resultado.ineditas} {resultado.ineditas === 1 ? 'inédita' : 'inéditas'}.</p>
        <button className="btn-primario min-h-12 px-10 grow sm:grow-0" disabled={n === 0} onClick={comecar}>Começar</button>
        </div>
        {n > 0 && resultado.ineditas === 0 && <div className="mt-3"><Alerta nivel="amarelo">Acabaram as inéditas deste filtro. Escolha outro assunto ou siga com as vistas há mais tempo, marcadas como "repetida".</Alerta></div>}
      </Cartao>
      <OpcoesDoTreino />
    </div>
  )
}
