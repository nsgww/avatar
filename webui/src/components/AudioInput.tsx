import { useRef, useState } from 'react'
import type { ChangeEvent, DragEvent } from 'react'
import { parseWavInfo } from '../api/wav'
import type { WavInfo } from '../api/wav'
import type { AudioSource } from '../api/types'

interface Props {
  persona: string
  value: AudioSource | null
  onChange: (audio: AudioSource | null, info: WavInfo | null) => void
}

export function AudioInput({ persona, value, onChange }: Props) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragOver, setDragOver] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<WavInfo | null>(null)

  const acceptFile = async (file: File | undefined) => {
    if (!file) return
    try {
      const wav = await parseWavInfo(file)
      setError(null)
      setInfo(wav)
      onChange(file, wav)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      setInfo(null)
      onChange(null, null)
    }
  }

  const onPick = (e: ChangeEvent<HTMLInputElement>) => {
    void acceptFile(e.target.files?.[0])
    e.target.value = ''
  }

  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setDragOver(false)
    void acceptFile(e.dataTransfer.files?.[0])
  }

  const useBuiltin = () => {
    setError(null)
    setInfo(null)
    onChange('builtin', null)
  }

  const isBuiltin = value === 'builtin'
  const file = value instanceof File ? value : null

  return (
    <div className="audio-input">
      <div
        className={`dropzone${dragOver ? ' over' : ''}`}
        role="button"
        tabIndex={0}
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => e.key === 'Enter' && inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault()
          setDragOver(true)
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={onDrop}
      >
        <input ref={inputRef} type="file" accept=".wav,audio/wav,audio/x-wav" hidden onChange={onPick} />
        <span className="dropzone-icon" aria-hidden>
          🎙️
        </span>
        <span className="dropzone-text">
          {file ? file.name : '点击或拖拽上传 WAV'}
          <small>16 kHz 单声道 PCM16，每 640 样本（25 fps）对应一帧</small>
        </span>
      </div>

      <button type="button" className={`chip${isBuiltin ? ' selected' : ''}`} onClick={useBuiltin}>
        使用服务器内置测试音频（{persona}_test.wav）
      </button>

      {file && info && (
        <p className="hint ok">
          ✅ {info.durationSec.toFixed(2)} s · 预计渲染 {info.frames} 帧 @ 25 fps
        </p>
      )}
      {error && <p className="hint err">❌ {error}</p>}
    </div>
  )
}
