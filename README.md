# Utility Services

Small, single-purpose services that complement Cloudflare Workers.

## Services

- `services/markitdown-service` - DOCX/PDF/etc to Markdown conversion via MarkItDown.
- `services/yt-dlp-service` - URL media metadata extraction via yt-dlp.

## Conventions

- Each service is deployable independently.
- `UNIFIED_SERVICE_TOKEN` (optional) protects endpoints via `Authorization: Bearer <token>`.
- Health endpoint: `/healthz`.

## Interaction Architecture

Precise architecture name: **Queue-backed, event-driven workflow orchestration layer with callback completion semantics**.

```mermaid
sequenceDiagram
  autonumber
  participant A as App Worker
  participant G as Gateway Worker (Service Binding target)
  participant Q as Cloudflare Queue
  participant C as Queue Consumer Worker
  participant U as Utility Service (markitdown / yt-dlp)
  participant S as Job Store (D1/KV/R2)
  participant W as Callback Worker

  Note over A,G: Synchronous path (fast operations)
  A->>G: Service Binding request
  G->>U: fetch + Authorization: Bearer UNIFIED_SERVICE_TOKEN
  U-->>G: response
  G-->>A: response

  Note over A,W: Asynchronous path (slow/sleeping backends)
  A->>G: submit job + callback target
  G->>Q: enqueue job
  G-->>A: 202 Accepted + job_id
  Q-->>C: deliver job
  C->>U: execute request (retries/backoff)
  U-->>C: result / error
  C->>S: persist status/result
  C->>W: POST callback(job_id, status, result, signature)
  W-->>C: 2xx ack
  A->>G: GET /jobs/:id (fallback/poll)
  G->>S: read status/result
  S-->>G: job state
  G-->>A: job state/result
```

## Worker Scaffold

- `cloudflare/gateway-worker` - sync proxy + async job API (`POST /jobs`, `GET /jobs/:id`)
- `cloudflare/consumer-worker` - queue consumer for backend execution and callback dispatch
- `cloudflare/callback-worker` - callback receiver with HMAC + replay protection, monotonic state handling, and optional state-sink forwarding
- `cloudflare/shared-contracts` - shared request/job TypeScript contracts
- `migrations/d1/0001_jobs.sql` - initial D1 schema for job persistence
- `docs/workers-architecture.md` - invariant matrix and hardening checklist

## Railway Config

- `services/markitdown-service/railway.toml` - Railway build/deploy defaults for `markitdown-service`
- `services/yt-dlp-service/railway.toml` - Railway build/deploy defaults for `yt-dlp-service`
