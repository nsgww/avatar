import type { PersonaInfo } from '../api/types'

const FALLBACK: PersonaInfo[] = [
  { id: 'feifan', name: '非凡 · 进迭小哥', frames: 750, hasBuiltinAudio: true },
  { id: 'zihan', name: '子涵 · 虚拟小姐姐', frames: 750, hasBuiltinAudio: true },
]

const EMOJI: Record<string, string> = { feifan: '🧑‍💻', zihan: '👩‍🎤' }

interface Props {
  personas: PersonaInfo[]
  value: string
  onChange: (id: string) => void
}

export function PersonaPicker({ personas, value, onChange }: Props) {
  const list = personas.length > 0 ? personas : FALLBACK
  return (
    <div className="persona-grid">
      {list.map((p) => (
        <button
          key={p.id}
          type="button"
          className={`persona-card${p.id === value ? ' selected' : ''}`}
          onClick={() => onChange(p.id)}
        >
          <span className="persona-emoji" aria-hidden>
            {EMOJI[p.id] ?? '🙂'}
          </span>
          <span className="persona-name">{p.name}</span>
          <span className="persona-meta">{p.frames} 帧底图</span>
        </button>
      ))}
    </div>
  )
}
