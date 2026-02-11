import test from "node:test"
import assert from "node:assert/strict"
import type { JobStatus } from "../../../shared-contracts/src"
import { canTransitionJobStatus } from "../../../shared-contracts/src"
import { transitionJobState, type CallbackStatus, type PersistedJobState } from "./app-state"

type Job = {
  id: string
  status: JobStatus
  attempt: number
  idempotencyKey: string | null
}

type CallbackEvent = {
  jobId: string
  attempt: number
  status: CallbackStatus
}

type Model = {
  jobs: Map<string, Job>
  idempotency: Map<string, string>
  queue: string[]
  callbackInbox: CallbackEvent[]
  callbackState: Map<string, PersistedJobState>
  delivered: Set<string>
  nonces: Set<string>
  transitionLog: Array<{ from: JobStatus; to: JobStatus }>
  nextId: number
}

type Action =
  | { kind: "submit"; idempotencyKey: string | null }
  | { kind: "dequeueStart" }
  | { kind: "completeRunning"; status: "succeeded" | "failed" }
  | { kind: "injectCallback"; jobId: string; attempt: number; status: CallbackStatus; nonce: string }
  | { kind: "processCallbackInbox"; nonce: string }

function initialModel(): Model {
  return {
    jobs: new Map(),
    idempotency: new Map(),
    queue: [],
    callbackInbox: [],
    callbackState: new Map(),
    delivered: new Set(),
    nonces: new Set(),
    transitionLog: [],
    nextId: 1,
  }
}

function cloneModel(model: Model): Model {
  return {
    jobs: new Map([...model.jobs.entries()].map(([k, v]) => [k, { ...v }])),
    idempotency: new Map(model.idempotency),
    queue: [...model.queue],
    callbackInbox: model.callbackInbox.map((e) => ({ ...e })),
    callbackState: new Map([...model.callbackState.entries()].map(([k, v]) => [k, { ...v }])),
    delivered: new Set(model.delivered),
    nonces: new Set(model.nonces),
    transitionLog: model.transitionLog.map((t) => ({ ...t })),
    nextId: model.nextId,
  }
}

function setStatus(model: Model, job: Job, to: JobStatus): void {
  if (!canTransitionJobStatus(job.status, to)) {
    return
  }
  model.transitionLog.push({ from: job.status, to })
  job.status = to
}

function submit(model: Model, idempotencyKey: string | null): void {
  if (idempotencyKey && model.idempotency.has(idempotencyKey)) {
    return
  }

  const id = `job-${model.nextId}`
  model.nextId += 1
  const job: Job = { id, status: "queued", attempt: 0, idempotencyKey }
  model.jobs.set(id, job)
  model.queue.push(id)
  if (idempotencyKey) {
    model.idempotency.set(idempotencyKey, id)
  }
}

function dequeueStart(model: Model): void {
  const jobId = model.queue.shift()
  if (!jobId) {
    return
  }
  const job = model.jobs.get(jobId)
  if (!job) {
    return
  }
  setStatus(model, job, "running")
}

function completeRunning(model: Model, status: "succeeded" | "failed"): void {
  const running = [...model.jobs.values()].find((j) => j.status === "running")
  if (!running) {
    return
  }

  if (!canTransitionJobStatus("running", status)) {
    return
  }

  running.attempt += 1
  setStatus(model, running, status)
  model.callbackInbox.push({ jobId: running.id, attempt: running.attempt, status })
}

function processCallback(model: Model, event: CallbackEvent, nonce: string): void {
  const job = model.jobs.get(event.jobId)
  if (!job) {
    return
  }
  // In the global model, authenticated callbacks may only reference produced attempts.
  if (event.attempt > job.attempt) {
    return
  }

  if (model.nonces.has(nonce)) {
    return
  }
  model.nonces.add(nonce)

  const current = model.callbackState.get(event.jobId) ?? null
  const decision = transitionJobState(current, { job_id: event.jobId, attempt: event.attempt, status: event.status }, "2026-02-11T00:00:00.000Z")

  if (decision.kind === "stale") {
    return
  }

  model.callbackState.set(event.jobId, decision.state)
  model.delivered.add(`${event.jobId}:${event.attempt}`)
}

function processCallbackInbox(model: Model, nonce: string): void {
  const event = model.callbackInbox.shift()
  if (!event) {
    return
  }
  processCallback(model, event, nonce)
}

function applyAction(model: Model, action: Action): void {
  if (action.kind === "submit") {
    submit(model, action.idempotencyKey)
    return
  }
  if (action.kind === "dequeueStart") {
    dequeueStart(model)
    return
  }
  if (action.kind === "completeRunning") {
    completeRunning(model, action.status)
    return
  }
  if (action.kind === "injectCallback") {
    processCallback(model, { jobId: action.jobId, attempt: action.attempt, status: action.status }, action.nonce)
    return
  }
  processCallbackInbox(model, action.nonce)
}

function assertInvariants(model: Model): void {
  // Finite closed codomain.
  for (const job of model.jobs.values()) {
    assert.ok(["queued", "running", "succeeded", "failed"].includes(job.status))
    assert.ok(job.attempt >= 0)
  }

  // Transition legality.
  for (const t of model.transitionLog) {
    assert.equal(canTransitionJobStatus(t.from, t.to), true)
  }

  // Idempotency uniqueness mapping.
  const values = [...model.idempotency.values()]
  assert.equal(new Set(values).size, values.length)

  // Queue only references existing jobs.
  for (const id of model.queue) {
    assert.equal(model.jobs.has(id), true)
  }

  // Callback state monotonicity relative to job attempts.
  for (const [jobId, cb] of model.callbackState.entries()) {
    const job = model.jobs.get(jobId)
    if (job) {
      assert.ok(cb.last_attempt <= job.attempt)
    }
    assert.ok(cb.last_attempt >= 1)
    assert.ok(cb.status === "succeeded" || cb.status === "failed")
  }

  // Delivery markers are unique and non-zero attempt.
  for (const key of model.delivered) {
    const parts = key.split(":")
    assert.equal(parts.length, 2)
    assert.ok(Number(parts[1]) >= 1)
  }
}

const ACTIONS: Action[] = [
  { kind: "submit", idempotencyKey: null },
  { kind: "submit", idempotencyKey: "idem-1" },
  { kind: "submit", idempotencyKey: "idem-1" },
  { kind: "dequeueStart" },
  { kind: "completeRunning", status: "succeeded" },
  { kind: "completeRunning", status: "failed" },
  { kind: "processCallbackInbox", nonce: "n-inbox-1" },
  { kind: "processCallbackInbox", nonce: "n-inbox-1" },
  { kind: "injectCallback", jobId: "job-1", attempt: 1, status: "succeeded", nonce: "n-manual-1" },
  { kind: "injectCallback", jobId: "job-1", attempt: 1, status: "failed", nonce: "n-manual-2" },
  { kind: "injectCallback", jobId: "job-1", attempt: 2, status: "failed", nonce: "n-manual-3" },
]

function explore(model: Model, depth: number): void {
  assertInvariants(model)
  if (depth === 0) {
    return
  }

  for (const action of ACTIONS) {
    const next = cloneModel(model)
    applyAction(next, action)
    assertInvariants(next)
    explore(next, depth - 1)
  }
}

test("global queue+db+callback model preserves invariants in bounded interleavings", () => {
  explore(initialModel(), 4)
})
