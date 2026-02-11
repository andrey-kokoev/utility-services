import test from "node:test"
import assert from "node:assert/strict"
import type { JobStatus } from "../../../shared-contracts/src"
import { canTransitionJobStatus } from "../../../shared-contracts/src"
import { transitionJobState, type PersistedJobState } from "./app-state"

type Model = {
  jobStatus: JobStatus
  processAttempt: number
  callbackState: PersistedJobState | null
  deliveredAttempts: Set<number>
  usedNonces: Set<string>
  lastCallbackAttemptSeen: number
}

type Action =
  | { kind: "start" }
  | { kind: "complete"; status: "succeeded" | "failed" }
  | { kind: "callback"; attempt: number; status: "succeeded" | "failed"; nonce: string }

function initialModel(): Model {
  return {
    jobStatus: "queued",
    processAttempt: 0,
    callbackState: null,
    deliveredAttempts: new Set<number>(),
    usedNonces: new Set<string>(),
    lastCallbackAttemptSeen: 0,
  }
}

function cloneModel(model: Model): Model {
  return {
    jobStatus: model.jobStatus,
    processAttempt: model.processAttempt,
    callbackState: model.callbackState ? { ...model.callbackState } : null,
    deliveredAttempts: new Set(model.deliveredAttempts),
    usedNonces: new Set(model.usedNonces),
    lastCallbackAttemptSeen: model.lastCallbackAttemptSeen,
  }
}

function applyAction(model: Model, action: Action): void {
  if (action.kind === "start") {
    if (canTransitionJobStatus(model.jobStatus, "running")) {
      model.jobStatus = "running"
    }
    return
  }

  if (action.kind === "complete") {
    if (model.jobStatus === "running" && canTransitionJobStatus("running", action.status)) {
      model.jobStatus = action.status
      model.processAttempt += 1
    }
    return
  }

  if (model.usedNonces.has(action.nonce)) {
    // Replay rejected before state transition.
    return
  }
  model.usedNonces.add(action.nonce)

  const now = "2026-02-11T00:00:00.000Z"
  const decision = transitionJobState(
    model.callbackState,
    { job_id: "job-1", attempt: action.attempt, status: action.status },
    now,
  )

  if (decision.kind === "applied") {
    model.callbackState = decision.state
    model.lastCallbackAttemptSeen = Math.max(model.lastCallbackAttemptSeen, decision.state.last_attempt)
    model.deliveredAttempts.add(action.attempt)
    return
  }

  if (decision.kind === "duplicate") {
    model.deliveredAttempts.add(action.attempt)
    return
  }

  // stale: no state update, no delivery
}

function validateInvariants(model: Model): void {
  assert.ok(model.processAttempt >= 0)

  if (model.callbackState) {
    assert.ok(model.callbackState.last_attempt >= 1)
    assert.ok(model.callbackState.last_attempt >= model.lastCallbackAttemptSeen)
    assert.ok(model.callbackState.status === "succeeded" || model.callbackState.status === "failed")
  }

  for (const attempt of model.deliveredAttempts) {
    assert.ok(attempt >= 1)
    if (model.callbackState) {
      assert.ok(attempt <= model.callbackState.last_attempt)
    }
  }

  // Job transition codomain is finite and closed.
  assert.ok(["queued", "running", "succeeded", "failed"].includes(model.jobStatus))
}

const ACTIONS: Action[] = [
  { kind: "start" },
  { kind: "complete", status: "succeeded" },
  { kind: "complete", status: "failed" },
  { kind: "callback", attempt: 1, status: "succeeded", nonce: "n1" },
  { kind: "callback", attempt: 1, status: "succeeded", nonce: "n1" },
  { kind: "callback", attempt: 1, status: "succeeded", nonce: "n2" },
  { kind: "callback", attempt: 2, status: "failed", nonce: "n3" },
  { kind: "callback", attempt: 1, status: "failed", nonce: "n4" },
]

function explore(model: Model, depth: number): void {
  validateInvariants(model)
  if (depth === 0) {
    return
  }

  for (const action of ACTIONS) {
    const next = cloneModel(model)
    applyAction(next, action)
    validateInvariants(next)
    explore(next, depth - 1)
  }
}

test("interleaving model preserves invariants across bounded action sequences", () => {
  explore(initialModel(), 5)
})
