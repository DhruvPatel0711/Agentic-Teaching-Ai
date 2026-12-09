import { Check, HardDriveDownload, Monitor, Moon, Play, Smartphone, Sun, X } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { setVoicePref, useVoicePref } from '../lab/voice'
import { ErrorNote } from '../ui/ErrorNote'
import { Slider } from '../ui/Slider'
import { PALETTES, usePalette, useTheme, type Theme } from '../ui/theme'
import { getProfile, saveProfile, type Profile as Data } from './api'

const TABS = ['Profile', 'Learning', 'Appearance', 'Voice', 'Devices and data'] as const
type Tab = (typeof TABS)[number]

const LEVELS = ['New to it', 'Some basics', 'Comfortable', 'Advanced', 'Expert']
const STYLES: { id: Data['style']; label: string; hint: string; sample: string }[] = [
  { id: 'brief', label: 'Brief', hint: 'The key idea in a few sentences', sample: 'Binary search halves a sorted list each step, so 1,000 items take about 10 looks.' },
  { id: 'balanced', label: 'Balanced', hint: 'An explanation and an example', sample: 'Binary search looks at the middle of a sorted list and throws away the half that cannot hold the target. For 1,000 items: 500, 250, 125… about 10 looks.' },
  { id: 'thorough', label: 'Thorough', hint: 'Step by step, nothing skipped', sample: 'Start with a sorted list. Step 1: look at the middle item. Step 2: if it is the target, stop; if the target is smaller, keep the left half… and here is why that is log n.' },
]
const THEMES: { id: Theme; label: string; icon: typeof Sun }[] = [
  { id: 'light', label: 'Light', icon: Sun },
  { id: 'dark', label: 'Dark', icon: Moon },
  { id: 'system', label: 'Match my computer', icon: Monitor },
]

/** "Comfortable: new to programming" -> [2, "new to programming"]; older free text becomes the note. */
function splitLevel(text: string): [number, string] {
  const i = LEVELS.findIndex((l) => text === l || text.startsWith(`${l}: `))
  return i < 0 ? [2, text] : [i, text.slice(LEVELS[i].length + 2)]
}

function Row({ label, help, htmlFor, children }: { label: string; help?: string; htmlFor?: string; children: ReactNode }) {
  return (
    <div className="setting">
      <div className="setting-label">
        {htmlFor ? <label htmlFor={htmlFor}>{label}</label> : <span>{label}</span>}
        {help && <p className="hint">{help}</p>}
      </div>
      <div className="setting-control">{children}</div>
    </div>
  )
}

