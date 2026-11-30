---
title: Ledgerproof (payments ledger API)
type: project
url: https://github.com/roshan-githubb/ledgerproof
pack: false
---

# Ledgerproof: Multi-Tenant Payments Ledger API

## Overview

Ledgerproof is a multi-tenant payments ledger API that Roshan built and published on GitHub (github.com/roshan-githubb/ledgerproof). Businesses use it to hold money for their customers, such as wallet balances, credits, payouts and refunds, without losing, duplicating or leaking a single minor unit. It was built to show design, judgment and proof: a written plan before code, decision records, and a test for every correctness claim.

## Correctness guarantees

- No overdraft under concurrency: row locks (SELECT ... FOR UPDATE) plus a database CHECK constraint, with accounts always locked in id order so transfers never deadlock.
- Retries never move money twice: an idempotency key with a request hash, an advisory lock and a unique constraint.
- A crash halfway leaves nothing behind: one database transaction per transfer.
- Tenants cannot see or move each other's money: Postgres row-level security, a non-owner database role and composite foreign keys.
- Money is never created or destroyed (each transfer is one zero-sum row), amounts are exact (bigint minor units sent as strings), and history is append-only.
- Every test is itself checked by a mutation script that deliberately breaks each guarantee (11 deliberate bugs) and expects the matching test to fail. Tests run against real PostgreSQL, and GitHub Actions CI runs typecheck, build, tests and the mutation check on every push.

## AI assistant

Ledgerproof includes an AI assistant that answers plain-language questions like "What's Sita's balance?" using Claude through read-only tools. The model cannot type a number itself: it writes placeholders, the server rejects any answer containing a digit the model typed, and fills each placeholder with the exact value read from the database. The assistant runs in read-only transactions and can be scoped to a single customer account. Its safety rules, including prompt-injection cases, are tested with a scripted fake model; it has not yet been measured against the real model.

## Performance work

Every top-up moves money out of a tenant's single funding account, which made that row a hot spot. Load tests with k6 showed 95% of database waits were row-lock waits. Roshan rejected a cheap fix (locking it last) after measuring it was worse, and instead stopped caching the funding account's balance so its row is never locked. Across two runs, throughput rose from about 456-472 to 721-811 top-ups per second and p95 latency fell from about 379-401 ms to 44-50 ms (laptop measurements comparing versions, not production capacity).

## Tech stack

TypeScript, Node.js, Fastify, PostgreSQL (row-level security, advisory locks), the Claude API, k6 load testing, Testcontainers and GitHub Actions.
