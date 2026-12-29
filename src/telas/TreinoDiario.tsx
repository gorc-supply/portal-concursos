// Treino diário (seção 4): blocos de 20 sem fim. Mínimo de 20 por dia, sem máximo.
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { db } from '../lib/db'
import { CONFIG } from '../lib/config'
import { exclusoesAtuais, todasQuestoes } from '../lib/estado'
import { estadoParticipacao } from '../lib/participacao'
import { concursoMaisProximo, montarBloco } from '../lib/selecao'
import { porDisciplina, primeiras, tempoAlvo } from '../lib/estatistica'
import { provaAmanha } from '../lib/calendario'
import { lerPref } from '../lib/prefs'
import { gravarKV, lerKV } from '../lib/db'
import { bancasDasProvas } from '../lib/selecao'
import { reforcoDisciplinas } from '../lib/resultado'
import { diaRecife } from '../lib/tempo'
import { Sessao, OpcoesDoTreino, type ItemSessao } from '../componentes/Sessao'
import { Alerta, Vazio } from '../componentes/ui'
import type { ParticipacaoRegistro, Questao, Resposta } from '../lib/tipos'

async function contexto() {
  const [questoes, respostas, regs, ex, pesoEmCasa, resultados, previsoes, soBancaProva] = await Promise.all([
    todasQuestoes(), db.respostas.toArray() as Promise<Resposta[]>, db.participacoes.toArray() as Promise<ParticipacaoRegistro[]>, exclusoesAtuais(), lerPref('peso_em_casa'),
    db.resultados_reais.toArray(), db.previsoes_congeladas.toArray(), lerKV<boolean>('so_banca_prova', false)
  ])
  const reforco = reforcoDisciplinas(resultados, previsoes)
  const estados = Object.fromEntries(CONFIG.concursos.map(c => [c.id, estadoParticipacao(regs, c.id)]))
  return { questoes, respostas, estados, ex, pesoEmCasa, reforco, soBancaProva }
}

async function bloco(jaNaSessao: Set<string>) {
  const k = await contexto()
  const hoje = diaRecife()
  const vesp = provaAmanha(k.estados, hoje)
  const jaNoDia = new Set([...k.respostas.filter(r => r.dia === hoje).map(r => r.questao_id), ...jaNaSessao])
  const questoes = vesp ? k.questoes.filter(q => q.dificuldade <= 2 && q.serve_para.includes(vesp.id)) : k.questoes
  const b = montarBloco({ questoes, respostas: k.respostas, estados: k.estados, ex: k.ex, hoje, jaNoDia, tamanho: vesp ? 15 : 20, pesoEmCasa: k.pesoEmCasa, reforco: k.reforco, soBancaProva: k.soBancaProva })
  const itens: ItemSessao[] = b.itens.map(i => ({ questao: i.questao, repetida: i.repetida, revisao: i.motivo === 'revisao' }))
  return { itens, aviso: b.avisoEsgotou ? 'Acabaram as questões inéditas para o seu plano. As próximas são as vistas há mais tempo, marcadas como "repetida". A tela Base mostra onde falta questão.' : null, k, vesp }
}

export function TreinoDiario() {
  const [inicial, setInicial] = useState<ItemSessao[] | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [vesp, setVesp] = useState<string | null>(null)
  const [alvo, setAlvo] = useState<(q: Questao) => number | null>(() => () => null)
  const [soBanca, setSoBanca] = useState(false)
  const [bancas, setBancas] = useState<string[]>([])
  const [versao, setVersao] = useState(0)

  useEffect(() => {
    bloco(new Set()).then(b => {
      setInicial(b.itens); setAviso(b.aviso); setVesp(b.vesp?.sigla ?? null)
      setSoBanca(b.k.soBancaProva); setBancas([...bancasDasProvas(b.k.estados, undefined, b.k.pesoEmCasa ?? undefined)].sort())
      const c = concursoMaisProximo(b.k.estados, undefined, b.k.pesoEmCasa ?? undefined)
      const pd = porDisciplina(primeiras(b.k.respostas))
      setAlvo(() => (q: Questao) => (c ? tempoAlvo(c, pd.get(q.disciplina) ?? { acertos: 0, n: 0, pct: null }) : null))
    })
  }, [versao])

  async function alternarBanca() {
    await gravarKV('so_banca_prova', !soBanca)
    setInicial(null); setVersao(v => v + 1)
  }
  const filtroBanca = (
    <label className="flex items-center gap-3 min-h-11">
      <input type="checkbox" className="size-5" checked={soBanca} onChange={alternarBanca} />
      Só a banca da minha prova{bancas.length ? ` (${bancas.join(', ')})` : ''}
    </label>
  )

  if (!inicial) return <p className="sutil">Montando o bloco…</p>
  if (!inicial.length && soBanca) return (
    <div className="space-y-4">
      <h1>Questões de hoje</h1>
      {filtroBanca}
      <Vazio>Não há questão disponível da banca da sua prova. Desmarque o filtro para treinar com todas as bancas.</Vazio>
    </div>
  )
  if (!inicial.length) return (
    <div className="space-y-4">
      <h1>Questões de hoje</h1>
      <Vazio>Ainda não há questões neste aparelho. <Link to="/conexao">Conecte ao repositório de dados</Link> para baixar a base.</Vazio>
    </div>
  )
  return (
    <div className="space-y-4">
      <h1 className="sr-only">Questões de hoje</h1>
      {vesp && <Alerta nivel="info">Véspera da prova {vesp}: sem simulado hoje. Este bloco tem 15 questões leves, opcionais.</Alerta>}
      {aviso && <Alerta nivel="amarelo">{aviso}</Alerta>}
      <Sessao inicial={inicial} tempoAlvoDe={alvo} topo={<>{filtroBanca}<OpcoesDoTreino /></>}
        carregarMais={async ja => { const b = await bloco(ja); return { itens: b.itens, aviso: b.aviso } }} />
    </div>
  )
}
