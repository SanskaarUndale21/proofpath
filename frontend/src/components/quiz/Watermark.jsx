'use client'
// Faint moving watermark over the question: the learner's handle and the live time. A leaked photo shows who took it
// and when. It drifts so it cannot be cropped out of one corner, and it never blocks taps (pointer-events: none).
import { useEffect, useState } from 'react'

export default function Watermark({ handle, code }) {
  const [now, setNow] = useState('')
  useEffect(() => {
    const tick = () => setNow(new Date().toLocaleTimeString('en-GB', { hour12: false }))
    tick()
    const id = setInterval(tick, 1000)
    return () => clearInterval(id)
  }, [])
  const label = `${handle || 'hireup'} · ${now}${code ? ' · ' + code : ''}`
  return (
    <div className="qg-wm" aria-hidden="true">
      <span className="a">{label}</span><span className="b">{label}</span><span className="c">{label}</span>
    </div>
  )
}
