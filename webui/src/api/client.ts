import type { AvatarApi, AvatarStatus, JobStatus, RenderRequest } from './types'

const BASE = (import.meta.env.VITE_AVATAR_API_URL ?? '').replace(/\/$/, '')

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${BASE}${path}`, init)
  } catch {
    throw new Error(`无法连接 Avatar 后端（${BASE || '同源'}${path}），请确认后端服务已启动或改用 mock 模式`)
  }
  if (!res.ok) {
    const detail = await res.text().catch(() => '')
    throw new Error(`后端返回 ${res.status}${detail ? `：${detail.slice(0, 200)}` : ''}`)
  }
  return (await res.json()) as T
}

/**
 * Real backend client. Contract (see webui/README.md):
 *   GET  /api/status        -> AvatarStatus
 *   POST /api/jobs          multipart(form-data): persona, runtime(JSON), render(JSON),
 *                           audio(file | "builtin")  -> { id }
 *   GET  /api/jobs/:id      -> JobStatus   (resultUrl points at /api/jobs/:id/result)
 */
export class HttpAvatarClient implements AvatarApi {
  readonly kind = 'http' as const

  getStatus(): Promise<AvatarStatus> {
    return request<AvatarStatus>('/api/status')
  }

  submitJob(req: RenderRequest): Promise<Pick<JobStatus, 'id'>> {
    const form = new FormData()
    form.set('persona', req.persona)
    form.set('runtime', JSON.stringify(req.runtime))
    form.set('render', JSON.stringify(req.render))
    if (req.audio === 'builtin') {
      form.set('audio', 'builtin')
    } else {
      form.set('audio', req.audio)
    }
    return request<Pick<JobStatus, 'id'>>('/api/jobs', { method: 'POST', body: form })
  }

  getJob(id: string): Promise<JobStatus> {
    return request<JobStatus>(`/api/jobs/${encodeURIComponent(id)}`)
  }
}
