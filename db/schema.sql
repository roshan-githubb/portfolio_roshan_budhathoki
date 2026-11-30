-- Knowledge base for the "Ask about me" assistant.
-- `npm run ingest` runs this file before loading content, so it is safe to
-- run repeatedly (everything is IF NOT EXISTS).

-- pgvector adds the `vector` column type and distance operators like <=>.
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS chunks (
  -- Hash of (embedding model, dimensions, source file, link, heading, text).
  -- If none of those change, the id stays the same and ingest skips it.
  id          text PRIMARY KEY,
  source      text NOT NULL,   -- file it came from, e.g. projects/sajiloplay.md
  title       text NOT NULL,   -- document title from the file's frontmatter
  heading     text NOT NULL,   -- section heading(s) the chunk covers
  url         text,            -- where the source chip links to on the site
  content     text NOT NULL,   -- the exact text embedded and shown to the model
  embedding   vector(768) NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- One row per chat request: what was asked, what the bot used to answer, and
-- how long and how much it took. Also the source of truth for rate limiting.
CREATE TABLE IF NOT EXISTS chat_logs (
  id               bigserial PRIMARY KEY,
  created_at       timestamptz NOT NULL DEFAULT now(),
  visitor          text NOT NULL,   -- salted SHA-256 of the IP address; the IP itself is never stored
  status           text NOT NULL,   -- pending | ok | error | rate_limited
  question         text,
  answer           text,
  model            text,
  sources          jsonb,           -- chunks handed to the model, with similarity scores
  cited            int[],           -- which [n] sources the answer cited
  tools            jsonb,           -- tools the model called
  drafted          boolean,         -- a contact draft was shown
  said_idk         boolean,
  latency_ms       int,
  retrieval_ms     int,
  input_tokens     int,
  output_tokens    int,
  thinking_tokens  int,
  cost_usd         numeric(12, 8),  -- estimate at paid-tier prices; null if the model's price is unknown
  error            text
);
CREATE INDEX IF NOT EXISTS chat_logs_visitor_time ON chat_logs (visitor, created_at DESC);
CREATE INDEX IF NOT EXISTS chat_logs_time ON chat_logs (created_at DESC);

-- No vector index on purpose: with a few dozen chunks, comparing the question
-- against every row (exact search) takes well under a millisecond and never
-- misses a match. At tens of thousands of rows you would add an approximate
-- index, trading a little accuracy for speed:
--   CREATE INDEX ON chunks USING hnsw (embedding vector_cosine_ops);
