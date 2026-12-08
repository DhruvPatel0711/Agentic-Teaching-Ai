import { AlertCircle, ArrowUp, Check, Paperclip, X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { type Attached } from './images'
import type { Import } from './imports'
import { MicButton } from './MicButton'

/** The message box: grows with what you type, Enter sends, "/" jumps to it from anywhere. */
export function Composer({
  value,
  onChange,
  onSend,
  busy,
  pictures,
  onFiles,
  onRemovePicture,
  pictureError,
  imports = [],
  onDismissImport,
}: {
  value: string
  onChange: (v: string) => void
  onSend: () => void
  busy: boolean
  pictures: Attached[]
  onFiles: (files: File[]) => void
  onRemovePicture: (index: number) => void
  pictureError?: string | null
  imports?: Import[]
  onDismissImport?: (key: string) => void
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
        const files = [...e.dataTransfer.files]
        if (files.length) {
          e.preventDefault()
          onFiles(files)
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
    {imports.length > 0 && (
      <ul className="imports" aria-label="Files">
        {imports.map((i) => (
          <li key={i.key} className={`import ${i.state}`}>
            {i.state === 'failed' ? <AlertCircle size={14} aria-hidden="true" /> : i.state === 'ready' ? <Check size={14} aria-hidden="true" /> : <span className="spinner" aria-hidden="true" />}
            <span className="import-name">{i.name}</span>
            <span className="import-state" role={i.state === 'failed' ? 'alert' : 'status'}>
              {i.state === 'uploading' ? 'Uploading…' : i.state === 'reading' ? 'Reading…' : i.state === 'ready' ? `Ready · ${i.detail}` : `Could not read it. ${i.detail ?? ''}`}
            </span>
            {i.state !== 'uploading' && i.state !== 'reading' && onDismissImport && (
              <button type="button" className="icon-btn" aria-label={`Dismiss ${i.name}`} onClick={() => onDismissImport(i.key)}><X size={12} aria-hidden="true" /></button>
            )}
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
      <input ref={picker} type="file" multiple hidden aria-label="Attach files"
        onChange={(e) => { onFiles([...(e.target.files ?? [])]); e.target.value = '' }} />
      <button type="button" className="attach" aria-label="Attach files" title="Attach anything: pictures, documents, slides, spreadsheets, audio, video (or paste or drop them)" disabled={busy} onClick={() => picker.current?.click()}>
        <Paperclip size={18} aria-hidden="true" />
      </button>
      <textarea
        ref={box}
        onPaste={(e) => {
          const files = [...e.clipboardData.files]
          if (files.length) { e.preventDefault(); onFiles(files) }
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
      <button type="submit" className="send" aria-label={busy ? 'Waiting for the answer' : 'Send'} title="Send" disabled={busy || (!value.trim() && pictures.length === 0)} aria-busy={busy}>
        <ArrowUp size={18} aria-hidden="true" />
      </button>
    </form>
    <p className="keys" aria-hidden="true"><kbd>Enter</kbd> send <kbd>Shift</kbd><kbd>Enter</kbd> new line <kbd>/</kbd> focus</p>
    </div>
  )
}
