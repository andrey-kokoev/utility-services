import type { Env } from "./env"
import { notFound, json } from "./lib/http"
import { requireGatewayAuth } from "./lib/auth"
import { proxyToService } from "./routes/proxy"
import { createJob, getJob } from "./routes/jobs"

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    const path = url.pathname

    if (request.method === "GET" && path === "/healthz") {
      return json({ ok: true })
    }

    const authError = requireGatewayAuth(request, env)
    if (authError) {
      return authError
    }

    if (request.method === "POST" && path === "/proxy/markitdown/convert-json") {
      return proxyToService(request, env, "markitdown")
    }

    if (request.method === "POST" && path === "/proxy/ytdlp/extract-json") {
      return proxyToService(request, env, "ytdlp")
    }

    if (request.method === "POST" && path === "/jobs") {
      return createJob(request, env)
    }

    if (request.method === "GET" && path.startsWith("/jobs/")) {
      const jobId = path.split("/")[2]
      if (!jobId) {
        return json({ detail: "Missing job id" }, { status: 400 })
      }
      return getJob(jobId, env)
    }

    return notFound()
  },
}
