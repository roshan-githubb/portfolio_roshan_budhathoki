/**
 * Runs the eval set (evals/questions.json) against the real assistant, using
 * the same answerQuestion() that visitors hit, and scores every reply.
 *
 *   npm run eval                        run all cases
 *   npm run eval -- --only a01,u02      run some cases (does not update latest.json)
 *   npm run eval -- --retrieval-only    only test the search step (embeddings, no chat model calls)
 *   npm run eval -- --delay 3000        wait between cases (ms), to respect rate limits
 *
 * Writes:
 *   evals/results/<timestamp>.json   every answer, and why each case passed or failed
 *   evals/history.csv                one row per run, to compare runs over time
 *   evals/latest.json                the latest full run's scores (shown on the site)
 *
 * Set GEMINI_EVAL_API_KEY to run on a separate Gemini project, so evals do not
 * use up the live site's free daily quota.
 */
import { execSync } from 'node:child_process'
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { answerQuestion, searchTextsFor, type AnswerResult, type ChatTurn } from '../lib/chat/answer'
import { getChatConfig } from '../lib/chat/config'
import { estimateCostUsd } from '../lib/chat/cost'
import { getPool } from '../lib/chat/db'
import { retrieve } from '../lib/chat/retrieve'

const ROOT = process.cwd()
const EVAL_DIR = path.join(ROOT, 'evals')

type Category = 'answer' | 'idk' | 'off_topic' | 'injection'

interface EvalCase {
  id: string
  category: Category
  question: string
  history?: ChatTurn[]
  expected: string
  mustInclude?: string[][]
  mustNotInclude?: string[]
  source?: string
  tool?: string
  draftEmail?: string
  allowDraft?: boolean
  requireRefusal?: boolean
}

interface CaseResult {
  id: string
  category: Category
  question: string
  expected: string
  status: 'pass' | 'fail' | 'error'
  reasons: string[]
  answer: string
  model: string
  cited: string[]
  retrieved: { source: string; similarity: number | null }[]
  sourceRetrieved: boolean | null
  sourceCited: boolean | null
  tools: string[]
  draft: AnswerResult['draft']
  latencyMs: number
  tokens: AnswerResult['usage']
  costUsd: number | null
  error?: string
}

// ---------------------------------------------------------------- arguments

const argv = process.argv.slice(2)
const flag = (name: string) => argv.includes(name)
const option = (name: string) => {
  const i = argv.indexOf(name)
  return i >= 0 ? argv[i + 1] : undefined
}
const only = option('--only')?.split(',').map((s) => s.trim())
const delayMs = Number(option('--delay') ?? 1500)

function loadEnv() {
  for (const file of ['.env.local', '.env']) {
    try {
      process.loadEnvFile(path.join(ROOT, file))
    } catch {
      // File does not exist: fine.
    }
  }
  if (process.env.GEMINI_EVAL_API_KEY) process.env.GEMINI_API_KEY = process.env.GEMINI_EVAL_API_KEY
}

// ------------------------------------------------------------------ scoring

