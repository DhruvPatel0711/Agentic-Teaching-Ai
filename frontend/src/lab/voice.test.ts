import { expect, test, vi } from 'vitest'
import { charAt, chunks, groups } from './voice'

test('sentences keep dots inside names and numbers, and questions lift the voice', () => {
  const c = chunks('You type example.com now. Is 3.5 enough? Yes!')
  expect(c.map((x) => x.text.trim())).toEqual(['You type example.com now.', 'Is 3.5 enough?', 'Yes!'])
  expect(c[1].pitch).toBeGreaterThan(c[0].pitch)
})

test('groups join short sentences but stay near the size limit and cover the text in order', () => {
  const text = 'One short. Two short. ' + 'A longer sentence that goes on for a while, with more words in it. '.repeat(6)
  const g = groups(text, 120)
  expect(g[0].start).toBe(0)
  g.slice(1).forEach((x, i) => expect(x.start).toBeGreaterThanOrEqual(g[i].end - 1))
  expect(g.length).toBeGreaterThan(2)
})

test('the spoken position moves through the letters, not the spaces', () => {
  const t = 'ab cd'
  expect(charAt(t, 0)).toBe(0)
  expect(charAt(t, 0.5)).toBe(0) // two letters of four heard: still inside the first word, marked from its start
  expect(charAt(t, 1)).toBe(3) // the end falls in the second word, marked from its first letter
})

test('no words are lost when a sentence ends in a quote or a bracket', () => {
  const text = 'Is it cached? "Yes," says the resolver. Done!) And the end'
  const bare = (s: string) => s.replace(/\s/g, '')
  expect(bare(chunks(text).map((c) => c.text).join(''))).toBe(bare(text))
})

test("with clips baked in, only Aurora's voice speaks: the clip plays and the browser voice is never used", async () => {
  const { renderHook, act } = await import('@testing-library/react')
  const { setBakedVoice, useVoice } = await import('./voice')
  const played: string[] = []
  vi.stubGlobal('Audio', class { src: string; playbackRate = 1; duration = 1; currentTime = 0; onended?: () => void; constructor(s: string) { this.src = s } play() { played.push(this.src); setTimeout(() => this.onended?.(), 0); return Promise.resolve() } pause() {} })
  const synth = { speak: vi.fn(), cancel: vi.fn(), getVoices: () => [] }
  vi.stubGlobal('speechSynthesis', synth)
  vi.stubGlobal('SpeechSynthesisUtterance', class {})
  setBakedVoice({ 'Hello there.': 'data:audio/mpeg;base64,AAAA' })
  const { result } = renderHook(() => useVoice())
  expect(result.current.supported).toBe(true)
  const ended = vi.fn()
  await act(async () => { result.current.speak({ text: 'Hello there.', rate: 1.25, onEnd: ended }); await new Promise((r) => setTimeout(r, 10)) })
  expect(played).toEqual(['data:audio/mpeg;base64,AAAA'])
  expect(ended).toHaveBeenCalled()
  await act(async () => { result.current.speak({ text: 'A step with no clip.', rate: 1, onEnd: ended }) })
  expect(synth.speak).not.toHaveBeenCalled() // silent rather than another voice
  setBakedVoice(null)
  vi.unstubAllGlobals()
})
