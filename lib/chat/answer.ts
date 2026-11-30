/**
 * The core of the assistant: search first, then answer, using tools if needed.
 *
 *   question -> embed -> find closest chunks -> model answers from those only
 *            -> (optional) model calls a tool, server runs it, model answers
 *            -> keep the sources the answer actually cites
 *
 * Tools (lib/chat/tools):
 *   get_github_repos       read-only, live list of public repositories
 *   draft_contact_message  returns a draft to the visitor; never sends anything
 *
 * Used by the /api/chat route and (in Phase 3) by the eval script, so evals
 * test exactly the code visitors use.
 */
import {
  FunctionCallingConfigMode,
  ThinkingLevel,
  type Content,
  type FunctionCall,
  type GenerateContentResponseUsageMetadata,
  type Part,
} from '@google/genai'
import { getChatConfig } from './config'
import { getGemini } from './gemini'
import { I_DONT_KNOW, SYSTEM_INSTRUCTION, buildUserTurn, stripSourceTags } from './prompt'
import { retrieve, type RetrievedChunk } from './retrieve'
import { contactDraftDeclaration, toContactDraft, type ContactDraft } from './tools/contact'
import { GITHUB_REPOS_URL, GITHUB_USER, getGithubRepos, githubReposDeclaration } from './tools/github'

export type { ContactDraft }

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
  similarity: number | null // null for live tool results
}

export interface ToolCallLog {
  name: string
  ok: boolean
}

export interface AnswerResult {
  answer: string
  sources: AnswerSource[] // sources the answer cites (shown to the visitor)
  retrieved: AnswerSource[] // everything handed to the model, cited or not
  nearMisses: AnswerSource[] // closest chunks that fell below the similarity cutoff
  draft: ContactDraft | null // a message for the visitor to review and send
  toolCalls: ToolCallLog[]
  saidIDontKnow: boolean
  model: string
  usage: { inputTokens: number; outputTokens: number; thinkingTokens: number }
  timings: { retrievalMs: number; generationMs: number; totalMs: number }
}

const MAX_HISTORY_TURNS = 6
// How many times the model may call tools before it must answer in words.
const MAX_TOOL_ROUNDS = 2

const TOOLS = [{ functionDeclarations: [githubReposDeclaration, contactDraftDeclaration] }]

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

// A model that takes longer than this is abandoned for the next one. Free-tier
// models are sometimes very slow under heavy demand (50s+ has been seen).
const MODEL_TIMEOUT_MS = 15_000
// After a model reports its quota is used up (429), skip it for a while
// instead of paying for a failed request on every question.
const QUOTA_COOLDOWN_MS = 10 * 60_000
const coolingDown = new Map<string, number>() // model -> time it may be tried again

/**
 * Gemini 2.x switches thinking off with a budget of 0. Newer models reject
 * that and take a level instead; "minimal" is the closest to off.
 */
const thinkingConfigFor = (model: string) =>
  /^gemini-2\./.test(model) ? { thinkingBudget: 0 } : { thinkingLevel: ThinkingLevel.MINIMAL }

/**
 * One model call. Tries each configured model in turn and logs every failure
 * instead of hiding it. With allowTools false the model must reply in words.
 */
