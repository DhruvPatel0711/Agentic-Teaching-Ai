export const listSavedScenes = (): Promise<{ id: string; title: string }[]> => fetch('/api/scenes').then((r) => (r.ok ? r.json() : []))
