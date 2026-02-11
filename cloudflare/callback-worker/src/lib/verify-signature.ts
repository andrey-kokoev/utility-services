import { signHmacSha256Hex, constantTimeEqual } from "../../../shared-contracts/src"
import type { Env } from "../env"

export async function verifySignedCallback(
  env: Env,
  rawBody: string,
  signature: string | null,
  timestamp: string | null,
  nonce: string | null,
): Promise<{ ok: true } | { ok: false; reason: string }> {
  const allowUnsigned = (env.ALLOW_UNSIGNED_CALLBACKS ?? "false").toLowerCase() === "true"
  if (!env.CALLBACK_SIGNING_SECRET) {
    if (allowUnsigned) {
      return { ok: true }
    }
    return { ok: false, reason: "Callback signing is required but CALLBACK_SIGNING_SECRET is unset" }
  }

  if (!signature || !timestamp || !nonce) {
    return { ok: false, reason: "Missing signature headers" }
  }

  const ts = Number(timestamp)
  if (!Number.isFinite(ts)) {
    return { ok: false, reason: "Invalid signature timestamp" }
  }

  const maxSkew = Number(env.CALLBACK_MAX_SKEW_MS ?? "300000")
  if (Math.abs(Date.now() - ts) > maxSkew) {
    return { ok: false, reason: "Signature timestamp outside allowed skew" }
  }

  const signingInput = `${timestamp}.${nonce}.${rawBody}`
  const expected = await signHmacSha256Hex(env.CALLBACK_SIGNING_SECRET, signingInput)
  if (!constantTimeEqual(expected, signature)) {
    return { ok: false, reason: "Invalid signature" }
  }

  const replayKey = `callback-replay:${nonce}`
  const used = await env.CALLBACK_REPLAY_KV.get(replayKey)
  if (used) {
    return { ok: false, reason: "Replay detected" }
  }

  const ttlSeconds = Math.max(60, Math.ceil(maxSkew / 1000) * 2)
  await env.CALLBACK_REPLAY_KV.put(replayKey, "1", { expirationTtl: ttlSeconds })

  return { ok: true }
}
