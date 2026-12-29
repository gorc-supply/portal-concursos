// API do GitHub simulada em memória, com questões SINTÉTICAS ([TESTE]). Nada aqui é questão de prova.
import type { BrowserContext } from '@playwright/test'
import { createHash } from 'node:crypto'

const DISC = ['portugues', 'raciocinio_logico', 'informatica', 'etica_legislacao', 'legislacao_defensoria', 'direito_constitucional',
  'direito_administrativo', 'licitacoes_contratos', 'contabilidade_publica', 'auditoria', 'afo', 'administracao_geral', 'gestao_publica',
  'gestao_pessoas', 'logistica_patrimonio', 'gestao_documental', 'atendimento', 'seguranca_institucional']
const LETRAS = ['A', 'B', 'C', 'D', 'E']

export function questoesSinteticas(porDisciplina = 8) {
  const qs: any[] = []
  let n = 0
  for (const d of DISC) for (let i = 0; i < porDisciplina; i++) {
    n++
    const g = LETRAS[n % 5]
    qs.push({
      id: `teste-${d}-${i}`, origem: 'oficial', banca: 'TESTE', orgao: 'ÓRGÃO TESTE', cargo: 'CARGO TESTE', ano: 2024, tipo_prova: '1', numero: n,
      formato: 'multipla_5', disciplina: d, assunto: 'assunto_teste', pegadinha: 'literalidade', dificuldade: (n % 5) + 1, texto_apoio_id: n % 10 === 0 ? 'teste-texto1' : null,
      enunciado: `[TESTE] Enunciado sintético ${n} de ${d}, com __trecho sublinhado__.\n| Coluna sintética A | Coluna sintética B | Coluna sintética C | Coluna sintética D |\n| 1.234.567,89 | 2.345.678,90 | 3.456.789,01 | 4.567.890,12 |\nResponda:`, imagens: [],
      alternativas: Object.fromEntries(LETRAS.map(l => [l, `opção ${l} da questão ${n}`])), gabarito: g,
      explicacao: { correta: `Explicação sintética da questão ${n}.`, curta: `Motivo sintético ${n}.`, por_alternativa: Object.fromEntries(LETRAS.filter(l => l !== g).map(l => [l, `erro sintético ${l}`])), base_legal: [] },
      serve_para: ['dpe-pb', 'crc-pe', 'bacen'], embaralhavel: true, status: 'validada',
      fonte: { url_prova: 'https://exemplo.invalid/p.pdf', url_gabarito: 'https://exemplo.invalid/g.pdf', sha256: 'x', baixado_em: '2026-12-28', gabarito_status: 'definitivo' }
    })
  }
  return qs
}

const sha = (s: string | Buffer) => createHash('sha1').update(s).digest('hex')
// PNG sintético de 8×8 pixels (figura de teste)
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEklEQVR4nGP4z8CAFWEXHbQSACj/P8Fu7N9hAAAAAElFTkSuQmCC'

