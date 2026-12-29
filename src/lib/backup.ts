// Backup: exportar e importar todo o histórico em JSON (seção 10).
import { db, gravarKV, lerKV } from './db'
import { TABELAS_HISTORICO } from './tipos'
import { agoraISO, diaRecife, diffDias } from './tempo'

export interface Backup { formato: 'portal-concursos-backup'; versao: 1; exportado_em: string; tabelas: Record<string, any[]>; preferencias: Record<string, any> }

const PREFS = ['opcoes_treino', 'so_banca_prova', 'device']

export async function exportarBackup(): Promise<Backup> {
  const tabelas: Record<string, any[]> = {}
  for (const t of TABELAS_HISTORICO) tabelas[t] = (await db.table(t).toArray()).sort((a, b) => String(a.id).localeCompare(String(b.id)))
  const preferencias: Record<string, any> = {}
  for (const k of PREFS) { const v = await lerKV(k, null); if (v != null) preferencias[k] = v }
  await gravarKV('ultimo_backup', agoraISO())
  return { formato: 'portal-concursos-backup', versao: 1, exportado_em: agoraISO(), tabelas, preferencias }
}

export function validarBackup(b: any): asserts b is Backup {
  if (!b || b.formato !== 'portal-concursos-backup' || typeof b.tabelas !== 'object') throw new Error('Arquivo não é um backup do portal.')
}

/** Substitui todo o histórico deste aparelho pelo do backup. */
export async function importarBackup(b: Backup, { substituir = true } = {}) {
  validarBackup(b)
  await db.transaction('rw', TABELAS_HISTORICO.map(t => db.table(t)), async () => {
    for (const t of TABELAS_HISTORICO) {
      if (substituir) await db.table(t).clear()
      const linhas = b.tabelas[t] ?? []
      if (linhas.length) await db.table(t).bulkPut(linhas)
    }
  })
  for (const [k, v] of Object.entries(b.preferencias ?? {})) if (k !== 'device') await gravarKV(k, v)
}

export async function apagarHistorico() {
  await db.transaction('rw', [...TABELAS_HISTORICO.map(t => db.table(t)), db.pendentes], async () => {
    for (const t of TABELAS_HISTORICO) await db.table(t).clear()
    await db.pendentes.clear()
  })
}

/** Lembrete semanal: verdadeiro se o último backup tem 7 dias ou mais. */
export async function precisaLembrarBackup(hoje = diaRecife()): Promise<boolean> {
  const ult = await lerKV<string | null>('ultimo_backup', null)
  const temDados = (await db.respostas.count()) > 0
  if (!temDados) return false
  return !ult || diffDias(diaRecife(ult), hoje) >= 7
}

export function baixarArquivo(nome: string, conteudo: string, tipo = 'application/json') {
  const url = URL.createObjectURL(new Blob([conteudo], { type: tipo }))
  const a = document.createElement('a')
  a.href = url; a.download = nome; a.click()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}
