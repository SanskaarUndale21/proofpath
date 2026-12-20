'use client'
// Landing semicircle: the ten fields sit on an arc over an ember dome. The card at the top of the arc lights up and
// the dome shows its task, skills and roles. Desktop: the section is tall and the stage sticky, so native scroll turns
// the arc (no hijack); when scrolling stops the arc eases to the nearest field. Phones (< 700 px): not pinned, a
// transparent horizontal scroller over the arc drives it with native momentum and snap. Clicking a card opens the
// detail view. Reduced motion or a slow device: one screen tall, the arrows turn it.
import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, ArrowRight, X } from 'lucide-react'
import { ORBIT } from './fields'
import { useT } from '@/lib/i18n'
import './motion.css'
import './orbit.css'

const N = ORBIT.length
const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const slow = () => typeof navigator !== 'undefined' && (navigator.connection?.saveData || (navigator.deviceMemory && navigator.deviceMemory <= 2))

export default function FieldOrbit({ user }) {
  const t = useT()
  const fx = (x, k) => t('land.ob.' + x.id + '.' + k)
  const sec = useRef(null), stage = useRef(null), ring = useRef(null), swipe = useRef(null)
  const cards = useRef([])
  const f = useRef(0)            // float index of the card at the top of the arc
  const geo = useRef(null)
  const openAt = useRef(0)
  const [mode, setMode] = useState('pin')   // pin | swipe | still
  const [mid, setMid] = useState(0)
  const [open, setOpen] = useState(null)
  const openRef = useRef(null)
  openRef.current = open
  const modeRef = useRef(mode)
  modeRef.current = mode

  const measure = () => {
    const s = stage.current
    if (!s) return
    const W = s.clientWidth, H = s.clientHeight, small = W < 700
    const CW = small ? 150 : 200, CH = small ? 206 : 274
    const R = small ? Math.max(W * 1.05, 420) : clamp(W * 0.6, 560, 980)
    const cy = small ? Math.max(CH * 0.62 + 64, H * 0.3) : Math.max(CH * 0.6 + 76, H * 0.36)
    geo.current = { W, H, CW, CH, R, cy, step: small ? 26 : 16, small }
    s.style.setProperty('--cw', CW + 'px'); s.style.setProperty('--ch', CH + 'px')
    s.style.setProperty('--dome', (R - CH * 0.32) * 2 + 'px'); s.style.setProperty('--domey', cy + R + 'px')
    s.style.setProperty('--panel', cy + CH * 0.62 + (small ? 22 : 30) + 'px')
  }

  const place = useCallback(() => {
    const g = geo.current
    if (!g) return
    const fi = f.current, o = openRef.current
    cards.current.forEach((el, i) => {
      if (!el) return
      const d = i - fi, ad = Math.abs(d)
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
      el.style.visibility = op ? 'visible' : 'hidden'
      el.style.zIndex = o === i ? 50 : 40 - Math.round(ad * 4)
      el.tabIndex = op ? 0 : -1
    })
    if (ring.current) ring.current.style.transform = `rotate(${-fi * g.step * 0.9}deg)`
    setMid(clamp(Math.round(fi), 0, N - 1))
  }, [])

  const progress = () => {
    const s = sec.current
    if (!s) return 0
    const r = s.getBoundingClientRect(), span = s.offsetHeight - stage.current.offsetHeight
    return span > 0 ? clamp(-r.top / span, 0, 1) : 0
  }

  useEffect(() => {
    const pick = () => {
      if (matchMedia('(prefers-reduced-motion: reduce)').matches || slow()) return 'still'
      return innerWidth < 700 ? 'swipe' : 'pin'
    }
    const upd = () => setMode(pick())
    upd()
    const mq = matchMedia('(prefers-reduced-motion: reduce)')
    mq.addEventListener('change', upd); addEventListener('resize', upd)
    return () => { mq.removeEventListener('change', upd); removeEventListener('resize', upd) }
  }, [])

  // desktop: scroll position drives the arc; snap assist eases to the nearest field after 140 ms of no scroll
  useEffect(() => {
    measure(); place()
    if (mode !== 'pin') return
    let raf = 0, live = false, idle = 0, anim = 0
    const ease = () => {
      const from = f.current, to = Math.round(from), t0 = performance.now()
      if (Math.abs(to - from) < 0.01 || openRef.current !== null) return
      const step = now => {
        const k = Math.min(1, (now - t0) / 320), e = 1 - Math.pow(1 - k, 3)
        f.current = from + (to - from) * e; place()
        if (k < 1) anim = requestAnimationFrame(step)
      }
      anim = requestAnimationFrame(step)
    }
    const tick = () => {
      raf = 0
      if (openRef.current !== null && Math.abs(scrollY - openAt.current) > 90) setOpen(null)
      f.current = progress() * (N - 1)
      if (openRef.current === null) place()
      clearTimeout(idle); idle = setTimeout(ease, 140)
    }
    const onScroll = () => { if (!live) return; cancelAnimationFrame(anim); if (!raf) raf = requestAnimationFrame(tick) }
    const onResize = () => { measure(); place(); onScroll() }
    const io = new IntersectionObserver(es => { live = es[0].isIntersecting; stage.current?.classList.toggle('live', live); if (live) onScroll() })
    io.observe(sec.current)
    addEventListener('scroll', onScroll, { passive: true })
    addEventListener('resize', onResize)
    return () => { io.disconnect(); removeEventListener('scroll', onScroll); removeEventListener('resize', onResize); cancelAnimationFrame(raf); cancelAnimationFrame(anim); clearTimeout(idle) }
  }, [mode, place])

  // phones: the horizontal scroller's position drives the arc
  useEffect(() => {
    if (mode !== 'swipe') return
    const sw = swipe.current
    if (!sw) return
    let raf = 0
    const tick = () => { raf = 0; const cw = sw.firstElementChild?.offsetWidth || 1; f.current = clamp(sw.scrollLeft / cw, 0, N - 1); if (openRef.current === null) place() }
    const on = () => { if (!raf) raf = requestAnimationFrame(tick) }
    const onResize = () => { measure(); place() }
    sw.addEventListener('scroll', on, { passive: true })
    addEventListener('resize', onResize)
    stage.current?.classList.add('live')
    return () => { sw.removeEventListener('scroll', on); removeEventListener('resize', onResize); cancelAnimationFrame(raf) }
  }, [mode, place])

  useEffect(() => {
    const s = stage.current
    if (!s) return
    s.classList.add('flying')
    place()
    const tm = setTimeout(() => s.classList.remove('flying'), 700)
    if (open !== null) openAt.current = scrollY
    return () => clearTimeout(tm)
  }, [open, place])

  useEffect(() => {
    if (open === null) return
    const k = e => { if (e.key === 'Escape') setOpen(null) }
    addEventListener('keydown', k)
    stage.current?.querySelector('.ob-close')?.focus({ preventScroll: true })
    return () => removeEventListener('keydown', k)
  }, [open])

  const go = i => {
    const to = clamp(i, 0, N - 1)
    if (mode === 'still') { const s = stage.current; s.classList.add('flying'); f.current = to; place(); setTimeout(() => s.classList.remove('flying'), 700); return }
    if (mode === 'swipe') { const sw = swipe.current; sw.scrollTo({ left: to * (sw.firstElementChild?.offsetWidth || 0), behavior: 'smooth' }); return }
    const s = sec.current, span = s.offsetHeight - stage.current.offsetHeight
    scrollTo({ top: scrollY + s.getBoundingClientRect().top + (to / (N - 1)) * span, behavior: 'smooth' })
  }
  const onKey = e => {
    if (open !== null) return
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(mid - 1) }
    if (e.key === 'ArrowRight') { e.preventDefault(); go(mid + 1) }
  }
  // a tap on the swipe layer opens the card under the finger
  const tapThrough = e => {
    const hit = document.elementsFromPoint(e.clientX, e.clientY).find(el => el.classList?.contains('ob-card'))
    if (hit) hit.click()
  }

  const F = open !== null ? ORBIT[open] : null
  const M = ORBIT[mid]
  const proveHref = x => (user?.role === 'learner' ? `/l/track?id=${x.track}` : '/login?as=learner')

  return (
    <section ref={sec} className={'orbit ' + mode} style={{ '--n': N }} aria-label={t('land.ob.aria')} onKeyDown={onKey}>
      <div ref={stage} className={'ob-stage' + (open !== null ? ' is-open' : '')}>
        <div className="ob-glow" aria-hidden="true" />
        <div className="ob-dome" aria-hidden="true">
          <svg ref={ring} viewBox="0 0 1000 1000" className="ob-ring">
            <defs><path id="obring" d="M500,500 m-476,0 a476,476 0 1,1 952,0 a476,476 0 1,1 -952,0" /></defs>
            <text><textPath href="#obring" textLength="2990" lengthAdjust="spacing">{t('land.ob.ring').repeat(2)}</textPath></text>
          </svg>
        </div>

        <div className="ob-bar">
          <span className="ob-count"><b>{mid + 1}</b> / {N}</span>
          <span className="ob-cur">{fx(M, 'name')}</span>
          <span className="ob-arrows">
            <button type="button" aria-label={t('land.ob.prev')} disabled={mid === 0 || open !== null} onClick={() => go(mid - 1)}><ArrowLeft size={18} /></button>
            <button type="button" aria-label={t('land.ob.next')} disabled={mid === N - 1 || open !== null} onClick={() => go(mid + 1)}><ArrowRight size={18} /></button>
          </span>
        </div>

        {ORBIT.map((x, i) => (
          <button key={x.id} type="button" ref={el => (cards.current[i] = el)}
            className={'ob-card' + (i === mid && open === null ? ' mid' : '') + (open === i ? ' open' : '')}
            aria-expanded={open === i} aria-label={t('land.ob.cardAria', { name: fx(x, 'name'), task: fx(x, 'task') })}
            onClick={() => setOpen(open === i ? null : i)}>
            <span className="oc-row"><span className="oc-ic"><x.Icon size={22} strokeWidth={1.75} aria-hidden="true" /></span>
              <span className="oc-code">{fx(x, 'short')}</span>{x.isNew && <span className="oc-new">{t('land.ob.new')}</span>}</span>
            <b className="oc-name">{fx(x, 'name')}</b>
            <span className="oc-task">{fx(x, 'task')}</span>
            <i className="oc-line" aria-hidden="true" />
          </button>
        ))}

        {mode === 'swipe' && (
          <div ref={swipe} className="ob-swipe" onClick={tapThrough} aria-hidden="true">
            {ORBIT.map(x => <span key={x.id} />)}<span className="ob-swipe-end" />
          </div>
        )}

        <div className="ob-panel" aria-live="off">
          <div key={M.id} className="ob-panel-in">
            <span className="obp-cap">{t('land.ob.task')}</span>
            <h3 className="obp-name">{fx(M, 'name')}{M.isNew && <span className="oc-new">{t('land.ob.new')}</span>}</h3>
            <p className="obp-task">{fx(M, 'task')}</p>
            <ul className="obp-chips" aria-label={t('land.ob.skills')}>{M.skills.slice(0, 4).map((s, i) => <li key={s} style={{ '--i': i }}>{t.p(s)}</li>)}</ul>
            <p className="obp-roles"><span>{t('land.ob.roles')}:</span> {M.roles.slice(0, 2).map(r => t.p(r)).join(', ')}</p>
            <Link className="btn obp-go" href={proveHref(M)}>{t('land.ob.prove')}</Link>
          </div>
        </div>

        <p className="ob-hint" aria-hidden={open !== null}>{mode === 'still' ? t('land.ob.hintArrows') : mode === 'swipe' ? t('lp2.ob.hintM') : t('lp2.ob.hintD')}</p>

        {F && (
          <div className="ob-detail" role="dialog" aria-modal="false" aria-label={t('land.ob.detailsAria', { name: fx(F, 'name') })}>
            <div className="obd-head">
              <div className="obd-kick">{t(F.isNew ? 'land.ob.newTrack' : 'land.ob.track', { n: String(open + 1).padStart(2, '0') })}</div>
              <h3>{fx(F, 'name')}</h3>
              <p>{fx(F, 'blurb')}</p>
            </div>
            <div className="obd-side left">
              <div className="obd-cap">{t('land.ob.roles')}</div>
              <ul>{F.roles.map(r => <li key={r}>{t.p(r)}</li>)}{F.more ? <li className="obd-more">{t('land.ob.more', { n: F.more })}</li> : null}</ul>
            </div>
            <div className="obd-side right">
              <div className="obd-cap">{t('land.ob.skills')}</div>
              <ul>{F.skills.map(s => <li key={s}>{t.p(s)}</li>)}</ul>
            </div>
            <div className="obd-foot">
              <span className="obd-task"><span className="obd-cap">{t('land.ob.task')}</span>{fx(F, 'task')}</span>
              <span className="obd-actions">
                <Link className="btn" href={proveHref(F)}>{t('land.ob.prove')}</Link>
                <button type="button" className="ob-close" onClick={() => setOpen(null)}><X size={16} aria-hidden="true" /> {t('land.ob.back')}</button>
              </span>
            </div>
          </div>
        )}
      </div>
      <ul className="vz-sr">{ORBIT.map(x => <li key={x.id}>{fx(x, 'name')}: {fx(x, 'task')}</li>)}</ul>
    </section>
  )
}
