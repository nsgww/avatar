// Types mirroring include/avatar_service.h (RuntimeOptions / RenderOptions)
// and the HTTP contract documented in webui/README.md.

export type Provider = 'cpu' | 'spacemit'

export interface RuntimeOptions {
  /** UNet provider; FeatherHuBERT always runs on CPU. */
  provider: Provider
  threads: number
  epThreads: number
  profilePrefix: string
}

export interface RenderOptions {
  feather: boolean
  mouthOnlyBlend: boolean
  nativePasteback: boolean
  temporalSmooth: boolean
  mouthSharpen: number
  smoothAlpha: number
  patchLowpass: number
}

export const DEFAULT_RUNTIME: RuntimeOptions = {
  provider: 'spacemit',
  threads: 4,
  epThreads: 2,
  profilePrefix: '',
}

export const DEFAULT_RENDER: RenderOptions = {
  feather: true,
  mouthOnlyBlend: false,
  nativePasteback: true,
  temporalSmooth: false,
  mouthSharpen: 0.15,
  smoothAlpha: 0.9,
  patchLowpass: 0.0,
}

export interface PersonaInfo {
  id: string
  /** Display name, e.g. 进迭小哥 / 虚拟小姐姐 */
  name: string
  /** Number of reference frames downloaded for this persona. */
  frames: number
  /** Optional server-side test audio ("builtin" selector). */
  hasBuiltinAudio: boolean
}

export interface ModelInfo {
  id: string
  path: string
  present: boolean
}

export interface AvatarStatus {
  version: string
  spacemitEp: boolean
  personas: PersonaInfo[]
  models: ModelInfo[]
}

export type JobState = 'queued' | 'running' | 'done' | 'error'

export interface JobProgress {
  /** Machine stage: decode | feature | infer | compose | encode */
  stage: string
  framesDone: number
  framesTotal: number
}

export interface JobStatus {
  id: string
  persona: string
  state: JobState
  progress: JobProgress
  error?: string
  /** URL of the rendered MP4 once state === "done". */
  resultUrl?: string
  submittedAt: string
}

export type AudioSource = File | 'builtin'

export interface RenderRequest {
  persona: string
  audio: AudioSource
  runtime: RuntimeOptions
  render: RenderOptions
}

export interface AvatarApi {
  readonly kind: 'http' | 'mock'
  getStatus(): Promise<AvatarStatus>
  submitJob(req: RenderRequest): Promise<Pick<JobStatus, 'id'>>
  getJob(id: string): Promise<JobStatus>
}
