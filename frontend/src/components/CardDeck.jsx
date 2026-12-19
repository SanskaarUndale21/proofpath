'use client'
// Hero deck: the credential sits on top of four more cards (interview, evidence, growth, verify).
// Hover (mouse) or tap (touch) fans them out. CSS 3D only, no WebGL, so it is light on a basic phone.
// The "cheat" button changes one level and the seal flips to INVALID: the core promise, live in the hero.
import { useRef, useState } from 'react'
import { LazyMotion, m, useMotionValue, useSpring, useTransform, useReducedMotion } from 'motion/react'

const loadFeatures = () => import('./motionFeatures').then(r => r.default)

// Deterministic pseudo-QR so the card looks real without shipping an image.
const QR = Array.from({ length: 81 }, (_, i) => { const x = i % 9, y = (i / 9) | 0; const eye = (x < 3 && y < 3) || (x > 5 && y < 3) || (x < 3 && y > 5); return eye || ((x * 7 + y * 13 + x * y) % 3 === 0) })

function Credential({ cheat }) {
  const rows = [['Python', 3], ['Bug reports', 3], ['Debugging', 2]]
  return (
    <>
      <div className="dh"><b>Credential</b><span>signed</span></div>
      <div className="who">Asha</div>
      <div className="muted">Junior QA Tester · Hubballi</div>
      <div className="rows">
        {rows.map(([n, v], i) => {
          const bumped = cheat && i === 0, lv = bumped ? 4 : v
          return (
            <div className={'r3' + (bumped ? ' cheated' : '')} key={n}>
              <span>{n}</span><span className="meter"><i style={{ width: `${lv * 25}%` }} /></span><b className={'lvl l' + lv}>{lv}</b>
            </div>
          )
        })}
      </div>
    </>
  )
}
const Interview = () => (
  <>
    <div className="dh"><b>AI interview</b><span>Kannada · voice</span></div>
    <div className="bub them">Why did you add a retry there?</div>
    <div className="bub me">Network drops on 2G, so the first call can fail.</div>
    <div className="bub them">What if the server never answers?</div>
    <div className="wave" aria-hidden="true">{Array.from({ length: 22 }, (_, i) => <i key={i} style={{ animationDelay: `${(i % 7) * 90}ms` }} />)}</div>
  </>
)
const Evidence = () => (
  <>
    <div className="dh"><b>Evidence</b><span>Bug reports · L3</span></div>
    <div className="muted" style={{ fontSize: 13 }}>Lines from her answer that earned the level</div>
    <div className="quote">Steps 1 to 4 reproduce it on Android 9 with the 2G profile.</div>
    <div className="quote">Expected: order saved. Actual: spinner never stops.</div>
    <div className="tags"><span className="tag">task 4 · hard</span><span className="tag ok">2 scorers agree</span></div>
  </>
)
const Growth = () => (
  <>
    <div className="dh"><b>Growth</b><span>chained</span></div>
    <svg viewBox="0 0 220 96" className="spark" aria-hidden="true">
      <polyline points="8,80 52,70 96,56 140,40 184,20" fill="none" stroke="currentColor" strokeWidth="3" strokeLinejoin="round" pathLength="1" />
      {[[8, 80], [52, 70], [96, 56], [140, 40], [184, 20]].map(([x, y], i) => <rect key={i} x={x - 5} y={y - 5} width="10" height="10" className={i === 4 ? 'now' : ''} />)}
    </svg>
    <div className="muted" style={{ fontSize: 13 }}>Level 1 to 3 in 6 weeks. Each credential links to the last, so history can't be edited.</div>
  </>
)
const Verify = () => (
  <>
    <div className="dh"><b>Employer check</b><span>2 seconds</span></div>
    <div className="qr" aria-hidden="true">{QR.map((on, i) => <i key={i} className={on ? 'on' : ''} />)}</div>
    <div className="vok">Signature valid</div>
  </>
)
const CARDS = [[-2, Interview], [-1, Evidence], [0, Credential], [1, Growth], [2, Verify]]

export default function CardDeck() {
  const reduce = useReducedMotion()
  const [hover, setHover] = useState(false), [pinned, setPinned] = useState(false), [cheat, setCheat] = useState(false)
  const open = hover || pinned
  const ref = useRef(null)
  const mx = useMotionValue(0), my = useMotionValue(0)
  const sx = useSpring(mx, { stiffness: 90, damping: 16 }), sy = useSpring(my, { stiffness: 90, damping: 16 })
  const rotateY = useTransform(sx, [-.5, .5], [-7, 7]), rotateX = useTransform(sy, [-.5, .5], [5, -5])
  const move = e => {
    if (e.pointerType === 'touch') return
    setHover(true)
    if (reduce || !ref.current) return
    const r = ref.current.getBoundingClientRect(); mx.set((e.clientX - r.left) / r.width - .5); my.set((e.clientY - r.top) / r.height - .5)
  }
  const leave = e => { if (e.pointerType !== 'touch') setHover(false); mx.set(0); my.set(0) }
  return (
    <LazyMotion features={loadFeatures}>
      <div className="demo3d">
        <m.div className="stage3d" ref={ref} onPointerMove={move} onPointerLeave={leave} style={{ rotateX: reduce ? 0 : rotateX, rotateY: reduce ? 0 : rotateY }}>
          <div className={'deck' + (open ? ' open' : '')} onClick={() => setPinned(p => !p)}>
            {CARDS.map(([i, Body]) => (
              <div key={i} className={'dc' + (i === 0 ? ' front' : '')} style={{ '--i': i, '--a': Math.abs(i) }}>
                <div className="pad"><Body cheat={cheat} /></div>
                {i === 0 && (
                  <m.div key={cheat ? 'bad' : 'ok'} className={'seal3' + (cheat ? ' bad' : '')}
                    initial={reduce ? false : { scale: 2.8, rotate: -34, opacity: 0 }} animate={{ scale: 1, rotate: -10, opacity: 1 }}
                    transition={{ type: 'spring', stiffness: 380, damping: 17, delay: cheat ? 0 : .6 }}>
                    <span>{cheat ? 'INVALID' : 'VERIFIED'}</span><small>{cheat ? 'signature broken' : 'Ed25519 ✓'}</small>
                  </m.div>
                )}
              </div>
            ))}
          </div>
        </m.div>
        <div className="row deckctl" style={{ justifyContent: 'center' }}>
          <button className="btn ghost sm" aria-expanded={open} onClick={() => setPinned(p => !p)}>{open ? 'Stack them again' : 'See what is behind it'}</button>
          <button className="btn ghost sm" onClick={() => setCheat(c => !c)} aria-pressed={cheat}>{cheat ? 'Restore the original' : 'Try to cheat: change one level'}</button>
        </div>
        <p className="note" aria-live="polite" style={{ textAlign: 'center', margin: 0 }}>
          {cheat ? 'Python 3 became 4. The signature no longer matches, so any employer sees red.' : 'Hover or tap the card. Every level is backed by what you said, wrote and did.'}
        </p>
      </div>
    </LazyMotion>
  )
}
