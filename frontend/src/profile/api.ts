export type Topic = { name: string; mastery: number; evidence: number; last_seen: string | null }
export type Misconception = { id: string; topic: string; text: string; seen: string | null }
export type Profile = {
  level_notes: string
  goals: string
  topics: Topic[]
  misconceptions: Misconception[]
  interests: string[]
  name: string
  style: '' | 'brief' | 'balanced' | 'thorough'
  language: string
  about: string[]
}

async function call(path: string, init?: RequestInit): Promise<Profile> {
  const r = await fetch(`/api/profile${path}`, init)
  if (!r.ok) throw new Error(`profile: ${r.status}`)
  return r.json()
}
const json = (body: unknown): RequestInit => ({ headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

export const getProfile = () => call('')
export const saveProfile = (p: Partial<Pick<Profile, 'level_notes' | 'goals' | 'interests' | 'name' | 'style' | 'language' | 'about'>>) => call('', { method: 'PUT', ...json(p) })
export const setMastery = (name: string, mastery: number) => call(`/topics/${encodeURIComponent(name)}`, { method: 'PUT', ...json({ mastery }) })
export const forgetTopic = (name: string) => call(`/topics/${encodeURIComponent(name)}`, { method: 'DELETE' })
export const forgetMisconception = (id: string) => call(`/misconceptions/${id}`, { method: 'DELETE' })

/** Ask the Memory keeper to read a conversation. Fire and forget: it never matters to the learner. */
export function reflectOn(conversationId: string, beacon = false): void {
  const url = `/api/conversations/${conversationId}/reflect`
  if (beacon && navigator.sendBeacon) navigator.sendBeacon(url)
  else void fetch(url, { method: 'POST' }).catch(() => {})
}

export const band = (m: number) => (m >= 0.7 ? 'confident' : m >= 0.4 ? 'learning' : 'new or shaky')
