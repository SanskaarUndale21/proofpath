'use client'
// Auto-advancing walkthrough: five steps on the left, a live mini-screen for the active step on the right.
// Click a step to jump. Pauses on hover or focus. Reduced motion: no auto-advance, no travel.
import { useEffect, useRef, useState } from 'react'
import { LazyMotion, m, AnimatePresence, useReducedMotion } from 'motion/react'
import { useT } from '@/lib/i18n'

const loadFeatures = () => import('./motionFeatures').then(r => r.default)
// Step text keys: hiw.s{n}h (title), hiw.s{n}p (body), hiw.s{n}n (method note).
const STEPS = [1, 2, 3, 4, 5]
const MS = 6500

function Prove() {
  const t = useT()
  return (
    <div className="scr">
      <div className="scr-h"><b>{t('hiw.findBug')}</b><span className="tag ac">{t('hiw.medium')}</span></div>
      <pre className="mini">{['total = 0', 'for item in cart:', '    total += item.price', 'return total / len(cart)'].map((l, i) => <span key={i} className={'ln' + (i === 3 ? ' hit' : '')} style={{ animationDelay: `${i * 120}ms` }}>{l}{'\n'}</span>)}</pre>
      <div className="adapt"><span>{t('hiw.correctNext')}</span><div className="steps3"><i className="on" /><i className="on" /><i className="up" /></div><b className="ok-t">{t('hiw.harder')}</b></div>
    </div>
  )
}
function Talk() {
  const t = useT()
  return (
    <div className="scr">
      <div className="scr-h"><b>Anna</b><span className="tag ok">{t('hiw.listening')}</span></div>
      <div className="bub them" style={{ animationDelay: '0ms' }}>{t('hiw.q1')}</div>
      <div className="bub me" style={{ animationDelay: '900ms' }}>{t('hiw.a1')}</div>
      <div className="bub them" style={{ animationDelay: '1900ms' }}>{t('hiw.q2')}</div>
      <div className="wave big" aria-hidden="true">{Array.from({ length: 34 }, (_, i) => <i key={i} style={{ animationDelay: `${(i % 9) * 80}ms` }} />)}</div>
    </div>
  )
}
function Why() {
  const t = useT()
  return (
    <div className="scr">
      <div className="scr-h"><b>Bug reports</b><b className="lvl l3">3</b></div>
      <div className="quote sweep" style={{ animationDelay: '150ms' }}>{t('hiw.quote1')}</div>
      <div className="quote sweep" style={{ animationDelay: '900ms' }}>{t('hiw.quote2')}</div>
      <div className="tags" style={{ marginTop: 10 }}><span className="tag">{t('hiw.taskHard', { n: 4 })}</span><span className="tag">{t('hiw.taskMedium', { n: 7 })}</span><span className="tag ok">{t('hiw.agree', { n: 2 })}</span></div>
    </div>
  )
}
function Grow() {
  const t = useT()
  const n = [['Python', 'done'], ['Debugging', 'now'], ['APIs', ''], ['Testing', '']]
  return (
    <div className="scr">
      <div className="scr-h"><b>{t('yourPath')}</b><span className="tag">{t('hiw.weekOf', { a: 3, b: 8 })}</span></div>
      <div className="path">
        <svg className="ppath" viewBox="0 0 300 4" preserveAspectRatio="none" aria-hidden="true"><line x1="0" y1="2" x2="300" y2="2" pathLength="1" /></svg>
        {n.map(([name, s], i) => <div key={name} className={'node ' + s} style={{ animationDelay: `${300 + i * 260}ms` }}><i>{s === 'done' ? '✓' : i + 1}</i><span>{name}</span></div>)}
      </div>
      <div className="muted" style={{ fontSize: 14, marginTop: 14 }}>{t('hiw.nextLesson')}</div>
    </div>
  )
}
function Verified() {
  const t = useT()
  return (
    <div className="scr" style={{ display: 'grid', placeItems: 'center', textAlign: 'center', gap: 6 }}>
      <div className="seal3 inline"><span>{t('hiw.verified')}</span><small>Ed25519 ✓</small></div>
      <b style={{ font: '600 22px var(--display)' }}>{t('hiw.validIn', { s: 2.1 })}</b>
      <span className="muted" style={{ fontSize: 14 }}>{t('hiw.turnsRed')}</span>
    </div>
  )
}
const SCREENS = [Prove, Talk, Why, Grow, Verified]

export default function HowItWorks() {
  const t = useT()
  const reduce = useReducedMotion()
  const [a, setA] = useState(0), [hold, setHold] = useState(false), [tick, setTick] = useState(0)
  const root = useRef(null), seen = useRef(false)
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => { seen.current = e.isIntersecting; setTick(k => k + 1) }, { threshold: .35 })
    io.observe(root.current); return () => io.disconnect()
  }, [])
  useEffect(() => {
    if (reduce || hold || !seen.current) return
    const id = setTimeout(() => setA(x => (x + 1) % STEPS.length), MS)
    return () => clearTimeout(id)
  }, [a, hold, reduce, tick])
  const Screen = SCREENS[a]
  return (
    <LazyMotion features={loadFeatures}>
      <section className="hiw" ref={root} onPointerEnter={() => setHold(true)} onPointerLeave={() => setHold(false)} onFocus={() => setHold(true)} onBlur={() => setHold(false)}>
        <h2 className="hiw-h">{t('hiw.title')}</h2>
        <div className="hiw-grid">
          <ol className="hiw-list">
            {STEPS.map((k, i) => (
              <li key={k} className={i === a ? 'on' : ''}>
                <button onClick={() => setA(i)} aria-current={i === a ? 'step' : undefined}>
                  <span className="k">{i + 1}</span>
                  <span className="tx"><b>{t(`hiw.s${k}h`)}</b>
                    {i === a && <m.span initial={reduce ? false : { opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} className="more"><span className="muted">{t(`hiw.s${k}p`)}</span><span className="note">{t(`hiw.s${k}n`)}</span></m.span>}
                  </span>
                </button>
                {i === a && !reduce && <span className="bar"><i key={a + '-' + hold} style={{ animationDuration: `${MS}ms`, animationPlayState: hold ? 'paused' : 'running' }} /></span>}
              </li>
            ))}
          </ol>
          <div className="hiw-stage" aria-live="polite">
            <div className="stagebar"><i /><i /><i /><span>{t(`hiw.s${STEPS[a]}h`)}</span></div>
            <AnimatePresence mode="wait">
              <m.div key={a} initial={reduce ? false : { opacity: 0, y: 18, rotateX: -8 }} animate={{ opacity: 1, y: 0, rotateX: 0 }} exit={reduce ? undefined : { opacity: 0, y: -14 }} transition={{ duration: .32 }} style={{ transformPerspective: 900 }}>
                <Screen />
              </m.div>
            </AnimatePresence>
          </div>
        </div>
      </section>
    </LazyMotion>
  )
}
