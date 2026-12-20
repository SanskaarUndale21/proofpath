'use client'
// Landing page helpers. MarkText keeps the translated heading format ({m} slot, rendered as <em>) and splits the heading
// into words so a section's headline can rise in word by word. Words does the same for a plain heading.
// LandingFX choreographs the section reveals: once a section scrolls into view its headline words, text, cards and
// buttons rise in sequence (bold.css, .lp-rv / .in). Without JS or with reduced motion everything is simply visible.
import { useEffect } from 'react'
import { reducedMotion } from '@/components/viz/motion'
import './motion.css'
import './bold.css'

function split(s, start = 0) {
  return String(s).split(/(\s+)/).map((x, i) => (/^\s+$/.test(x) || !x ? x : <span key={i} className="w" style={{ '--w': start + i / 2 }}>{x}</span>))
}

export function Words({ text }) { return <>{split(text)}</> }

export function MarkText({ text, mark }) {
  const [a, b = ''] = String(text).split('{m}')
  const na = a.split(/\s+/).length, nm = String(mark).split(/\s+/).length
  return <>{split(a)}<em>{split(mark, na)}</em>{split(b, na + nm)}</>
}

export default function LandingFX() {
  useEffect(() => {
    if (reducedMotion() || typeof IntersectionObserver === 'undefined') return
    const secs = [...document.querySelectorAll('.lp > .lp-sec, .lp > .lp-end, .lp > .bx-ember')]
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target) } }), { threshold: 0.18, rootMargin: '0px 0px -8% 0px' })
    secs.forEach(s => { s.classList.add('lp-rv'); io.observe(s) })
    return () => io.disconnect()
  }, [])
  return null
}
