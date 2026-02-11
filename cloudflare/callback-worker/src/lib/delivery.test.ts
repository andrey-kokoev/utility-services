import test from "node:test"
import assert from "node:assert/strict"
import { deliveryKey, isDeliveryComplete, markDeliveryComplete, forwardToStateSink } from "./delivery"

class MemoryKV {
  private data = new Map<string, string>()

  async get(key: string): Promise<string | null> {
    return this.data.get(key) ?? null
  }

  async put(key: string, value: string): Promise<void> {
    this.data.set(key, value)
  }
}

test("delivery key is deterministic", () => {
  assert.equal(deliveryKey("job-1", 2), "callback-delivery:job-1:2")
})

test("delivery marker roundtrip", async () => {
  const kv = new MemoryKV() as unknown as KVNamespace
  const key = deliveryKey("job-1", 1)

  assert.equal(await isDeliveryComplete(kv, key), false)
  await markDeliveryComplete(kv, key)
  assert.equal(await isDeliveryComplete(kv, key), true)
})

test("state sink forwarding skips when sink is not configured", async () => {
  const env = {
    CALLBACK_REPLAY_KV: new MemoryKV() as unknown as KVNamespace,
    CALLBACK_STATE_KV: new MemoryKV() as unknown as KVNamespace,
  }

  const result = await forwardToStateSink(env, {
    job_id: "j1",
    last_attempt: 1,
    status: "succeeded",
    updated_at: "2026-02-11T00:00:00.000Z",
  })

  assert.equal(result, "skipped")
})

test("state sink forwarding sends payload and auth header", async () => {
  const originalFetch = globalThis.fetch
  let observedAuth: string | null = null

  globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    observedAuth = (init?.headers as Record<string, string>)?.authorization ?? null
    return new Response("ok", { status: 200 })
  }) as typeof fetch

  try {
    const env = {
      CALLBACK_REPLAY_KV: new MemoryKV() as unknown as KVNamespace,
      CALLBACK_STATE_KV: new MemoryKV() as unknown as KVNamespace,
      STATE_SINK_URL: "https://example.com/sink",
      STATE_SINK_TOKEN: "token-1",
      STATE_SINK_TIMEOUT_MS: "5000",
    }

    const result = await forwardToStateSink(env, {
      job_id: "j1",
      last_attempt: 2,
      status: "failed",
      updated_at: "2026-02-11T00:00:00.000Z",
    })

    assert.equal(result, "sent")
    assert.equal(observedAuth, "Bearer token-1")
  } finally {
    globalThis.fetch = originalFetch
  }
})

test("state sink forwarding throws on non-2xx", async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = (async () => new Response("bad", { status: 500 })) as typeof fetch

  try {
    const env = {
      CALLBACK_REPLAY_KV: new MemoryKV() as unknown as KVNamespace,
      CALLBACK_STATE_KV: new MemoryKV() as unknown as KVNamespace,
      STATE_SINK_URL: "https://example.com/sink",
    }

    await assert.rejects(() =>
      forwardToStateSink(env, {
        job_id: "j1",
        last_attempt: 2,
        status: "failed",
        updated_at: "2026-02-11T00:00:00.000Z",
      })
    )
  } finally {
    globalThis.fetch = originalFetch
  }
})
