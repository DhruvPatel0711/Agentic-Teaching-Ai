import { AlertCircle, RotateCcw } from 'lucide-react'

/** A plain sentence for what went wrong; the raw message stays folded underneath. */
export function friendly(message: string): string {
  const m = message.toLowerCase()
  if (/429|rate limit|quota|resource_exhausted|tokens per (day|minute)/.test(m)) {
    const wait = /try again in (\d+)m/.exec(m)?.[1]
    return wait ? `The free models are out of quota for now. Try again in about ${wait} minutes.` : 'The free models are busy right now. Try again in a minute.'
  }
  if (/413|too large/.test(m)) return 'That request was too large for the free model. Try a shorter question.'
  if (/\b50[0234]\b|failed to fetch|did not reach/.test(m)) return "The app's server is not answering. Check that it is running, then try again."
  if (/connection|not connected|socket|network/.test(m)) return 'The connection to the tutor dropped. Check that the app is running, then try again.'
  if (/timeout|timed out/.test(m)) return 'The tutor took too long to answer. Try again.'
  if (/picture|image/.test(m)) return message
  return 'Something went wrong while answering. Try again.'
}

export function ErrorNote({ message, onRetry, plain: given }: { message: string; onRetry?: () => void; plain?: string }) {
  const plain = given ?? friendly(message)
  return (
    <div className="error-note" role="alert">
      <AlertCircle size={16} aria-hidden="true" />
      <div>
        <p>{plain}</p>
        {plain !== message && <details><summary>Details</summary><code>{message}</code></details>}
      </div>
      {onRetry && <button type="button" className="chip-btn" onClick={onRetry}><RotateCcw size={13} aria-hidden="true" /> Retry</button>}
    </div>
  )
}
