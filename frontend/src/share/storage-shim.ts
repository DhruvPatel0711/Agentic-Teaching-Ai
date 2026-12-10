// Inside a chat's sandboxed frame, touching localStorage throws. The player only keeps small
// preferences there (voice, where a lesson was left), so a memory stand-in is enough.
// Imported first, before any module that reads storage while it loads.
try {
  window.localStorage.getItem('aurora')
} catch {
  const data = new Map<string, string>()
  const memory: Storage = {
    get length() { return data.size },
    clear: () => data.clear(),
    getItem: (k) => data.get(k) ?? null,
    key: (i) => [...data.keys()][i] ?? null,
    removeItem: (k) => void data.delete(k),
    setItem: (k, v) => void data.set(k, String(v)),
  }
  Object.defineProperty(window, 'localStorage', { value: memory, configurable: true })
}
