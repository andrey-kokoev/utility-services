import type { Env } from "./env"
import { processJob } from "./handlers/process-job"

export default {
  async queue(batch: MessageBatch<{ job_id: string }>, env: Env): Promise<void> {
    const maxAttempts = Number(env.MAX_JOB_ATTEMPTS ?? "5")

    for (const msg of batch.messages) {
      try {
        await processJob(env, msg.body.job_id)
        msg.ack()
      } catch (error) {
        console.error("Failed to process job", msg.body.job_id, error)
        if (msg.attempts >= maxAttempts) {
          msg.ack()
        } else {
          msg.retry()
        }
      }
    }
  },
}
