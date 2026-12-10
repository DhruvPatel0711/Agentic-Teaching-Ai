import { createServer } from 'node:http'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { mp3, narrate, VOICE, wavPcm } from '../src/voice'

/** A WAV of a short tone, as Aurora's voice answers. */
function wav(seconds = 0.3, rate = 24000) {
  const n = Math.round(seconds * rate)
  const b = Buffer.alloc(44 + n * 2)
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8)
  b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22)
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34)
  b.write('data', 36); b.writeUInt32LE(n * 2, 40)
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / 10) * 8000), 44 + i * 2)
  return b
}

test('a WAV becomes a small MP3 data URL', () => {
  const pcm = wavPcm(new Uint8Array(wav()))
  expect(pcm.rate).toBe(24000)
  expect(pcm.samples.length).toBe(7200)
  const url = mp3(pcm)
  expect(url.startsWith('data:audio/mpeg;base64,')).toBe(true)
  expect(url.length).toBeLessThan(wav().length) // smaller than the WAV it came from
})

test('each narration is spoken once in Aurora voice, kept by its exact text, and reused', async () => {
  const asked: { text: string; voice: string }[] = []
  const srv = createServer((req, res) => {
    let body = ''
    req.on('data', (c) => (body += c))
    req.on('end', () => { asked.push(JSON.parse(body)); res.setHeader('content-type', 'audio/wav'); res.end(wav()) })
  }).listen(0)
  const api = `http://127.0.0.1:${(srv.address() as { port: number }).port}`
  const home = mkdtempSync(join(tmpdir(), 'aurora-voice-'))
  const o = { api, models: join(home, 'models'), cache: join(home, 'voice'), budgetMs: 10_000 }
  const steps = ['First, the question.', 'Then the answer. ', 'First, the question.', '']
  const one = await narrate(steps, o)
  expect(Object.keys(one.clips)).toEqual(['First, the question.', 'Then the answer. ']) // exact text, once each, none for an empty step
  expect(asked.map((a) => a.voice)).toEqual([VOICE, VOICE])
  const again = await narrate(steps, o)
  expect(asked).toHaveLength(2) // drawn again: nothing spoken twice
  expect(again.clips).toEqual(one.clips)
  srv.close()
})
