export const JOB_TYPES = ["markitdown.convert", "ytdlp.extract"] as const
export type JobType = (typeof JOB_TYPES)[number]

export const JOB_STATUSES = ["queued", "running", "succeeded", "failed"] as const
export type JobStatus = (typeof JOB_STATUSES)[number]
export type TerminalJobStatus = Extract<JobStatus, "succeeded" | "failed">

export type MarkitdownPayload = {
  filename: string
  contentBase64: string
}

export type YtDlpPayload = {
  url: string
  include_formats?: boolean
  include_subtitles?: boolean
}

export type JobPayloadByType = {
  "markitdown.convert": MarkitdownPayload
  "ytdlp.extract": YtDlpPayload
}

export type CreateJobRequest =
  | {
      type: "markitdown.convert"
      payload: MarkitdownPayload
      callback_url?: string
      idempotency_key?: string
    }
  | {
      type: "ytdlp.extract"
      payload: YtDlpPayload
      callback_url?: string
      idempotency_key?: string
    }

export type CreateJobResponse = {
  job_id: string
  status: JobStatus
}

export type JobRecord<T extends JobType = JobType> = {
  job_id: string
  type: T
  status: JobStatus
  payload: JobPayloadByType[T]
  result: unknown | null
  error: { message: string } | null
  attempt: number
  callback_url: string | null
  idempotency_key: string | null
  created_at: string
  updated_at: string
}

export type CallbackPayload<T extends JobType = JobType> = {
  job_id: string
  type: T
  status: TerminalJobStatus
  attempt: number
  result: unknown | null
  error: { message: string } | null
  completed_at: string
}

export function isJobType(value: unknown): value is JobType {
  return typeof value === "string" && (JOB_TYPES as readonly string[]).includes(value)
}

export function isJobStatus(value: unknown): value is JobStatus {
  return typeof value === "string" && (JOB_STATUSES as readonly string[]).includes(value)
}

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value)
}

function isOptionalBoolean(value: unknown): value is boolean | undefined {
  return value === undefined || typeof value === "boolean"
}

function isHttpUrl(value: unknown): value is string {
  if (typeof value !== "string") {
    return false
  }
  try {
    const url = new URL(value)
    return url.protocol === "http:" || url.protocol === "https:"
  } catch {
    return false
  }
}

export function parsePayloadForType<T extends JobType>(type: T, payload: unknown): JobPayloadByType[T] | null {
  if (!isObject(payload)) {
    return null
  }

  if (type === "markitdown.convert") {
    if (typeof payload.filename !== "string" || payload.filename.length === 0) {
      return null
    }
    if (typeof payload.contentBase64 !== "string" || payload.contentBase64.length === 0) {
      return null
    }
    return payload as JobPayloadByType[T]
  }

  if (!isHttpUrl(payload.url)) {
    return null
  }
  if (!isOptionalBoolean(payload.include_formats) || !isOptionalBoolean(payload.include_subtitles)) {
    return null
  }
  return payload as JobPayloadByType[T]
}

export function parseCreateJobRequest(input: unknown): { ok: true; value: CreateJobRequest } | { ok: false; error: string } {
  if (!isObject(input)) {
    return { ok: false, error: "Body must be a JSON object" }
  }

  const type = input.type
  if (!isJobType(type)) {
    return { ok: false, error: "Invalid job type" }
  }

  const payload = parsePayloadForType(type, input.payload)
  if (!payload) {
    return { ok: false, error: "Invalid payload for job type" }
  }

  if (input.callback_url !== undefined && !isHttpUrl(input.callback_url)) {
    return { ok: false, error: "callback_url must be an absolute http(s) URL" }
  }

  if (input.idempotency_key !== undefined && (typeof input.idempotency_key !== "string" || input.idempotency_key.length === 0)) {
    return { ok: false, error: "idempotency_key must be a non-empty string" }
  }

  return {
    ok: true,
    value: {
      type,
      payload,
      callback_url: input.callback_url,
      idempotency_key: input.idempotency_key,
    } as CreateJobRequest,
  }
}

const ALLOWED_TRANSITIONS: Record<JobStatus, ReadonlyArray<JobStatus>> = {
  queued: ["running"],
  running: ["succeeded", "failed"],
  succeeded: [],
  failed: [],
}

export function canTransitionJobStatus(from: JobStatus, to: JobStatus): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to)
}
