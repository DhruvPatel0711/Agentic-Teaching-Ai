// Narration in Aurora's voice (Kokoro, af_heart), made once when a diagram is drawn and kept in it,
// so the diagram speaks the same in any browser, offline, and in the chat. Only this voice is used:
// a running Aurora app when one is given (fast, already warm), otherwise Kokoro inside this server.
import { Mp3Encoder } from '@breezystack/lamejs'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export const VOICE = 'af_heart'
const MODEL = 'onnx-community/Kokoro-82M-v1.0-ONNX'
const KBPS = 48

type Pcm = { rate: number; samples: Int16Array }
type Kokoro = { generate(text: string, o: { voice: string }): Promise<{ audio: Float32Array; sampling_rate: number }> }

let model: Promise<Kokoro> | null = null

/** Loads Kokoro once (the first time it downloads the model, about 330 MB, into `models`). */
export function warm(models: string): Promise<Kokoro> {
  model ??= (async () => {
    const { env } = await import('@huggingface/transformers')
    env.cacheDir = models
    const { KokoroTTS } = await import('kokoro-js')
    // full precision: about three times faster than q8 on a laptop CPU (3 s for 10 s of speech)
    return (await KokoroTTS.from_pretrained(MODEL, { dtype: 'fp32', device: 'cpu' })) as unknown as Kokoro
  })()
  model.catch(() => { model = null }) // a failed load may be retried by the next drawing
  return model
}

/** 16-bit samples from a WAV file (the Aurora app's voice answers in WAV). */
export function wavPcm(wav: Uint8Array): Pcm {
  const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength)
  let rate = 24000
  for (let at = 12; at + 8 <= wav.length; ) {
    const id = String.fromCharCode(...wav.subarray(at, at + 4))
    const size = view.getUint32(at + 4, true)
    if (id === 'fmt ') rate = view.getUint32(at + 12, true)
    if (id === 'data') return { rate, samples: new Int16Array(wav.slice(at + 8, at + 8 + size).buffer) }
    at += 8 + size + (size % 2)
  }
  throw new Error('not a WAV file')
}

/** An MP3 data URL from 16-bit mono samples. */
export function mp3(pcm: Pcm): string {
  const enc = new Mp3Encoder(1, pcm.rate, KBPS)
  const parts: Uint8Array[] = []
  for (let i = 0; i < pcm.samples.length; i += 1152) parts.push(enc.encodeBuffer(pcm.samples.subarray(i, i + 1152)))
  parts.push(enc.flush())
  return `data:audio/mpeg;base64,${Buffer.concat(parts.map((p) => Buffer.from(p))).toString('base64')}`
}

async function speak(text: string, api: string | undefined, models: string): Promise<Pcm> {
  if (api) {
    try {
      const r = await fetch(`${api}/api/tts`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text, voice: VOICE, speed: 1 }),
        signal: AbortSignal.timeout(60_000),
      })
      if (r.ok) return wavPcm(new Uint8Array(await r.arrayBuffer()))
    } catch {
      // the app is not running: Kokoro here says it in the same voice
    }
  }
  const out = await (await warm(models)).generate(text, { voice: VOICE })
  const samples = new Int16Array(out.audio.length)
  for (let i = 0; i < samples.length; i++) samples[i] = Math.max(-1, Math.min(1, out.audio[i])) * 0x7fff
  return { rate: out.sampling_rate, samples }
}

/**
 * Each distinct narration of a scene, spoken: narration text to MP3 data URL. Clips are kept in
 * `cache`, so drawing a lesson again only voices what changed. Stops waiting after `budgetMs`
 * (a first run may still be downloading the model) and returns what it has; missing narrations
 * stay silent in the player rather than falling back to another voice.
 */
export async function narrate(
  texts: string[],
  o: { api?: string; models: string; cache: string; budgetMs: number },
): Promise<{ clips: Record<string, string>; missing: number }> {
  mkdirSync(o.cache, { recursive: true })
  const clips: Record<string, string> = {}
  const deadline = Date.now() + o.budgetMs
  let missing = 0
  for (const text of [...new Set(texts.filter((t) => t.trim()))]) { // keyed by the exact narration, as the player asks
    const file = join(o.cache, `${createHash('sha1').update(`${VOICE}|${text}`).digest('hex')}.txt`)
    if (existsSync(file)) {
      clips[text] = readFileSync(file, 'utf8')
      continue
    }
    const left = deadline - Date.now()
    if (left <= 0) { missing++; continue }
    try {
      const pcm = await Promise.race([speak(text, o.api, o.models), new Promise<never>((_, no) => setTimeout(() => no(new Error('slow')), left))])
      clips[text] = mp3(pcm)
      writeFileSync(file, clips[text])
    } catch {
      missing++
    }
  }
  return { clips, missing }
}
