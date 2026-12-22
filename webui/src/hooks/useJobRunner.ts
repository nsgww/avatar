import { useCallback, useEffect, useRef, useState } from 'react'
import { avatarApi } from '../api'
import type { JobStatus, RenderRequest } from '../api/types'

const POLL_MS = 600

export interface JobRunner {
  job: JobStatus | null
  submitting: boolean
  error: string | null
  submit: (req: RenderRequest) => Promise<void>
  reset: () => void
}

/** Submits a render job and polls until it reaches a terminal state. */
export function useJobRunner(): JobRunner {
  const [job, setJob] = useState<JobStatus | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const timerRef = useRef<number | null>(null)

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }, [])

  useEffect(() => clearTimer, [clearTimer])

  const poll = useCallback((id: string) => {
    const tick = async () => {
      try {
        const next = await avatarApi.getJob(id)
        setJob(next)
        if (next.state !== 'done' && next.state !== 'error') {
          timerRef.current = window.setTimeout(() => void tick(), POLL_MS)
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err))
      }
    }
    void tick()
  }, [])

  const submit = useCallback(
    async (req: RenderRequest) => {
      clearTimer()
      setError(null)
      setJob(null)
      setSubmitting(true)
      try {
        const { id } = await avatarApi.submitJob(req)
        setJob({
          id,
          persona: req.persona,
          state: 'queued',
          progress: { stage: 'queued', framesDone: 0, framesTotal: 0 },
          submittedAt: new Date().toISOString(),
        })
        poll(id)
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err))
      } finally {
        setSubmitting(false)
      }
    },
    [clearTimer, poll],
  )

  const reset = useCallback(() => {
    clearTimer()
    setJob(null)
    setError(null)
  }, [clearTimer])

  return { job, submitting, error, submit, reset }
}
