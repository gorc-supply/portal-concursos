// Confere, antes de cada push, que o repositório público não tem questão, redação, dado de desempenho,
// PDF, token ou chave: nos arquivos atuais e em TODO o histórico de commits.
// Uso: node scripts/checar-vazamento.mjs   (sai com código 1 se achar algo)
import { execFileSync } from 'node:child_process'

const git = (...a) => execFileSync('git', a, { encoding: 'utf8', maxBuffer: 1 << 28 })

const PASTAS_PROIBIDAS = /(^|\/)(base|dados|historico|redacoes|fontes|importados|_editais)\//
const ARQ_PROIBIDO = /\.(pdf|png|jpe?g)$|(^|\/)\.env$/i
const PERMITIDOS = /^public\/icone-(192|512)\.png$/
const SEGREDOS = 'github_pat_[A-Za-z0-9_]{20,}|gh[pousr]_[A-Za-z0-9]{30,}|sk-ant-[A-Za-z0-9_-]{20,}'
// questão real em JSON: "enunciado": "..." sem o marcador [TESTE] dos dados sintéticos de teste
const QUESTAO = '"enunciado"[[:space:]]*:[[:space:]]*"'

let problemas = []

// 1) nomes de arquivo em todos os commits
const commits = git('rev-list', '--all').split('\n').filter(Boolean)
const nomes = new Set()
for (const c of commits) for (const f of git('ls-tree', '-r', '--name-only', c).split('\n').filter(Boolean)) nomes.add(f)
for (const f of git('ls-files').split('\n').filter(Boolean)) nomes.add(f)
for (const f of nomes) {
  if (PERMITIDOS.test(f)) continue
  if (PASTAS_PROIBIDAS.test(f) || ARQ_PROIBIDO.test(f)) problemas.push(`arquivo proibido: ${f}`)
}

// 2) conteúdo: segredos e questões, no índice atual e em cada commit
function grep(padrao, alvo) {
  const opcoes = alvo.filter(a => a.startsWith('--')), revisoes = alvo.filter(a => !a.startsWith('--'))
  try {
    return execFileSync('git', ['grep', '-n', '-I', ...opcoes, '-E', padrao, ...revisoes], { encoding: 'utf8', maxBuffer: 1 << 28 }).split('\n').filter(Boolean)
  } catch (e) { if (e.status === 1) return []; throw e }
}
const alvos = [['--cached'], ...(commits.length ? [commits] : [])]
for (const alvo of alvos) {
  for (const l of grep(SEGREDOS, alvo)) problemas.push(`possível token/chave: ${l.slice(0, 160)}`)
  for (const l of grep(QUESTAO, alvo)) if (!l.includes('[TESTE]')) problemas.push(`possível questão real: ${l.slice(0, 160)}`)
}

problemas = [...new Set(problemas)]
if (problemas.length) {
  console.error('VAZAMENTO: o push foi bloqueado.\n' + problemas.join('\n'))
  process.exit(1)
}
console.log(`OK: ${nomes.size} arquivos em ${commits.length} commits, sem questões, dados, PDFs, tokens ou chaves.`)
