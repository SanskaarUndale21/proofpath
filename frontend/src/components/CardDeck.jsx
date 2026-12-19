'use client'
// Hero deck: the credential sits on top of four more cards (interview, evidence, growth, verify).
// Hover (mouse) or tap (touch) fans them out. CSS 3D only, no WebGL, so it is light on a basic phone.
// The "cheat" button changes one level and the seal flips to INVALID: the core promise, live in the hero.
import { useEffect, useRef, useState } from 'react'
import QRCode from 'qrcode'
import { LazyMotion, m, useMotionValue, useSpring, useTransform, useReducedMotion } from 'motion/react'

const loadFeatures = () => import('./motionFeatures').then(r => r.default)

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
    <ol className="tr">
      <li><time>00:08</time><span><i>Meera</i>Why did you add a retry there?</span></li>
      <li className="me"><time>00:21</time><span><i>Asha</i>Network drops on 2G, so <mark>the first call can fail</mark>.</span></li>
      <li><time>00:34</time><span><i>Meera</i>And if the server never answers?</span></li>
    </ol>
    <div className="wave" aria-hidden="true">{Array.from({ length: 30 }, (_, i) => <i key={i} style={{ animationDelay: `${(i % 8) * 90}ms` }} />)}</div>
  </>
)
const Evidence = () => (
  <>
    <div className="dh"><b>Evidence</b><span>Bug reports · L3</span></div>
    <ol className="ev">
      <li><span>Title: Order not saved on 2G</span></li>
      <li className="hit"><span>Steps 1 to 4 reproduce it on Android 9.</span></li>
      <li className="hit"><span>Expected: order saved. Actual: spinner never stops.</span></li>
      <li><span>Attached: screen recording, logcat</span></li>
    </ol>
    <div className="why">Lines 2 and 3 earned level 3</div>
    <div className="tags"><span className="tag">task 4 · hard</span><span className="tag ok">2 scorers agree</span></div>
  </>
)
const Growth = () => (
  <>
    <div className="dh"><b>Growth</b><span>hash-chained</span></div>
    <ol className="chain">
      {[['L1', 'Week 0', 'a3f9c2', ''], ['L2', 'Week 3', '7c21e0', 'prev a3f9c2'], ['L3', 'Week 6', 'e08b44', 'prev 7c21e0']].map(([l, w, h, pv], i) => (
        <li key={h} className={i === 2 ? 'now' : ''}><b>{l}</b><span>{w}<em>#{h}</em></span>{pv && <small>{pv}</small>}</li>
      ))}
    </ol>
    <div className="why">Edit one past level and every link after it breaks.</div>
  </>
)
function Verify() {
  const [svg, setSvg] = useState('')
  useEffect(() => { QRCode.toString('https://proofpath.example/v/PP-0042', { type: 'svg', margin: 0, color: { dark: '#121211', light: '#ffffff' } }).then(setSvg).catch(() => {}) }, [])
  return (
    <>
      <div className="dh"><b>Employer check</b><span>2 seconds</span></div>
      <div className="qr" aria-hidden="true" dangerouslySetInnerHTML={{ __html: svg }} />
      <div className="vok">Signature valid</div>
    </>
  )
}
const CARDS = [[-2, Interview], [-1, Evidence], [0, Credential], [1, Growth], [2, Verify]]

export default function CardDeck() {
  const rm = useReducedMotion()
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  const reduce = mounted && rm  // server and first client render must match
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
                <div className="dcin">
                  <div className="pad"><Body cheat={cheat} /><div className="dfoot">PP-0042 · Ed25519</div></div>
                  {i === 0 && (
                    <m.div key={cheat ? 'bad' : 'ok'} className={'seal3' + (cheat ? ' bad' : '')}
                      initial={reduce ? false : { scale: 2.8, rotate: -34, opacity: 0 }} animate={{ scale: 1, rotate: -10, opacity: 1 }}
                      transition={{ type: 'spring', stiffness: 380, damping: 17, delay: cheat ? 0 : .6 }}>
                      <span>{cheat ? 'INVALID' : 'VERIFIED'}</span><small>{cheat ? 'signature broken' : 'Ed25519 ✓'}</small>
                    </m.div>
                  )}
                </div>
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
