import { useEffect, useState } from 'react'

/** A number that counts up to `to` over about half a second; jumps straight there when motion is reduced. */
export function useCountUp(to: number, ms = 500): number {
  const [n, setN] = useState(to)
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || to === 0) return setN(to)
    const start = performance.now()
    let frame = 0
    const tick = (t: number) => {
      const k = Math.min(1, (t - start) / ms)
      setN(Math.round(to * (1 - (1 - k) ** 3)))
      if (k < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [to, ms])
  return n
}
