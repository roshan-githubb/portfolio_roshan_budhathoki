import { NextResponse } from 'next/server'
import { answerQuestion, type ChatTurn } from '@/lib/chat/answer'
import { missingChatConfig } from '@/lib/chat/config'

// The Postgres driver needs Node.js APIs, which the Edge runtime lacks.
export const runtime = 'nodejs'

const CONTACT_HINT = 'You can reach Roshan directly at roshanbc9860@gmail.com.'

/** Keeps only well-formed recent turns; anything else from the browser is dropped. */
function parseHistory(value: unknown): ChatTurn[] {
  if (!Array.isArray(value)) return []
  return value
    .flatMap((t): ChatTurn[] =>
      t && (t.role === 'user' || t.role === 'assistant') && typeof t.text === 'string'
        ? [{ role: t.role, text: t.text }]
        : []
    )
    .slice(-6)
}

export async function POST(req: Request) {
  let body: { question?: unknown; history?: unknown }
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })
  }

  const question = typeof body.question === 'string' ? body.question.trim() : ''
  if (!question) {
    return NextResponse.json({ error: 'Please type a question.' }, { status: 400 })
  }

  const missing = missingChatConfig()
  if (missing.length) {
    console.error(`[chat] Not configured. Missing: ${missing.join(', ')}`)
    return NextResponse.json(
      { error: `The assistant is not set up yet. ${CONTACT_HINT}` },
      { status: 503 }
    )
  }

  try {
    const result = await answerQuestion(question, parseHistory(body.history))
    // Visible in Vercel's function logs. Phase 4 replaces this with a proper
    // log table (question, sources, latency, token cost).
    console.log(
      '[chat]',
      JSON.stringify({
        model: result.model,
        ms: result.timings,
        idk: result.saidIDontKnow,
        retrieved: result.retrieved.map((s) => `${s.source} ${s.similarity}`),
        nearMisses: result.nearMisses.map((s) => `${s.source} ${s.similarity}`),
        cited: result.sources.map((s) => s.n),
        tools: result.toolCalls,
        drafted: Boolean(result.draft),
        tokens: result.usage,
      })
    )
    return NextResponse.json({ answer: result.answer, sources: result.sources, draft: result.draft })
  } catch (err) {
    console.error('[chat] Failed to answer:', err)
    return NextResponse.json(
      { error: `Sorry, something went wrong on my side. ${CONTACT_HINT}` },
      { status: 500 }
    )
  }
}