export class GitHubFalso {
  arquivos = new Map<string, string>()
  binarios = new Map<string, Buffer>()
  constructor() {
    const qs = questoesSinteticas()
    for (let i = 0; i < 5; i++) qs.push({ ...qs[i], id: `teste-ce-${i}`, formato: 'certo_errado', embaralhavel: false, enunciado: `[TESTE] Item sintético Certo/Errado ${i}.`,
      alternativas: { C: 'Certo', E: 'Errado' }, gabarito: i % 2 ? 'E' : 'C', explicacao: { correta: `[TESTE] Explicação sintética do item ${i}.`, por_alternativa: {}, base_legal: [] } })
    for (let i = 0; i < 3; i++) qs.push({ ...qs[i], id: `teste-ia-${i}`, origem: 'ia', banca: 'TESTE', orgao: 'Inédita (IA)', disciplina: 'seguranca_institucional', enunciado: `[TESTE] Questão inédita sintética ${i}.` })
    this.put('base/questoes-TESTE.json', JSON.stringify(qs))
    this.put('base/textos_apoio-TESTE.json', JSON.stringify([{ id: 'teste-texto1', texto: '[TESTE] Texto de apoio sintético.\nSegundo parágrafo sintético.', linhas: ['\t[TESTE] Texto de apoio', 'sintético.', '', '\tSegundo parágrafo sintético.'] }]))
    // 5 questões sintéticas com banca FGV (a do Banco Central), uma delas com figura
    const fgv = qs.slice(0, 5).map((q, i) => ({ ...q, id: `teste-fgv-${i}`, banca: 'FGV', disciplina: 'atendimento', texto_apoio_id: null,
      enunciado: `[TESTE] Questão sintética FGV ${i}.`, imagens: i === 0 ? ['imagens/teste-fgv-0-1.png'] : [] }))
    this.put('base/questoes-FGV.json', JSON.stringify(fgv))
    this.put('base/textos_apoio-FGV.json', '[]')
    this.binarios.set('base/imagens/teste-fgv-0-1.png', Buffer.from(PNG, 'base64'))
    this.put('base/indice.json', JSON.stringify({ bancas: { TESTE: { arquivo: 'questoes-TESTE.json', textos: 'textos_apoio-TESTE.json', questoes: qs.length }, FGV: { arquivo: 'questoes-FGV.json', textos: 'textos_apoio-FGV.json', questoes: fgv.length } }, contagem: { validada: qs.length + fgv.length } }))
    this.put('base/repertorios.json', JSON.stringify(['a', 'b', 'c', 'd'].map(x => ({ id: 'rep-teste-' + x, area: 'filosofia', autor: '[TESTE] Autor ' + x, obra: 'Obra ' + x, ideia: '[TESTE] Ideia sintética ' + x, tipo: 'parafrase', citacao: null, capitulo: null, temas: ['teste'], fonte_url: 'https://exemplo.invalid/' + x, fonte_descricao: '[TESTE] Fonte ' + x, conferido_em: '2026-12-28', protegida: false }))))
    this.put('base/calibracao.json', JSON.stringify([{ rubrica: 'enem', n: 10, diferenca_media_absoluta: 50, percentual_da_nota_max: 5, feita_em: '2026-12-28' }]))
    this.put('base/temas.json', JSON.stringify([{ id: 'tema-teste', banca: 'FCC', origem: 'inspirado', titulo: '[TESTE] Tema sintético', proposta: '[TESTE] Proposta sintética.', assunto: 'teste' }]))
  }
  put(caminho: string, texto: string) { this.arquivos.set(caminho, texto) }

  async instalar(ctx: BrowserContext) {
    await ctx.route('https://api.github.com/**', async route => {
      const req = route.request()
      const url = new URL(req.url())
      const p = url.pathname.replace(/^\/repos\/gorc-supply\/portal-concursos-dados/, '')
      const json = (o: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(o) })
      if (!req.headers()['authorization']?.startsWith('Bearer ')) return json({ message: 'Bad credentials' }, 401)
      if (p === '') return json({ private: true, name: 'portal-concursos-dados' })
      if (p.startsWith('/git/trees/')) return json({ tree: [...this.arquivos, ...this.binarios].map(([path, t]) => ({ path, sha: sha(t), type: 'blob' })) })
      if (p.startsWith('/git/blobs/')) {
        const s = p.split('/').pop()
        const bin = [...this.binarios.values()].find(x => sha(x) === s)
        if (bin) return route.fulfill({ status: 200, contentType: 'application/octet-stream', body: bin })
        const t = [...this.arquivos.values()].find(x => sha(x) === s)
        return t == null ? json({}, 404) : route.fulfill({ status: 200, contentType: 'text/plain', body: t })
      }
      if (p.startsWith('/contents/')) {
        const caminho = decodeURIComponent(p.slice('/contents/'.length))
        if (req.method() === 'GET') {
          const t = this.arquivos.get(caminho)
          return t == null ? json({ message: 'Not Found' }, 404) : json({ sha: sha(t), content: Buffer.from(t).toString('base64') })
        }
        if (req.method() === 'PUT') {
          const b = JSON.parse(req.postData() ?? '{}')
          const atual = this.arquivos.get(caminho)
          if (atual != null && b.sha !== sha(atual)) return json({ message: 'conflict' }, 409)
          const t = Buffer.from(b.content, 'base64').toString('utf8')
          this.put(caminho, t)
          return json({ content: { sha: sha(t) } }, atual == null ? 201 : 200)
        }
      }
      return json({ message: 'não simulado: ' + p }, 404)
    })
  }
}
