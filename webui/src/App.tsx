import { useCallback, useEffect, useState } from 'react'
import { avatarApi } from './api'
import type { PersonaInfo } from './api/types'
import { DEFAULT_RENDER, DEFAULT_RUNTIME } from './api/types'
import type { RenderOptions, RuntimeOptions } from './api/types'
import type { WavInfo } from './api/wav'
import type { AudioSource } from './api/types'
import { useJobRunner } from './hooks/useJobRunner'
import { PersonaPicker } from './components/PersonaPicker'
import { AudioInput } from './components/AudioInput'
import { RenderOptionsForm, RuntimeOptionsForm } from './components/OptionsForms'
import { JobPanel } from './components/JobPanel'
import { StatusPanel } from './components/StatusPanel'

type Tab = 'render' | 'status'

export default function App() {
  const [tab, setTab] = useState<Tab>('render')
  const [personas, setPersonas] = useState<PersonaInfo[]>([])
  const [persona, setPersona] = useState('feifan')
  const [audio, setAudio] = useState<AudioSource | null>(null)
  const [wavInfo, setWavInfo] = useState<WavInfo | null>(null)
  const [runtime, setRuntime] = useState<RuntimeOptions>({ ...DEFAULT_RUNTIME })
  const [render, setRender] = useState<RenderOptions>({ ...DEFAULT_RENDER })
  const { job, submitting, error, submit, reset } = useJobRunner()

  useEffect(() => {
    avatarApi
      .getStatus()
      .then((s) => {
        setPersonas(s.personas)
        if (s.personas.length > 0) setPersona((prev) => (s.personas.some((p) => p.id === prev) ? prev : s.personas[0].id))
        setRuntime((prev) => (s.spacemitEp ? prev : { ...prev, provider: 'cpu' }))
      })
      .catch(() => {
        /* 状态拉取失败不阻塞渲染页 */
      })
  }, [])

  const onAudioChange = useCallback((next: AudioSource | null, info: WavInfo | null) => {
    setAudio(next)
    setWavInfo(info)
  }, [])

  const canSubmit = audio !== null && !submitting && (!job || job.state === 'done' || job.state === 'error')

  return (
    <div className="app">
      <header className="app-header">
        <div>
          <h1>Avatar 数字人推理</h1>
          <p className="subtitle">FeatherHuBERT 音频特征 + 人物 UNet 口型生成 · SpacemiT K3</p>
        </div>
        <nav className="tabs">
          <button type="button" className={tab === 'render' ? 'active' : ''} onClick={() => setTab('render')}>
            渲染任务
          </button>
          <button type="button" className={tab === 'status' ? 'active' : ''} onClick={() => setTab('status')}>
            运行状态
          </button>
        </nav>
      </header>

      {tab === 'status' ? (
        <main className="status-page">
          <StatusPanel />
        </main>
      ) : (
        <main className="render-page">
          <section className="card">
            <h2>1 · 选择人物</h2>
            <PersonaPicker personas={personas} value={persona} onChange={setPersona} />
          </section>

          <section className="card">
            <h2>2 · 输入语音</h2>
            <AudioInput persona={persona} value={audio} onChange={onAudioChange} />
          </section>

          <section className="card">
            <h2>3 · 推理与渲染选项</h2>
            <div className="options-grid">
              <RuntimeOptionsForm value={runtime} onChange={setRuntime} />
              <RenderOptionsForm value={render} onChange={setRender} />
            </div>
          </section>

          <section className="card">
            <h2>4 · 渲染与结果</h2>
            <div className="actions">
              <button
                type="button"
                className="btn-primary"
                disabled={!canSubmit}
                onClick={() => void submit({ persona, audio: audio as AudioSource, runtime, render })}
              >
                {submitting ? '提交中…' : '🎬 开始渲染'}
              </button>
              {job && (
                <button type="button" className="btn-ghost" onClick={reset}>
                  清空
                </button>
              )}
              {audio === 'builtin' && wavInfo === null && (
                <span className="hint">内置测试音频约 5 s，预计 125 帧 @ 25 fps</span>
              )}
            </div>
            {error && <p className="hint err">❌ {error}</p>}
            <JobPanel job={job} />
          </section>
        </main>
      )}

      <footer className="app-footer">
        API 模式：{avatarApi.kind === 'mock' ? 'Mock 演示（VITE_AVATAR_API=mock）' : 'HTTP 后端（/api，见 webui/README.md 契约）'}
      </footer>
    </div>
  )
}
