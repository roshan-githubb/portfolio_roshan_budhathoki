import { Pool } from 'pg'
import { getChatConfig } from './config'

// One connection pool per server instance. In development, Next.js hot reload
// re-runs modules on every edit, so the pool lives on globalThis to avoid
// opening a fresh set of connections each time.
const globalForPg = globalThis as unknown as { chatPool?: Pool }

export function getPool(): Pool {
  if (!globalForPg.chatPool) {
    const { databaseUrl } = getChatConfig()
    if (!databaseUrl) throw new Error('DATABASE_URL is not set')
    globalForPg.chatPool = new Pool({
      connectionString: databaseUrl,
      max: 3, // serverless functions handle one request at a time
      idleTimeoutMillis: 10_000,
    })
  }
  return globalForPg.chatPool
}

/** pgvector accepts a vector written as text, e.g. '[0.12,-0.5,0.33]'. */
export function toPgVector(values: number[]): string {
  return `[${values.join(',')}]`
}
