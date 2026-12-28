// Certo ou errado: treino extra, separado do treino diário (não conta para o mínimo do dia nem para as estatísticas).
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { nomeDisciplina } from '../lib/config'
import { useExclusoes, useRespostas, useTodasQuestoes } from '../lib/estado'
import { elegivel, misturar } from '../lib/selecao'
import { Sessao, type ItemSessao } from '../componentes/Sessao'
import { Cartao, Vazio } from '../componentes/ui'

export function CertoErrado() {
  const todas = useTodasQuestoes()
  const ex = useExclusoes()
  const respostas = useRespostas()
  const [disc, setDisc] = useState('')
  const [sessao, setSessao] = useState<ItemSessao[] | null>(null)
  const itens = useMemo(() => (todas && ex ? todas.filter(q => elegivel(q, ex, 'certo_errado')) : []), [todas, ex])
  if (!todas || !ex) return <p className="sutil">Carregando…</p>
  const vistas = new Set(respostas.filter(r => r.contexto === 'certo_errado').map(r => r.questao_id))
  const discs = [...new Set(itens.map(q => q.disciplina))].sort()
  const lista = itens.filter(q => !disc || q.disciplina === disc)
  const ce = respostas.filter(r => r.contexto === 'certo_errado')
  const acertos = ce.filter(r => r.acerto).length

  if (sessao) return <Sessao inicial={sessao} contexto="certo_errado" rotuloEncerrar="Encerrar" aoEncerrar={() => setSessao(null)}
    topo={<p className="sutil text-sm">Certo ou errado: treino extra, fora do mínimo do dia.</p>} />

  function comecar() {
    const ineditas = lista.filter(q => !vistas.has(q.id))
    const base = ineditas.length ? ineditas : lista
    setSessao(misturar(base.map(q => ({ ...q, disciplina: q.disciplina }))).slice(0, 20).map(q => ({ questao: q, repetida: vistas.has(q.id) })))
  }
  return (
    <div className="space-y-4">
      <h1>Certo ou errado</h1>
      <p className="sutil text-sm">Itens de provas Certo/Errado da Quadrix, com gabarito definitivo. É um treino extra: não entra no mínimo do dia, na sequência nem nas estatísticas de <Link to="/desempenho">Desempenho</Link>, porque as provas-alvo são de múltipla escolha.</p>
      {!itens.length ? <Vazio>Ainda não há itens Certo/Errado validados neste aparelho. Sincronize em <Link to="/conexao">Conexão</Link>.</Vazio> : (
        <Cartao>
          <p className="text-sm">{itens.length} itens validados · {vistas.size} já vistos{ce.length ? ` · ${acertos} de ${ce.length} respostas certas` : ''}.</p>
          <label className="block mt-3"><span className="rotulo">Disciplina</span>
            <select className="campo" value={disc} onChange={e => setDisc(e.target.value)}>
              <option value="">Todas</option>{discs.map(d => <option key={d} value={d}>{nomeDisciplina(d)} ({itens.filter(q => q.disciplina === d).length})</option>)}
            </select>
          </label>
          <button className="btn-primario w-full mt-3" disabled={!lista.length} onClick={comecar}>Começar 20 itens</button>
        </Cartao>
      )}
    </div>
  )
}
