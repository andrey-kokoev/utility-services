CREATE TABLE IF NOT EXISTS jobs (
  job_id TEXT PRIMARY KEY,
  type TEXT NOT NULL CHECK (type IN ('markitdown.convert', 'ytdlp.extract')),
  status TEXT NOT NULL CHECK (status IN ('queued', 'running', 'succeeded', 'failed')),
  payload_json TEXT NOT NULL,
  result_json TEXT,
  error_json TEXT,
  attempt INTEGER NOT NULL DEFAULT 0 CHECK (attempt >= 0),
  callback_url TEXT CHECK (callback_url IS NULL OR callback_url LIKE 'http://%' OR callback_url LIKE 'https://%'),
  idempotency_key TEXT CHECK (idempotency_key IS NULL OR length(idempotency_key) > 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_jobs_status ON jobs(status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_jobs_idempotency ON jobs(idempotency_key) WHERE idempotency_key IS NOT NULL;