/** Personalization: what the tutor knows about you, how it answers, how the app looks and sounds, and this computer's devices and backups. */
export function Profile() {
  const [p, setP] = useState<Data | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('Profile')
  const [form, setForm] = useState({ name: '', goals: '', level: 2, levelNote: '', interests: [] as string[], adding: '', style: 'balanced' as Data['style'], language: '' })
  const [saved, setSaved] = useState(false)
  const [dirty, setDirty] = useState(false)

  const load = (d: Data) => {
    setP(d)
    const [level, levelNote] = splitLevel(d.level_notes)
    setForm({ name: d.name, goals: d.goals, level, levelNote, interests: d.interests, adding: '', style: d.style || 'balanced', language: d.language })
    setDirty(false)
  }
  useEffect(() => { getProfile().then(load).catch((e) => setError(String(e))) }, [])
  const set = (patch: Partial<typeof form>) => { setSaved(false); setDirty(true); setForm((f) => ({ ...f, ...patch })) }
  const addInterest = () => {
    const more = form.adding.split(',').map((x) => x.trim()).filter(Boolean)
    if (more.length) set({ interests: [...new Set([...form.interests, ...more])], adding: '' })
  }
  const save = () => {
    const pending = form.adding.split(',').map((x) => x.trim()).filter(Boolean)
    saveProfile({
      name: form.name, goals: form.goals, language: form.language, style: form.style,
      level_notes: form.levelNote.trim() ? `${LEVELS[form.level]}: ${form.levelNote.trim()}` : LEVELS[form.level],
      interests: [...new Set([...form.interests, ...pending])],
    }).then((d) => { load(d); setSaved(true) }).catch((e) => setError(String(e)))
  }

  if (!p) return <main className="profile">{error ? <ErrorNote message={error} onRetry={() => location.reload()} /> : <p className="muted">Loading…</p>}</main>

  return (
    <main className="profile personalization">
      <h1>Personalization</h1>
      <p className="hint">The tutor reads this before every answer. It stays on your computer.</p>
      {error && <ErrorNote message={error} />}
      <div className="settings">
        <div className="settings-tabs" role="tablist" aria-label="Sections">
          {TABS.map((t) => (
            <button key={t} type="button" role="tab" id={`tab-${t}`} aria-selected={tab === t} aria-controls="settings-panel" onClick={() => setTab(t)}>{t}</button>
          ))}
        </div>
        <section className="settings-panel" id="settings-panel" role="tabpanel" aria-labelledby={`tab-${tab}`}>
          {tab === 'Profile' && (
            <>
              <Row label="What should the tutor call you?" help="Your first name, or leave it empty." htmlFor="p-name">
                <input id="p-name" value={form.name} maxLength={60} onChange={(e) => set({ name: e.target.value })} placeholder="Your name" />
              </Row>
              <Row label="Answer in" help="The language the tutor writes and speaks in." htmlFor="p-lang">
                <input id="p-lang" list="languages" value={form.language} maxLength={40} onChange={(e) => set({ language: e.target.value })} placeholder="English" />
                <datalist id="languages">{['English', 'Hindi', 'Gujarati', 'Spanish', 'French', 'German', 'Portuguese', 'Japanese'].map((l) => <option key={l} value={l} />)}</datalist>
              </Row>
              <Row label="Your level" help="Where explanations should start." htmlFor="p-level">
                <div className="level">
                  <Slider id="p-level" min={0} max={4} step={1} value={form.level} aria-valuetext={LEVELS[form.level]} onChange={(e) => set({ level: Number(e.target.value) })} />
                  <div className="level-marks" aria-hidden="true">{LEVELS.map((l, i) => <span key={l} className={i === form.level ? 'on' : ''}>{l}</span>)}</div>
                  <input aria-label="More about your level" value={form.levelNote} maxLength={300} onChange={(e) => set({ levelNote: e.target.value })} placeholder="For example: comfortable with algebra, new to programming" />
                </div>
              </Row>
              <Row label="What I want to learn" help="A goal the tutor can steer towards." htmlFor="p-goals">
                <textarea id="p-goals" rows={2} value={form.goals} maxLength={500} onChange={(e) => set({ goals: e.target.value })} placeholder="For example: pass my data structures course" />
              </Row>
              <Row label="Things I like (used for examples)" help="Press Enter or a comma to add one." htmlFor="p-interests">
                <div className="tags">
                  {form.interests.map((i) => (
                    <span key={i} className="tag">{i}<button type="button" aria-label={`Remove ${i}`} onClick={() => set({ interests: form.interests.filter((x) => x !== i) })}><X size={12} aria-hidden="true" /></button></span>
                  ))}
                  <input id="p-interests" value={form.adding} placeholder="chess, football, music" onChange={(e) => set({ adding: e.target.value })}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addInterest() } }} onBlur={addInterest} />
                </div>
              </Row>
            </>
          )}
          {tab === 'Learning' && (
            <>
              <Row label="How long should answers be?">
                <div className="style-pick" role="radiogroup" aria-label="How long should answers be?">
                  {STYLES.map((s) => (
                    <label key={s.id} className={form.style === s.id ? 'on' : ''}>
                      <input type="radio" name="style" value={s.id} checked={form.style === s.id} onChange={() => set({ style: s.id })} />
                      <span className="style-label">{s.label}</span>
                      <span className="hint">{s.hint}</span>
                    </label>
                  ))}
                </div>
                <blockquote className="style-sample" aria-live="polite">{STYLES.find((s) => s.id === form.style)?.sample}</blockquote>
              </Row>
              <Row label="What the tutor has noticed about you" help="Notes the tutor makes after chats about how you learn. Forget any of them.">
                {p.about.length === 0 ? (
                  <p className="hint">Nothing yet. After a few chats the tutor notes how you like to learn, for example that you prefer a worked example first.</p>
                ) : (
                  <ul className="notes">
                    {p.about.map((n) => (
                      <li key={n}><span>{n}</span>
                        <button type="button" className="icon-btn" aria-label={`Forget: ${n}`} title="Forget this" onClick={() => saveProfile({ about: p.about.filter((x) => x !== n) }).then(setP).catch((e) => setError(String(e)))}><X size={14} aria-hidden="true" /></button>
                      </li>
                    ))}
                  </ul>
                )}
              </Row>
            </>
          )}
          {tab === 'Appearance' && <Appearance />}
          {tab === 'Voice' && <Voice />}
          {tab === 'Devices and data' && <Devices />}
        </section>
      </div>
      {(dirty || saved) && (tab === 'Profile' || tab === 'Learning') && (
        <div className="save-bar">
          {saved ? <span className="ok-note" role="status"><Check size={14} aria-hidden="true" /> Saved. The tutor uses this from your next message.</span> : <span className="muted">Unsaved changes</span>}
          {dirty && <button type="button" className="btn primary" onClick={save}>Save</button>}
        </div>
      )}
    </main>
  )
}

