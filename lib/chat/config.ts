/**
 * Settings for the "Ask about me" assistant. Anything worth tuning can be
 * overridden with an environment variable, so eval results can drive changes
 * without code edits.
 *
 * Values are read inside a function (not as top-level constants) so that
 * scripts which load .env.local at startup still see them.
 */

// This folder reads API keys and the database URL, so it must never end up in
// the browser bundle. If a client component ever imports it, fail loudly.
if (typeof window !== 'undefined') {
  throw new Error('lib/chat is server-only: it reads secret keys. Do not import it from client components.')
}

// Must match the vector(768) column in db/schema.sql. Changing it means
// changing the schema and re-running `npm run ingest`.
export const EMBEDDING_DIMENSIONS = 768

function numberFromEnv(value: string | undefined, fallback: number): number {
  const n = Number(value)
  return value && Number.isFinite(n) ? n : fallback
}

export function getChatConfig() {
  const env = process.env
  return {
    // The NEXT_PUBLIC_ fallback keeps the current Vercel deploy working; it is
    // removed in Phase 4 once the key is stored under GEMINI_API_KEY only.
    geminiApiKey: env.GEMINI_API_KEY || env.NEXT_PUBLIC_GEMINI_API_KEY || '',
    // Neon's Vercel integration sets DATABASE_URL; some setups use POSTGRES_URL.
    databaseUrl: env.DATABASE_URL || env.POSTGRES_URL || '',

    embeddingModel: env.GEMINI_EMBEDDING_MODEL || 'gemini-embedding-001',
    // Tried in order. A later model is used only if the one before it fails
    // (quota used up, too slow, outage, model retired). On Gemini's free tier
    // each model has its own small daily quota, so a longer list means more
    // free answers per day. Fast "lite" models first: this task is lookup.
    chatModels: (
      env.GEMINI_CHAT_MODELS ||
      'gemini-3.5-flash-lite,gemini-3.1-flash-lite,gemini-2.5-flash-lite,gemini-2.5-flash'
    )
      .split(',')
      .map((m) => m.trim())
      .filter(Boolean),

    // How many chunks to fetch per question, and how close (0 to 1) a chunk
    // must be to count as relevant. Weaker matches are dropped so the model
    // is not handed loosely related text it might stretch into an answer.
    // 0.62 comes from `npm run eval -- --retrieval-only` (2026-12-01): real
    // questions scored 0.68-0.80, off-topic ones at most 0.59, so off-topic
    // questions now reach the model with no sources at all.
    topK: numberFromEnv(env.RAG_TOP_K, 5),
    minSimilarity: numberFromEnv(env.RAG_MIN_SIMILARITY, 0.62),

    // Guardrails. Long questions cost more and are a common way to smuggle in
    // prompt-injection text; long answers cost more and read worse in a chat.
    maxQuestionChars: numberFromEnv(env.CHAT_MAX_QUESTION_CHARS, 500),
    maxAnswerTokens: numberFromEnv(env.CHAT_MAX_ANSWER_TOKENS, 400),
    // Per visitor (by hashed IP) and for the whole site, counted over the last
    // 10 minutes / 24 hours. The site-wide cap protects the Gemini quota/bill.
    rateLimitPer10Min: numberFromEnv(env.CHAT_RATE_LIMIT_10MIN, 10),
    rateLimitPerDay: numberFromEnv(env.CHAT_RATE_LIMIT_DAY, 40),
    siteLimitPerDay: numberFromEnv(env.CHAT_SITE_LIMIT_DAY, 300),
  }
}

/** Names of required settings that are missing, for a clear error message. */
export function missingChatConfig(): string[] {
  const { geminiApiKey, databaseUrl } = getChatConfig()
  const missing: string[] = []
  if (!geminiApiKey) missing.push('GEMINI_API_KEY')
  if (!databaseUrl) missing.push('DATABASE_URL')
  return missing
}
