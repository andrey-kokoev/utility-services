export type CallbackStatus = "succeeded" | "failed"

export type CallbackEvent = {
  job_id: string
  attempt: number
  status: CallbackStatus
}

export type PersistedJobState = {
  job_id: string
  last_attempt: number
  status: CallbackStatus
  updated_at: string
}

export type TransitionResult =
  | { kind: "applied"; state: PersistedJobState }
  | { kind: "duplicate"; state: PersistedJobState }
  | { kind: "stale"; state: PersistedJobState }

export function transitionJobState(
  current: PersistedJobState | null,
  incoming: CallbackEvent,
  nowIso: string,
): TransitionResult {
  if (!current) {
    if (incoming.attempt !== 1) {
      return {
        kind: "stale",
        state: {
          job_id: incoming.job_id,
          last_attempt: 0,
          status: incoming.status,
          updated_at: nowIso,
        },
      }
    }
    return {
      kind: "applied",
      state: {
        job_id: incoming.job_id,
        last_attempt: incoming.attempt,
        status: incoming.status,
        updated_at: nowIso,
      },
    }
  }

  if (incoming.attempt < current.last_attempt) {
    return { kind: "stale", state: current }
  }

  if (incoming.attempt > current.last_attempt + 1) {
    return { kind: "stale", state: current }
  }

  if (incoming.attempt === current.last_attempt) {
    if (incoming.status === current.status) {
      return { kind: "duplicate", state: current }
    }
    return { kind: "stale", state: current }
  }

  return {
    kind: "applied",
    state: {
      job_id: incoming.job_id,
      last_attempt: incoming.attempt,
      status: incoming.status,
      updated_at: nowIso,
    },
  }
}

export async function applyCallbackState(
  stateKv: KVNamespace,
  incoming: CallbackEvent,
  nowIso: string,
): Promise<TransitionResult> {
  const key = `callback-state:${incoming.job_id}`
  const raw = await stateKv.get(key)

  let current: PersistedJobState | null = null
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as PersistedJobState
      if (
        typeof parsed.job_id === "string" &&
        typeof parsed.last_attempt === "number" &&
        (parsed.status === "succeeded" || parsed.status === "failed") &&
        typeof parsed.updated_at === "string"
      ) {
        current = parsed
      }
    } catch {
      current = null
    }
  }

  const decision = transitionJobState(current, incoming, nowIso)
  if (decision.kind === "applied") {
    await stateKv.put(key, JSON.stringify(decision.state), { expirationTtl: 60 * 60 * 24 * 30 })
  }

  return decision
}
