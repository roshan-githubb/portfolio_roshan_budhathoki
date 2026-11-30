/**
 * Estimated cost of one answer, in US dollars, at Gemini's paid ("Standard")
 * text prices. On the free tier the real bill is $0; this shows what the same
 * traffic would cost with billing turned on, so cost can be tracked per
 * question before it ever matters.
 *
 * Prices are USD per 1 million tokens, from aistudio.google.com/docs/pricing
 * (checked 2026-12-01). The 3.x rows were read verbatim; the 2.5 rows came
 * from a summary of the page, so treat them as approximate. Thinking tokens
 * are billed as output. Models not listed return null instead of a guess.
 * Add or override prices with GEMINI_PRICES='{"model":{"input":0.1,"output":0.4}}'.
 */

type Price = { input: number; output: number }

const DEFAULT_PRICES: Record<string, Price> = {
  'gemini-3.5-flash-lite': { input: 0.3, output: 2.5 },
  'gemini-3.1-flash-lite': { input: 0.25, output: 1.5 },
  'gemini-2.5-flash-lite': { input: 0.1, output: 0.4 },
  'gemini-2.5-flash': { input: 0.3, output: 2.5 },
}

function prices(): Record<string, Price> {
  try {
    return { ...DEFAULT_PRICES, ...(JSON.parse(process.env.GEMINI_PRICES || '{}') as Record<string, Price>) }
  } catch {
    return DEFAULT_PRICES
  }
}

export function estimateCostUsd(
  model: string,
  usage: { inputTokens: number; outputTokens: number; thinkingTokens: number }
): number | null {
  const price = prices()[model]
  if (!price) return null
  const cost =
    (usage.inputTokens * price.input + (usage.outputTokens + usage.thinkingTokens) * price.output) / 1_000_000
  return Math.round(cost * 1e8) / 1e8
}
