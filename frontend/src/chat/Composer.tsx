import { AlertCircle, ArrowUp, Check, FileAudio, FileImage, FileSpreadsheet, FileText, FileVideo, Paperclip, Plus, Presentation, X, type LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { type Attached } from './images'
import type { Import } from './imports'
import { MaterialPicker, mentionAt } from './MaterialPicker'
import { MicButton } from './MicButton'
import type { DocumentInfo } from './socket'

const KINDS: [RegExp, LucideIcon][] = [
  [/\.(png|jpe?g|webp|gif)$/i, FileImage],
  [/\.(xlsx?|csv)$/i, FileSpreadsheet],
  [/\.(pptx?|key)$/i, Presentation],
  [/\.(mp3|wav|m4a|ogg|flac|aac|opus)$/i, FileAudio],
  [/\.(mp4|mov|mkv|avi|webm)$/i, FileVideo],
]
export type MenuItem = { id: string; label: string; hint?: string; icon: LucideIcon; onSelect: () => void }

const iconFor = (name: string) => KINDS.find(([re]) => re.test(name))?.[1] ?? FileText

export const fileSize = (n?: number) => (n === undefined ? '' : n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`)

function importState(i: Import) {
  if (i.state === 'uploading') return i.progress !== undefined ? `Uploading ${i.progress}%` : 'Uploading…'
  if (i.state === 'reading') return 'Reading…'
  if (i.state === 'ready') return `Ready · ${i.detail}`
  const first = (i.detail ?? '').split(/(?<=\.)\s/)[0] // the chip is small: the first sentence, the rest in its tooltip
  return `Could not read it. ${first}`
}

/** The message box: attached pictures and files sit in a tray above the text, the actions in a row below.
 *  It grows with what you type, Enter sends, "/" jumps to it from anywhere, and files can be dropped on it. */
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
  tools,
  menu = [],
  focus = [],
  onFocus,
  onDrawOn,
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
  tools?: ReactNode // more buttons beside the + menu (the chat's materials)
  menu?: MenuItem[] // more entries in the + menu
  focus?: DocumentInfo[] // materials picked for this message with @
  onFocus?: (docs: DocumentInfo[]) => void
  onDrawOn?: (index: number) => void // open a picture in the sketch pad
}) {
  const picker = useRef<HTMLInputElement>(null)
  const box = useRef<HTMLTextAreaElement>(null)
  const [dragging, setDragging] = useState(false)
  const [open, setOpen] = useState(false)
  const plus = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (e: PointerEvent) => { if (!plus.current?.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    addEventListener('pointerdown', away)
    addEventListener('keydown', esc)
    return () => { removeEventListener('pointerdown', away); removeEventListener('keydown', esc) }
  }, [open])
  const mention = onFocus ? mentionAt(value) : null
  const pickerKeys = useRef<((e: React.KeyboardEvent) => boolean) | null>(null)
  const pick = (d: DocumentInfo) => {
    onFocus?.([...focus, d])
    onChange(value.replace(/@[^\s@]*$/, ''))
    box.current?.focus()
  }
  const items: MenuItem[] = [{ id: 'files', label: 'Files and pictures', hint: 'or paste or drop them', icon: Paperclip, onSelect: () => picker.current?.click() }, ...menu]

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

  const tray = pictures.length > 0 || imports.length > 0 || focus.length > 0
  return (
    <div
      className="composer-wrap"
      onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDragging(true) } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false) }}
      onDrop={(e) => {
        setDragging(false)
        const files = [...e.dataTransfer.files]
        if (files.length) {
          e.preventDefault()
          onFiles(files)
        }
      }}
    >
      <form className={`composer${dragging ? ' dragging' : ''}`} onSubmit={(e) => { e.preventDefault(); onSend() }}>
        {tray && (
          <ul className="tray" aria-label="Attached">
            {pictures.map((p, i) => (
              <li key={`p${i}`} className="chip picture">
                {onDrawOn ? (
                  <button type="button" className="chip-draw" aria-label={`Draw on picture ${i + 1}`} title="Draw on it" onClick={() => onDrawOn(i)}><img src={p.url} alt="" /></button>
                ) : <img src={p.url} alt={`Attached picture ${i + 1}`} />}
                <span className="chip-name">{p.marks ? `Marked: ${p.marks}` : `Picture ${i + 1}`}</span>
                <button type="button" className="chip-x" aria-label={`Remove picture ${i + 1}`} onClick={() => onRemovePicture(i)}><X size={12} aria-hidden="true" /></button>
              </li>
            ))}
            {focus.map((d) => (
              <li key={`m${d.id}`} className="chip material" title="The answer reads only the files picked here">
                <span className="chip-icon" aria-hidden="true"><FileText size={14} /></span>
                <span className="chip-name">{d.title}</span>
                <button type="button" className="chip-x" aria-label={`Do not use ${d.title}`} onClick={() => onFocus?.(focus.filter((x) => x.id !== d.id))}><X size={12} aria-hidden="true" /></button>
              </li>
            ))}
            {imports.map((i) => {
              const Icon = iconFor(i.name)
              const done = i.state === 'ready' || i.state === 'failed'
              return (
                <li key={i.key} className={`chip import ${i.state}`} title={i.state === 'failed' ? i.detail : undefined}>
                  <span className="chip-icon" aria-hidden="true">
                    {i.state === 'failed' ? <AlertCircle size={16} /> : i.state === 'ready' ? <Check size={16} /> : i.state === 'reading' ? <span className="spinner" /> : <Icon size={16} />}
                  </span>
                  <span className="chip-text">
                    <span className="chip-name" title={i.name}>{i.name}</span>
                    <span className="chip-state" role={i.state === 'failed' ? 'alert' : 'status'}>{importState(i)}{i.state !== 'failed' && i.size !== undefined ? ` · ${fileSize(i.size)}` : ''}</span>
                  </span>
                  {i.state === 'uploading' && i.progress !== undefined && <span className="chip-progress" style={{ transform: `scaleX(${i.progress / 100})` }} aria-hidden="true" />}
                  {done && onDismissImport && (
                    <button type="button" className="chip-x" aria-label={`Dismiss ${i.name}`} onClick={() => onDismissImport(i.key)}><X size={12} aria-hidden="true" /></button>
                  )}
                </li>
              )
            })}
          </ul>
        )}
        <textarea
          ref={box}
          onPaste={(e) => {
            const files = [...e.clipboardData.files]
            if (files.length) { e.preventDefault(); onFiles(files) }
          }}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (mention !== null && pickerKeys.current?.(e)) { e.preventDefault(); return }
            if (mention !== null && e.key === 'Escape') { onChange(value.replace(/@([^\s@]*)$/, '$1')); return }
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              onSend()
            }
          }}
          placeholder={dragging ? 'Drop to attach' : onFocus ? 'Ask anything, @ to pick a file' : 'Ask anything'}
          rows={1}
          aria-label="Message"
          aria-describedby="composer-keys"
        />
        {mention !== null && <MaterialPicker query={mention} exclude={focus.map((d) => d.id)} onPick={pick} keyRef={pickerKeys} />}
        <p id="composer-keys" className="sr-only">Enter sends, Shift and Enter starts a new line, and the slash key jumps here from anywhere.</p>
        <div className="composer-bar">
          <input ref={picker} type="file" multiple hidden aria-label="Attach files"
            onChange={(e) => { onFiles([...(e.target.files ?? [])]); e.target.value = '' }} />
          <div className="plus" ref={plus}>
            <button type="button" className="attach plus-btn" aria-label="Add" aria-haspopup="menu" aria-expanded={open} title="Add files, materials or a sketch" disabled={busy} onClick={() => setOpen((v) => !v)}>
              <Plus size={18} aria-hidden="true" />
            </button>
            {open && (
              <div className="plus-menu" role="menu" aria-label="Add">
                {items.map(({ id, label, hint, icon: Icon, onSelect }) => (
                  <button key={id} type="button" role="menuitem" onClick={() => { setOpen(false); onSelect() }}>
                    <Icon size={16} aria-hidden="true" /><span>{label}</span>{hint && <span className="hint">{hint}</span>}
                  </button>
                ))}
              </div>
            )}
          </div>
          {tools}
          <span className="composer-gap" />
          <MicButton disabled={busy} onText={(t) => onChange(value ? `${value} ${t}` : t)} />
          <button type="submit" className={`send${value.trim() || pictures.length ? ' ready' : ''}`} aria-label={busy ? 'Waiting for the answer' : 'Send'} title="Send (Enter)" disabled={busy || (!value.trim() && pictures.length === 0)} aria-busy={busy}>
            <ArrowUp size={18} aria-hidden="true" />
          </button>
        </div>
      </form>
      {pictureError && <p className="hint warn composer-note" role="alert">{pictureError}</p>}
    </div>
  )
}
