import { useEffect, useState } from 'react'
import { avatarApi } from '../api'
import type { AvatarStatus } from '../api/types'

export function StatusPanel() {
  const [status, setStatus] = useState<AvatarStatus | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    avatarApi
      .getStatus()
      .then((s) => alive && setStatus(s))
      .catch((err) => alive && setError(err instanceof Error ? err.message : String(err)))
    return () => {
      alive = false
    }
  }, [])

  if (error) return <p className="hint err">❌ {error}</p>
  if (!status) return <p className="hint">加载运行状态中…</p>

  return (
    <div className="status-grid">
      <div className="stat-card">
        <span className="stat-label">组件版本</span>
        <span className="stat-value">{status.version}</span>
      </div>
      <div className="stat-card">
        <span className="stat-label">SpaceMIT EP</span>
        <span className={`stat-value ${status.spacemitEp ? 'ok' : 'warn'}`}>
          {status.spacemitEp ? '可用（K3 NPU）' : '不可用（仅 CPU）'}
        </span>
      </div>
      <div className="stat-card">
        <span className="stat-label">API 模式</span>
        <span className="stat-value">{avatarApi.kind === 'mock' ? 'Mock 演示' : 'HTTP 后端'}</span>
      </div>

      <section className="stat-wide">
        <h3>模型文件</h3>
        <ul className="check-list">
          {status.models.map((m) => (
            <li key={m.id} className={m.present ? 'ok' : 'missing'}>
              {m.present ? '✅' : '❌'} <code>{m.id}</code>
              <small>{m.path}</small>
            </li>
          ))}
        </ul>
      </section>

      <section className="stat-wide">
        <h3>可用人物</h3>
        <ul className="check-list">
          {status.personas.map((p) => (
            <li key={p.id} className="ok">
              ✅ {p.name} <small>{p.frames} 帧底图</small>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
