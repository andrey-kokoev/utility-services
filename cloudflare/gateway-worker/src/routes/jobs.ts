import type { Env } from "../env"
import type { CreateJobResponse, JobRecord } from "../../../shared-contracts/src"
import { parseCreateJobRequest, parsePayloadForType, isJobStatus, isJobType } from "../../../shared-contracts/src"
import { readJson, json } from "../lib/http"
import { findByIdempotencyKey } from "../lib/idempotency"

function newJobId(): string {
  return crypto.randomUUID()
}

export async function createJob(request: Request, env: Env): Promise<Response> {
  let raw: unknown
  try {
    raw = await readJson<unknown>(request)
  } catch {
    return json({ detail: "Invalid JSON body" }, { status: 400 })
  }
  const parsed = parseCreateJobRequest(raw)
  if (!parsed.ok) {
    return json({ detail: parsed.error }, { status: 400 })
  }

  const body = parsed.value
  const now = new Date().toISOString()

  if (body.idempotency_key) {
    const existing = await findByIdempotencyKey(env, body.idempotency_key)
    if (existing) {
      return json({ job_id: existing.job_id, status: existing.status } satisfies CreateJobResponse, { status: 200 })
    }
  }

  const jobId = newJobId()
  try {
    await env.JOBS_DB.prepare(
      `INSERT INTO jobs (job_id, type, status, payload_json, result_json, error_json, attempt, callback_url, idempotency_key, created_at, updated_at)
       VALUES (?, ?, 'queued', ?, NULL, NULL, 0, ?, ?, ?, ?)`
    )
      .bind(
        jobId,
        body.type,
        JSON.stringify(body.payload),
        body.callback_url ?? null,
        body.idempotency_key ?? null,
        now,
        now,
      )
      .run()
  } catch (error) {
    const message = String(error)
    if (body.idempotency_key && message.includes("UNIQUE")) {
      const existing = await findByIdempotencyKey(env, body.idempotency_key)
      if (existing) {
        return json({ job_id: existing.job_id, status: existing.status } satisfies CreateJobResponse, { status: 200 })
      }
    }
    return json({ detail: "Failed to create job" }, { status: 500 })
  }

  await env.JOBS_QUEUE.send({ job_id: jobId })

  return json({ job_id: jobId, status: "queued" } satisfies CreateJobResponse, { status: 202 })
}

type DbJobRow = {
  job_id: string
  type: string
  status: string
  payload_json: string
  result_json: string | null
  error_json: string | null
  attempt: number
  callback_url: string | null
  idempotency_key: string | null
  created_at: string
  updated_at: string
}

export async function getJob(jobId: string, env: Env): Promise<Response> {
  const row = await env.JOBS_DB.prepare(
    "SELECT job_id, type, status, payload_json, result_json, error_json, attempt, callback_url, idempotency_key, created_at, updated_at FROM jobs WHERE job_id = ? LIMIT 1"
  )
    .bind(jobId)
    .first<DbJobRow>()

  if (!row) {
    return json({ detail: "Job not found" }, { status: 404 })
  }

  if (!isJobType(row.type) || !isJobStatus(row.status)) {
    return json({ detail: "Persisted job invariants violated" }, { status: 500 })
  }

  let payloadUnknown: unknown
  try {
    payloadUnknown = JSON.parse(row.payload_json) as unknown
  } catch {
    return json({ detail: "Persisted payload is not valid JSON" }, { status: 500 })
  }

  const typedPayload = parsePayloadForType(row.type, payloadUnknown)
  if (!typedPayload) {
    return json({ detail: "Persisted payload invariant violated" }, { status: 500 })
  }

  const payload: JobRecord<typeof row.type> = {
    job_id: row.job_id,
    type: row.type,
    status: row.status,
    payload: typedPayload,
    result: null,
    error: null,
    attempt: row.attempt,
    callback_url: row.callback_url,
    idempotency_key: row.idempotency_key,
    created_at: row.created_at,
    updated_at: row.updated_at,
  }

  try {
    payload.result = row.result_json ? JSON.parse(row.result_json) : null
    payload.error = row.error_json ? JSON.parse(row.error_json) : null
  } catch {
    return json({ detail: "Persisted result/error is not valid JSON" }, { status: 500 })
  }

  return json(payload)
}
