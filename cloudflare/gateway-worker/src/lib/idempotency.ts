import type { Env } from "../env"
import type { JobStatus } from "../../../shared-contracts/src"
import { isJobStatus } from "../../../shared-contracts/src"

export async function findByIdempotencyKey(env: Env, key: string): Promise<{ job_id: string; status: JobStatus } | null> {
  const row = await env.JOBS_DB.prepare(
    "SELECT job_id, status FROM jobs WHERE idempotency_key = ? LIMIT 1"
  )
    .bind(key)
    .first<{ job_id: string; status: string }>()

  if (!row || !isJobStatus(row.status)) {
    return null
  }

  return { job_id: row.job_id, status: row.status }
}
