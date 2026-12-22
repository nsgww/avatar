import type { AvatarApi, AvatarStatus, JobStatus, RenderRequest } from './types'

interface MockJob {
  status: JobStatus
  startedAt: number
  durationSec: number
}

const MOCK_MODELS = [
  { id: 'feather_hubert_dynamic.onnx', path: '~/.cache/models/avatar/feather_hubert_dynamic.onnx', present: true },
  { id: 'zihan_int8.onnx', path: '~/.cache/models/avatar/zihan_int8.onnx', present: true },
  { id: 'feifan_int8.onnx', path: '~/.cache/models/avatar/feifan_int8.onnx', present: true },
]

const MOCK_STATUS: AvatarStatus = {
  version: '0.1.0 (mock)',
  spacemitEp: true,
  personas: [
    { id: 'feifan', name: '非凡 · 进迭小哥', frames: 750, hasBuiltinAudio: true },
    { id: 'zihan', name: '子涵 · 虚拟小姐姐', frames: 750, hasBuiltinAudio: true },
  ],
  models: MOCK_MODELS,
}

const STAGE_ORDER = ['decode', 'feature', 'infer', 'compose', 'encode']
// Cumulative share of each stage, tuned to feel like a real K3 render.
const STAGE_SHARE = [0.08, 0.28, 0.68, 0.9, 1.0]
const TOTAL_MS = 14000

function stageAt(ratio: number): string {
  for (let i = 0; i < STAGE_SHARE.length; i += 1) {
    if (ratio <= STAGE_SHARE[i]) return STAGE_ORDER[i]
  }
  return 'encode'
}

/**
 * Simulates the pipeline so the UI is fully demoable without a K3 board:
 * decode -> FeatherHuBERT feature -> UNet infer -> compose -> MP4 encode.
 */
export class MockAvatarClient implements AvatarApi {
  readonly kind = 'mock' as const
  private jobs = new Map<string, MockJob>()
  private seq = 0

  getStatus(): Promise<AvatarStatus> {
    return Promise.resolve(MOCK_STATUS)
  }

  submitJob(req: RenderRequest): Promise<Pick<JobStatus, 'id'>> {
    this.seq += 1
    const id = `mock-${this.seq.toString().padStart(4, '0')}`
    const durationSec = 5
    const status: JobStatus = {
      id,
      persona: req.persona,
      state: 'queued',
      progress: { stage: 'queued', framesDone: 0, framesTotal: Math.ceil(durationSec * 25) },
      submittedAt: new Date().toISOString(),
    }
    this.jobs.set(id, { status, startedAt: Date.now(), durationSec })
    return Promise.resolve({ id })
  }

  getJob(id: string): Promise<JobStatus> {
    const job = this.jobs.get(id)
    if (!job) return Promise.reject(new Error(`任务不存在：${id}`))
    const elapsed = Date.now() - job.startedAt
    if (elapsed < 800) {
      job.status.state = 'queued'
      job.status.progress = { stage: 'queued', framesDone: 0, framesTotal: Math.ceil(job.durationSec * 25) }
    } else if (elapsed < TOTAL_MS) {
      const ratio = (elapsed - 800) / (TOTAL_MS - 800)
      const framesTotal = Math.ceil(job.durationSec * 25)
      job.status.state = 'running'
      job.status.progress = {
        stage: stageAt(ratio),
        framesDone: Math.min(framesTotal, Math.floor(framesTotal * ratio)),
        framesTotal,
      }
    } else {
      const framesTotal = Math.ceil(job.durationSec * 25)
      job.status.state = 'done'
      job.status.progress = { stage: 'encode', framesDone: framesTotal, framesTotal }
      job.status.resultUrl = 'mock://result.mp4'
    }
    // Shallow clone so React sees a new reference per poll.
    return Promise.resolve({ ...job.status, progress: { ...job.status.progress } })
  }
}
