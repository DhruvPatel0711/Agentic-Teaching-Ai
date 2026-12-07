import type { InputHTMLAttributes } from 'react'

/** The app's slider: a native range input (keyboard and screen readers work as usual), drawn in
 *  the app's colours with the filled part of the track showing the value. */
export function Slider({ className, style, ...props }: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>) {
  const min = Number(props.min ?? 0)
  const max = Number(props.max ?? 100)
  const value = Number(props.value ?? min)
  const fill = max > min ? Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100)) : 0
  return <input type="range" className={`slider${className ? ` ${className}` : ''}`} style={{ ...style, ['--fill' as string]: `${fill}%` }} {...props} />
}
