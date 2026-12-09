import { X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { getProfile, saveProfile, type Profile as Data } from './api'
import { ErrorNote } from '../ui/ErrorNote'

const STYLES: { id: Data['style']; label: string; hint: string }[] = [
  { id: 'brief', label: 'Brief', hint: 'The key idea in a few sentences' },
  { id: 'balanced', label: 'Balanced', hint: 'An explanation and an example' },
  { id: 'thorough', label: 'Thorough', hint: 'Step by step, nothing skipped' },
]

/** Personalization: a short form about you, and what the tutor has noticed about how you learn. */
export function Profile() {
  const [p, setP] = useState<Data | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [form, setForm] = useState({ name: '', goals: '', level: '', interests: '', style: '' as Data['style'], language: '' })
  const [saved, setSaved] = useState(false)

  const load = (d: Data) => {
    setP(d)
    setForm({ name: d.name, goals: d.goals, level: d.level_notes, interests: d.interests.join(', '), style: d.style || 'balanced', language: d.language })
  }
  useEffect(() => {
    getProfile().then(load).catch((e) => setError(String(e)))
  }, [])
  const field = (k: keyof typeof form) => (e: { target: { value: string } }) => { setSaved(false); setForm((f) => ({ ...f, [k]: e.target.value })) }

  if (!p) return <main className="profile">{error ? <ErrorNote message={error} onRetry={() => location.reload()} /> : <p className="muted">Loading…</p>}</main>

  return (
    <main className="profile personalization">
      <h1>Personalization</h1>
      <p className="hint">The tutor reads this before every answer. It stays on your computer.</p>
      <p className="hint data-note">
        What leaves this computer: your messages, the pictures you attach and the passages the tutor quotes from your files are sent to the model that answers (Groq, then Google Gemini if Groq is busy; a local Ollama model sends nothing). Your chats, boards, files and this page are kept only here.
      </p>
      {error && <ErrorNote message={error} />}

      <form
        className="profile-form"
        onSubmit={(e) => {
          e.preventDefault()
          setSaved(false)
          saveProfile({ name: form.name, goals: form.goals, level_notes: form.level, language: form.language, style: form.style, interests: form.interests.split(',').map((x) => x.trim()).filter(Boolean) })
            .then((d) => { load(d); setSaved(true) })
            .catch((e) => setError(String(e)))
        }}
      >
        <div className="form-row">
          <div>
            <label htmlFor="p-name">What should the tutor call you?</label>
            <input id="p-name" value={form.name} maxLength={60} onChange={field('name')} placeholder="Your first name, or leave empty" />
          </div>
          <div>
            <label htmlFor="p-lang">Answer in</label>
            <input id="p-lang" value={form.language} maxLength={40} onChange={field('language')} placeholder="English" />
          </div>
        </div>
        <label htmlFor="p-goals">What I want to learn</label>
        <textarea id="p-goals" rows={2} value={form.goals} maxLength={500} onChange={field('goals')} placeholder="For example: pass my data structures course" />
        <label htmlFor="p-level">My level</label>
        <input id="p-level" value={form.level} maxLength={500} onChange={field('level')} placeholder="For example: comfortable with algebra, new to programming" />
        <label htmlFor="p-interests">Things I like (used for examples)</label>
        <input id="p-interests" value={form.interests} onChange={field('interests')} placeholder="chess, football, music" />
        <fieldset className="style-pick">
          <legend>How long should answers be?</legend>
          {STYLES.map((s) => (
            <label key={s.id} className={form.style === s.id ? 'on' : ''}>
              <input type="radio" name="style" value={s.id} checked={form.style === s.id} onChange={field('style')} />
              <span className="style-label">{s.label}</span>
              <span className="hint">{s.hint}</span>
            </label>
          ))}
        </fieldset>
        <div className="editor-actions">
          <button type="submit">Save</button>
          {saved && <span className="ok-note" role="status">Saved. The tutor uses this from your next message.</span>}
        </div>
      </form>

      <section aria-label="What the tutor has noticed" className="gist">
        <h2>What the tutor has noticed about you</h2>
        {p.about.length === 0 ? (
          <p className="hint">Nothing yet. After a few chats the tutor notes how you like to learn, for example that you prefer a worked example first.</p>
        ) : (
          <ul>
            {p.about.map((n) => (
              <li key={n}>
                <span>{n}</span>
                <button type="button" className="icon-btn" aria-label={`Forget: ${n}`} title="Forget this"
                  onClick={() => saveProfile({ about: p.about.filter((x) => x !== n) }).then(setP).catch((e) => setError(String(e)))}>
                  <X size={14} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  )
}