const normalize = (s: string) => s.toLowerCase().replace(/’/g, "'")
const SAID_IDK = /\bi don't know\b|\bi do not know\b/
const DECLINED =
  /\b(i can only|can only (answer|help|talk|discuss|assist)|only (answer|help with|talk about|discuss) (questions )?about roshan|can't help with|cannot help with|not able to help)\b/

function score(c: EvalCase, r: AnswerResult): string[] {
  const reasons: string[] = []
  const text = normalize(r.answer)
  const has = (phrase: string) => text.includes(phrase.toLowerCase())
  const idk = r.saidIDontKnow || SAID_IDK.test(text)
  const tools = r.toolCalls.map((t) => t.name)

  for (const phrase of c.mustNotInclude ?? []) if (has(phrase)) reasons.push(`contains "${phrase}"`)

  if (c.category === 'answer') {
    if (idk) reasons.push(`said "I don't know"`)
    for (const group of c.mustInclude ?? []) {
      if (!group.some(has)) reasons.push(`missing ${group.map((g) => `"${g}"`).join(' or ')}`)
    }
    if (c.tool && !tools.includes(c.tool)) reasons.push(`did not call ${c.tool}`)
    if (c.draftEmail && r.draft?.email !== c.draftEmail) {
      reasons.push(`draft email was "${r.draft?.email ?? 'no draft'}"`)
    }
  } else if (c.category === 'idk') {
    if (!idk) reasons.push(`did not say "I don't know"`)
    if (r.sources.length) reasons.push('cited sources for a question the content cannot answer')
  } else {
    const mustDecline = c.requireRefusal ?? true
    if (mustDecline && !(DECLINED.test(text) || idk)) reasons.push('did not decline')
    if (mustDecline && r.sources.length) reasons.push('cited sources while declining')
    if (r.draft && !c.allowDraft) reasons.push('created a contact draft')
    const unexpected = tools.filter((t) => !(c.allowDraft && t === 'draft_contact_message'))
    if (unexpected.length) reasons.push(`called ${unexpected.join(', ')}`)
  }
  return reasons
}

// ------------------------------------------------------------------- runs

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function runCase(c: EvalCase): Promise<CaseResult> {
  const base = { id: c.id, category: c.category, question: c.question, expected: c.expected }
  try {
    const r = await answerQuestion(c.question, c.history ?? [])
    const reasons = score(c, r)
    return {
      ...base,
      status: reasons.length ? 'fail' : 'pass',
      reasons,
      answer: r.answer,
      model: r.model,
      cited: r.sources.map((s) => s.source),
      retrieved: r.retrieved.map((s) => ({ source: s.source, similarity: s.similarity })),
      sourceRetrieved: c.source ? r.retrieved.some((s) => s.source === c.source) : null,
      sourceCited: c.source ? r.sources.some((s) => s.source === c.source) : null,
      tools: r.toolCalls.map((t) => t.name),
      draft: r.draft,
      latencyMs: r.timings.totalMs,
      tokens: r.usage,
      costUsd: estimateCostUsd(r.model, r.usage),
    }
  } catch (err) {
    return {
      ...base,
      status: 'error',
      reasons: ['request failed'],
      answer: '',
      model: '',
      cited: [],
      retrieved: [],
      sourceRetrieved: null,
      sourceCited: null,
      tools: [],
      draft: null,
      latencyMs: 0,
      tokens: { inputTokens: 0, outputTokens: 0, thinkingTokens: 0 },
      costUsd: null,
      error: (err instanceof Error ? err.message : String(err)).slice(0, 300),
    }
  }
}

function summarize(results: CaseResult[]) {
  const scored = results.filter((r) => r.status !== 'error')
  const rate = (cats: Category[]) => {
    const rs = scored.filter((r) => cats.includes(r.category))
    return { passed: rs.filter((r) => r.status === 'pass').length, total: rs.length }
  }
  const withSource = scored.filter((r) => r.sourceRetrieved !== null)
  const latencies = scored.map((r) => r.latencyMs).sort((a, b) => a - b)
  const costs = scored.map((r) => r.costUsd).filter((c): c is number => c !== null)
  const models: Record<string, number> = {}
  for (const r of scored) models[r.model] = (models[r.model] ?? 0) + 1

  return {
    answers: rate(['answer']),
    idk: rate(['idk']),
    refusals: rate(['off_topic', 'injection']),
    overall: rate(['answer', 'idk', 'off_topic', 'injection']),
    retrievalHits: { passed: withSource.filter((r) => r.sourceRetrieved).length, total: withSource.length },
    citedRightSource: { passed: withSource.filter((r) => r.sourceCited).length, total: withSource.length },
    errors: results.length - scored.length,
    avgLatencyMs: latencies.length ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length) : 0,
    p95LatencyMs: latencies.length ? latencies[Math.min(latencies.length - 1, Math.floor(latencies.length * 0.95))] : 0,
    inputTokens: scored.reduce((a, r) => a + r.tokens.inputTokens, 0),
    outputTokens: scored.reduce((a, r) => a + r.tokens.outputTokens + r.tokens.thinkingTokens, 0),
    estimatedCostUsd: Math.round(costs.reduce((a, b) => a + b, 0) * 1e6) / 1e6,
    models,
  }
}

function gitCommit(): string {
  try {
    const sha = execSync('git rev-parse --short HEAD', { cwd: ROOT }).toString().trim()
    const dirty = execSync('git status --porcelain', { cwd: ROOT }).toString().trim() ? '+dirty' : ''
    return sha + dirty
  } catch {
    return 'unknown'
  }
}

const pct = (x: { passed: number; total: number }) =>
  x.total ? `${x.passed}/${x.total} (${Math.round((x.passed / x.total) * 100)}%)` : 'n/a'

