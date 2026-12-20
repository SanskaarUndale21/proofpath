'use client'
// Small motion layer for the public landing page only. One scroll loop and one pointer loop drive:
//  - a lime reading-progress line along the top
//  - cards marked data-tilt lean a few degrees towards the cursor; .lp-pill buttons lean a few px towards it
//  - .lp-mark words get highlighted when they scroll into view
//  - .lp-tape strips slide with the scroll (no autoplay: they move only when the page moves)
// Pointer effects run only with a mouse; with reduced motion only the static parts remain.
import { useEffect } from 'react'
import { useT } from '@/lib/i18n'
import './motion.css'

export function Mark({ children }) { return <span className="lp-mark">{children}</span> }
// A translated heading with one marked phrase: text has a {m} slot, mark is the phrase that goes there.
export function MarkText({ text, mark }) {
  const [a, b = ''] = String(text).split('{m}')
  return <>{a}<Mark>{mark}</Mark>{b}</>
}

// entries starting with 'land.' are translation keys; the rest (skill names, scores) stay as written
const TAPE = [
  ['Python', '3/4', 'land.tape.signed'], ['land.tape.gst', '2/4', 'land.tape.verOff'], ['land.tape.titr', 'land.tape.hit', 'land.tape.canvas'],
  ['land.tape.phish', 'land.tape.caught', 'land.tape.signed'], ['land.tape.med', '2/4', 'land.tape.signed'], ['land.tape.clause', 'land.tape.flagged', 'land.tape.proven'],
  ['land.tape.cable', '4 mm²', 'land.tape.correct'], ['SQL', '3/4', 'land.tape.signed'], ['land.tape.amp', 'land.tape.stage2', 'land.tape.found'],
]
export function Tape() {
  const t = useT()
  const x = v => v.startsWith('land.') ? t(v) : v
  const row = TAPE.map(([a, b, c], i) => <span key={i}>{x(a)} <em>{x(b)}</em> <b>{x(c)}</b></span>)
  return (
    <div className="lp-tape" aria-hidden="true">
      <div className="lp-tape-row">{row}{row}</div>
    </div>
  )
}

export default function LandingFX() {
  useEffect(() => {
    const root = document.documentElement
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
    const fine = matchMedia('(pointer: fine)').matches
    const tapes = [...document.querySelectorAll('.lp-tape-row')]
    let raf = 0

    const onScroll = () => {
      if (raf) return
      raf = requestAnimationFrame(() => {
        raf = 0
        const max = root.scrollHeight - innerHeight
        root.style.setProperty('--lp-p', max > 0 ? (scrollY / max).toFixed(4) : 0)
        if (!reduce) tapes.forEach(t => {
          const half = t.scrollWidth / 2
          if (half) t.style.transform = `translateX(${-((scrollY * 0.45) % half)}px)`
        })
      })
    }

    // highlighter on words as they come into view
    const io = new IntersectionObserver(es => es.forEach(e => {
      if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target) }
    }), { rootMargin: '0px 0px -18% 0px' })
    document.querySelectorAll('.lp-mark').forEach(el => (reduce ? el.classList.add('in') : io.observe(el)))

    let praf = 0, px = -999, py = -999, target = null
    const onMove = e => {
      px = e.clientX; py = e.clientY; target = e.target
      if (praf) return
      praf = requestAnimationFrame(() => {
        praf = 0
        if (reduce) return
        const t = target?.closest?.('[data-tilt]')
        document.querySelectorAll('[data-tilt].tilting').forEach(el => { if (el !== t) { el.classList.remove('tilting'); el.style.transform = '' } })
        if (t) {
          const r = t.getBoundingClientRect(), x = (px - r.left) / r.width - 0.5, y = (py - r.top) / r.height - 0.5
          t.classList.add('tilting')
          t.style.transform = `perspective(900px) rotateX(${(-y * 5).toFixed(2)}deg) rotateY(${(x * 6).toFixed(2)}deg) translateY(-2px)`
        }
        const p = target?.closest?.('.lp-pill')
        document.querySelectorAll('.lp-pill.pulled').forEach(el => { if (el !== p) { el.classList.remove('pulled'); el.style.translate = '' } })
        if (p) {
          const r = p.getBoundingClientRect(), x = px - (r.left + r.width / 2), y = py - (r.top + r.height / 2)
          p.classList.add('pulled')
          p.style.translate = `${(x * 0.18).toFixed(1)}px ${(y * 0.28).toFixed(1)}px`
        }
      })
    }
    const onLeave = () => { px = py = -999; onMove({ clientX: -999, clientY: -999, target: null }) }

    addEventListener('scroll', onScroll, { passive: true })
    addEventListener('resize', onScroll)
    if (fine) { addEventListener('pointermove', onMove, { passive: true }); document.addEventListener('pointerleave', onLeave) }
    onScroll()
    return () => {
      removeEventListener('scroll', onScroll); removeEventListener('resize', onScroll)
      removeEventListener('pointermove', onMove); document.removeEventListener('pointerleave', onLeave)
      io.disconnect(); cancelAnimationFrame(raf); cancelAnimationFrame(praf)
      root.style.removeProperty('--lp-p')
    }
  }, [])

  return <>
    <div className="lp-progress" aria-hidden="true" />
  </>
}
