export type Env = {
  JOBS_DB: D1Database
  JOBS_QUEUE: Queue
  MARKITDOWN_BASE_URL: string
  YTDLP_BASE_URL: string
  MARKITDOWN_SERVICE_TOKEN?: string
  YTDLP_SERVICE_TOKEN?: string
  GATEWAY_BEARER_TOKEN?: string
}
