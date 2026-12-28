// Preferências e metas editáveis (tabela "metas", sincronizada entre aparelhos).
import { useLiveQuery } from 'dexie-react-hooks'
import { db, deviceId, gravar } from './db'
import { CONFIG } from './config'
import { agoraISO } from './tempo'
import type { Meta } from './tipos'

export type ChavePref = 'questoes_dia' | 'alvo_interno_pct' | 'peso_em_casa' | 'caracteres_por_linha' | 'redacoes_semana'
export const PADRAO: Record<ChavePref, number> = CONFIG.metas_padrao as any

function ultimoValor(metas: Meta[], chave: string) {
  const l = metas.filter(m => m.chave === chave).sort((a, b) => a.em.localeCompare(b.em))
  return l.length ? l[l.length - 1].valor : undefined
}

export async function lerPref(chave: ChavePref): Promise<number> {
  const v = ultimoValor((await db.metas.toArray()) as Meta[], chave)
  return v == null ? PADRAO[chave] : Number(v)
}

export function usePrefs(): Record<ChavePref, number> {
  const metas = (useLiveQuery(() => db.metas.toArray(), [], []) ?? []) as Meta[]
  const out = { ...PADRAO }
  for (const k of Object.keys(PADRAO) as ChavePref[]) { const v = ultimoValor(metas, k); if (v != null) out[k] = Number(v) }
  return out
}

export async function salvarPref(chave: ChavePref, valor: number) {
  // um registro por chave e aparelho: o mais recente vence na junção
  const dev = await deviceId()
  await gravar('metas', { id: `${chave}:${dev}`, device: dev, em: agoraISO(), chave, valor } as Meta)
}
