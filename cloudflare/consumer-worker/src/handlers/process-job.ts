import type { JobRecord, JobType } from "../../../shared-contracts/src"
import { parsePayloadForType, canTransitionJobStatus } from "../../../shared-contracts/src"
import type { Env } from "../env"
import { withRetry } from "../lib/retry"
import { sendCallback } from "../lib/callback"
import { buildCallbackPayload, buildTerminalCallbackPayload } from "./terminal-callback"

type DbRow = {
  job_id: string
  type: JobRecord["type"]
  status: JobRecord["status"]
  payload_json: string
  result_json: string | null
  error_json: string | null
  callback_url: string | null
  attempt: number
}

async function fetchJob(env: Env, jobId: string): Promise<DbRow | null> {
  return env.JOBS_DB.prepare(
    "SELECT job_id, type, status, payload_json, result_json, error_json, callback_url, attempt FROM jobs WHERE job_id = ? LIMIT 1"
  )
    .bind(jobId)
    .first<DbRow>()
}

async function setRunning(env: Env, jobId: string, attempt: number): Promise<boolean> {
  const now = new Date().toISOString()
  const update = await env.JOBS_DB.prepare(
    "UPDATE jobs SET status = 'running', attempt = ?, updated_at = ? WHERE job_id = ? AND status = 'queued'"
  )
    .bind(attempt, now, jobId)
    .run()

  return (update.meta?.changes ?? 0) === 1
}

async function finalizeJob(env: Env, jobId: string, status: "succeeded" | "failed", result: unknown, error: unknown): Promise<boolean> {
  const now = new Date().toISOString()
  const update = await env.JOBS_DB.prepare(
    "UPDATE jobs SET status = ?, result_json = ?, error_json = ?, updated_at = ? WHERE job_id = ? AND status = 'running'"
  )
    .bind(
      status,
      result ? JSON.stringify(result) : null,
      error ? JSON.stringify({ message: String(error) }) : null,
      now,
      jobId,
    )
    .run()

  return (update.meta?.changes ?? 0) === 1
}

async function fetchWithTimeout(input: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(input, { ...init, signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}

async function callBackend(env: Env, type: JobType, payload: unknown): Promise<unknown> {
  const timeoutMs = Number(env.MAX_BACKEND_TIMEOUT_MS ?? "30000")

  if (type === "markitdown.convert") {
    const markitdownPayload = parsePayloadForType(type, payload)
    if (!markitdownPayload) {
      throw new Error("Invalid markitdown payload")
    }

    const binary = Uint8Array.from(atob(markitdownPayload.contentBase64), (c) => c.charCodeAt(0))
    const form = new FormData()
    form.append("file", new Blob([binary]), markitdownPayload.filename)

    const response = await fetchWithTimeout(`${env.MARKITDOWN_BASE_URL.replace(/\/$/, "")}/convert-json`, {
      method: "POST",
      headers: {
        ...(env.MARKITDOWN_SERVICE_TOKEN ? { authorization: `Bearer ${env.MARKITDOWN_SERVICE_TOKEN}` } : {}),
      },
      body: form,
    }, timeoutMs)

    if (!response.ok) {
      throw new Error(`markitdown backend HTTP ${response.status}`)
    }
    return response.json()
  }

  const ytdlpPayload = parsePayloadForType(type, payload)
  if (!ytdlpPayload) {
    throw new Error("Invalid ytdlp payload")
  }

  const response = await fetchWithTimeout(`${env.YTDLP_BASE_URL.replace(/\/$/, "")}/extract-json`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(env.YTDLP_SERVICE_TOKEN ? { authorization: `Bearer ${env.YTDLP_SERVICE_TOKEN}` } : {}),
    },
    body: JSON.stringify(ytdlpPayload),
  }, timeoutMs)

  if (!response.ok) {
    throw new Error(`yt-dlp backend HTTP ${response.status}`)
  }
  return response.json()
}

export async function processJob(env: Env, jobId: string): Promise<void> {
  const row = await fetchJob(env, jobId)
  if (!row) {
    return
  }

  if (row.status === "succeeded" || row.status === "failed") {
    if (row.callback_url) {
      const callbackPayload = buildTerminalCallbackPayload(
        {
          job_id: row.job_id,
          type: row.type,
          status: row.status,
          result_json: row.result_json,
          error_json: row.error_json,
          attempt: row.attempt,
        },
        new Date().toISOString(),
      )
      await sendCallback(env, row.callback_url, callbackPayload)
    }
    return
  }

  if (!canTransitionJobStatus(row.status, "running")) {
    return
  }

  const nextAttempt = row.attempt + 1
  const movedToRunning = await setRunning(env, jobId, nextAttempt)
  if (!movedToRunning) {
    return
  }

  let status: "succeeded" | "failed" = "succeeded"
  let result: unknown = null
  let error: unknown = null

  try {
    const payload = JSON.parse(row.payload_json) as unknown
    result = await withRetry(() => callBackend(env, row.type, payload), 3)
  } catch (err) {
    status = "failed"
    error = err
  }

  if (!canTransitionJobStatus("running", status)) {
    throw new Error(`Illegal status transition running -> ${status}`)
  }

  const finalized = await finalizeJob(env, jobId, status, result, error)
  if (!finalized) {
    return
  }

  if (row.callback_url) {
    const callbackPayload = buildCallbackPayload(
      {
        job_id: jobId,
        type: row.type,
        status,
        attempt: nextAttempt,
        result,
        error: error ? { message: String(error) } : null,
      },
      new Date().toISOString(),
    )
    await sendCallback(env, row.callback_url, callbackPayload)
  }
}