async function generate(contents: Content[], allowTools: boolean) {
  const { chatModels, maxAnswerTokens } = getChatConfig()
  let lastError: unknown = new Error('All chat models are out of quota right now')
  for (const model of chatModels) {
    if ((coolingDown.get(model) ?? 0) > Date.now()) continue
    try {
      const res = await getGemini().models.generateContent({
        model,
        contents,
        config: {
          systemInstruction: SYSTEM_INSTRUCTION,
          temperature: 0.2, // low = sticks closely to the sources
          maxOutputTokens: maxAnswerTokens,
          // Gemini models "think" before answering by default, and thinking
          // tokens are billed as output. Looking facts up in sources does not
          // need it, so keep it as low as each model allows: faster and cheaper.
          thinkingConfig: thinkingConfigFor(model),
          abortSignal: AbortSignal.timeout(MODEL_TIMEOUT_MS),
          tools: TOOLS,
          toolConfig: {
            functionCallingConfig: {
              mode: allowTools ? FunctionCallingConfigMode.AUTO : FunctionCallingConfigMode.NONE,
            },
          },
        },
      })
      const calls = res.functionCalls ?? []
      if (!calls.length && !res.text?.trim()) {
        throw new Error(`Empty reply (finish reason: ${res.candidates?.[0]?.finishReason ?? 'unknown'})`)
      }
      return { model, res, calls }
    } catch (err) {
      lastError = err
      if ((err as { status?: number }).status === 429) coolingDown.set(model, Date.now() + QUOTA_COOLDOWN_MS)
      const message = err instanceof Error ? err.message : String(err)
      console.error(`[chat] ${model} failed:`, message.slice(0, 300))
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

function addUsage(total: AnswerResult['usage'], u?: GenerateContentResponseUsageMetadata) {
  total.inputTokens += u?.promptTokenCount ?? 0
  total.outputTokens += u?.candidatesTokenCount ?? 0
  total.thinkingTokens += u?.thoughtsTokenCount ?? 0
}

/**
 * What to search the knowledge base with. For follow-ups, also search with the
 * previous question attached, so "what stack did it use?" still finds the
 * project discussed before.
 */
export function searchTextsFor(question: string, history: ChatTurn[]): string[] {
  const previousQuestion = [...history].reverse().find((t) => t.role === 'user')?.text
  return previousQuestion ? [question, `${previousQuestion}\n${question}`] : [question]
}

export async function answerQuestion(question: string, history: ChatTurn[] = []): Promise<AnswerResult> {
  const started = Date.now()
  const { matches, belowThreshold } = await retrieve(searchTextsFor(question, history))
  const retrievalMs = Date.now() - started

  const sources = matches.map(toSource) // tool results get appended as extra numbered sources
  const toolCalls: ToolCallLog[] = []
  const usage = { inputTokens: 0, outputTokens: 0, thinkingTokens: 0 }
  let draft: ContactDraft | null = null

  /** Runs one tool the model asked for and returns what the model gets back. */
  async function runTool(call: FunctionCall): Promise<Record<string, unknown>> {
    const args = call.args ?? {}
    if (call.name === githubReposDeclaration.name) {
      try {
        const repositories = await getGithubRepos(args)
        let github = sources.find((s) => s.source === `github.com/${GITHUB_USER}`)
        if (!github) {
          github = {
            n: sources.length + 1,
            title: 'GitHub (live)',
            heading: 'Latest public repositories',
            source: `github.com/${GITHUB_USER}`,
            url: GITHUB_REPOS_URL,
            similarity: null,
          }
          sources.push(github)
        }
        toolCalls.push({ name: call.name, ok: true })
        return { cite_as: `[${github.n}]`, repositories }
      } catch (err) {
        console.error('[chat] get_github_repos failed:', err instanceof Error ? err.message : err)
        toolCalls.push({ name: call.name, ok: false })
        return { error: `GitHub could not be reached right now. Suggest visiting ${GITHUB_REPOS_URL}.` }
      }
    }
    if (call.name === contactDraftDeclaration.name) {
      const visitorText = [...history.filter((t) => t.role === 'user').map((t) => t.text), question].join('\n')
      draft = toContactDraft(args, visitorText)
      toolCalls.push({ name: call.name, ok: true })
      return {
        status: 'draft_shown_to_visitor',
        sent: false,
        note: 'Nothing has been sent. The visitor can edit the draft below your reply and press Send, or cancel.',
        missing_fields: (['name', 'email', 'message'] as const).filter((k) => !draft![k]),
      }
    }
    toolCalls.push({ name: call.name ?? 'unknown', ok: false })
    return { error: `Unknown tool: ${call.name}` }
  }

  const contents: Content[] = [
    ...toGeminiHistory(history),
    { role: 'user', parts: [{ text: buildUserTurn(question, matches) }] },
  ]

  let model = ''
  let text = ''
  for (let round = 0; ; round++) {
    const step = await generate(contents, round < MAX_TOOL_ROUNDS)
    model = step.model
    addUsage(usage, step.res.usageMetadata)
    if (!step.calls.length) {
      text = step.res.text?.trim() ?? ''
      break
    }
    // Keep the model's tool request in the conversation, then add the results.
    contents.push(step.res.candidates![0].content!)
    const parts: Part[] = []
    for (const call of step.calls) {
      parts.push({ functionResponse: { id: call.id, name: call.name, response: await runTool(call) } })
    }
    contents.push({ role: 'user', parts })
  }
  const totalMs = Date.now() - started

  const saidIDontKnow = text.replace(/’/g, "'").toLowerCase().startsWith(I_DONT_KNOW.toLowerCase())
  const cited = saidIDontKnow ? [] : citedNumbers(text, sources.length)

  return {
    answer: text,
    sources: sources.filter((s) => cited.includes(s.n)),
    retrieved: sources,
    nearMisses: belowThreshold.map((c, i) => toSource(c, sources.length + i)),
    draft,
    toolCalls,
    saidIDontKnow,
    model,
    usage,
    timings: { retrievalMs, generationMs: totalMs - retrievalMs, totalMs },
  }
}