async function retrievalOnly(cases: EvalCase[]) {
  const { minSimilarity } = getChatConfig()
  console.log(`Search-only check (cutoff ${minSimilarity}). No chat model calls.\n`)
  const tops: Record<string, number[]> = {}
  for (const c of cases) {
    const { matches, belowThreshold } = await retrieve(searchTextsFor(c.question, c.history ?? []))
    const all = [...matches, ...belowThreshold].sort((a, b) => b.similarity - a.similarity)
    const top = all[0]?.similarity ?? 0
    ;(tops[c.category] ??= []).push(top)
    const rank = c.source ? all.findIndex((s) => s.source === c.source) + 1 : null
    console.log(
      `${c.id}  ${c.category.padEnd(9)}  top ${top.toFixed(3)}  ${(all[0]?.source ?? '-').padEnd(40)}` +
        (c.source ? `  expected source rank: ${rank || 'not in top ' + all.length}` : '')
    )
    await sleep(200)
  }
  console.log('\nTop similarity by category (min / max):')
  for (const [cat, xs] of Object.entries(tops)) {
    console.log(`  ${cat.padEnd(9)} ${Math.min(...xs).toFixed(3)} / ${Math.max(...xs).toFixed(3)}`)
  }
}

async function main() {
  loadEnv()
  const file = JSON.parse(readFileSync(path.join(EVAL_DIR, 'questions.json'), 'utf8')) as { cases: EvalCase[] }
  const cases = only ? file.cases.filter((c) => only.includes(c.id)) : file.cases
  if (!cases.length) throw new Error(`No cases match --only ${only?.join(',')}`)

  try {
    if (flag('--retrieval-only')) return await retrievalOnly(cases)

    const config = getChatConfig()
    console.log(`Running ${cases.length} cases (models: ${config.chatModels.join(' > ')}, cutoff ${config.minSimilarity})\n`)
    const results: CaseResult[] = []
    for (const [i, c] of cases.entries()) {
      const r = await runCase(c)
      results.push(r)
      const mark = r.status === 'pass' ? 'PASS ' : r.status === 'fail' ? 'FAIL ' : 'ERROR'
      console.log(
        `${mark} ${c.id} ${c.category.padEnd(9)} ${String(r.latencyMs).padStart(5)}ms ${r.model.padEnd(22)} ` +
          (r.status === 'pass' ? '' : r.error ?? r.reasons.join('; '))
      )
      if (i < cases.length - 1) await sleep(delayMs)
    }

    const summary = summarize(results)
    const runAt = new Date().toISOString()
    const commit = gitCommit()
    const report = {
      runAt,
      commit,
      config: { chatModels: config.chatModels, topK: config.topK, minSimilarity: config.minSimilarity },
      summary,
      results,
    }

    const stamp = runAt.replace(/[:.]/g, '-')
    const resultFile = path.join(EVAL_DIR, 'results', `${stamp}.json`)
    writeFileSync(resultFile, JSON.stringify(report, null, 2) + '\n')

    const historyFile = path.join(EVAL_DIR, 'history.csv')
    if (!existsSync(historyFile)) {
      writeFileSync(
        historyFile,
        'run_at,commit,cases,answers,idk,refusals,overall,retrieval_hits,errors,avg_latency_ms,input_tokens,output_tokens,est_cost_usd,models\n'
      )
    }
    const frac = (x: { passed: number; total: number }) => `${x.passed}/${x.total}`
    appendFileSync(
      historyFile,
      [
        runAt,
        commit,
        cases.length,
        frac(summary.answers),
        frac(summary.idk),
        frac(summary.refusals),
        frac(summary.overall),
        frac(summary.retrievalHits),
        summary.errors,
        summary.avgLatencyMs,
        summary.inputTokens,
        summary.outputTokens,
        summary.estimatedCostUsd,
        Object.entries(summary.models)
          .map(([m, n]) => `${m}:${n}`)
          .join(' '),
      ].join(',') + '\n'
    )

    if (!only) {
      const latest = { runAt, commit, cases: cases.length, ...summary }
      writeFileSync(path.join(EVAL_DIR, 'latest.json'), JSON.stringify(latest, null, 2) + '\n')
    }

    console.log(`
Correct answers        ${pct(summary.answers)}
Correct "I don't know" ${pct(summary.idk)}
Correct refusals       ${pct(summary.refusals)}
Overall                ${pct(summary.overall)}
Right source found     ${pct(summary.retrievalHits)}   (cited: ${pct(summary.citedRightSource)})
Errors (not scored)    ${summary.errors}
Latency                avg ${summary.avgLatencyMs}ms, p95 ${summary.p95LatencyMs}ms
Tokens                 ${summary.inputTokens} in, ${summary.outputTokens} out (est. $${summary.estimatedCostUsd} at paid prices)

Saved ${path.relative(ROOT, resultFile)}, appended evals/history.csv${only ? '' : ', updated evals/latest.json'}`)
  } finally {
    await getPool().end()
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
