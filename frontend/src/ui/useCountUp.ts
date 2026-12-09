import { useEffect, useRef, useState } from 'react'

/** A number that counts up to `to` over about half a second; jumps straight there when motion is reduced. */
export function useCountUp(to: number, ms = 500): number {
  const [n, setN] = useState(to)
  const shown = useRef(to)
  useEffect(() => {
    if (typeof matchMedia === 'undefined' || matchMedia('(prefers-reduced-motion: reduce)').matches || to === shown.current) { shown.current = to; return setN(to) }
    const start = performance.now()
    const from = shown.current // count on from what is on screen, not from zero
    let frame = 0
    const tick = (t: number) => {
      const k = Math.min(1, (t - start) / ms)
      shown.current = Math.round(from + (to - from) * (1 - (1 - k) ** 3))
      setN(shown.current)
      if (k < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [to, ms])
  return n
}
