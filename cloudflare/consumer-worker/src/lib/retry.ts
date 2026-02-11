export async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
  let attempt = 0
  let lastError: unknown
  while (attempt < maxAttempts) {
    attempt += 1
    try {
      return await fn()
    } catch (error) {
      lastError = error
      if (attempt >= maxAttempts) {
        break
      }
    }
  }
  throw lastError
}
