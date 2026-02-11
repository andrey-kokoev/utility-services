import test from "node:test"
import assert from "node:assert/strict"
import { applyCallbackState, transitionJobState, type PersistedJobState } from "./app-state"

class MemoryKV {
  private data = new Map<string, string>()

  async get(key: string): Promise<string | null> {
    return this.data.get(key) ?? null
  }

  async put(key: string, value: string): Promise<void> {
    this.data.set(key, value)
  }
}

test("transition applies first callback", () => {
  const now = "2026-02-11T00:00:00.000Z"
  const result = transitionJobState(null, { job_id: "j1", attempt: 1, status: "succeeded" }, now)
  assert.equal(result.kind, "applied")
  assert.equal(result.state.last_attempt, 1)
  assert.equal(result.state.status, "succeeded")
})

test("transition handles duplicate and stale callbacks", () => {
  const current: PersistedJobState = {
    job_id: "j1",
    last_attempt: 2,
    status: "failed",
    updated_at: "2026-02-11T00:00:00.000Z",
  }

  const duplicate = transitionJobState(current, { job_id: "j1", attempt: 2, status: "failed" }, "2026-02-11T00:01:00.000Z")
  assert.equal(duplicate.kind, "duplicate")

  const staleLower = transitionJobState(current, { job_id: "j1", attempt: 1, status: "succeeded" }, "2026-02-11T00:01:00.000Z")
  assert.equal(staleLower.kind, "stale")

  const staleConflict = transitionJobState(current, { job_id: "j1", attempt: 2, status: "succeeded" }, "2026-02-11T00:01:00.000Z")
  assert.equal(staleConflict.kind, "stale")
})

test("applyCallbackState persists applied transitions", async () => {
  const kv = new MemoryKV() as unknown as KVNamespace

  const first = await applyCallbackState(kv, { job_id: "j1", attempt: 1, status: "failed" }, "2026-02-11T00:00:00.000Z")
  assert.equal(first.kind, "applied")

  const second = await applyCallbackState(kv, { job_id: "j1", attempt: 1, status: "failed" }, "2026-02-11T00:01:00.000Z")
  assert.equal(second.kind, "duplicate")

  const third = await applyCallbackState(kv, { job_id: "j1", attempt: 2, status: "succeeded" }, "2026-02-11T00:02:00.000Z")
  assert.equal(third.kind, "applied")
  assert.equal(third.state.last_attempt, 2)
  assert.equal(third.state.status, "succeeded")
})

test("transition rejects non-initial and skipped attempts", () => {
  const fromEmpty = transitionJobState(null, { job_id: "j1", attempt: 2, status: "succeeded" }, "2026-02-11T00:00:00.000Z")
  assert.equal(fromEmpty.kind, "stale")

  const current: PersistedJobState = {
    job_id: "j1",
    last_attempt: 1,
    status: "succeeded",
    updated_at: "2026-02-11T00:00:00.000Z",
  }

  const skipped = transitionJobState(current, { job_id: "j1", attempt: 3, status: "failed" }, "2026-02-11T00:01:00.000Z")
  assert.equal(skipped.kind, "stale")
})
