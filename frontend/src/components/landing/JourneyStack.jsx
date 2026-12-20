'use client'
// S5 Journey stack: five sticky cards, each next card slides up over the one before. The covered card scales to 0.94
// and dims through one CSS number --p (0 uncovered, 1 fully covered) that a rAF scroll reader writes. No library,
// no React state on scroll. Phones and short screens use smaller numbers; reduced motion or a screen under 620 px
// tall gives a plain list. Each card's demo plays once when the card first comes into view.
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useT } from '@/lib/i18n'
import { useAuth } from '@/lib/auth'
import Seal from '@/components/viz/Seal'
import Stamp from '@/components/viz/Stamp'
import { reducedMotion } from '@/components/viz/motion'
import { MarkText, Words } from './LandingFX'
import { InterviewDemo } from './Sections'
import { Laptop, Phone } from './Device'
import './stack.css'

// M5 gap bars: proven level (filled) against the target (hollow marker); short rows get a week tag
const GAP = [['s1', 3, 3], ['s2', 2, 3, 'w1'], ['s3', 3, 3], ['s4', 1, 3, 'w2'], ['s5', 3, 3]]
function GapBars() {
  const t = useT()
  return (
    <div className="m5" role="img" aria-label={t('lp2.m5.cap')}>
      <p className="m-cap">{t('lp2.m5.cap')}</p>
      {GAP.map(([k, lv, tg, wk], i) => (
        <div key={k} className="m5-row" style={{ '--i': i, '--lv': lv / 4, '--tg': tg / 4 }}>
          <span className="m5-l">{t('lp2.m5.' + k)}</span>
          <span className="m5-t"><i className="m5-f" />{lv < tg && <i className="m5-g" />}<b className="m5-tg" title={t('lp2.m5.t')} /></span>
          <span className="m5-w">{wk ? t('lp2.m5.' + wk) : ''}</span>
        </div>
      ))}
    </div>
  )
}

// M4 adaptive ladder: the dot steps up on a tick and down on a cross; the band narrows; locks on level 3 after 14
const LADDER = [2, 3, 4, 3, 2, 3, 4, 3, 3, 4, 3, 3, 3, 3]
function Ladder({ play }) {
  const t = useT()
  const [k, setK] = useState(0)
  useEffect(() => {
    if (!play) return
    if (reducedMotion()) { setK(LADDER.length); return }
    let n = 0
    const id = setInterval(() => { n++; setK(n); if (n >= LADDER.length) clearInterval(id) }, 260)
    return () => clearInterval(id)
  }, [play])
  const lv = k ? LADDER[k - 1] : 2
  const band = Math.max(0.5, 2.6 - k * 0.15)
  const done = k >= LADDER.length
  return (
    <div className={'m4' + (done ? ' done' : '')} role="img" aria-label={t('lp2.m4.cap')}>
      <div className="m4-lad">
        {[4, 3, 2, 1].map(n => <span key={n} className={'m4-r' + (n === lv ? ' on' : '')}><em>{t('lp2.m4.lv', { n })}</em><i /></span>)}
        <span className="m4-band" style={{ '--y': (4 - lv) + 0.5, '--b': band }} aria-hidden="true" />
        <span className="m4-dot" style={{ '--y': (4 - lv) + 0.5 }} aria-hidden="true" />
      </div>
      <div className="m4-ticks" aria-hidden="true">
        {LADDER.map((l, i) => <i key={i} className={i < k ? (i && l < LADDER[i - 1] ? 'x' : 'v') : ''} />)}
      </div>
      <div className="m4-fixed" aria-hidden="true"><span style={{ '--k': Math.min(30, k * 2.15) / 30 }} /><small>{t('lp2.m4.run')}</small></div>
      <p className="m4-lock">{done ? t('lp2.m4.lock') : '\u00a0'}</p>
      <p className="m-cap">{t('lp2.m4.cap')}</p>
    </div>
  )
}

// M3 skill bars fill, the seal stamps, the code types in
const M3 = [['s3', 3], ['s2', 2], ['s1', 3]]
const CODE = '202631031'
function SealDemo({ play }) {
  const t = useT()
  const [n, setN] = useState(0)
  useEffect(() => {
    if (!play) return
    if (reducedMotion()) { setN(9); return }
    let i = 0, id
    const start = setTimeout(() => { id = setInterval(() => { i++; setN(i); if (i >= 9) clearInterval(id) }, 70) }, 1500)
    return () => { clearTimeout(start); clearInterval(id) }
  }, [play])
  const code = CODE.slice(0, n).replace(/(\d{3})(?=\d)/g, '$1 ')
  return (
    <div className="m3">
      <div className="m3-seal"><Stamp play={play}><Seal ring size={74} /></Stamp></div>
      {M3.map(([k, lv], i) => (
        <div key={k} className="m3-row" style={{ '--i': i }}>
          <span>{t('lp2.m5.' + k)}</span>
          <span className="m3-seg" aria-hidden="true">{[0, 1, 2, 3].map(s => <i key={s} className={s < lv ? 'f' : ''} style={{ '--s': i * 4 + s }} />)}</span>
          <b>L{lv}</b>
        </div>
      ))}
      <p className="m3-code"><small>{t('lp2.m3.code')}</small><span className="mono">{code}<i className="m3-caret" aria-hidden="true" /></span></p>
      <p className="m-cap">{t('lp2.m3.cap')}</p>
    </div>
  )
}

