import { GoogleGenAI } from '@google/genai'
import { EMBEDDING_DIMENSIONS, getChatConfig } from './config'

let client: GoogleGenAI | null = null

/** Shared Gemini client. The API key is only ever read on the server. */
export function getGemini(): GoogleGenAI {
  const { geminiApiKey } = getChatConfig()
  if (!geminiApiKey) throw new Error('GEMINI_API_KEY is not set')
  // v1beta: SDK v3 defaults to the v1 API, which rejects system instructions
  // ("Developer instruction is not enabled for api version v1").
  client ??= new GoogleGenAI({ apiKey: geminiApiKey, apiVersion: 'v1beta' })
  return client
}

/**
 * Documents and questions are embedded slightly differently: the model is
 * told which side of the search each text is on, which improves matching.
 */
export type EmbeddingTask = 'RETRIEVAL_DOCUMENT' | 'RETRIEVAL_QUERY'

/**
 * Turns each text into an embedding: a list of 768 numbers that captures its
 * meaning, so texts about similar things end up close together. All texts go
 * in one request (the SDK batches them).
 */
export async function embedTexts(texts: string[], taskType: EmbeddingTask): Promise<number[][]> {
  if (texts.length === 0) return []
  const { embeddingModel } = getChatConfig()
  const res = await getGemini().models.embedContent({
    model: embeddingModel,
    contents: texts,
    config: { taskType, outputDimensionality: EMBEDDING_DIMENSIONS },
  })
  const vectors = (res.embeddings ?? []).map((e) => e.values ?? [])
  if (vectors.length !== texts.length || vectors.some((v) => v.length !== EMBEDDING_DIMENSIONS)) {
    throw new Error(
      `Expected ${texts.length} embeddings of ${EMBEDDING_DIMENSIONS} numbers, ` +
        `got ${vectors.length} (${vectors.map((v) => v.length).join(', ')})`
    )
  }
  return vectors
}
