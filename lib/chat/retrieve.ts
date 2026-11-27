import { getChatConfig } from './config'
import { getPool, toPgVector } from './db'
import { embedTexts } from './gemini'

export interface RetrievedChunk {
  id: string
  source: string
  title: string
  heading: string
  url: string | null
  content: string
  similarity: number // 0 to 1, higher = closer in meaning
}

export interface Retrieval {
  matches: RetrievedChunk[] // close enough to hand to the model
  belowThreshold: RetrievedChunk[] // nearest misses, kept for logging and tuning
}

/**
 * Finds the chunks closest in meaning to the search text.
 *
 * Accepts one or two search texts. For a follow-up question ("what stack did
 * it use?") the caller also passes the previous question combined with the
 * new one; each chunk is then scored by whichever text it matches best.
 */
export async function retrieve(searchTexts: string[]): Promise<Retrieval> {
  const { topK, minSimilarity } = getChatConfig()
  const vectors = await embedTexts(searchTexts.slice(0, 2), 'RETRIEVAL_QUERY')
  const [first, second = first] = vectors.map(toPgVector)

  // <=> is pgvector's cosine distance: 0 means same direction (same meaning),
  // so 1 - distance is a similarity score. With a few dozen rows Postgres
  // simply compares against every chunk (see db/schema.sql).
  const { rows } = await getPool().query<RetrievedChunk>(
    `SELECT id, source, title, heading, url, content,
            1 - LEAST(embedding <=> $1::vector, embedding <=> $2::vector) AS similarity
       FROM chunks
      ORDER BY similarity DESC
      LIMIT $3`,
    [first, second, topK]
  )

  return {
    matches: rows.filter((r) => r.similarity >= minSimilarity),
    belowThreshold: rows.filter((r) => r.similarity < minSimilarity),
  }
}
