'use client'
// Hero object: a physical credential in CSS 3D. Layers sit at different depths and parallax with the pointer;
// the "cheat" button changes one level so the seal flips from VERIFIED to INVALID: ProofPath's core promise, live in the hero.
// CSS 3D (not WebGL): compositor-only, zero extra weight, fine on a basic phone. Reduced motion gets a still card.
import { useRef, useState } from 'react'
import { LazyMotion, m, useMotionValue, useSpring, useTransform, useReducedMotion } from 'motion/react'

const loadFeatures = () => import('./motionFeatures').then(r => r.default)
const ROWS = [['Python', 3], ['Bug reports', 3], ['Debugging', 2]]

export default function HeroCredential() {
  const reduce = useReducedMotion()
  const [cheat, setCheat] = useState(false)
  const ref = useRef(null)
  const mx = useMotionValue(0), my = useMotionValue(0)
  const sx = useSpring(mx, { stiffness: 110, damping: 15 }), sy = useSpring(my, { stiffness: 110, damping: 15 })
  const rotateY = useTransform(sx, [-.5, .5], [-16, 16])
  const rotateX = useTransform(sy, [-.5, .5], [13, -13])
  const move = e => {
    if (reduce || e.pointerType === 'touch' || !ref.current) return
    const r = ref.current.getBoundingClientRect()
    mx.set((e.clientX - r.left) / r.width - .5); my.set((e.clientY - r.top) / r.height - .5)
  }
  const leave = () => { mx.set(0); my.set(0) }
  return (
    <LazyMotion features={loadFeatures}>
      <div className="demo3d">
        <div className="stage3d" ref={ref} onPointerMove={move} onPointerLeave={leave}>
          <m.div className="c3d" style={{ rotateX, rotateY }}
            animate={reduce ? undefined : { y: [0, -10, 0] }} transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}>
            <div className="p3 back2" aria-hidden="true"><div className="pad"><b>Certificate of Completion</b><span>B.Sc. · Tier 3 college</span></div></div>
            <div className="p3 back1" aria-hidden="true"><div className="pad"><b>Certificate of Completion</b><span>B.Sc. · Tier 1 college</span></div></div>
            <m.div className="p3 front" animate={cheat && !reduce ? { x: [0, -10, 10, -7, 7, 0] } : { x: 0 }} transition={{ duration: .45 }}>
              <div className="pad">
                <div className="who">Asha</div>
                <div className="muted">Junior QA Tester · Hubballi</div>
                <div className="rows">
                  {ROWS.map(([n, v], i) => {
                    const bumped = cheat && i === 0, lv = bumped ? 4 : v
                    return (
                      <div className={'r3' + (bumped ? ' cheated' : '')} key={n}>
                        <span>{n}</span>
                        <span className="meter"><i style={{ width: `${(lv / 4) * 100}%` }} /></span>
                        <b className={'lvl l' + lv}>{lv}</b>
                      </div>
                    )
                  })}
                </div>
                <div className="note">No college. No marks. Only what she proved.</div>
              </div>
              <m.div key={cheat ? 'bad' : 'ok'} className={'seal3' + (cheat ? ' bad' : '')} style={{ z: 70 }}
                initial={reduce ? false : { scale: 2.8, rotate: -34, opacity: 0 }} animate={{ scale: 1, rotate: -10, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 380, damping: 17, delay: cheat ? 0 : .55 }}>
                <span>{cheat ? 'INVALID' : 'VERIFIED'}</span><small>{cheat ? 'signature broken' : 'Ed25519 ✓'}</small>
              </m.div>
            </m.div>
          </m.div>
        </div>
        <button className="btn ghost sm" onClick={() => setCheat(c => !c)} aria-pressed={cheat}>
          {cheat ? 'Restore the original' : 'Try to cheat: change one level'}
        </button>
        <p className="note" aria-live="polite">{cheat ? 'Python 3 became 4. The signature no longer matches, so any employer sees red.' : 'Move your cursor over the card. Then try to cheat it.'}</p>
      </div>
    </LazyMotion>
  )
}
