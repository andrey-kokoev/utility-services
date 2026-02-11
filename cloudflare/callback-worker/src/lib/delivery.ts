import type { Env } from "../env"
import type { PersistedJobState } from "./app-state"

export function deliveryKey(jobId: string, attempt: number): string {
  return `callback-delivery:${jobId}:${attempt}`
}

export async function isDeliveryComplete(kv: KVNamespace, key: string): Promise<boolean> {
  const value = await kv.get(key)
  return value === "1"
}

export async function markDeliveryComplete(kv: KVNamespace, key: string): Promise<void> {
  await kv.put(key, "1", { expirationTtl: 60 * 60 * 24 * 30 })
}

export async function forwardToStateSink(env: Env, state: PersistedJobState): Promise<"sent" | "skipped"> {
  if (!env.STATE_SINK_URL) {
    return "skipped"
  }

  const timeoutMs = Number(env.STATE_SINK_TIMEOUT_MS ?? "10000")
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)

  try {
    const response = await fetch(env.STATE_SINK_URL, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(env.STATE_SINK_TOKEN ? { authorization: `Bearer ${env.STATE_SINK_TOKEN}` } : {}),
      },
      body: JSON.stringify({
        job_id: state.job_id,
        status: state.status,
        last_attempt: state.last_attempt,
        updated_at: state.updated_at,
      }),
      signal: controller.signal,
    })

    if (!response.ok) {
      throw new Error(`State sink returned HTTP ${response.status}`)
    }

    return "sent"
  } finally {
    clearTimeout(timer)
  }
}
