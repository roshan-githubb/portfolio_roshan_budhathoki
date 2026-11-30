/**
 * Loads /content into the chatbot's knowledge base.
 *
 *   npm run ingest                         chunk, embed new chunks, sync Postgres
 *   npm run ingest -- --dry-run            print the chunks only (no API key or DB needed)
 *   npm run ingest -- --dry-run --verbose  ...and print each chunk's full text
 *
 * Re-running is cheap: a chunk's id is a hash of its text (plus the embedding
 * model), so only new or edited chunks are sent for embedding, and chunks
 * whose text no longer exists are deleted.
 */
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { chunkDoc, parseDoc, type Chunk } from '../lib/chat/chunk'
import { EMBEDDING_DIMENSIONS, getChatConfig, missingChatConfig } from '../lib/chat/config'
import { getPool, toPgVector } from '../lib/chat/db'
import { embedTexts } from '../lib/chat/gemini'

const ROOT = process.cwd()
const CONTENT_DIR = path.join(ROOT, 'content')
const BATCH_SIZE = 50 // texts per embedding request

const args = new Set(process.argv.slice(2))
const dryRun = args.has('--dry-run')
const verbose = args.has('--verbose')

// Same files Next.js reads, .env.local first so it wins over .env.
function loadEnv() {
  for (const file of ['.env.local', '.env']) {
    try {
      process.loadEnvFile(path.join(ROOT, file))
    } catch {
      // File does not exist: fine.
    }
  }
}

function listMarkdown(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true })
    .flatMap((entry) => {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) return listMarkdown(full)
      return entry.name.endsWith('.md') && entry.name !== 'README.md' ? [full] : []
    })
    .sort()
}

type ChunkWithId = Chunk & { id: string }

function loadChunks(embeddingModel: string): ChunkWithId[] {
  const byId = new Map<string, ChunkWithId>()
  for (const file of listMarkdown(CONTENT_DIR)) {
    const source = path.relative(CONTENT_DIR, file).split(path.sep).join('/')
    const doc = parseDoc(source, readFileSync(file, 'utf8'))
    for (const chunk of chunkDoc(doc)) {
      const id = createHash('sha256')
        // Everything stored for a chunk is part of its id, so editing any of
        // it (even just the link) replaces the row on the next ingest.
        .update(
          [embeddingModel, EMBEDDING_DIMENSIONS, chunk.source, chunk.url ?? '', chunk.heading, chunk.content].join('\n')
        )
        .digest('hex')
        .slice(0, 32)
      byId.set(id, { ...chunk, id })
    }
  }
  return [...byId.values()]
}

/** Retries rate-limit (429) and temporary server errors with a growing wait. */
async function withRetry<T>(fn: () => Promise<T>, attempts = 4): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await fn()
    } catch (err) {
      const status = (err as { status?: number }).status
      const retryable = status === 429 || (status !== undefined && status >= 500)
      if (!retryable || i >= attempts) throw err
      const waitMs = 2000 * 2 ** (i - 1)
      console.warn(`  Gemini returned ${status}, retrying in ${waitMs / 1000}s...`)
      await new Promise((r) => setTimeout(r, waitMs))
    }
  }
}

async function main() {
  loadEnv()
  const config = getChatConfig()
  const chunks = loadChunks(config.embeddingModel)
  const files = new Set(chunks.map((c) => c.source)).size

  if (dryRun) {
    for (const c of chunks) {
      console.log(`${c.source.padEnd(42)} ${String(c.words).padStart(4)} words  ${c.heading}`)
      if (verbose) console.log(`\n${c.content}\n${'-'.repeat(80)}`)
    }
    const words = chunks.map((c) => c.words)
    console.log(
      `\n${chunks.length} chunks from ${files} files ` +
        `(${Math.min(...words)}-${Math.max(...words)} words each). Dry run: nothing was sent or saved.`
    )
    return
  }

  const missing = missingChatConfig()
  if (missing.length) {
    console.error(`Missing ${missing.join(' and ')}. Add them to .env.local (see .env.example).`)
    process.exit(1)
  }

  const pool = getPool()
  try {
    await pool.query(readFileSync(path.join(ROOT, 'db', 'schema.sql'), 'utf8'))

    const { rows } = await pool.query<{ id: string }>('SELECT id FROM chunks')
    const existing = new Set(rows.map((r) => r.id))
    const toAdd = chunks.filter((c) => !existing.has(c.id))

    console.log(
      `${chunks.length} chunks from ${files} files: ${chunks.length - toAdd.length} unchanged, ` +
        `${toAdd.length} to embed with ${config.embeddingModel}.`
    )

    // Embed before opening the transaction, so a slow or failed API call never
    // leaves the table half updated.
    const vectors: number[][] = []
    for (let i = 0; i < toAdd.length; i += BATCH_SIZE) {
      const batch = toAdd.slice(i, i + BATCH_SIZE)
      vectors.push(...(await withRetry(() => embedTexts(batch.map((c) => c.content), 'RETRIEVAL_DOCUMENT'))))
      console.log(`  embedded ${Math.min(i + BATCH_SIZE, toAdd.length)}/${toAdd.length}`)
    }

    // Insert new chunks and delete stale ones in one transaction, so the
    // live bot sees either the old knowledge base or the new one, never a mix.
    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      for (let i = 0; i < toAdd.length; i++) {
        const c = toAdd[i]
        await client.query(
          `INSERT INTO chunks (id, source, title, heading, url, content, embedding)
           VALUES ($1, $2, $3, $4, $5, $6, $7::vector)
           ON CONFLICT (id) DO NOTHING`,
          [c.id, c.source, c.title, c.heading, c.url, c.content, toPgVector(vectors[i])]
        )
      }
      const removed = await client.query('DELETE FROM chunks WHERE NOT (id = ANY($1::text[]))', [
        chunks.map((c) => c.id),
      ])
      await client.query('COMMIT')
      console.log(`Done: ${toAdd.length} added, ${removed.rowCount ?? 0} removed, ${chunks.length} total.`)
    } catch (err) {
      await client.query('ROLLBACK')
      throw err
    } finally {
      client.release()
    }
  } finally {
    await pool.end()
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
