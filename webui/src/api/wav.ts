// Client-side validation of the WAV contract: 16 kHz mono PCM16.

export interface WavInfo {
  durationSec: number
  /** Expected 25 fps output frames: one frame per 640 samples. */
  frames: number
  sampleRate: number
  channels: number
  bits: number
}

function ascii(view: Uint8Array, offset: number, length: number): string {
  let out = ''
  for (let i = 0; i < length; i += 1) out += String.fromCharCode(view[offset + i])
  return out
}

export async function parseWavInfo(file: File): Promise<WavInfo> {
  const head = new Uint8Array(await file.slice(0, 4096).arrayBuffer())
  if (head.length < 44 || ascii(head, 0, 4) !== 'RIFF' || ascii(head, 8, 4) !== 'WAVE') {
    throw new Error('不是有效的 WAV 文件')
  }

  let format = 0
  let channels = 0
  let sampleRate = 0
  let bits = 0
  let dataSize = 0

  let offset = 12
  while (offset + 8 <= head.length) {
    const id = ascii(head, offset, 4)
    const size = head[offset + 4] | (head[offset + 5] << 8) | (head[offset + 6] << 16) | (head[offset + 7] << 24)
    if (id === 'fmt ' && offset + 24 <= head.length) {
      format = head[offset + 8] | (head[offset + 9] << 8)
      channels = head[offset + 10] | (head[offset + 11] << 8)
      sampleRate = (head[offset + 12] | (head[offset + 13] << 8) | (head[offset + 14] << 16) | (head[offset + 15] << 24)) >>> 0
      bits = head[offset + 22] | (head[offset + 23] << 8)
    } else if (id === 'data') {
      dataSize = size >>> 0
      break
    }
    offset += 8 + size + (size % 2)
  }

  if (format !== 1) throw new Error(`仅支持未压缩 PCM（format=${format}）`)
  if (channels !== 1 || sampleRate !== 16000 || bits !== 16) {
    throw new Error(`需要 16 kHz / 单声道 / PCM16，当前为 ${sampleRate} Hz / ${channels} 声道 / ${bits} bit`)
  }
  if (dataSize === 0) dataSize = Math.max(0, file.size - 44)
  const durationSec = dataSize / (16000 * 2)
  if (durationSec <= 0) throw new Error('音频数据为空')
  return { durationSec, frames: Math.ceil(durationSec * 25), sampleRate, channels, bits }
}
