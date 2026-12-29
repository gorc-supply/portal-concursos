// Conexão com o repositório privado, sincronização, backup e preferências (seções 10 e 3).
import { useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../lib/db'
import { baixarBase, conectado, desconectar, salvarToken, sincronizar, testarConexao } from '../lib/sync'
import { apagarHistorico, baixarArquivo, exportarBackup, importarBackup, validarBackup } from '../lib/backup'
import { useKV } from '../lib/estado'
import { gravarKV } from '../lib/db'
import { usePrefs, salvarPref, type ChavePref } from '../lib/prefs'
import { lerTema, salvarTema, type Tema } from '../lib/tema'
import { dataHoraBR, diaRecife } from '../lib/tempo'
import { Alerta, Cartao } from '../componentes/ui'

function Passos() {
  return (
    <details className="mt-3">
      <summary className="cursor-pointer min-h-11 flex items-center font-semibold">Como criar o token (uma vez por aparelho)</summary>
      <ol className="list-decimal pl-5 space-y-1 text-sm">
        <li>No GitHub, entre na conta <strong>gorc-supply</strong> e abra <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noreferrer">Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token</a>.</li>
        <li>Nome: algo como "portal celular" ou "portal computador". Em <em>Expiration</em>, escolha uma validade (por exemplo, 90 dias).</li>
        <li><em>Resource owner</em>: gorc-supply. Em <em>Repository access</em>, marque <strong>Only select repositories</strong> e escolha só <strong>portal-concursos-dados</strong>.</li>
        <li>Em <em>Permissions → Repository permissions</em>, mude <strong>Contents</strong> para <strong>Read and write</strong>. Não marque mais nada (Metadata fica só leitura, automático).</li>
        <li>Clique em <em>Generate token</em>, copie o código (começa com github_pat_) e cole aqui. O GitHub só mostra o código uma vez.</li>
      </ol>
      <p className="text-sm font-semibold mt-3">Para revogar</p>
      <ol className="list-decimal pl-5 space-y-1 text-sm">
        <li>Neste aparelho: botão "Desconectar este aparelho" (apaga o token só daqui).</li>
        <li>No GitHub: abra <a href="https://github.com/settings/personal-access-tokens" target="_blank" rel="noreferrer">Fine-grained tokens</a>, clique no token e use <em>Delete</em>. Faça isso se perder o aparelho.</li>
      </ol>
    </details>
  )
}

export function Conexao() {
  const [token, setToken] = useState('')
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [, forcar] = useState(0)
  const sync = useKV<{ ok: boolean; mensagem: string; em: string } | null>('ultimo_sync', null)
  const baseEm = useKV<string | null>('base_baixada_em', null)
  const ultimoBackup = useKV<string | null>('ultimo_backup', null)
  const apiAtiva = useKV<boolean>('correcao_api_ativa', false)
  const pendentes = useLiveQuery(() => db.pendentes.count(), [], 0)
  const nQuestoes = useLiveQuery(() => db.questoes.count(), [], 0)
  const prefs = usePrefs()
  const [tema, setTema] = useState<Tema>(lerTema())
  const arquivo = useRef<HTMLInputElement>(null)
  const ligado = conectado()

  async function conectar() {
    if (!token.trim()) return
    setOcupado(true); setMsg(null)
    salvarToken(token)
    const t = await testarConexao()
    if (!t.ok) { desconectar(); setMsg({ ok: false, texto: t.mensagem }); setOcupado(false); return }
    setToken('')
    setMsg({ ok: true, texto: t.mensagem + ' Baixando a base…' })
    try {
      const b = await baixarBase(m => setMsg({ ok: true, texto: m }))
      const s = await sincronizar()
      setMsg({ ok: s.ok, texto: `Pronto: ${b.questoes} questões neste aparelho. ${s.mensagem}` })
    } catch (e: any) { setMsg({ ok: false, texto: e.message }) }
    setOcupado(false); forcar(x => x + 1)
  }

  async function atualizar() {
    setOcupado(true); setMsg(null)
    try {
      const b = await baixarBase(m => setMsg({ ok: true, texto: m }))
      const s = await sincronizar()
      setMsg({ ok: s.ok, texto: `${b.mudou ? 'Base atualizada' : 'Base já estava em dia'}: ${b.questoes} questões. ${s.mensagem}` })
    } catch (e: any) { setMsg({ ok: false, texto: e.message }) }
    setOcupado(false)
  }

  async function exportar() {
    const b = await exportarBackup()
    baixarArquivo(`backup-portal-${diaRecife()}.json`, JSON.stringify(b, null, 1))
    setMsg({ ok: true, texto: 'Backup exportado.' })
  }

  async function importar(f: File) {
    try {
      const b = JSON.parse(await f.text())
      validarBackup(b)
      const n = Object.values(b.tabelas).reduce((s: number, l: any) => s + l.length, 0)
      if (!confirm(`Importar o backup de ${dataHoraBR(b.exportado_em)} (${n} registros)? O histórico atual deste aparelho será substituído.`)) return
      await importarBackup(b)
      setMsg({ ok: true, texto: `Backup importado: ${n} registros.` })
    } catch (e: any) { setMsg({ ok: false, texto: 'Não foi possível importar: ' + e.message }) }
  }

  async function apagar() {
    if (!confirm('Apagar todo o histórico deste aparelho? Exporte um backup antes. O que já foi enviado ao repositório de dados continua lá.')) return
    await apagarHistorico()
    setMsg({ ok: true, texto: 'Histórico deste aparelho apagado.' })
  }

  const campoPref = (chave: ChavePref, rotulo: string, ajuda: string, passo = 1, min = 0, max = 1000) => (
    <label className="block">
      <span className="rotulo">{rotulo}</span>
      <input type="number" className="campo" step={passo} min={min} max={max} defaultValue={prefs[chave]} key={prefs[chave]}
        onBlur={e => { const v = Number(e.target.value); if (!isNaN(v) && v >= min && v <= max && v !== prefs[chave]) salvarPref(chave, v) }} />
      <span className="text-xs sutil">{ajuda}</span>
    </label>
  )

  return (
    <div className="space-y-4">
      <h1>Conexão e backup</h1>
      {msg && <Alerta nivel={msg.ok ? 'info' : 'vermelho'}>{msg.texto}</Alerta>}

      <Cartao titulo="Repositório de dados">
        {ligado ? (
          <>
            <p>Este aparelho está conectado ao repositório privado <strong>portal-concursos-dados</strong>. O token fica só aqui.</p>
            <ul className="text-sm sutil mt-2 space-y-0.5">
              <li>Questões no aparelho: {nQuestoes}{baseEm ? ` (base baixada em ${dataHoraBR(baseEm)})` : ''}</li>
              <li>Registros esperando envio: {pendentes}</li>
              <li>Última sincronização: {sync ? `${dataHoraBR(sync.em)}, ${sync.ok ? '✓' : '✗'} ${sync.mensagem}` : 'nenhuma'}</li>
            </ul>
            <div className="grid sm:grid-cols-2 gap-2 mt-3">
              <button className="btn-primario" disabled={ocupado} onClick={atualizar}>{ocupado ? 'Sincronizando…' : 'Sincronizar agora'}</button>
              <button className="btn-secundario" onClick={() => { if (confirm('Desconectar este aparelho? O histórico local fica, mas para de sincronizar até colar um token de novo.')) { desconectar(); forcar(x => x + 1) } }}>Desconectar este aparelho</button>
            </div>
          </>
        ) : (
          <>
            <p>O portal é público, mas as questões e o seu histórico ficam no repositório privado. Cole um token fine-grained do GitHub, restrito ao <strong>portal-concursos-dados</strong>, com leitura e escrita em Contents.</p>
            <label className="block mt-3"><span className="rotulo">Token</span>
              <input type="password" autoComplete="off" spellCheck={false} className="campo font-mono" placeholder="github_pat_…" value={token} onChange={e => setToken(e.target.value)} />
            </label>
            <button className="btn-primario w-full mt-2" disabled={ocupado || !token.trim()} onClick={conectar}>{ocupado ? 'Conectando…' : 'Conectar este aparelho'}</button>
          </>
        )}
        <Passos />
      </Cartao>

      <Cartao titulo="Correção de redação por API (opcional)">
        <p className="text-sm">O padrão é o botão <strong>Copiar para o Claude</strong>, sem custo extra. A correção automática usa a API paga da Anthropic e só funciona depois que a chave é guardada no repositório privado. A chave nunca passa pelo navegador.</p>
        <ol className="list-decimal pl-5 space-y-1 text-sm mt-2">
          <li>Crie uma chave em <a href="https://platform.claude.com/settings/keys" target="_blank" rel="noreferrer">platform.claude.com → API keys</a> (a conta da API é separada da assinatura do claude.ai e cobra por uso).</li>
          <li>No GitHub, abra o repositório <strong>portal-concursos-dados</strong> → Settings → Secrets and variables → Actions → <em>New repository secret</em>.</li>
          <li>Nome: <code>ANTHROPIC_API_KEY</code>. Valor: a chave. Salve.</li>
          <li>Marque a opção abaixo. Na tela da redação aparece o botão "Corrigir pela API".</li>
        </ol>
        <label className="flex items-center gap-2 min-h-11 mt-2">
          <input type="checkbox" checked={!!apiAtiva} onChange={e => gravarKV('correcao_api_ativa', e.target.checked)} />
          <span className="text-sm">Já guardei a chave no repositório privado: mostrar "Corrigir pela API"</span>
        </label>
      </Cartao>

      <Cartao titulo="Backup">
        <p className="text-sm">Exporte todo o histórico (respostas, simulados, redações, resultados) em um arquivo JSON. Último backup: {ultimoBackup ? dataHoraBR(ultimoBackup) : 'nenhum'}. O portal lembra toda semana.</p>
        <div className="grid sm:grid-cols-2 gap-2 mt-3">
          <button className="btn-primario" onClick={exportar}>Exportar backup</button>
          <button className="btn-secundario" onClick={() => arquivo.current?.click()}>Importar backup</button>
        </div>
        <input ref={arquivo} type="file" accept="application/json,.json" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) importar(f); e.target.value = '' }} />
        <button className="btn-texto text-red-700 dark:text-red-400 mt-2" onClick={apagar}>Apagar o histórico deste aparelho</button>
      </Cartao>

      <Cartao titulo="Preferências">
        <label className="block mb-3"><span className="rotulo">Tema</span>
          <select className="campo" value={tema} onChange={e => { const t = e.target.value as Tema; setTema(t); salvarTema(t) }}>
            <option value="sistema">Igual ao aparelho</option><option value="claro">Claro</option><option value="escuro">Escuro</option>
          </select>
        </label>
        <div className="grid sm:grid-cols-2 gap-3">
          {campoPref('questoes_dia', 'Mínimo de questões por dia', 'Sem máximo. A sequência conta a partir deste número.', 1, 1, 500)}
          {campoPref('alvo_interno_pct', 'Alvo interno de acerto (%)', 'Meta pessoal, não é nota de corte.', 1, 1, 100)}
          {campoPref('peso_em_casa', 'Peso das provas "em casa" no treino', 'Presencial = 1. Padrão 0,5.', 0.1, 0, 1)}
          {campoPref('caracteres_por_linha', 'Caracteres por linha na redação', 'Para o contador de linhas. Padrão 70.', 1, 30, 120)}
          {campoPref('redacoes_semana', 'Redações por semana (meta)', 'Além das que caem nos simulados.', 1, 0, 14)}
        </div>
      </Cartao>
    </div>
  )
}
