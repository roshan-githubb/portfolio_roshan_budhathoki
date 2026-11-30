/**
 * Request log + rate limiting, both backed by the chat_logs table.
 *
 * Every request gets a row as soon as it passes the rate limit (status
 * "pending"), which is updated when the answer is ready. Counting rows is how
 * the rate limit works, so a burst of parallel requests is counted too.
 *
 * Privacy: visitors are identified by a salted hash of their IP address. The
 * salt is a server-only secret, so the hash cannot be reversed by trying all
 * IPs. Rows older than 90 days are deleted.
 */
import { createHash } from 'node:crypto'
import type { AnswerResult } from './answer'
import { getChatConfig } from './config'
import { getPool } from './db'

const RETENTION_DAYS = 90

export function visitorId(ip: string): string {
  const salt = process.env.LOG_HASH_SALT || getChatConfig().databaseUrl
  return createHash('sha256').update(`${salt}|${ip}`).digest('hex').slice(0, 32)
}

export type RateLimit =
  | { ok: true }
  | { ok: false; reason: 'visitor_burst' | 'visitor_daily' | 'site_daily'; retryAfterSec: number }

export async function checkRateLimit(visitor: string): Promise<RateLimit> {
  const { rateLimitPer10Min, rateLimitPerDay, siteLimitPerDay } = getChatConfig()
  const { rows } = await getPool().query<{ burst: number; daily: number; site: number }>(
    `SELECT
       count(*) FILTER (WHERE visitor = $1 AND created_at > now() - interval '10 minutes')::int AS burst,
       count(*) FILTER (WHERE visitor = $1)::int AS daily,
       count(*)::int AS site
     FROM chat_logs
     WHERE created_at > now() - interval '24 hours' AND status <> 'rate_limited'`,
    [visitor]
  )
  const { burst, daily, site } = rows[0]
  if (burst >= rateLimitPer10Min) return { ok: false, reason: 'visitor_burst', retryAfterSec: 10 * 60 }
  if (daily >= rateLimitPerDay) return { ok: false, reason: 'visitor_daily', retryAfterSec: 60 * 60 }
  if (site >= siteLimitPerDay) return { ok: false, reason: 'site_daily', retryAfterSec: 60 * 60 }
  return { ok: true }
}

/** Creates the log row for a request that passed the rate limit. Returns its id. */
export async function startLog(visitor: string, question: string): Promise<number> {
  const pool = getPool()
  // Occasionally clear out old rows (about 1 request in 50).
  if (Math.random() < 0.02) {
    pool
      .query(`DELETE FROM chat_logs WHERE created_at < now() - make_interval(days => $1)`, [RETENTION_DAYS])
      .catch((err) => console.error('[chat] log cleanup failed:', err.message))
  }
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO chat_logs (visitor, status, question) VALUES ($1, 'pending', $2) RETURNING id`,
    [visitor, question]
  )
  return Number(rows[0].id)
}

export async function logRateLimited(visitor: string, question: string, reason: string): Promise<void> {
  await getPool().query(
    `INSERT INTO chat_logs (visitor, status, question, error) VALUES ($1, 'rate_limited', $2, $3)`,
    [visitor, question, reason]
  )
}

export async function finishLog(
  id: number,
  outcome:
    | { status: 'ok'; result: AnswerResult; costUsd: number | null }
    | { status: 'error'; error: string; latencyMs: number }
): Promise<void> {
  if (outcome.status === 'error') {
    await getPool().query(`UPDATE chat_logs SET status = 'error', error = $2, latency_ms = $3 WHERE id = $1`, [
      id,
      outcome.error.slice(0, 1000),
      outcome.latencyMs,
    ])
    return
  }
  const r = outcome.result
  await getPool().query(
    `UPDATE chat_logs SET
       status = 'ok', answer = $2, model = $3, sources = $4, cited = $5, tools = $6, drafted = $7,
       said_idk = $8, latency_ms = $9, retrieval_ms = $10, input_tokens = $11, output_tokens = $12,
       thinking_tokens = $13, cost_usd = $14
     WHERE id = $1`,
    [
      id,
      r.answer,
      r.model,
      JSON.stringify(r.retrieved.map((s) => ({ n: s.n, source: s.source, similarity: s.similarity }))),
      r.sources.map((s) => s.n),
      JSON.stringify(r.toolCalls),
      Boolean(r.draft),
      r.saidIDontKnow,
      r.timings.totalMs,
      r.timings.retrievalMs,
      r.usage.inputTokens,
      r.usage.outputTokens,
      r.usage.thinkingTokens,
      outcome.costUsd,
    ]
  )
}
