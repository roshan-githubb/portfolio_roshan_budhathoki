# Chatbot knowledge base

These markdown files are the **only** things the "Ask about me" assistant knows.
`npm run ingest` splits them into chunks, turns each chunk into an embedding and
stores it in Postgres. When a visitor asks a question, the closest chunks are
retrieved and the model must answer from them (or say "I don't know").

This README is skipped by the ingest script.

## Format

```md
---
title: Short name shown on the source chip
type: project | experience | profile
url: /#projects          # where the chip links to on the site
pack: false              # optional: one chunk per section (for unrelated sections)
---

# Heading (ignored, the title above is used)

## Section
Text...
```

- Split content into `##` sections. Each section stays together in one chunk
  when it fits, so keep related facts under the same heading.
- Write in the third person ("Roshan built..."), the way the assistant talks.
- `<!-- TODO: ... -->` comments are removed before ingesting, so use them for
  notes to yourself.
- After editing, run `npm run ingest`. Unchanged chunks are skipped, so it is
  cheap to re-run.
