import { useEffect, useState } from 'react'

export type Theme = 'system' | 'light' | 'dark'
const KEY = 'tutor-theme'

/** The learner's colour choice; "system" follows the computer. Stored in the browser. */
export function useTheme(): [Theme, (t: Theme) => void] {
  const [theme, setTheme] = useState<Theme>(() => (localStorage.getItem(KEY) as Theme | null) ?? 'system')
  useEffect(() => {
    if (theme === 'system') document.documentElement.removeAttribute('data-theme')
    else document.documentElement.setAttribute('data-theme', theme)
    localStorage.setItem(KEY, theme)
  }, [theme])
  return [theme, setTheme]
}

export type Palette = 'ember' | 'meadow' | 'dusk' | 'citrus'
export const PALETTES: { id: Palette; label: string; colours: string }[] = [
  { id: 'ember', label: 'Ember', colours: 'orange and ink blue' },
  { id: 'meadow', label: 'Meadow', colours: 'emerald and coral' },
  { id: 'dusk', label: 'Dusk', colours: 'indigo and amber' },
  { id: 'citrus', label: 'Citrus', colours: 'lime and violet' },
]
const PALETTE_KEY = 'tutor-palette'

/** The two colours on top of black and white (see design/tokens.css). Stored in the browser. */
export function usePalette(): [Palette, (p: Palette) => void] {
  const [palette, setPalette] = useState<Palette>(() => (localStorage.getItem(PALETTE_KEY) as Palette | null) ?? 'ember')
  useEffect(() => {
    document.documentElement.dataset.palette = palette
    localStorage.setItem(PALETTE_KEY, palette)
  }, [palette])
  return [palette, setPalette]
}
