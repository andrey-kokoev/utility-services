import type { ConvertJsonResponse, ConvertError } from "./types"

export type ConvertOptions = {
  baseUrl: string
  token?: string
  signal?: AbortSignal
}

export async function convertFile(file: File | Blob, filename: string, options: ConvertOptions): Promise<ConvertJsonResponse> {
  const form = new FormData()
  form.append("file", file, filename)

  const response = await fetch(joinUrl(options.baseUrl, "/convert-json"), {
    method: "POST",
    headers: options.token ? { Authorization: `Bearer ${options.token}` } : undefined,
    body: form,
    signal: options.signal,
  })

  if (!response.ok) {
    const error = (await response.json().catch(() => null)) as ConvertError | null
    const message = error?.detail || `Conversion failed (HTTP ${response.status})`
    throw new Error(message)
  }

  return (await response.json()) as ConvertJsonResponse
}

function joinUrl(base: string, path: string) {
  const trimmed = base.endsWith("/") ? base.slice(0, -1) : base
  return `${trimmed}${path}`
}

export type { ConvertJsonResponse, ConvertError }
