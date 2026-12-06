import { useEffect, useState } from 'react'
import { band, forgetMisconception, forgetTopic, getProfile, saveProfile, setMastery, type Profile as Data } from './api'

/** Everything the Tutor remembers about you, in plain words, with the means to change or forget it. */
export function Profile() {
  const [p, setP] = useState<Data | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [goals, setGoals] = useState('')
  const [level, setLevel] = useState('')
  const [interests, setInterests] = useState('')
  const [saved, setSaved] = useState(false)

  const load = (d: Data) => {
    setP(d)
    setGoals(d.goals)
    setLevel(d.level_notes)
    setInterests(d.interests.join(', '))
  }
  useEffect(() => {
    getProfile().then(load).catch((e) => setError(String(e)))
  }, [])

  const run = (work: Promise<Data>, keepForm = false) =>
    work.then((d) => (keepForm ? setP(d) : load(d))).catch((e) => setError(String(e)))

  if (!p) return <main className="profile"><a href="#/" className="back">← Back to chat</a><p className="muted">{error ?? 'Loading…'}</p></main>
  const empty = p.topics.length === 0 && p.misconceptions.length === 0 && p.interests.length === 0

  return (
    <main className="profile">
      <a href="#/" className="back">← Back to chat</a>
      <h1>What your tutor knows about you</h1>
      <p className="hint">
        This is kept on your own computer. The tutor reads it before every answer to pitch explanations at your level, and you can change or delete any of it.
      </p>
      {error && <p className="error" role="alert">{error}</p>}
      {empty && <p className="hint">Nothing yet. Topics appear as you learn and answer quiz questions.</p>}

      <form
        className="profile-form"
        onSubmit={(e) => {
          e.preventDefault()
          setSaved(false)
          run(saveProfile({ goals, level_notes: level, interests: interests.split(',').map((x) => x.trim()).filter(Boolean) })).then(() => setSaved(true))
        }}
      >
        <label htmlFor="p-goals">What I want to learn</label>
        <textarea id="p-goals" rows={2} value={goals} maxLength={500} onChange={(e) => setGoals(e.target.value)} placeholder="For example: pass my data structures course" />
        <label htmlFor="p-level">My level</label>
        <input id="p-level" value={level} maxLength={500} onChange={(e) => setLevel(e.target.value)} placeholder="For example: comfortable with algebra, new to programming" />
        <label htmlFor="p-interests">Things I like (used for examples)</label>
        <input id="p-interests" value={interests} onChange={(e) => setInterests(e.target.value)} placeholder="chess, football, music" />
        <div className="editor-actions">
          <button type="submit">Save</button>
          {saved && <span className="ok-note" role="status">Saved. The tutor will use this from the next message.</span>}
        </div>
      </form>

      <section aria-label="Topics">
        <h2>Topics</h2>
        {p.topics.length === 0 ? <p className="hint">No topics yet.</p> : (
          <ul className="topics">
            {p.topics.map((t) => (
              <li key={t.name}>
                <div className="topic-head">
                  <strong>{t.name}</strong>
                  <span className="hint">{band(t.mastery)} · seen {t.evidence}×</span>
                  <button type="button" className="secondary" onClick={() => run(forgetTopic(t.name))} aria-label={`Forget ${t.name}`}>Forget</button>
                </div>
                <label className="mastery">
                  <span className="sr-only">How well I know {t.name}</span>
                  <input
                    type="range" min={0} max={1} step={0.05} value={t.mastery}
                    aria-valuetext={`${Math.round(t.mastery * 100)}%, ${band(t.mastery)}`}
                    onChange={(e) => setP({ ...p, topics: p.topics.map((x) => (x.name === t.name ? { ...x, mastery: Number(e.target.value) } : x)) })}
                    onPointerUp={(e) => run(setMastery(t.name, Number((e.target as HTMLInputElement).value)), true)}
                    onKeyUp={(e) => run(setMastery(t.name, Number((e.target as HTMLInputElement).value)), true)}
                  />
                  <span>{Math.round(t.mastery * 100)}%</span>
                </label>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label="Misconceptions">
        <h2>Ideas to watch for</h2>
        {p.misconceptions.length === 0 ? <p className="hint">None noted.</p> : (
          <ul className="topics">
            {p.misconceptions.map((m) => (
              <li key={m.id}>
                <div className="topic-head">
                  <span>{m.text} <span className="hint">({m.topic})</span></span>
                  <button type="button" className="secondary" onClick={() => run(forgetMisconception(m.id))} aria-label={`Forget: ${m.text}`}>Forget</button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  )
}
