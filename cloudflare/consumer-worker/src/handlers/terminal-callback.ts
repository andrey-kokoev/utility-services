import type { CallbackPayload, JobRecord } from "../../../shared-contracts/src"

export type CallbackPayloadInput = {
  job_id: string
  type: JobRecord["type"]
  status: "succeeded" | "failed"
  attempt: number
  result: unknown | null
  error: { message: string } | null
}

export type TerminalRow = {
  job_id: string
  type: JobRecord["type"]
  status: "succeeded" | "failed"
  result_json: string | null
  error_json: string | null
  attempt: number
}

export function buildCallbackPayload(input: CallbackPayloadInput, nowIso: string): CallbackPayload {
  return {
    job_id: input.job_id,
    type: input.type,
    status: input.status,
    attempt: input.attempt,
    result: input.result,
    error: input.error,
    completed_at: nowIso,
  }
}

export function buildTerminalCallbackPayload(row: TerminalRow, nowIso: string): CallbackPayload {
  let parsedResult: unknown = null
  let parsedError: { message: string } | null = null

  try {
    parsedResult = row.result_json ? JSON.parse(row.result_json) : null
  } catch {
    parsedResult = null
  }

  try {
    parsedError = row.error_json ? (JSON.parse(row.error_json) as { message: string }) : null
  } catch {
    parsedError = null
  }

  return buildCallbackPayload(
    {
      job_id: row.job_id,
      type: row.type,
      status: row.status,
      attempt: row.attempt,
      result: parsedResult,
      error: parsedError,
    },
    nowIso,
  )
}
