import { ArrowUp, ImagePlus, X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { MAX_PICTURES, type Attached } from './images'
import { MicButton } from './MicButton'

/** The message box: grows with what you type, Enter sends, "/" jumps to it from anywhere. */
export function Composer({
  value,
  onChange,
  onSend,
  busy,
  pictures,
  onPictures,
  onRemovePicture,
  pictureError,
}: {
  value: string
  onChange: (v: string) => void
  onSend: () => void
  busy: boolean
  pictures: Attached[]
  onPictures: (files: File[]) => void
  onRemovePicture: (index: number) => void
  pictureError?: string | null
}) {
  const picker = useRef<HTMLInputElement>(null)
  const box = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    const el = box.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`
  }, [value])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName
      if (e.key === '/' && tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') {
        e.preventDefault()
        box.current?.focus()
      }
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [])

  return (
    <div
      className="composer-wrap"
      onDragOver={(e) => e.dataTransfer.types.includes('Files') && e.preventDefault()}
      onDrop={(e) => {
        const files = [...e.dataTransfer.files].filter((f) => f.type.startsWith('image/'))
        if (files.length) {
          e.preventDefault()
          onPictures(files)
        }
      }}
    >
    {pictures.length > 0 && (
      <ul className="pictures" aria-label="Attached pictures">
        {pictures.map((p, i) => (
          <li key={i}>
            <img src={p.url} alt={`Attached picture ${i + 1}`} />
            <button type="button" aria-label={`Remove picture ${i + 1}`} onClick={() => onRemovePicture(i)}><X size={12} aria-hidden="true" /></button>
          </li>
        ))}
      </ul>
    )}
    {pictureError && <p className="hint warn" role="alert">{pictureError}</p>}
    <form
      className="composer"
      onSubmit={(e) => {
        e.preventDefault()
        onSend()
      }}
    >
      <input ref={picker} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden aria-label="Attach pictures"
        onChange={(e) => { onPictures([...(e.target.files ?? [])]); e.target.value = '' }} />
      <button type="button" className="attach" aria-label="Attach a picture" title="Attach a picture (or paste or drop one)" disabled={busy || pictures.length >= MAX_PICTURES} onClick={() => picker.current?.click()}>
        <ImagePlus size={18} aria-hidden="true" />
      </button>
      <textarea
        ref={box}
        onPaste={(e) => {
          const files = [...e.clipboardData.files].filter((f) => f.type.startsWith('image/'))
          if (files.length) { e.preventDefault(); onPictures(files) }
        }}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault()
            onSend()
          }
        }}
        placeholder="Ask anything"
        rows={1}
        aria-label="Message"
      />
      <MicButton disabled={busy} onText={(t) => onChange(value ? `${value} ${t}` : t)} />
      <button type="submit" className="send" aria-label={busy ? 'Waiting for the answer' : 'Send'} title="Send" disabled={busy || (!value.trim() && pictures.length === 0)}>
        <ArrowUp size={18} aria-hidden="true" />
      </button>
    </form>
    <p className="keys" aria-hidden="true"><kbd>Enter</kbd> send <kbd>Shift</kbd><kbd>Enter</kbd> new line <kbd>/</kbd> focus</p>
    </div>
  )
}
