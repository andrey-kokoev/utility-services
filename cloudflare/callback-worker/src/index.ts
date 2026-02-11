import type { Env } from "./env"
import { applyCallbackState } from "./lib/app-state"
import { deliveryKey, isDeliveryComplete, markDeliveryComplete, forwardToStateSink } from "./lib/delivery"
import { verifySignedCallback } from "./lib/verify-signature"

function json(data: unknown, init: ResponseInit = {}): Response {
  const headers = new Headers(init.headers)
  headers.set("content-type", "application/json")
  return new Response(JSON.stringify(data), { ...init, headers })
}

type CallbackBody = {
  job_id: string
  attempt: number
  status: "succeeded" | "failed"
}

function isCallbackBody(value: unknown): value is CallbackBody {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false
  }
  const body = value as Record<string, unknown>
  return (
    typeof body.job_id === "string" &&
    typeof body.attempt === "number" &&
    Number.isInteger(body.attempt) &&
    body.attempt > 0 &&
    (body.status === "succeeded" || body.status === "failed")
  )
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)

    if (request.method === "GET" && url.pathname === "/healthz") {
      return json({ ok: true })
    }

    if (request.method === "POST" && url.pathname.startsWith("/callback/jobs/")) {
      const jobId = url.pathname.split("/")[3]
      if (!jobId) {
        return json({ detail: "Missing job id" }, { status: 400 })
      }

      const rawBody = await request.text()
      const verified = await verifySignedCallback(
        env,
        rawBody,
        request.headers.get("x-signature"),
        request.headers.get("x-signature-ts"),
        request.headers.get("x-signature-nonce"),
      )
      if (!verified.ok) {
        return json({ detail: verified.reason }, { status: 401 })
      }

      let parsed: unknown
      try {
        parsed = JSON.parse(rawBody) as unknown
      } catch {
        return json({ detail: "Invalid JSON callback payload" }, { status: 400 })
      }

      if (!isCallbackBody(parsed)) {
        return json({ detail: "Invalid callback payload" }, { status: 400 })
      }
      if (parsed.job_id !== jobId) {
        return json({ detail: "Path/body job_id mismatch" }, { status: 400 })
      }

      const transition = await applyCallbackState(env.CALLBACK_STATE_KV, parsed, new Date().toISOString())
      if (transition.kind === "stale") {
        return json({ ok: false, stale: true, job_id: parsed.job_id, status: transition.state.status, last_attempt: transition.state.last_attempt }, { status: 409 })
      }

      const key = deliveryKey(parsed.job_id, parsed.attempt)
      const alreadyDelivered = await isDeliveryComplete(env.CALLBACK_STATE_KV, key)
      if (!alreadyDelivered) {
        try {
          await forwardToStateSink(env, transition.state)
        } catch (error) {
          return json({ detail: `Failed to forward callback state: ${String(error)}` }, { status: 502 })
        }
        await markDeliveryComplete(env.CALLBACK_STATE_KV, key)
      }

      return json({
        ok: true,
        duplicate: transition.kind === "duplicate",
        delivered: true,
        job_id: parsed.job_id,
        status: transition.state.status,
        last_attempt: transition.state.last_attempt,
      })
    }

    return json({ detail: "Not found" }, { status: 404 })
  },
}
