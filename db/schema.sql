-- Knowledge base for the "Ask about me" assistant.
-- `npm run ingest` runs this file before loading content, so it is safe to
-- run repeatedly (everything is IF NOT EXISTS).

-- pgvector adds the `vector` column type and distance operators like <=>.
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS chunks (
  -- Hash of (embedding model, dimensions, source file, chunk text). If none of
  -- those change, the id stays the same and ingest skips re-embedding it.
  id          text PRIMARY KEY,
  source      text NOT NULL,   -- file it came from, e.g. projects/sajiloplay.md
  title       text NOT NULL,   -- document title from the file's frontmatter
  heading     text NOT NULL,   -- section heading(s) the chunk covers
  url         text,            -- where the source chip links to on the site
  content     text NOT NULL,   -- the exact text embedded and shown to the model
  embedding   vector(768) NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- No vector index on purpose: with a few dozen chunks, comparing the question
-- against every row (exact search) takes well under a millisecond and never
-- misses a match. At tens of thousands of rows you would add an approximate
-- index, trading a little accuracy for speed:
--   CREATE INDEX ON chunks USING hnsw (embedding vector_cosine_ops);
