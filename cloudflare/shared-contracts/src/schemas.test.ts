import test from "node:test"
import assert from "node:assert/strict"
import {
  canTransitionJobStatus,
  parseCreateJobRequest,
  parsePayloadForType,
  isJobStatus,
  isJobType,
} from "./schemas"

test("job/status domains are finite", () => {
  assert.equal(isJobType("markitdown.convert"), true)
  assert.equal(isJobType("ytdlp.extract"), true)
  assert.equal(isJobType("unknown"), false)

  assert.equal(isJobStatus("queued"), true)
  assert.equal(isJobStatus("running"), true)
  assert.equal(isJobStatus("succeeded"), true)
  assert.equal(isJobStatus("failed"), true)
  assert.equal(isJobStatus("other"), false)
})

test("state transitions are constrained", () => {
  assert.equal(canTransitionJobStatus("queued", "running"), true)
  assert.equal(canTransitionJobStatus("queued", "succeeded"), false)
  assert.equal(canTransitionJobStatus("running", "failed"), true)
  assert.equal(canTransitionJobStatus("running", "queued"), false)
  assert.equal(canTransitionJobStatus("succeeded", "failed"), false)
})

test("payload parser enforces markitdown payload shape", () => {
  const valid = parsePayloadForType("markitdown.convert", {
    filename: "a.pdf",
    contentBase64: "YQ==",
  })
  assert.ok(valid)

  const invalidNoName = parsePayloadForType("markitdown.convert", {
    contentBase64: "YQ==",
  })
  assert.equal(invalidNoName, null)

  const invalidNoContent = parsePayloadForType("markitdown.convert", {
    filename: "a.pdf",
  })
  assert.equal(invalidNoContent, null)
})

test("payload parser enforces ytdlp payload shape", () => {
  const valid = parsePayloadForType("ytdlp.extract", {
    url: "https://example.com/video",
    include_formats: true,
    include_subtitles: false,
  })
  assert.ok(valid)

  const invalidUrl = parsePayloadForType("ytdlp.extract", {
    url: "ftp://example.com/video",
  })
  assert.equal(invalidUrl, null)

  const invalidBool = parsePayloadForType("ytdlp.extract", {
    url: "https://example.com/video",
    include_formats: "yes",
  })
  assert.equal(invalidBool, null)
})

test("createJob parser enforces discriminated union", () => {
  const markitdownReq = parseCreateJobRequest({
    type: "markitdown.convert",
    payload: { filename: "file.pdf", contentBase64: "YQ==" },
    idempotency_key: "id-1",
  })
  assert.equal(markitdownReq.ok, true)

  const ytdlpReq = parseCreateJobRequest({
    type: "ytdlp.extract",
    payload: { url: "https://example.com/v" },
    callback_url: "https://callback.example.com/jobs/1",
  })
  assert.equal(ytdlpReq.ok, true)

  const badType = parseCreateJobRequest({ type: "bad", payload: {} })
  assert.equal(badType.ok, false)

  const badPayload = parseCreateJobRequest({
    type: "ytdlp.extract",
    payload: { filename: "wrong" },
  })
  assert.equal(badPayload.ok, false)

  const badCallback = parseCreateJobRequest({
    type: "ytdlp.extract",
    payload: { url: "https://example.com/v" },
    callback_url: "not-a-url",
  })
  assert.equal(badCallback.ok, false)
})
