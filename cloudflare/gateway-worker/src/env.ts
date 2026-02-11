export type Env = {
  JOBS_DB: D1Database
  JOBS_QUEUE: Queue
  MARKITDOWN_BASE_URL: string
  YTDLP_BASE_URL: string
  UNIFIED_SERVICE_TOKEN?: string
  GATEWAY_BEARER_TOKEN?: string
}
