'use client'
// A card that tilts a few degrees toward the pointer, with a soft light that follows it, like holding a real card.
// Only with a mouse or trackpad (off on touch) and never with reduced motion. Transform only, one rAF per move.
// Props: { children, className, max = 6, as = 'div', ...rest }
import { useEffect, useRef } from 'react'
import { finePointer, reducedMotion } from './motion'
import './viz.css'

export default function TiltCard({ children, className = '', max = 6, as: Tag = 'div', ...rest }) {
  const ref = useRef(null)
  useEffect(() => {
    const el = ref.current
    if (!el || reducedMotion() || !finePointer()) return
    el.classList.add('live')
    let raf = 0, nx = 0, ny = 0
    const paint = () => {
      raf = 0
      el.style.setProperty('--rx', (-ny * max).toFixed(2) + 'deg')
      el.style.setProperty('--ry', (nx * max).toFixed(2) + 'deg')
      el.style.setProperty('--mx', ((nx + 0.5) * 100).toFixed(1) + '%')
      el.style.setProperty('--my', ((ny + 0.5) * 100).toFixed(1) + '%')
    }
    const move = e => {
      const r = el.getBoundingClientRect()
      nx = (e.clientX - r.left) / r.width - 0.5; ny = (e.clientY - r.top) / r.height - 0.5
      el.classList.add('hot')
      if (!raf) raf = requestAnimationFrame(paint)
    }
    const leave = () => { nx = 0; ny = 0; el.classList.remove('hot'); if (!raf) raf = requestAnimationFrame(paint) }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerleave', leave)
    return () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerleave', leave); cancelAnimationFrame(raf) }
  }, [max])
  return <Tag ref={ref} className={'vz-tilt ' + className} {...rest}>{children}<span className="vz-tilt-glare" aria-hidden="true" /></Tag>
}
