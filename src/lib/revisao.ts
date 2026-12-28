// Caderno de erros (seção 5): a questão errada volta em 1, 3, 7 e 21 dias, no fuso de Recife.
// O estado é sempre recalculado a partir das respostas, assim respostas de aparelhos diferentes se juntam sem conflito.
import type { Resposta } from './tipos'
import { somarDias } from './tempo'

export const INTERVALOS = [1, 3, 7, 21]

export interface EstadoRevisao {
  questao_id: string
  no_caderno: boolean // aparece no Caderno de erros
  em_revisao: boolean // tem revisão agendada (caderno ou manutenção)
  origem: 'erro' | 'chute'
  estagio: number // 0 = acabou de errar; 1, 2 = acertos seguidos; 3 = saiu do caderno (manutenção de 21 dias)
  acertos_seguidos: number
  proxima: string | null // AAAA-MM-DD
  ultimo_dia: string
  erros: number
  motivo: string | null
}

/** Recalcula o ciclo de revisão de uma questão a partir de todas as respostas a ela. */
export function estadoRevisao(respostas: Resposta[]): EstadoRevisao | null {
  const rs = respostas.filter(r => r.contexto !== 'repertorio').sort((a, b) => a.em.localeCompare(b.em))
  let st: EstadoRevisao | null = null
  for (const r of rs) {
    const reinicia = !r.acerto || (r.acerto && r.confianca === 'chute')
    if (reinicia) {
      const ant = st as EstadoRevisao | null
      st = {
        questao_id: r.questao_id,
        no_caderno: !r.acerto,
        em_revisao: true,
        origem: r.acerto ? 'chute' : 'erro',
        estagio: 0,
        acertos_seguidos: 0,
        proxima: somarDias(r.dia, INTERVALOS[0]),
        ultimo_dia: r.dia,
        erros: (ant?.erros ?? 0) + (r.acerto ? 0 : 1),
        motivo: r.motivo_erro ?? ant?.motivo ?? null
      }
      continue
    }
    if (!st || !st.em_revisao) continue
    if (r.dia === st.ultimo_dia) continue // acertos no mesmo dia não contam: precisam ser em dias diferentes
    st.acertos_seguidos += 1
    st.estagio += 1
    st.ultimo_dia = r.dia
    if (st.acertos_seguidos >= 3 && st.estagio === 3) {
      // Saiu do caderno após 3 acertos seguidos em dias diferentes; fica uma revisão de manutenção em 21 dias.
      st.no_caderno = false
      st.proxima = somarDias(r.dia, INTERVALOS[3])
    } else if (st.estagio >= 4) {
      st.no_caderno = false
      st.em_revisao = false
      st.proxima = null
    } else {
      st.proxima = somarDias(r.dia, INTERVALOS[st.estagio])
    }
  }
  return st
}

/** Estados de revisão de todas as questões. */
export function todasRevisoes(respostas: Resposta[]): Map<string, EstadoRevisao> {
  const porQ = new Map<string, Resposta[]>()
  for (const r of respostas) {
    const l = porQ.get(r.questao_id)
    if (l) l.push(r); else porQ.set(r.questao_id, [r])
  }
  const out = new Map<string, EstadoRevisao>()
  for (const [q, rs] of porQ) {
    const st = estadoRevisao(rs)
    if (st) out.set(q, st)
  }
  return out
}

export function vencidas(estados: Map<string, EstadoRevisao>, hoje: string): EstadoRevisao[] {
  return [...estados.values()].filter(s => s.em_revisao && s.proxima != null && s.proxima <= hoje)
    .sort((a, b) => (a.proxima! < b.proxima! ? -1 : 1))
}
