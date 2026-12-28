// Datas sempre no fuso de Recife (America/Recife, UTC-3, sem horário de verão).

export const FUSO = 'America/Recife'

const fmtDia = new Intl.DateTimeFormat('en-CA', { timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit' })

/** Dia civil em Recife, no formato AAAA-MM-DD. */
export function diaRecife(d: Date | string | number = new Date()): string {
  return fmtDia.format(new Date(d))
}

/** Soma dias a um dia civil AAAA-MM-DD. */
export function somarDias(dia: string, n: number): string {
  const [a, m, d] = dia.split('-').map(Number)
  const t = Date.UTC(a, m - 1, d + n)
  return new Date(t).toISOString().slice(0, 10)
}

/** Diferença em dias civis (b - a). */
export function diffDias(a: string, b: string): number {
  const pa = a.split('-').map(Number), pb = b.split('-').map(Number)
  return Math.round((Date.UTC(pb[0], pb[1] - 1, pb[2]) - Date.UTC(pa[0], pa[1] - 1, pa[2])) / 86400000)
}

/** Agora em ISO com o deslocamento de Recife (-03:00). */
export function agoraISO(d: Date = new Date()): string {
  const local = new Date(d.getTime() - 3 * 3600000)
  return local.toISOString().replace('Z', '-03:00')
}

export function hora(d: Date | string = new Date()): string {
  return new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, hour: '2-digit', minute: '2-digit' }).format(new Date(d))
}

export function dataBR(dia: string | null | undefined): string {
  if (!dia) return '—'
  const s = dia.length > 10 ? diaRecife(dia) : dia
  const [a, m, d] = s.split('-')
  return `${d}/${m}/${a}`
}

export function dataHoraBR(iso: string): string {
  return new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(iso))
}

export function diaSemana(dia: string): number {
  const [a, m, d] = dia.split('-').map(Number)
  return new Date(Date.UTC(a, m - 1, d)).getUTCDay()
}

/** Texto curto de contagem regressiva: "3 dias e 4 h", "5 h 20 min". */
export function contagem(alvo: string | Date, agora: Date = new Date()): string {
  const ms = new Date(alvo).getTime() - agora.getTime()
  if (ms <= 0) return 'encerrado'
  const min = Math.floor(ms / 60000)
  const dias = Math.floor(min / 1440)
  const h = Math.floor((min % 1440) / 60)
  const m = min % 60
  if (dias >= 2) return `${dias} dias`
  if (dias === 1) return `1 dia e ${h} h`
  if (h > 0) return `${h} h ${m} min`
  return `${m} min`
}

export function formatarTempo(seg: number): string {
  const s = Math.max(0, Math.floor(seg))
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`
}

export function uuid(): string {
  return crypto.randomUUID()
}
