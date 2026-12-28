// Questões SINTÉTICAS para teste: não são questões de prova (nenhum conteúdo real entra no repositório público).
import type { Questao, Resposta } from '../src/lib/tipos'

export function questaoTeste(i: number, extra: Partial<Questao> = {}): Questao {
  return {
    id: `teste-q${i}`, origem: 'oficial', banca: 'FGV', orgao: 'ÓRGÃO TESTE', cargo: 'CARGO TESTE', ano: 2024, tipo_prova: '1', numero: i,
    formato: 'multipla_5', disciplina: 'portugues', assunto: 'assunto_teste', dificuldade: 3, texto_apoio_id: null,
    enunciado: `[TESTE] Enunciado sintético ${i}.`, imagens: [],
    alternativas: { A: 'opção um', B: 'opção dois', C: 'opção três', D: 'opção quatro', E: 'opção cinco' },
    gabarito: 'B',
    explicacao: { correta: 'Explicação sintética; a alternativa B traz o conceito certo e (D) erra.', por_alternativa: { A: 'erro A', C: 'erro C', D: 'erro D', E: 'erro E' }, base_legal: [] },
    serve_para: ['dpe-pb', 'crc-pe', 'bacen'], embaralhavel: true, status: 'validada',
    fonte: { url_prova: 'https://exemplo.invalid/prova.pdf', url_gabarito: 'https://exemplo.invalid/gab.pdf', sha256: 'x', baixado_em: '2026-12-28' },
    ...extra
  }
}

let n = 0
export function respostaTeste(q: string, dia: string, acerto: boolean, extra: Partial<Resposta> = {}): Resposta {
  n++
  return {
    id: `r${n}`, device: 'ap-teste', questao_id: q, em: `${dia}T10:00:00-03:00`, dia, alternativa: acerto ? 'B' : 'A', acerto,
    tempo_s: 60, confianca: null, contexto: 'treino', primeira: true, motivo_erro: null, disciplina: 'portugues', assunto: 'assunto_teste', ...extra
  }
}
