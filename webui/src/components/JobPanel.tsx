import { useEffect, useRef } from 'react'
import type { JobStatus } from '../api/types'

const STAGE_TEXT: Record<string, string> = {
  queued: '排队中',
  decode: '音频解码',
  feature: 'FeatherHuBERT 特征提取（CPU）',
  infer: '人物 UNet 推理',
  compose: '人脸贴回合成',
  encode: 'MP4 编码（硬件 H.264）',
}

function stageText(stage: string): string {
  return STAGE_TEXT[stage] ?? stage
}

function MockPreview({ framesTotal }: { framesTotal: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    let raf = 0
    const bars = 48
    const draw = (t: number) => {
      const { width: w, height: h } = canvas
      const bg = ctx.createLinearGradient(0, 0, w, h)
      bg.addColorStop(0, '#141a2e')
      bg.addColorStop(1, '#1e1230')
      ctx.fillStyle = bg
      ctx.fillRect(0, 0, w, h)
      const bw = w / bars
      for (let i = 0; i < bars; i += 1) {
        const amp = (Math.sin(t / 260 + i * 0.55) + Math.sin(t / 140 + i * 1.3)) / 2
        const bh = h * 0.06 + (amp * 0.5 + 0.5) * h * 0.3
        ctx.fillStyle = `hsl(${265 + amp * 30}, 85%, ${60 + amp * 12}%)`
        ctx.fillRect(i * bw + bw * 0.25, h / 2 - bh / 2, bw * 0.5, bh)
      }
      raf = requestAnimationFrame(draw)
    }
    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [])

  return (
    <figure className="mock-preview">
      <canvas ref={canvasRef} width={640} height={360} />
      <figcaption>Mock 演示画面 · 预计 {framesTotal} 帧 @ 25 fps（真实模式下此处播放渲染出的 MP4）</figcaption>
    </figure>
  )
}

export function JobPanel({ job }: { job: JobStatus | null }) {
  if (!job) {
    return (
      <div className="panel empty">
        <p>还没有渲染任务。选择人物和音频后点击「开始渲染」。</p>
      </div>
    )
  }

  const { state, progress } = job
  const pct = progress.framesTotal > 0 ? Math.round((progress.framesDone / progress.framesTotal) * 100) : 0
  const running = state === 'running' || state === 'queued'

  return (
    <div className="panel">
      <div className="job-header">
        <span className={`badge state-${state}`}>
          {state === 'queued' && '排队中'}
          {state === 'running' && '渲染中'}
          {state === 'done' && '已完成'}
          {state === 'error' && '失败'}
        </span>
        <span className="job-id">任务 {job.id}</span>
      </div>

      {state === 'error' ? (
        <p className="hint err">❌ {job.error ?? '未知错误'}</p>
      ) : (
        <>
          <p className="stage">{stageText(progress.stage)}</p>
          <div className="progress">
            <div className="progress-bar" style={{ width: `${running ? Math.max(pct, 2) : 100}%` }} />
          </div>
          <p className="hint">
            {progress.framesDone} / {progress.framesTotal} 帧（{running ? pct : 100}%）
          </p>
        </>
      )}

      {state === 'done' &&
        (job.resultUrl?.startsWith('mock://') ? (
          <MockPreview framesTotal={progress.framesTotal} />
        ) : job.resultUrl ? (
          <video className="result-video" controls src={job.resultUrl} />
        ) : (
          <p className="hint err">任务完成但缺少结果地址</p>
        ))}

      {state === 'done' && job.resultUrl && !job.resultUrl.startsWith('mock://') && (
        <a className="btn-link" href={job.resultUrl} download={`avatar-${job.persona}-${job.id}.mp4`}>
          下载 MP4
        </a>
      )}
    </div>
  )
}
