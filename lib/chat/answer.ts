/**
 * The core of the assistant: search first, then answer.
 *
 *   question -> embed -> find closest chunks -> model answers from those only
 *            -> keep the sources the answer actually cites
 *
 * Used by the /api/chat route and (in Phase 3) by the eval script, so evals
 * test exactly the code visitors use.
 */
import type { Content, GenerateContentResponseUsageMetadata } from '@google/genai'
import { getChatConfig } from './config'
import { getGemini } from './gemini'
import { I_DONT_KNOW, SYSTEM_INSTRUCTION, buildUserTurn, stripSourceTags } from './prompt'
import { retrieve, type RetrievedChunk } from './retrieve'

export interface ChatTurn {
  role: 'user' | 'assistant'
  text: string
}

export interface AnswerSource {
  n: number // the [n] number used in the answer
  title: string
  heading: string
  source: string
  url: string | null
  similarity: number
}

export interface AnswerResult {
  answer: string
  sources: AnswerSource[] // sources the answer cites (shown to the visitor)
  retrieved: AnswerSource[] // everything handed to the model, cited or not
  nearMisses: AnswerSource[] // closest chunks that fell below the similarity cutoff
  saidIDontKnow: boolean
  model: string
  usage: { inputTokens: number; outputTokens: number; thinkingTokens: number }
  timings: { retrievalMs: number; generationMs: number; totalMs: number }
}

const MAX_HISTORY_TURNS = 6

/** Old answers' [n] markers point at old sources, so drop them from history. */
const stripCitations = (text: string) => text.replace(/\s*(\[\d+\])+/g, '')

/**
 * Converts recent chat turns to Gemini's format. Gemini expects the
 * conversation to start with the visitor and alternate roles, and the new
 * question is appended afterwards, so the history must end with a model turn.
 */
function toGeminiHistory(history: ChatTurn[]): Content[] {
  const contents: Content[] = []
  for (const turn of history.slice(-MAX_HISTORY_TURNS)) {
    const role = turn.role === 'assistant' ? 'model' : 'user'
    const text = (role === 'model' ? stripCitations(turn.text) : stripSourceTags(turn.text)).trim()
    if (!text) continue
    if (!contents.length && role === 'model') continue
    const last = contents[contents.length - 1]
    if (last?.role === role) last.parts!.push({ text })
    else contents.push({ role, parts: [{ text }] })
  }
  while (contents.length && contents[contents.length - 1].role === 'user') contents.pop()
  return contents
}

/** Tries each configured model in turn; logs every failure instead of hiding it. */
async function generate(contents: Content[]) {
  const { chatModels } = getChatConfig()
  let lastError: unknown = new Error('No chat models configured')
  for (const model of chatModels) {
    try {
      const res = await getGemini().models.generateContent({
        model,
        contents,
        config: {
          systemInstruction: SYSTEM_INSTRUCTION,
          temperature: 0.2, // low = sticks closely to the sources
          maxOutputTokens: 600,
          // Gemini 2.5 "thinks" before answering by default, and thinking
          // tokens are billed as output. Looking facts up in sources does not
          // need it, so turn it off: faster and cheaper.
          thinkingConfig: { thinkingBudget: 0 },
        },
      })
      const text = res.text?.trim()
      if (!text) {
        throw new Error(`Empty reply (finish reason: ${res.candidates?.[0]?.finishReason ?? 'unknown'})`)
      }
      return { model, text, usage: res.usageMetadata }
    } catch (err) {
      lastError = err
      console.error(`[chat] ${model} failed:`, err instanceof Error ? err.message : err)
    }
  }
  throw lastError
}

function citedNumbers(answer: string, sourceCount: number): number[] {
  const cited = new Set<number>()
  for (const m of answer.matchAll(/\[(\d+)\]/g)) {
    const n = Number(m[1])
    if (n >= 1 && n <= sourceCount) cited.add(n)
  }
  return [...cited].sort((a, b) => a - b)
}

const toSource = (c: RetrievedChunk, i: number): AnswerSource => ({
  n: i + 1,
  title: c.title,
  heading: c.heading,
  source: c.source,
  url: c.url,
  similarity: Math.round(c.similarity * 1000) / 1000,
})

const tokenCounts = (u?: GenerateContentResponseUsageMetadata) => ({
  inputTokens: u?.promptTokenCount ?? 0,
  outputTokens: u?.candidatesTokenCount ?? 0,
  thinkingTokens: u?.thoughtsTokenCount ?? 0,
})

export async function answerQuestion(question: string, history: ChatTurn[] = []): Promise<AnswerResult> {
  const started = Date.now()

  // For follow-ups, also search with the previous question attached, so
  // "what stack did it use?" still finds the project discussed before.
  const previousQuestion = [...history].reverse().find((t) => t.role === 'user')?.text
  const searchTexts = previousQuestion ? [question, `${previousQuestion}\n${question}`] : [question]
  const { matches, belowThreshold } = await retrieve(searchTexts)
  const retrievalMs = Date.now() - started

  const contents: Content[] = [
    ...toGeminiHistory(history),
    { role: 'user', parts: [{ text: buildUserTurn(question, matches) }] },
  ]
  const { model, text, usage } = await generate(contents)
  const totalMs = Date.now() - started

  const retrieved = matches.map(toSource)
  const saidIDontKnow = text.replace(/’/g, "'").toLowerCase().startsWith(I_DONT_KNOW.toLowerCase())
  const cited = saidIDontKnow ? [] : citedNumbers(text, matches.length)

  return {
    answer: text,
    sources: retrieved.filter((s) => cited.includes(s.n)),
    retrieved,
    nearMisses: belowThreshold.map((c, i) => toSource(c, matches.length + i)),
    saidIDontKnow,
    model,
    usage: tokenCounts(usage),
    timings: { retrievalMs, generationMs: totalMs - retrievalMs, totalMs },
  }
}
