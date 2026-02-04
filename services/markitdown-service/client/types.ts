export type ConvertJsonResponse = {
  markdown: string
  filename: string
  source_type: string | null
  metadata: Record<string, unknown>
}

export type ConvertError = {
  detail: string
}
