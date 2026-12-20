'use client'
// Landing carousel: the ten fields sit on an arc above an ink dome. Scrolling turns the arc, so the card
// reaching the middle straightens and grows while the others tilt away. Clicking a card flies it to the
// middle with its roles, skills and a real task laid out around it.
// Scroll speed stays native (a tall section with a sticky stage), so nothing is hijacked. With reduced motion
// the stage is one screen tall and the arrows turn it instead.
import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, ArrowRight, X } from 'lucide-react'
import { ORBIT } from './fields'
import './motion.css'

const N = ORBIT.length
const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const RING = 'PROVE ANY SKILL · ON ANY PHONE · IN YOUR LANGUAGE · '

export default function FieldOrbit({ user }) {
  const sec = useRef(null), stage = useRef(null), ring = useRef(null)
  const cards = useRef([])
  const f = useRef(0)            // float index of the card in the middle
  const geo = useRef(null)
  const openAt = useRef(0)
  const [reduce, setReduce] = useState(false)
  const [mid, setMid] = useState(0)
  const [open, setOpen] = useState(null)
  const openRef = useRef(null)
  openRef.current = open

  const measure = () => {
    const s = stage.current
    if (!s) return
    const W = s.clientWidth, H = s.clientHeight, small = W < 700
    const CW = small ? 150 : 200, CH = small ? 206 : 274
    const R = small ? Math.max(W * 1.05, 420) : clamp(W * 0.6, 560, 980)
    const cy = H * (small ? 0.5 : 0.53)
    geo.current = { W, H, CW, CH, R, cy, step: small ? 26 : 16, small }
    s.style.setProperty('--cw', CW + 'px'); s.style.setProperty('--ch', CH + 'px')
    s.style.setProperty('--dome', (R - CH * 0.32) * 2 + 'px'); s.style.setProperty('--domey', cy + R + 'px')
  }

  // place every card from the float index
  const place = useCallback(() => {
    const g = geo.current
    if (!g) return
    const fi = f.current, o = openRef.current
    cards.current.forEach((el, i) => {
      if (!el) return
      const d = i - fi
      const ad = Math.abs(d)
      let x, y, rot, sc, op
      if (o === null) {
        const a = (d * g.step) * Math.PI / 180
        x = g.W / 2 + g.R * Math.sin(a); y = g.cy + g.R - g.R * Math.cos(a)
        rot = d * g.step; sc = 1.1 - 0.24 * Math.min(ad, 1.5); op = ad > 3.4 ? 0 : 1
      } else if (i === o) {
        x = g.W / 2; y = g.small ? g.H * 0.3 : g.H * 0.52; rot = 0; sc = g.small ? 0.92 : 1.28; op = 1
      } else {
        const a = (d * g.step) * Math.PI / 180
        x = g.W / 2 + g.R * 1.1 * Math.sin(a); y = g.cy + g.R * 1.25 - g.R * Math.cos(a) + g.H * 0.25
        rot = d * g.step; sc = 0.8; op = 0
      }
      el.style.transform = `translate(${x - g.CW / 2}px, ${y - g.CH / 2}px) rotate(${rot}deg) scale(${sc})`
      el.style.opacity = op
      el.style.zIndex = o === i ? 50 : 40 - Math.round(ad * 4)
      el.tabIndex = op ? 0 : -1
    })
    if (ring.current) ring.current.style.transform = `rotate(${-fi * g.step * 0.9}deg)`
  }, [])

  const progress = () => {
    const s = sec.current
    if (!s) return 0
    const r = s.getBoundingClientRect(), span = s.offsetHeight - stage.current.offsetHeight
    return span > 0 ? clamp(-r.top / span, 0, 1) : 0
  }

  useEffect(() => {
    const mq = matchMedia('(prefers-reduced-motion: reduce)')
    const upd = () => setReduce(mq.matches)
    upd(); mq.addEventListener('change', upd)
    return () => mq.removeEventListener('change', upd)
  }, [])

  useEffect(() => {
    measure(); place()
    let raf = 0
    const tick = () => {
      raf = 0
      if (!reduce) {
        if (openRef.current !== null && Math.abs(window.scrollY - openAt.current) > 90) setOpen(null)
        f.current = progress() * (N - 1)
        setMid(Math.round(f.current))
        if (openRef.current === null) place()
      }
    }
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(tick) }
    const onResize = () => { measure(); onScroll(); place() }
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onResize)
    tick()
    return () => { window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onResize); cancelAnimationFrame(raf) }
  }, [reduce, place])

  // opening and closing animate with a transition; scrolling places cards directly
  useEffect(() => {
    const s = stage.current
    if (!s) return
    s.classList.add('flying')
    place()
    const t = setTimeout(() => s.classList.remove('flying'), 700)
    if (open !== null) openAt.current = window.scrollY
    return () => clearTimeout(t)
  }, [open, place])

  useEffect(() => {
    if (open === null) return
    const k = e => { if (e.key === 'Escape') setOpen(null) }
    window.addEventListener('keydown', k)
    stage.current?.querySelector('.ob-close')?.focus({ preventScroll: true })
    return () => window.removeEventListener('keydown', k)
  }, [open])

  // arrows: scroll to the next card, or in reduced motion turn the stage directly
  const go = i => {
    const t = clamp(i, 0, N - 1)
    if (reduce) { f.current = t; setMid(t); place(); return }
    const s = sec.current, span = s.offsetHeight - stage.current.offsetHeight
    window.scrollTo({ top: window.scrollY + s.getBoundingClientRect().top + (t / (N - 1)) * span, behavior: 'smooth' })
  }

  const pick = i => {
    // the picked card flies from wherever it sits on the arc to the middle; on close it flies back
    setOpen(open === i ? null : i)
  }

  const F = open !== null ? ORBIT[open] : null
  const prove = F ? (user?.role === 'learner' ? `/l/track?id=${F.track}` : '/login?as=learner') : '#'

  return (
    <section ref={sec} className={'orbit' + (reduce ? ' still' : '')} style={{ '--n': N }} aria-label="Fields you can prove">
      <div ref={stage} className={'ob-stage' + (open !== null ? ' is-open' : '')}>
        <div className="ob-dome" aria-hidden="true">
          <svg ref={ring} viewBox="0 0 1000 1000" className="ob-ring">
            <defs><path id="obring" d="M500,500 m-440,0 a440,440 0 1,1 880,0 a440,440 0 1,1 -880,0" /></defs>
            <text><textPath href="#obring" textLength="2764" lengthAdjust="spacing">{RING.repeat(2)}</textPath></text>
          </svg>
        </div>

        <div className="ob-bar">
          <span className="ob-count"><b>{String(mid + 1).padStart(2, '0')}</b> / {N}</span>
          <span className="ob-cur">{ORBIT[mid].name}</span>
          <span className="ob-arrows">
            <button type="button" aria-label="Previous field" disabled={mid === 0 || open !== null} onClick={() => go(mid - 1)}><ArrowLeft size={18} /></button>
            <button type="button" aria-label="Next field" disabled={mid === N - 1 || open !== null} onClick={() => go(mid + 1)}><ArrowRight size={18} /></button>
          </span>
        </div>

        {ORBIT.map((x, i) => (
          <button key={x.id} type="button" ref={el => (cards.current[i] = el)}
            className={'ob-card' + (i === mid && open === null ? ' mid' : '') + (open === i ? ' open' : '')}
            aria-expanded={open === i} aria-label={`${x.name}: ${x.task}. Show roles and skills`}
            onClick={() => pick(i)}>
            <span className="oc-top"><span>{x.short}</span><span>{String(i + 1).padStart(2, '0')}</span></span>
            <span className="oc-ic"><x.Icon size={30} strokeWidth={1.75} aria-hidden="true" /></span>
            <b className="oc-name"><span>{x.name}</span></b>
            <span className="oc-task">{x.task}</span>
            <span className="oc-foot">
              <span className="oc-lv" aria-hidden="true"><i className="on" /><i className="on" /><i className="on" /><i /></span>
              <span>{x.isNew ? 'new' : 'signed'}</span>
            </span>
          </button>
        ))}

        <p className="ob-hint" aria-hidden={open !== null}>{reduce ? 'Use the arrows to turn' : 'Scroll to turn'}, tap a card to open it</p>

        {F && (
          <div className="ob-detail" role="dialog" aria-modal="false" aria-label={`${F.name} details`}>
            <svg className="ob-squiggle" viewBox="0 0 1200 300" preserveAspectRatio="none" aria-hidden="true">
              <path d="M-20,210 C140,40 300,40 420,160 S700,280 820,120 S1080,10 1220,90" />
            </svg>
            <div className="obd-head">
              <div className="obd-kick">{F.isNew ? 'New track' : 'Track'} {String(open + 1).padStart(2, '0')}</div>
              <h3>{F.name}</h3>
              <p>{F.blurb}</p>
            </div>
            <div className="obd-side left">
              <div className="obd-cap">Roles you can prove for</div>
              <ul>{F.roles.map(r => <li key={r}>{r}</li>)}{F.more ? <li className="obd-more">and {F.more} more</li> : null}</ul>
            </div>
            <div className="obd-side right">
              <div className="obd-cap">Skills checked</div>
              <ul>{F.skills.map(s => <li key={s}>{s}</li>)}</ul>
            </div>
            <div className="obd-foot">
              <span className="obd-task"><span className="obd-cap">One real task</span>{F.task}</span>
              <span className="obd-actions">
                <Link className="lp-pill fill" href={prove}>Prove this</Link>
                <button type="button" className="ob-close" onClick={() => setOpen(null)}><X size={16} aria-hidden="true" /> Back to all fields</button>
              </span>
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
