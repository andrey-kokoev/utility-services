import type { Env } from "../env"
import { json } from "./http"

export function requireGatewayAuth(request: Request, env: Env): Response | null {
  const token = env.GATEWAY_BEARER_TOKEN
  if (!token) {
    return null
  }

  const auth = request.headers.get("authorization")
  if (!auth) {
    return json({ detail: "Missing Authorization header" }, { status: 401 })
  }

  const [scheme, value] = auth.split(" ")
  if (scheme?.toLowerCase() !== "bearer" || value !== token) {
    return json({ detail: "Invalid token" }, { status: 403 })
  }

  return null
}
