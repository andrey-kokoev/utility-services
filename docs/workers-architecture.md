# Workers Architecture

## Components

- `gateway-worker`: sync proxy + async job submission/status read.
- `consumer-worker`: Queue consumer that runs jobs against utility backends.
- `callback-worker`: receives signed completion callbacks, enforces callback-state invariants, and forwards state to an optional sink.
- `shared-contracts`: common request/response/job types + transition rules + shared HMAC helpers.
- `migrations/d1/0001_jobs.sql`: jobs persistence schema with invariant checks.

## Invariant Matrix

- Invariant: Closed job type set.
  - Enforced by: `cloudflare/shared-contracts/src/schemas.ts` (`JOB_TYPES`, parser), `migrations/d1/0001_jobs.sql` (`CHECK type IN ...`).
- Invariant: Closed job status set.
  - Enforced by: `cloudflare/shared-contracts/src/schemas.ts` (`JOB_STATUSES`), `migrations/d1/0001_jobs.sql` (`CHECK status IN ...`).
- Invariant: Legal transitions only (`queued -> running -> terminal`).
  - Enforced by: `canTransitionJobStatus` in `cloudflare/shared-contracts/src/schemas.ts`; guarded `UPDATE ... WHERE status = ...` in `cloudflare/consumer-worker/src/handlers/process-job.ts`.
- Invariant: Payload must match job type.
  - Enforced by: `parseCreateJobRequest` and `parsePayloadForType` in `cloudflare/shared-contracts/src/schemas.ts`; reused in gateway and consumer.
- Invariant: Idempotency key uniqueness.
  - Enforced by: unique partial index `idx_jobs_idempotency` in `migrations/d1/0001_jobs.sql` and lookup in `cloudflare/gateway-worker/src/lib/idempotency.ts`.
- Invariant: Trusted ingress on internal worker routes.
  - Enforced by: optional bearer gate (`GATEWAY_BEARER_TOKEN`) in `cloudflare/gateway-worker/src/lib/auth.ts`.
- Invariant: Callback authenticity + anti-replay.
  - Enforced by: HMAC + timestamp + nonce verification in `cloudflare/callback-worker/src/lib/verify-signature.ts` (keyed by `UNIFIED_SERVICE_TOKEN`) and nonce cache in `CALLBACK_REPLAY_KV`. Unsigned callbacks are rejected by default unless `ALLOW_UNSIGNED_CALLBACKS=true`.
- Invariant: Callback state monotonicity by attempt.
  - Enforced by: `transitionJobState` and `applyCallbackState` in `cloudflare/callback-worker/src/lib/app-state.ts` (`applied|duplicate|stale` outcomes).
- Invariant: Callback side effects are delivered at most once per `job_id+attempt`.
  - Enforced by: delivery markers in `CALLBACK_STATE_KV` via `cloudflare/callback-worker/src/lib/delivery.ts`; duplicate callbacks can complete previously undelivered forwarding.
- Invariant: Bounded execution effects.
  - Enforced by: fetch timeout (`MAX_BACKEND_TIMEOUT_MS`) and bounded queue retries (`MAX_JOB_ATTEMPTS`) in `cloudflare/consumer-worker`.
- Invariant: Callback dispatch is retryable after terminal job persistence.
  - Enforced by: terminal-state callback resend path in `cloudflare/consumer-worker/src/handlers/process-job.ts`.
  - Regression-covered by: `cloudflare/consumer-worker/src/handlers/terminal-callback.test.ts`.
- Invariant: Queue/callback interleavings preserve core invariants in bounded traces.
  - Enforced by: executable model exploration in `cloudflare/callback-worker/src/lib/interleaving-model.test.ts`.
- Invariant: Global queue + DB + callback composition preserves invariants in bounded traces.
  - Enforced by: executable system model exploration in `cloudflare/callback-worker/src/lib/system-model.test.ts`.

## Remaining Gaps

- Extend bounded interleaving depth and action space; optionally add model extraction to a separate formal spec language.
- Add correlation IDs across gateway, queue, consumer, and callback logs.
- Add DLQ wiring and alerting policy for exhausted queue attempts.
