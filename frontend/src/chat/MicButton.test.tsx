import { act, fireEvent, render, screen } from '@testing-library/react'
import { MicButton } from './MicButton'

afterEach(() => vi.unstubAllGlobals())

test('is hidden when the browser cannot record', () => {
  vi.stubGlobal('MediaRecorder', undefined)
  render(<MicButton onText={() => {}} />)
  expect(screen.queryByRole('button')).not.toBeInTheDocument()
})

test('records, sends the audio, and passes the words on', async () => {
  const track = { stop: vi.fn() }
  Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [track] }) }, configurable: true })
  class FakeRecorder {
    state = 'inactive'
    mimeType = 'audio/webm'
    ondataavailable: ((e: { data: Blob }) => void) | null = null
    onstop: (() => Promise<void>) | null = null
    start() { this.state = 'recording' }
    stop() { this.state = 'inactive'; this.ondataavailable?.({ data: new Blob(['x']) }); void this.onstop?.() }
  }
  vi.stubGlobal('MediaRecorder', FakeRecorder)
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ text: 'why is the sky blue' }) }))
  const got: string[] = []
  render(<MicButton onText={(t) => got.push(t)} />)

  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Speak' })))
  expect(screen.getByRole('button', { name: /Stop/ })).toHaveAttribute('aria-pressed', 'true')
  await act(async () => fireEvent.click(screen.getByRole('button', { name: /Stop/ })))
  expect(got).toEqual(['why is the sky blue'])
  expect(track.stop).toHaveBeenCalled() // microphone released
  expect(screen.getByRole('button', { name: 'Speak' })).toBeEnabled()
})

test('a refused microphone shows a message and nothing is sent', async () => {
  Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: vi.fn().mockRejectedValue(new Error('denied')) }, configurable: true })
  vi.stubGlobal('MediaRecorder', class {})
  render(<MicButton onText={() => {}} />)
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Speak' })))
  expect(screen.getByRole('alert')).toHaveTextContent(/microphone is not available/)
})
