'use client'
// A number that counts up from 0 the first time it scrolls into view (400 ms, ease out). Reduced motion: the final
// value at once. Screen readers get the final value only. Props: { value, format(n), duration, className }
import { useEffect, useState } from 'react'
import { useT } from '@/lib/i18n'
import { reducedMotion, useInView } from './motion'
import './viz.css'

export default function CountUp({ value, format, duration = 400, className = '' }) {
  const t = useT()
  const [ref, seen] = useInView(0.3)
  const num = typeof value === 'number' && isFinite(value)
  const [v, setV] = useState(() => (num && !reducedMotion() ? 0 : value))
  useEffect(() => {
    if (!num) { setV(value); return }
    if (!seen) return
    if (reducedMotion()) { setV(value); return }
    let raf, start
    const step = ts => {
      start ??= ts
      const k = Math.min(1, (ts - start) / duration)
      setV(value * (1 - Math.pow(1 - k, 3)))
      if (k < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [seen, value, num, duration])
  const fmt = format || (n => t.num(Math.round(n)))
  const shown = num ? fmt(v ?? 0) : (value ?? '-')
  return (
    <span ref={ref} className={'vz-num ' + className} suppressHydrationWarning>
      <span aria-hidden="true">{shown}</span><span className="vz-sr">{num ? fmt(value) : shown}</span>
    </span>
  )
}
