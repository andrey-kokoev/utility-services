import type { ExtractRequest, ExtractJsonResponse, ExtractError } from "./types"

export type ExtractOptions = {
  baseUrl: string
  token?: string
  signal?: AbortSignal
}

export async function extractVideoInfo(payload: ExtractRequest, options: ExtractOptions): Promise<ExtractJsonResponse> {
  const response = await fetch(joinUrl(options.baseUrl, "/extract-json"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    },
    body: JSON.stringify(payload),
    signal: options.signal,
  })

  if (!response.ok) {
    const error = (await response.json().catch(() => null)) as ExtractError | null
    const message = error?.detail || `Extraction failed (HTTP ${response.status})`
    throw new Error(message)
  }

  return (await response.json()) as ExtractJsonResponse
}

function joinUrl(base: string, path: string) {
  const trimmed = base.endsWith("/") ? base.slice(0, -1) : base
  return `${trimmed}${path}`
}

export type { ExtractRequest, ExtractJsonResponse, ExtractError }