function Appearance() {
  const [palette, setPalette] = usePalette()
  const [theme, setTheme] = useTheme()
  return (
    <>
      <Row label="Colours" help="Black and white with two colours: one for actions, one for highlights.">
        <div className="swatches" role="radiogroup" aria-label="Colours">
          {PALETTES.map((p) => (
            <button key={p.id} type="button" role="radio" aria-checked={palette === p.id} className="palette-option" data-swatch={p.id} onClick={() => setPalette(p.id)}>
              <span className="swatch-dots" aria-hidden="true"><i /><i /></span>
              <span>{p.label}</span>
              <span className="hint">{p.colours}</span>
            </button>
          ))}
        </div>
      </Row>
      <Row label="Light or dark">
        <div className="view-switch" role="radiogroup" aria-label="Light or dark">
          {THEMES.map(({ id, label, icon: Icon }) => (
            <button key={id} type="button" role="radio" aria-checked={theme === id} onClick={() => setTheme(id)}><Icon size={14} aria-hidden="true" /> {label}</button>
          ))}
        </div>
      </Row>
    </>
  )
}

function Voice() {
  const { pref, status } = useVoicePref()
  const [playing, setPlaying] = useState(false)
  const sample = 'This is how I will read answers to you.'
  const test = async () => {
    setPlaying(true)
    try {
      if (pref.engine === 'natural' && status?.available) {
        const r = await fetch('/api/tts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: sample, voice: pref.voice }) })
        const audio = new Audio(URL.createObjectURL(await r.blob()))
        await new Promise((done) => { audio.onended = done; audio.onerror = done; void audio.play() })
      } else if ('speechSynthesis' in window) {
        await new Promise((done) => { const u = new SpeechSynthesisUtterance(sample); u.onend = done; u.onerror = done; speechSynthesis.speak(u) })
      }
    } finally {
      setPlaying(false)
    }
  }
  return (
    <>
      <Row label="Voice" help={status?.available ? 'The natural voice runs on this computer; the browser voice is a quick fallback.' : 'The natural voice is not installed, so the browser voice reads aloud.'}>
        <div className="view-switch" role="radiogroup" aria-label="Voice">
          <button type="button" role="radio" aria-checked={pref.engine === 'natural'} disabled={!status?.available} onClick={() => setVoicePref({ engine: 'natural' })}>Natural</button>
          <button type="button" role="radio" aria-checked={pref.engine === 'browser'} onClick={() => setVoicePref({ engine: 'browser' })}>Browser</button>
        </div>
      </Row>
      {status?.available && pref.engine === 'natural' && (
        <Row label="Which voice" htmlFor="p-voice">
          <select id="p-voice" value={pref.voice} onChange={(e) => setVoicePref({ voice: e.target.value })}>
            {status.voices.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
          </select>
        </Row>
      )}
      <Row label="Try it">
        <button type="button" className="btn" disabled={playing} aria-busy={playing} onClick={() => void test()}><Play size={14} aria-hidden="true" /> {playing ? 'Playing…' : 'Play a sample'}</button>
      </Row>
    </>
  )
}

function Devices() {
  const [dev, setDev] = useState<{ lan: boolean; addresses: string[] } | null>(null)
  const [bk, setBk] = useState<{ count: number; last: string | null } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    fetch('/api/devices').then((r) => r.json()).then(setDev).catch((e) => setError(String(e)))
    fetch('/api/backups').then((r) => r.json()).then(setBk).catch(() => {})
  }, [])
  const toggle = async (lan: boolean) => {
    const r = await fetch('/api/devices', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lan }) })
    if (r.ok) setDev(await r.json())
    else setError((await r.json().catch(() => null))?.detail ?? 'That could not be changed.')
  }
  const backUp = async () => {
    setBusy(true)
    const r = await fetch('/api/backups', { method: 'POST' }).finally(() => setBusy(false))
    if (r.ok) setBk(await r.json())
    else setError((await r.json().catch(() => null))?.detail ?? 'The backup failed.')
  }
  const url = dev?.addresses[0]
  return (
    <>
      {error && <ErrorNote message={error} plain={error} />}
      <Row label="Open on my phone" help="Lets phones and tablets on the same Wi-Fi use the tutor. Anyone on that Wi-Fi could, so turn it off on networks you do not trust.">
        <label className="switch">
          <input type="checkbox" role="switch" checked={!!dev?.lan} disabled={!dev} onChange={(e) => void toggle(e.target.checked)} />
          <span aria-hidden="true" />
          {dev?.lan ? 'On' : 'Off'}
        </label>
        {dev?.lan && url && (
          <div className="phone-link">
            <img src={`/api/devices/qr.svg?url=${encodeURIComponent(url)}`} width={132} height={132} alt={`QR code for ${url}`} />
            <div>
              <p><Smartphone size={14} aria-hidden="true" /> Scan it, or open <strong>{url}</strong> on the phone.</p>
              {dev.addresses.length > 1 && <p className="hint">Other addresses of this computer: {dev.addresses.slice(1).join(', ')}</p>}
              <p className="hint">If the phone cannot reach it, allow Node.js on private networks in Windows Firewall.</p>
            </div>
          </div>
        )}
      </Row>
      <Row label="What leaves this computer" help="Everything else stays here.">
        <p className="data-note">Your messages, the pictures you attach and the passages the tutor quotes from your files are sent to the model that answers: Groq, then Google Gemini if Groq is busy; a local Ollama model sends nothing. Your chats, boards, files and this page are kept only on this computer.</p>
      </Row>
      <Row label="Backups" help="A copy of everything, made once a day while the app runs; the newest seven are kept.">
        <p>{bk?.last ? `Last backup: ${new Date(bk.last).toLocaleString()} (${bk.count} kept)` : 'No daily backup yet.'}</p>
        <button type="button" className="btn" disabled={busy} aria-busy={busy} onClick={() => void backUp()}><HardDriveDownload size={14} aria-hidden="true" /> {busy ? 'Backing up…' : 'Back up now'}</button>
      </Row>
    </>
  )
}
