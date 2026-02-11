import type { Env } from "../env"

export async function proxyToService(request: Request, env: Env, service: "markitdown" | "ytdlp"): Promise<Response> {
  const isMarkitdown = service === "markitdown"
  const base = isMarkitdown ? env.MARKITDOWN_BASE_URL : env.YTDLP_BASE_URL
  const token = isMarkitdown ? env.MARKITDOWN_SERVICE_TOKEN : env.YTDLP_SERVICE_TOKEN
  const path = isMarkitdown ? "/convert-json" : "/extract-json"

  const url = `${base.replace(/\/$/, "")}${path}`
  const headers = new Headers(request.headers)
  if (token) {
    headers.set("authorization", `Bearer ${token}`)
  }

  const upstream = await fetch(url, {
    method: "POST",
    headers,
    body: request.body,
  })

  return new Response(upstream.body, {
    status: upstream.status,
    headers: upstream.headers,
  })
}
