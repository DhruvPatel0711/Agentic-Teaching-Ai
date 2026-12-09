import katex from 'katex'
import { Check, ChevronRight, Download, FileText, HelpCircle, Lightbulb, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { compileCurve, sampleCurve } from '../engine/math/curve'
import { useCountUp } from '../ui/useCountUp'
import { Markdown } from './Markdown'
import { checkAnswer, downloadDocument, gradeSet, gradeShort, recordAnswer, type Card, type Grade, type Problem, type QuizItem } from './socket'
import { friendly } from '../ui/ErrorNote'
import { ErrorBoundary } from '../ui/ErrorBoundary'

type Of<K extends Card['kind']> = Extract<Card, { kind: K }>
type Props<K extends Card['kind']> = { card: Of<K>; onChange: (c: Card) => void; onAsk: (text: string) => void; conversationId: string | null; busy: boolean }

const VERDICT: Record<Grade['verdict'], string> = { correct: 'Correct', partially_correct: 'Partly right', incorrect: 'Not yet' }

export function Cards({ cards, ...rest }: { cards: Card[]; onChange: (c: Card) => void; onAsk: (text: string) => void; conversationId: string | null; busy: boolean }) {
  return (
    <>
      {cards.map((card) => (
        <ErrorBoundary key={card.id} what="This card">
          {(() => {
            switch (card.kind) {
              case 'quiz': return 'questions' in card ? <QuizSetCard key={card.id} card={card} {...rest} /> : <QuizCard key={card.id} card={card} {...rest} />
              case 'choices': return <ChoicesCard key={card.id} card={card} {...rest} />
              case 'practice': return <PracticeCard key={card.id} card={card} {...rest} />
              case 'math': return <MathCard key={card.id} card={card} />
              case 'file': return <FileCard key={card.id} card={card} />
              case 'document': return <DocumentCard key={card.id} card={card} />
            }
          })()}
        </ErrorBoundary>
      ))}
    </>
  )
}

type Single = Extract<Of<'quiz'>, { question: string }>
type QuizSet = Extract<Of<'quiz'>, { questions: QuizItem[] }>

/** A quiz of several questions, one at a time: answer, see right or wrong at once, open "Explain this" if you want, then Next.
 *  "Show all questions" lists them together (remembered per quiz). */
function QuizSetCard({ card, onChange, onAsk, conversationId, busy }: { card: QuizSet; onChange: (c: Card) => void; onAsk: (text: string) => void; conversationId: string | null; busy: boolean }) {
  const [grading, setGrading] = useState(false)
  const [failed, setFailed] = useState<string | null>(null)
  const qs = card.questions
  const isAnswered = (q: QuizItem) => (q.mode === 'choice' ? q.picked !== undefined : !!q.grade)
  const isRight = (q: QuizItem) => (q.mode === 'choice' ? q.picked === q.correct_index : q.grade?.verdict === 'correct')
  const [at, setAt] = useState(() => Math.max(0, Math.min(qs.length - 1, qs.findIndex((q) => !isAnswered(q)) < 0 ? qs.length - 1 : qs.findIndex((q) => !isAnswered(q)))))
  const [dir, setDir] = useState<'next' | 'back'>('next')
  const [explain, setExplain] = useState<Set<number>>(new Set())
  const showKey = `tutor-quiz-all-${card.id}`
  const [all, setAll] = useState(() => localStorage.getItem(showKey) === '1')
  const toggleAll = () => { setAll((v) => { localStorage.setItem(showKey, v ? '0' : '1'); return !v }) }
  // answers can come faster than the card re-renders: build each change on the newest card
  const latest = useRef(card)
  useEffect(() => { latest.current = card }, [card])
  const set = (i: number, patch: Partial<QuizItem>) => {
    const c = latest.current
    const questions = c.questions.map((q, j) => (j === i ? { ...q, ...patch } : q))
    latest.current = { ...c, questions, submitted: questions.every(isAnswered) }
    onChange(latest.current)
  }
  const pick = (i: number, k: number) => {
    if (latest.current.questions[i].picked !== undefined) return
    set(i, { picked: k })
    void recordAnswer(card.topic, k === qs[i].correct_index ? 'correct' : 'incorrect', conversationId)
  }
  const check = async (i: number) => {
    const q = latest.current.questions[i]
    setGrading(true)
    setFailed(null)
    try {
      const [grade] = await gradeSet(card.topic, [{ question: q.question, key_points: q.key_points, answer: q.text ?? '' }], conversationId)
      set(i, { grade })
    } catch (e) {
      setFailed(friendly(e instanceof Error ? e.message : String(e)))
    } finally {
      setGrading(false)
    }
  }
  const go = (i: number) => { setDir(i > at ? 'next' : 'back'); setAt(i); setFailed(null) }
  const answered = qs.filter(isAnswered).length
  const done = answered === qs.length
  const right = qs.filter(isRight).length
  const missed = qs.filter((q) => isAnswered(q) && !isRight(q)).map((q) => q.question)
  const why = (q: QuizItem) => (q.mode === 'choice' ? q.explanation : q.grade?.feedback)
  const more = (q: QuizItem) => {
    const mine = q.mode === 'choice' ? q.options?.[q.picked ?? -1] : q.text
    const key = q.mode === 'choice' ? q.options?.[q.correct_index ?? -1] : q.key_points.join('; ')
    onAsk(`Explain this quiz question in more depth.\nQuestion: ${q.question}\nMy answer: ${mine ?? ''}\nThe answer: ${key ?? ''}`)
  }

  const question = (q: QuizItem, i: number) => (
    <>
      <p className="card-q"><span className="muted">{i + 1}.</span> {q.question}</p>
      {q.mode === 'choice' ? (
        <ul className="options">
          {q.options?.map((o, k) => {
            const state = q.picked === undefined ? '' : k === q.correct_index ? ' right' : k === q.picked ? ' wrong' : ''
            return (
              <li key={k}>
                <button type="button" className={`option${state}`} disabled={q.picked !== undefined} aria-pressed={q.picked === k} onClick={() => pick(i, k)}>
                  <span className="letter">{'ABCD'[k]}</span><span>{o}</span>
                  {state === ' right' && <Check size={16} aria-label="correct answer" />}
                  {state === ' wrong' && <X size={16} aria-label="your answer, not correct" />}
                </button>
              </li>
            )
          })}
        </ul>
      ) : (
        <>
          <textarea aria-label={`Your answer to question ${i + 1}`} rows={2} value={q.text ?? ''} disabled={!!q.grade || grading} placeholder="Answer in a sentence or two" onChange={(e) => set(i, { text: e.target.value })} />
          {!q.grade && (
            <div className="quiz-submit">
              <button type="button" className="btn primary" disabled={grading || !q.text?.trim()} aria-busy={grading} onClick={() => void check(i)}>{grading ? 'Checking…' : 'Check'}</button>
              {failed && <span className="hint warn" role="alert">{failed}</span>}
            </div>
          )}
        </>
      )}
      {isAnswered(q) && (
        <div className="quiz-after">
          <p className={`quiz-verdict ${isRight(q) ? 'right' : 'wrong'}`} role="status">
            {isRight(q) ? <Check size={16} aria-hidden="true" /> : <X size={16} aria-hidden="true" />}
            {q.mode === 'choice' ? (isRight(q) ? 'Correct' : 'Not quite') : VERDICT[q.grade!.verdict]}
          </p>
          {explain.has(i) && why(q) && (
            <div className="quiz-explain">
              <p>{why(q)}</p>
              <button type="button" className="link-button" disabled={busy} onClick={() => more(q)}>Tell me more</button>
            </div>
          )}
          {!all && (
            <div className="quiz-next">
              {why(q) && !explain.has(i) && <button type="button" className="btn explain" onClick={() => setExplain((s) => new Set(s).add(i))}>Explain this</button>}
              {i < qs.length - 1 && <button type="button" className="btn primary" onClick={() => go(i + 1)}>Next question <ChevronRight size={16} aria-hidden="true" /></button>}
            </div>
          )}
          {all && why(q) && !explain.has(i) && <button type="button" className="link-button" onClick={() => setExplain((s) => new Set(s).add(i))}>Explain this</button>}
        </div>
      )}
    </>
  )

  return (
    <section className="card quiz quiz-set" aria-label="Quiz">
      <p className="card-kicker"><HelpCircle size={14} aria-hidden="true" /> Quiz · {card.topic} <span className="muted">· {done ? `${right} of ${qs.length} right` : `${answered} of ${qs.length} answered`}</span>
        <button type="button" className="link-button quiz-all" aria-pressed={all} onClick={toggleAll}>{all ? 'One at a time' : 'Show all questions'}</button>
      </p>
      <ol className="quiz-progress" aria-label="Questions">
        {qs.map((q, i) => (
          <li key={i} className={`${isAnswered(q) ? (isRight(q) ? 'right' : 'wrong') : ''}${!all && i === at ? ' current' : ''}`}>
            <button type="button" aria-label={`Question ${i + 1}${isAnswered(q) ? (isRight(q) ? ', right' : ', wrong') : ''}`} aria-current={!all && i === at ? 'step' : undefined} onClick={() => { if (all) toggleAll(); go(i) }} />
          </li>
        ))}
      </ol>
      {all ? (
        <ol className="quiz-items">{qs.map((q, i) => <li key={i} className="quiz-item">{question(q, i)}</li>)}</ol>
      ) : (
        <div className="quiz-step" key={at} data-dir={dir}>
          {question(qs[at], at)}
          {at > 0 && !isAnswered(qs[at]) && <button type="button" className="link-button quiz-back" onClick={() => go(at - 1)}>Back</button>}
        </div>
      )}
      {done && (
        <div className="card-actions quiz-end">
          <p className="quiz-score"><strong><Count to={right} /> of {qs.length}</strong> right</p>
          {missed.length > 0 && <button type="button" className="chip-btn" disabled={busy} onClick={() => onAsk(`Explain the quiz questions I missed:\n${missed.map((m) => `- ${m}`).join('\n')}`)}>Explain what I missed</button>}
          <button type="button" className="chip-btn" disabled={busy} onClick={() => onAsk(`Quiz me on ${card.topic} again, a little harder.`)}>Another quiz</button>
        </div>
      )}
    </section>
  )
}

function Count({ to }: { to: number }) {
  return <>{useCountUp(to)}</>
}

function QuizCard({ card, onChange, onAsk, conversationId, busy }: Omit<Props<'quiz'>, 'card'> & { card: Single }) {
  const [text, setText] = useState(card.text ?? '')
  const [grading, setGrading] = useState(false)
  const [failed, setFailed] = useState(false)
  const pick = (i: number) => {
    if (card.picked !== undefined) return
    onChange({ ...card, picked: i })
    void recordAnswer(card.topic, i === card.correct_index ? 'correct' : 'incorrect', conversationId)
  }
  const grade = async () => {
    setGrading(true)
    setFailed(false)
    try {
      onChange({ ...card, text, grade: await gradeShort(card, text, conversationId) })
    } catch {
      setFailed(true)
    } finally {
      setGrading(false)
    }
  }
  const answered = card.mode === 'choice' ? card.picked !== undefined : !!card.grade
  return (
    <section className="card quiz" aria-label="Quiz question">
      <p className="card-kicker"><HelpCircle size={14} aria-hidden="true" /> Quick check · {card.topic}</p>
      <p className="card-q">{card.question}</p>
      {card.mode === 'choice' ? (
        <ul className="options">
          {card.options?.map((o, i) => {
            const state = card.picked === undefined ? '' : i === card.correct_index ? ' right' : i === card.picked ? ' wrong' : ''
            return (
              <li key={o}>
                <button type="button" className={`option${state}`} disabled={card.picked !== undefined} aria-pressed={card.picked === i} onClick={() => pick(i)}>
                  <span className="letter">{'ABCD'[i]}</span>
                  <span>{o}</span>
                  {state === ' right' && <Check size={16} aria-label="correct answer" />}
                  {state === ' wrong' && <X size={16} aria-label="your answer, not correct" />}
                </button>
              </li>
            )
          })}
        </ul>
      ) : (
        <div className="answer-row">
          <textarea aria-label="Your answer" rows={3} value={text} disabled={!!card.grade} placeholder="Answer in a few sentences" onChange={(e) => setText(e.target.value)} />
          {!card.grade && <button type="button" className="btn primary" disabled={!text.trim() || grading} aria-busy={grading} onClick={() => void grade()}>{grading ? 'Checking…' : 'Check answer'}</button>}
          {failed && <p className="hint warn" role="alert">Could not grade that just now. Try again.</p>}
        </div>
      )}
      {answered && (
        <div className="feedback" role="status">
          {card.mode === 'choice' ? (
            <p><strong>{card.picked === card.correct_index ? 'Correct.' : 'Not quite.'}</strong> {card.explanation}</p>
          ) : (
            <>
              <p><strong>{VERDICT[card.grade!.verdict]}.</strong> {card.grade!.feedback}</p>
              {card.grade!.misconception && <p className="muted">Watch out for: {card.grade!.misconception}</p>}
            </>
          )}
          <div className="card-actions">
            <button type="button" className="chip-btn" disabled={busy} onClick={() => onAsk(`Explain more about this question: ${card.question}`)}>Explain more</button>
            <button type="button" className="chip-btn" disabled={busy} onClick={() => onAsk(`Quiz me on ${card.topic} again with a harder question.`)}>Another question</button>
          </div>
        </div>
      )}
    </section>
  )
}

function ChoicesCard({ card, onChange, onAsk, busy }: Props<'choices'>) {
  return (
    <section className="card choices" aria-label="Choose an option">
      <p className="card-q">{card.question}</p>
      <div className="card-actions">
        {card.options.map((o, i) => (
          <button key={o} type="button" className={`chip-btn${card.picked === i ? ' on' : ''}`} disabled={busy || card.picked !== undefined} aria-pressed={card.picked === i}
            onClick={() => { onChange({ ...card, picked: i }); onAsk(o) }}>
            {o}
          </button>
        ))}
      </div>
    </section>
  )
}

function PracticeCard({ card, onChange, onAsk, busy }: Props<'practice'>) {
  const set = (i: number, patch: Partial<Problem>) => onChange({ ...card, problems: card.problems.map((p, j) => (j === i ? { ...p, ...patch } : p)) })
  const done = card.problems.filter((p) => p.correct).length
  return (
    <section className="card practice" aria-label="Practice set">
      <p className="card-kicker"><Lightbulb size={14} aria-hidden="true" /> Practice · {card.topic} <span className="muted">· {done} of {card.problems.length} right</span></p>
      <ol className="problems">
        {card.problems.map((p, i) => (
          <ProblemRow key={i} problem={p} index={i} onChange={(patch) => set(i, patch)} />
        ))}
      </ol>
      {done === card.problems.length && (
        <div className="card-actions">
          <button type="button" className="chip-btn" disabled={busy} onClick={() => onAsk(`Give me harder practice on ${card.topic}.`)}>Harder set</button>
        </div>
      )}
    </section>
  )
}

function ProblemRow({ problem: p, index, onChange }: { problem: Problem; index: number; onChange: (patch: Partial<Problem>) => void }) {
  const [text, setText] = useState(p.given ?? '')
  const [busy, setBusy] = useState(false)
  const check = async () => {
    setBusy(true)
    try {
      onChange({ given: text, correct: await checkAnswer(text, p.answer) })
    } finally {
      setBusy(false)
    }
  }
  const shown = p.hintsShown ?? 0
  return (
    <li>
      <p className="card-q">{p.question}</p>
      <div className="answer-inline">
        <input aria-label={`Answer to problem ${index + 1}`} value={text} disabled={p.correct} onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && text.trim()) void check() }} />
        <button type="button" className="btn primary" disabled={!text.trim() || busy || p.correct} aria-busy={busy} onClick={() => void check()}>Check</button>
        <button type="button" className="chip-btn" disabled={shown >= p.hints.length || p.correct} onClick={() => onChange({ hintsShown: shown + 1 })}>Hint</button>
        <button type="button" className="chip-btn" disabled={p.revealed} onClick={() => onChange({ revealed: true })}>Show solution</button>
      </div>
      {p.hints.slice(0, shown).map((h) => <p key={h} className="hint"><Lightbulb size={13} aria-hidden="true" /> {h}</p>)}
      {p.given !== undefined && (
        <p className={`verdict ${p.correct ? 'ok' : 'no'}`} role="status">
          {p.correct ? <><Check size={14} aria-hidden="true" /> Correct</> : <><X size={14} aria-hidden="true" /> Not quite. Try again or take a hint.</>}
        </p>
      )}
      {(p.revealed || p.correct) && <div className="solution"><p><strong>Answer:</strong> {p.answer}</p><p>{p.explanation}</p></div>}
    </li>
  )
}