export default function JourneyStack() {
  const t = useT()
  const { user } = useAuth()
  const learn = user?.role === 'learner' ? '/l/prove' : '/login?as=learner'
  const list = useRef(null)
  const [flat, setFlat] = useState(false)
  const [seen, setSeen] = useState([false, false, false, false, false])

  const CARDS = [
    { n: 1, chips: 3, href: '/how', media: <div className="st-m1"><Phone name="path-390" alt={t('lp2.alt.path')} /><GapBars /></div> },
    { n: 2, chips: 3, href: learn, media: <Ladder play={seen[1]} /> },
    { n: 3, chips: 3, href: learn, media: <div className="lp-win"><div className="lp-win-bar" aria-hidden="true"><i /><i /><i /><span>{t('land.win.iv')}</span></div><InterviewDemo /></div> },
    { n: 4, chips: 3, href: '#verify', media: <div className="st-m4"><SealDemo play={seen[3]} /><Phone name="proof-390" alt={t('lp2.alt.proof')} /></div> },
    { n: 5, chips: 2, href: '/feed', media: <Laptop name="recruiter-job-1440" alt={t('lp2.alt.rjob')} /> },
  ]

  useEffect(() => {
    const ol = list.current
    if (!ol) return
    const cards = [...ol.querySelectorAll('.st-card')]
    const isFlat = reducedMotion() || innerHeight < 620
    setFlat(isFlat)
    // play each card's demo once, when most of it is in view
    const io2 = new IntersectionObserver(es => es.forEach(e => {
      if (!e.isIntersecting) return
      const i = cards.indexOf(e.target)
      e.target.classList.add('on')
      setSeen(s => (s[i] ? s : s.map((v, j) => v || j === i)))
      io2.unobserve(e.target)
    }), { threshold: isFlat ? 0.3 : 0.6 })
    cards.forEach(c => io2.observe(c))
    if (isFlat) return () => io2.disconnect()

    // covered card curve: p = clamp((S - top(i+1)) / (S - E), 0, 1)
    let raf = 0, live = false
    const last = cards.map(() => -1)
    const frame = () => {
      raf = 0
      const cs = getComputedStyle(ol)
      const top0 = parseFloat(cs.getPropertyValue('--st-top')), step = parseFloat(cs.getPropertyValue('--st-step')), gap = parseFloat(cs.getPropertyValue('--st-gap'))
      const h = cards[0].offsetHeight
      const tops = cards.map(c => c.getBoundingClientRect().top)
      for (let i = 0; i < cards.length - 1; i++) {
        const S = top0 + i * step + h + gap, E = top0 + (i + 1) * step
        const p = Math.min(1, Math.max(0, (S - tops[i + 1]) / (S - E)))
        const r = Math.round(p * 1000) / 1000
        if (r !== last[i]) { last[i] = r; cards[i].style.setProperty('--p', r.toFixed(3)) }
      }
    }
    const kick = () => { if (live && !raf) raf = requestAnimationFrame(frame) }
    const io = new IntersectionObserver(es => { live = es[0].isIntersecting; kick() }, { rootMargin: '20% 0px' })
    io.observe(ol)
    addEventListener('scroll', kick, { passive: true })
    addEventListener('resize', kick)
    return () => { io.disconnect(); io2.disconnect(); removeEventListener('scroll', kick); removeEventListener('resize', kick); cancelAnimationFrame(raf) }
  }, [])

  return (
    <section className={'lp-sec st' + (flat ? ' flat' : '')} id="journey" aria-labelledby="st-h">
      <div className="lp-head">
        <div>
          <p className="lp-eb">{t('lp2.st.eb')}</p>
          <h2 className="lp-h2" id="st-h"><MarkText text={t('lp2.st.h')} mark={t('lp2.st.hm')} /></h2>
        </div>
        <p className="lp-intro">{t('lp2.st.intro')}</p>
      </div>
      <ol className="st-list" ref={list}>
        {CARDS.map((c, i) => {
          const k = 'lp2.st.' + c.n
          return (
            <li key={c.n} className="st-card" style={{ '--i': i }}>
              <div className="st-tab" aria-hidden="true">{t(k + '.n')}</div>
              <div className="st-in">
                <div className="st-txt">
                  <p className="st-step"><span>{t('lp2.st.step', { n: c.n })}</span>
                    <span className="st-dots" aria-hidden="true">{[0, 1, 2, 3, 4].map(d => <i key={d} className={d < i ? 'past' : d === i ? 'cur' : ''} />)}</span></p>
                  <p className="st-name">{t(k + '.n')}</p>
                  <h3 className="st-h"><Words text={t(k + '.h')} /></h3>
                  <p className="st-b">{t(k + '.b')}</p>
                  <ul className="st-chips">{Array.from({ length: c.chips }, (_, j) => <li key={j} style={{ '--j': j }}>{t(k + '.c' + (j + 1))}</li>)}</ul>
                  <Link className="st-link" href={c.href}>{t(k + '.l')} <span aria-hidden="true">{'\u2192'}</span></Link>
                </div>
                <div className="st-media">{c.media}</div>
              </div>
            </li>
          )
        })}
      </ol>
    </section>
  )
}
