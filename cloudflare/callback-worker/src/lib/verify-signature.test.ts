import test from "node:test"
import assert from "node:assert/strict"
import { verifySignedCallback } from "./verify-signature"

class MemoryKV {
  private data = new Map<string, string>()

  async get(key: string): Promise<string | null> {
    return this.data.get(key) ?? null
  }

  async put(key: string, value: string): Promise<void> {
    this.data.set(key, value)
  }
}

async function sign(secret: string, payload: string): Promise<string> {
  const enc = new TextEncoder()
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  )
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(payload))
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("")
}

test("verifySignedCallback accepts valid signature and rejects replay", async () => {
  const replayKv = new MemoryKV() as unknown as KVNamespace
  const env = {
    CALLBACK_SIGNING_SECRET: "test-secret",
    CALLBACK_REPLAY_KV: replayKv,
    CALLBACK_STATE_KV: replayKv,
    CALLBACK_MAX_SKEW_MS: "300000",
  }

  const rawBody = JSON.stringify({ job_id: "j1", attempt: 1, status: "succeeded" })
  const ts = String(Date.now())
  const nonce = "nonce-1"
  const signature = await sign(env.CALLBACK_SIGNING_SECRET, `${ts}.${nonce}.${rawBody}`)

  const first = await verifySignedCallback(env, rawBody, signature, ts, nonce)
  assert.deepEqual(first, { ok: true })

  const second = await verifySignedCallback(env, rawBody, signature, ts, nonce)
  assert.equal(second.ok, false)
  if (!second.ok) {
    assert.equal(second.reason, "Replay detected")
  }
})

test("verifySignedCallback rejects invalid timestamp or signature", async () => {
  const replayKv = new MemoryKV() as unknown as KVNamespace
  const env = {
    CALLBACK_SIGNING_SECRET: "test-secret",
    CALLBACK_REPLAY_KV: replayKv,
    CALLBACK_STATE_KV: replayKv,
    CALLBACK_MAX_SKEW_MS: "1",
  }

  const rawBody = JSON.stringify({ job_id: "j1", attempt: 1, status: "succeeded" })
  const ts = String(Date.now() - 10)
  const nonce = "nonce-2"
  const signature = await sign(env.CALLBACK_SIGNING_SECRET, `${ts}.${nonce}.${rawBody}`)

  const stale = await verifySignedCallback(env, rawBody, signature, ts, nonce)
  assert.equal(stale.ok, false)

  const badSig = await verifySignedCallback(env, rawBody, "bad", String(Date.now()), "nonce-3")
  assert.equal(badSig.ok, false)
})

test("verifySignedCallback rejects unsigned callbacks by default when secret is unset", async () => {
  const replayKv = new MemoryKV() as unknown as KVNamespace
  const env = {
    CALLBACK_REPLAY_KV: replayKv,
    CALLBACK_STATE_KV: replayKv,
    ALLOW_UNSIGNED_CALLBACKS: "false",
  }

  const result = await verifySignedCallback(env, "{}", null, null, null)
  assert.equal(result.ok, false)
})

test("verifySignedCallback allows unsigned callbacks only when explicitly enabled", async () => {
  const replayKv = new MemoryKV() as unknown as KVNamespace
  const env = {
    CALLBACK_REPLAY_KV: replayKv,
    CALLBACK_STATE_KV: replayKv,
    ALLOW_UNSIGNED_CALLBACKS: "true",
  }

  const result = await verifySignedCallback(env, "{}", null, null, null)
  assert.deepEqual(result, { ok: true })
})
