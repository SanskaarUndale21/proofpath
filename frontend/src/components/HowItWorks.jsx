'use client'
// Auto-advancing walkthrough: five steps on the left, a live mini-screen for the active step on the right.
// Click a step to jump. Pauses on hover or focus. Reduced motion: no auto-advance, no travel.
import { useEffect, useRef, useState } from 'react'
import { LazyMotion, m, AnimatePresence, useReducedMotion } from 'motion/react'

const loadFeatures = () => import('./motionFeatures').then(r => r.default)
const STEPS = [
  ['Prove', 'Adaptive challenges: build code from blocks, find the bug, spot the wrong row. Questions get harder or easier with every answer. Fresh numbers each time, so answers cannot be copied.', 'Rasch adaptive engine picks the most informative next task'],
  ['Talk', 'Meera, an AI interviewer, asks you questions out loud in English, Hindi or Kannada and follows up on what you said. Answer by voice or typing.', 'Follow-ups follow a visible rule: probe the missing reason, example or trade-off'],
  ['See why', 'Every skill level shows the exact evidence: which tasks, how hard, and the lines from your answer that earned it.', 'Scored on a public 0 to 4 rubric, cross-checked by two scorers'],
  ['Grow', 'A skill map shows your gaps against a real job, and a week-by-week plan of free resources in your language, sized to your data plan.', 'Prerequisite graph first, then the shortest path'],
  ['Get verified', 'A signed credential with a QR. Any employer checks it in seconds. Change one level and it turns red.', 'Ed25519 signature, evidence fingerprints, hash-chained history'],
]
const MS = 6500

function Prove() {
  return (
    <div className="scr">
      <div className="scr-h"><b>Find the bug</b><span className="tag ac">Medium</span></div>
      <pre className="mini">{['total = 0', 'for item in cart:', '    total += item.price', 'return total / len(cart)'].map((l, i) => <span key={i} className={'ln' + (i === 3 ? ' hit' : '')} style={{ animationDelay: `${i * 120}ms` }}>{l}{'\n'}</span>)}</pre>
      <div className="adapt"><span>Correct, so the next task is</span><div className="steps3"><i className="on" /><i className="on" /><i className="up" /></div><b className="ok-t">Harder</b></div>
    </div>
  )
}
function Talk() {
  return (
    <div className="scr">
      <div className="scr-h"><b>Meera</b><span className="tag ok">listening</span></div>
      <div className="bub them" style={{ animationDelay: '0ms' }}>Why did you add a retry there?</div>
      <div className="bub me" style={{ animationDelay: '900ms' }}>Network drops on 2G, so the first call can fail.</div>
      <div className="bub them" style={{ animationDelay: '1900ms' }}>And if the server never answers?</div>
      <div className="wave big" aria-hidden="true">{Array.from({ length: 34 }, (_, i) => <i key={i} style={{ animationDelay: `${(i % 9) * 80}ms` }} />)}</div>
    </div>
  )
}
function Why() {
  return (
    <div className="scr">
      <div className="scr-h"><b>Bug reports</b><b className="lvl l3">3</b></div>
      <div className="quote sweep" style={{ animationDelay: '150ms' }}>Steps 1 to 4 reproduce it on Android 9 with the 2G profile.</div>
      <div className="quote sweep" style={{ animationDelay: '900ms' }}>Expected: order saved. Actual: spinner never stops.</div>
      <div className="tags" style={{ marginTop: 10 }}><span className="tag">task 4 · hard</span><span className="tag">task 7 · medium</span><span className="tag ok">2 scorers agree</span></div>
    </div>
  )
}
function Grow() {
  const n = [['Python', 'done'], ['Debugging', 'now'], ['APIs', ''], ['Testing', '']]
  return (
    <div className="scr">
      <div className="scr-h"><b>Your path</b><span className="tag">Week 3 of 8</span></div>
      <div className="path">
        <svg className="ppath" viewBox="0 0 300 4" preserveAspectRatio="none" aria-hidden="true"><line x1="0" y1="2" x2="300" y2="2" pathLength="1" /></svg>
        {n.map(([t, s], i) => <div key={t} className={'node ' + s} style={{ animationDelay: `${300 + i * 260}ms` }}><i>{s === 'done' ? '✓' : i + 1}</i><span>{t}</span></div>)}
      </div>
      <div className="muted" style={{ fontSize: 14, marginTop: 14 }}>Next: a 12-minute Kannada lesson on reading stack traces. 4 MB, works offline.</div>
    </div>
  )
}
function Verified() {
  return (
    <div className="scr" style={{ display: 'grid', placeItems: 'center', textAlign: 'center', gap: 6 }}>
      <div className="seal3 inline"><span>VERIFIED</span><small>Ed25519 ✓</small></div>
      <b style={{ font: '900 22px var(--display)' }}>Valid in 2.1 seconds</b>
      <span className="muted" style={{ fontSize: 14 }}>Change one level and this turns red.</span>
    </div>
  )
}
const SCREENS = [Prove, Talk, Why, Grow, Verified]

export default function HowItWorks() {
  const rm = useReducedMotion()
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  const reduce = mounted && rm  // server and first client render must match
  const [a, setA] = useState(0), [hold, setHold] = useState(false), [tick, setTick] = useState(0)
  const root = useRef(null), seen = useRef(false)
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => { seen.current = e.isIntersecting; setTick(t => t + 1) }, { threshold: .35 })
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
        <h2 className="hiw-h">How it works</h2>
        <div className="hiw-grid">
          <ol className="hiw-list">
            {STEPS.map(([h, p, note], i) => (
              <li key={h} className={i === a ? 'on' : ''}>
                <button onClick={() => setA(i)} aria-current={i === a ? 'step' : undefined}>
                  <span className="k">{i + 1}</span>
                  <span className="tx"><b>{h}</b>
                    {i === a && <m.span initial={reduce ? false : { opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} className="more"><span className="muted">{p}</span><span className="note">{note}</span></m.span>}
                  </span>
                </button>
                {i === a && !reduce && <span className="bar"><i key={a + '-' + hold} style={{ animationDuration: `${MS}ms`, animationPlayState: hold ? 'paused' : 'running' }} /></span>}
              </li>
            ))}
          </ol>
          <div className="hiw-stage" aria-live="polite">
            <div className="stagebar"><i /><i /><i /><span>{STEPS[a][0]}</span></div>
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
