import { signHmacSha256Hex } from "../../../shared-contracts/src"
import type { CallbackPayload } from "../../../shared-contracts/src"
import type { Env } from "../env"

export async function sendCallback(env: Env, callbackUrl: string, body: CallbackPayload): Promise<void> {
  const raw = JSON.stringify(body)
  const headers: Record<string, string> = {
    "content-type": "application/json",
  }

  if (env.UNIFIED_SERVICE_TOKEN) {
    const ts = String(Date.now())
    const nonce = crypto.randomUUID()
    const signingInput = `${ts}.${nonce}.${raw}`
    headers["x-signature"] = await signHmacSha256Hex(env.UNIFIED_SERVICE_TOKEN, signingInput)
    headers["x-signature-ts"] = ts
    headers["x-signature-nonce"] = nonce
  }

  const response = await fetch(callbackUrl, {
    method: "POST",
    headers,
    body: raw,
  })

  if (!response.ok) {
    throw new Error(`Callback failed with HTTP ${response.status}`)
  }
}
