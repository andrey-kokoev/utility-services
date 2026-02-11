import test from "node:test"
import assert from "node:assert/strict"
import { buildCallbackPayload, buildTerminalCallbackPayload, type TerminalRow } from "./terminal-callback"

test("buildCallbackPayload creates uniform callback payload", () => {
  const payload = buildCallbackPayload(
    {
      job_id: "job-1",
      type: "ytdlp.extract",
      status: "succeeded",
      attempt: 1,
      result: { ok: true },
      error: null,
    },
    "2026-02-11T00:00:00.000Z",
  )

  assert.equal(payload.job_id, "job-1")
  assert.equal(payload.status, "succeeded")
  assert.equal(payload.attempt, 1)
  assert.deepEqual(payload.result, { ok: true })
  assert.equal(payload.error, null)
})

test("buildTerminalCallbackPayload parses valid persisted JSON", () => {
  const row: TerminalRow = {
    job_id: "job-1",
    type: "ytdlp.extract",
    status: "failed",
    result_json: '{"ok":false}',
    error_json: '{"message":"boom"}',
    attempt: 2,
  }

  const payload = buildTerminalCallbackPayload(row, "2026-02-11T00:00:00.000Z")
  assert.equal(payload.job_id, "job-1")
  assert.equal(payload.status, "failed")
  assert.equal(payload.attempt, 2)
  assert.deepEqual(payload.result, { ok: false })
  assert.deepEqual(payload.error, { message: "boom" })
})

test("buildTerminalCallbackPayload tolerates invalid persisted JSON", () => {
  const row: TerminalRow = {
    job_id: "job-1",
    type: "markitdown.convert",
    status: "succeeded",
    result_json: "{invalid",
    error_json: "{invalid",
    attempt: 1,
  }

  const payload = buildTerminalCallbackPayload(row, "2026-02-11T00:00:00.000Z")
  assert.equal(payload.job_id, "job-1")
  assert.equal(payload.status, "succeeded")
  assert.equal(payload.attempt, 1)
  assert.equal(payload.result, null)
  assert.equal(payload.error, null)
})
