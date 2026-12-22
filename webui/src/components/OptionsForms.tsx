import type { RenderOptions, RuntimeOptions } from '../api/types'

export function RuntimeOptionsForm({
  value,
  onChange,
}: {
  value: RuntimeOptions
  onChange: (next: RuntimeOptions) => void
}) {
  return (
    <fieldset className="options-form">
      <legend>运行时</legend>
      <label className="field">
        <span>推理后端</span>
        <select
          value={value.provider}
          onChange={(e) => onChange({ ...value, provider: e.target.value as RuntimeOptions['provider'] })}
        >
          <option value="spacemit">SpaceMIT EP（K3 NPU）</option>
          <option value="cpu">CPU</option>
        </select>
        <small>FeatherHuBERT 特征模型始终运行在 CPU；此项只影响人物 UNet。</small>
      </label>
      <div className="field-row">
        <label className="field">
          <span>CPU 线程</span>
          <input
            type="number"
            min={1}
            max={16}
            value={value.threads}
            onChange={(e) => onChange({ ...value, threads: Number(e.target.value) })}
          />
        </label>
        <label className="field">
          <span>EP 线程</span>
          <input
            type="number"
            min={1}
            max={8}
            value={value.epThreads}
            onChange={(e) => onChange({ ...value, epThreads: Number(e.target.value) })}
          />
        </label>
      </div>
    </fieldset>
  )
}

interface ToggleProps {
  label: string
  desc: string
  checked: boolean
  onChange: (checked: boolean) => void
}

function Toggle({ label, desc, checked, onChange }: ToggleProps) {
  return (
    <label className="toggle">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="toggle-body">
        <span className="toggle-label">{label}</span>
        <small>{desc}</small>
      </span>
    </label>
  )
}

interface SliderProps {
  label: string
  value: number
  onChange: (v: number) => void
  disabled?: boolean
}

function Slider({ label, value, onChange, disabled }: SliderProps) {
  return (
    <label className={`slider${disabled ? ' disabled' : ''}`}>
      <span className="slider-label">
        {label}
        <output>{value.toFixed(2)}</output>
      </span>
      <input
        type="range"
        min={0}
        max={1}
        step={0.01}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  )
}

export function RenderOptionsForm({
  value,
  onChange,
}: {
  value: RenderOptions
  onChange: (next: RenderOptions) => void
}) {
  const set = <K extends keyof RenderOptions>(key: K, v: RenderOptions[K]) => onChange({ ...value, [key]: v })
  return (
    <fieldset className="options-form">
      <legend>渲染选项</legend>
      <Toggle
        label="原生贴回"
        desc="默认行为，与 bianbu-avatar 一致：直接替换人脸区域"
        checked={value.nativePasteback}
        onChange={(v) => set('nativePasteback', v)}
      />
      <Toggle
        label="边缘羽化"
        desc="贴回 mask 边缘羽化，弱化接缝"
        checked={value.feather}
        onChange={(v) => set('feather', v)}
      />
      <Toggle
        label="仅口部混合"
        desc="关闭原生贴回时启用：仅口部区域做残差混合"
        checked={value.mouthOnlyBlend}
        onChange={(v) => set('mouthOnlyBlend', v)}
      />
      <Toggle
        label="时序平滑"
        desc="跨帧平滑口型，缓解抖动（smooth_alpha）"
        checked={value.temporalSmooth}
        onChange={(v) => set('temporalSmooth', v)}
      />
      <Slider label="嘴部锐化" value={value.mouthSharpen} onChange={(v) => set('mouthSharpen', v)} />
      <Slider
        label="平滑系数"
        value={value.smoothAlpha}
        disabled={!value.temporalSmooth}
        onChange={(v) => set('smoothAlpha', v)}
      />
      <Slider label="贴片低通" value={value.patchLowpass} onChange={(v) => set('patchLowpass', v)} />
    </fieldset>
  )
}