function MathPlot({ expression, variable }: { expression: string; variable: string }) {
  const paths = useMemo(() => {
    try {
      const curve = compileCurve(expression.replace(new RegExp(`\\b${variable}\\b`, 'g'), 'x'))
      const get = () => undefined
      const ys: number[] = []
      for (let i = 0; i <= 200; i++) {
        const y = curve.at(-10 + (20 * i) / 200, get)
        if (y !== null && Number.isFinite(y)) ys.push(y)
      }
      if (ys.length < 10) return null
      ys.sort((a, b) => a - b)
      const lo = ys[Math.floor(ys.length * 0.05)]
      const hi = ys[Math.ceil(ys.length * 0.95) - 1]
      const pad = Math.max((hi - lo) * 0.3, 1)
      const view = { xMin: -10, xMax: 10, yMin: Math.min(lo - pad, -1), yMax: Math.max(hi + pad, 1) }
      return { view, parts: sampleCurve(curve, get, view, 300) }
    } catch {
      return null
    }
  }, [expression, variable])
  if (!paths) return null
  const { view, parts } = paths
  const W = 360, H = 200
  const X = (x: number) => ((x - view.xMin) / (view.xMax - view.xMin)) * W
  const Y = (y: number) => H - ((y - view.yMin) / (view.yMax - view.yMin)) * H
  return (
    <svg className="math-plot" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Graph of ${expression}`}>
      <line x1={X(0)} x2={X(0)} y1={0} y2={H} />
      <line x1={0} x2={W} y1={Y(0)} y2={Y(0)} />
      {parts.map((part, i) => <polyline key={i} points={part.map(([x, y]) => `${X(x).toFixed(1)},${Y(y).toFixed(1)}`).join(' ')} />)}
    </svg>
  )
}

const tex = (latex: string) => katex.renderToString(latex, { throwOnError: false, displayMode: true, trust: false })

function MathCard({ card }: { card: Of<'math'> }) {
  return (
    <section className="card math" aria-label="Worked maths">
      <p className="card-kicker">Computed exactly · {card.operation}</p>
      <div className="math-result" dangerouslySetInnerHTML={{ __html: tex(card.result_latex) }} />
      {card.steps.length > 0 && (
        <ol className="math-steps">
          {card.steps.map((s, i) => (
            <li key={i}>
              <span>{s.text}</span>
              {s.latex && <span className="math-inline" dangerouslySetInnerHTML={{ __html: katex.renderToString(s.latex, { throwOnError: false, trust: false }) }} />}
            </li>
          ))}
        </ol>
      )}
      {card.plot && <MathPlot expression={card.plot} variable={card.variable} />}
    </section>
  )
}

const FORMAT_NAMES: Record<string, string> = { markdown: 'Markdown', docx: 'Word', pdf: 'PDF', pptx: 'PowerPoint' }

function DocumentCard({ card }: { card: Of<'document'> }) {
  const [fmt, setFmt] = useState(card.format)
  const [failed, setFailed] = useState(false)
  const choices = card.format === 'pptx' ? ['pptx', 'markdown'] : ['docx', 'pdf', 'markdown']
  const get = async () => {
    setFailed(false)
    try {
      await downloadDocument(fmt, card.title, card.markdown, card.slides)
    } catch {
      setFailed(true)
    }
  }
  return (
    <section className="card document" aria-label={`Document: ${card.title}`}>
      <header>
        <div>
          <p className="card-kicker">{card.format === 'pptx' ? 'Slides' : 'Document'}</p>
          <h3>{card.title}</h3>
        </div>
        <div className="doc-get">
          <select aria-label="File type" value={fmt} onChange={(e) => setFmt(e.target.value as typeof fmt)}>
            {choices.map((c) => <option key={c} value={c}>{FORMAT_NAMES[c]}</option>)}
          </select>
          <button type="button" className="btn primary" onClick={() => void get()}><Download size={15} aria-hidden="true" /> Download</button>
        </div>
      </header>
      {failed && <p className="hint warn" role="alert">Could not make the file. Try again.</p>}
      <div className="doc-preview">
        {card.slides ? (
          <ol className="slides">
            {card.slides.map((s, i) => (
              <li key={i}><strong>{s.title}</strong><ul>{s.bullets.map((b) => <li key={b}>{b}</li>)}</ul></li>
            ))}
          </ol>
        ) : (
          <Markdown text={card.markdown} />
        )}
      </div>
    </section>
  )
}

const size = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`)

/** A file the tutor made with a skill: one clear download. */
function FileCard({ card }: { card: Of<'file'> }) {
  return (
    <section className="card file" aria-label={`File: ${card.name}`}>
      <FileText size={20} aria-hidden="true" />
      <div className="file-info"><strong>{card.name}</strong><span className="muted">{size(card.size)}</span></div>
      <a className="btn primary" href={`/api/files/${card.file_id}/${encodeURIComponent(card.name)}`} download={card.name}><Download size={15} aria-hidden="true" /> Download</a>
    </section>
  )
}
