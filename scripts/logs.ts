/**
 * Shows what visitors asked the assistant, and what it cost.
 *
 *   npm run logs                     last 7 days summary + 15 most recent questions
 *   npm run logs -- --days 30 --limit 50
 */
import path from 'node:path'
import { getPool } from '../lib/chat/db'

const argv = process.argv.slice(2)
const option = (name: string, fallback: number) => {
  const i = argv.indexOf(name)
  const n = i >= 0 ? Number(argv[i + 1]) : NaN
  return Number.isFinite(n) ? n : fallback
}
const days = option('--days', 7)
const limit = option('--limit', 15)

for (const file of ['.env.local', '.env']) {
  try {
    process.loadEnvFile(path.join(process.cwd(), file))
  } catch {
    // File does not exist: fine.
  }
}

async function main() {
  const pool = getPool()
  try {
    const { rows: [s] } = await pool.query(
      `SELECT
         count(*)::int                                            AS requests,
         count(DISTINCT visitor)::int                             AS visitors,
         count(*) FILTER (WHERE status = 'ok')::int               AS ok,
         count(*) FILTER (WHERE status = 'error')::int            AS errors,
         count(*) FILTER (WHERE status = 'rate_limited')::int     AS rate_limited,
         count(*) FILTER (WHERE said_idk)::int                    AS idk,
         count(*) FILTER (WHERE drafted)::int                     AS drafts,
         round(avg(latency_ms) FILTER (WHERE status = 'ok'))::int AS avg_ms,
         (percentile_cont(0.95) WITHIN GROUP (ORDER BY latency_ms) FILTER (WHERE status = 'ok'))::int AS p95_ms,
         coalesce(sum(input_tokens), 0)::int                      AS input_tokens,
         coalesce(sum(output_tokens + coalesce(thinking_tokens, 0)), 0)::int AS output_tokens,
         coalesce(sum(cost_usd), 0)::float                        AS cost_usd
       FROM chat_logs WHERE created_at > now() - make_interval(days => $1)`,
      [days]
    )
    console.log(`Last ${days} days: ${s.requests} requests from ${s.visitors} visitors`)
    console.log(`  ok ${s.ok} | errors ${s.errors} | rate-limited ${s.rate_limited} | "I don't know" ${s.idk} | contact drafts ${s.drafts}`)
    console.log(`  latency avg ${s.avg_ms ?? '-'}ms, p95 ${s.p95_ms ?? '-'}ms`)
    console.log(`  tokens ${s.input_tokens} in, ${s.output_tokens} out | est. cost at paid prices $${s.cost_usd.toFixed(5)}\n`)

    const { rows } = await pool.query(
      `SELECT created_at, status, latency_ms, model, cited, sources, tools, cost_usd, question, error
       FROM chat_logs ORDER BY created_at DESC LIMIT $1`,
      [limit]
    )
    for (const r of rows) {
      const when = new Date(r.created_at).toISOString().replace('T', ' ').slice(0, 16)
      const used = (r.sources ?? [])
        .filter((x: { n: number }) => (r.cited ?? []).includes(x.n))
        .map((x: { source: string }) => x.source.replace(/\.md$/, ''))
      const tools = (r.tools ?? []).map((t: { name: string }) => t.name)
      console.log(
        `${when}  ${r.status.padEnd(12)} ${String(r.latency_ms ?? '-').padStart(5)}ms  ${(r.model ?? '').padEnd(22)}` +
          ` ${JSON.stringify(String(r.question ?? '').slice(0, 70))}` +
          (used.length ? `  sources: ${used.join(', ')}` : '') +
          (tools.length ? `  tools: ${tools.join(', ')}` : '') +
          (r.error ? `  (${String(r.error).slice(0, 60)})` : '')
      )
    }
  } finally {
    await pool.end()
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
