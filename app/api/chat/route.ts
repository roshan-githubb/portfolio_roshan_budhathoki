import { NextResponse } from 'next/server'
import { answerQuestion, type ChatTurn } from '@/lib/chat/answer'
import { getChatConfig, missingChatConfig } from '@/lib/chat/config'
import { estimateCostUsd } from '@/lib/chat/cost'
import { checkRateLimit, finishLog, logRateLimited, startLog, visitorId } from '@/lib/chat/logs'

// The Postgres driver needs Node.js APIs, which the Edge runtime lacks.
export const runtime = 'nodejs'

const CONTACT_HINT = 'You can reach Roshan directly at roshanbc9860@gmail.com or with the contact form below.'

const RATE_LIMIT_MESSAGES = {
  visitor_burst: "You're sending messages quickly. Please wait a few minutes and try again.",
  visitor_daily: `You've reached today's question limit for the assistant. ${CONTACT_HINT}`,
  site_daily: `The assistant has answered a lot of questions today and is taking a break. ${CONTACT_HINT}`,
}

/** Keeps only well-formed recent turns, length-capped; anything else from the browser is dropped. */
function parseHistory(value: unknown): ChatTurn[] {
  if (!Array.isArray(value)) return []
  return value
    .flatMap((t): ChatTurn[] =>
      t && (t.role === 'user' || t.role === 'assistant') && typeof t.text === 'string'
        ? [{ role: t.role, text: t.text.slice(0, t.role === 'user' ? 500 : 2000) }]
        : []
    )
    .slice(-6)
}

/** Vercel puts the visitor's IP first in x-forwarded-for. */
function clientIp(req: Request): string {
  return (
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || 'local'
  )
}

const isQuotaError = (err: unknown) =>
  (err as { status?: number }).status === 429 ||
  /quota|RESOURCE_EXHAUSTED/i.test(err instanceof Error ? err.message : String(err))

export async function POST(req: Request) {
  const started = Date.now()
  let body: { question?: unknown; history?: unknown }
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })
  }

  const { maxQuestionChars } = getChatConfig()
  const question = typeof body.question === 'string' ? body.question.trim() : ''
  if (!question) {
    return NextResponse.json({ error: 'Please type a question.' }, { status: 400 })
  }
  if (question.length > maxQuestionChars) {
    return NextResponse.json(
      { error: `Please keep your question under ${maxQuestionChars} characters.` },
      { status: 400 }
    )
  }

  const missing = missingChatConfig()
  if (missing.length) {
    console.error(`[chat] Not configured. Missing: ${missing.join(', ')}`)
    return NextResponse.json({ error: `The assistant is not set up yet. ${CONTACT_HINT}` }, { status: 503 })
  }

  const visitor = visitorId(clientIp(req))
  let logId: number | null = null
  try {
    const limit = await checkRateLimit(visitor)
    if (!limit.ok) {
      await logRateLimited(visitor, question, limit.reason).catch(() => {})
      return NextResponse.json(
        { error: RATE_LIMIT_MESSAGES[limit.reason] },
        { status: 429, headers: { 'Retry-After': String(limit.retryAfterSec) } }
      )
    }
    logId = await startLog(visitor, question)
  } catch (err) {
    console.error('[chat] Rate limit / log failed:', err)
    return NextResponse.json({ error: `Sorry, something went wrong on my side. ${CONTACT_HINT}` }, { status: 503 })
  }

  try {
    const result = await answerQuestion(question, parseHistory(body.history))
    const costUsd = estimateCostUsd(result.model, result.usage)
    await finishLog(logId, { status: 'ok', result, costUsd }).catch((err) =>
      console.error('[chat] Could not save log:', err)
    )
    return NextResponse.json({ answer: result.answer, sources: result.sources, draft: result.draft })
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.error('[chat] Failed to answer:', message.slice(0, 500))
    await finishLog(logId, { status: 'error', error: message, latencyMs: Date.now() - started }).catch(() => {})
    if (isQuotaError(err)) {
      return NextResponse.json(
        { error: `The assistant has reached today's free usage limit. ${CONTACT_HINT}` },
        { status: 503 }
      )
    }
    return NextResponse.json({ error: `Sorry, something went wrong on my side. ${CONTACT_HINT}` }, { status: 500 })
  }
}
