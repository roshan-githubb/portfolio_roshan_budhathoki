---
title: AI portfolio assistant (this chatbot)
type: project
url: /#ai-assistant
---

# AI Portfolio Assistant

## Overview

The "Ask about me" assistant on this site is an AI engineering project Roshan built. It answers visitors' questions about him using retrieval-augmented generation (RAG) over his own content, shows the sources behind every answer, and says "I don't know" when the answer is not in his content.

## How it works

- Markdown files about his résumé, jobs and projects are split into chunks, turned into embeddings with Gemini (gemini-embedding-001, 768 dimensions) and stored in Postgres with pgvector on Neon.
- Each question is embedded, the closest chunks above a similarity cutoff are retrieved, and a Gemini Flash-Lite model answers only from them, citing numbered sources.
- Tools: a read-only tool that fetches his latest public GitHub repositories live, and a contact tool that only drafts a message. The visitor reviews the draft and must press Send themselves.

## Quality and safety

- An eval set of 25 questions (normal questions, questions the content cannot answer, off-topic requests and prompt-injection attempts) runs with `npm run eval` and saves scores so runs can be compared over time.
- Guardrails: API keys stay on the server, per-visitor rate limits, a 500-character question limit, a capped answer length, and a log of every question with its sources, response time and token cost.

## Tech stack

Next.js 15 (App Router), TypeScript, Google Gemini API (@google/genai), Postgres with pgvector on Neon, and Vercel.

<!-- TODO: Add a link to the source code folder on GitHub once you are happy to show it, and one lesson you learned building it. -->
