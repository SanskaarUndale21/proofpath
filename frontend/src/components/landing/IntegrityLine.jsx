'use client'
// S13 Strict on cheating, fair to honest people (micro demo M7). A 10 minute session track with a playhead: events
// inside a grace window are ignored, counted events add points (severity points as in backend app/integrity.py:
// low 1, medium 3, high 6; tab away 30 s or more = medium, a pasted block = bulk insert, medium; a near identical
// answer to another learner = high). Bands: under 4 clear, 4 to 11 worth a look, 12 or more needs review.
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useT } from '@/lib/i18n'
import { reducedMotion, useInView } from '@/components/viz/motion'
import { MarkText } from './LandingFX'
import './integrity.css'

const RUN = 3200
const SETS = {
  honest: [{ at: 1.6, k: 'e1', s: 'e1s', p: 0 }, { at: 4.4, k: 'e2', s: 'e2s', p: 0 }, { at: 7.2, k: 'e3', s: 'e3s', p: 0 }],
  lookup: [{ at: 1.8, k: 'k1', p: 3 }, { at: 3.7, k: 'k2', p: 3 }, { at: 5.9, k: 'k3', p: 3 }, { at: 8.3, k: 'k4', p: 6 }],
}
const band = p => (p >= 12 ? 'review' : p >= 4 ? 'worth' : 'clear')

export default function IntegrityLine() {
  const t = useT()
  const [ref, seen] = useInView(0.35)
  const [mode, setMode] = useState('honest')
  const [run, setRun] = useState(0)
  const [hit, setHit] = useState(0)        // events passed by the playhead
  const [done, setDone] = useState(false)
  const touched = useRef(false)
  const ev = SETS[mode]
  const pts = ev.slice(0, hit).reduce((a, e) => a + e.p, 0)

  useEffect(() => {
    if (!seen) return
    setHit(0); setDone(false)
    if (reducedMotion()) { setHit(ev.length); setDone(true); return }
    const ids = ev.map((e, i) => setTimeout(() => setHit(i + 1), (e.at / 10) * RUN))
    ids.push(setTimeout(() => setDone(true), RUN + 100))
    if (mode === 'honest' && !touched.current) ids.push(setTimeout(() => { if (!touched.current) { touched.current = true; setMode('lookup'); setRun(r => r + 1) } }, RUN + 1600))
    return () => ids.forEach(clearTimeout)
  }, [seen, mode, run])   // eslint-disable-line react-hooks/exhaustive-deps

  const pick = m => { touched.current = true; setMode(m); setRun(r => r + 1) }
  const b = band(pts)
  const W = ['w1', 'w2', 'w3', 'w4', 'w5', 'w6']

  return (
    <section ref={ref} className={'lp-sec il' + (seen ? ' seen' : '')} id="fair" aria-labelledby="il-h">
      <p className="lp-eb">{t('lp2.in.eb')}</p>
      <h2 className="lp-h2" id="il-h"><MarkText text={t('lp2.in.h')} mark={t('lp2.in.hm')} /></h2>

      <div className="il-tog" role="radiogroup" aria-label={t('lp2.in.eb')}>
        {['honest', 'lookup'].map(m => (
          <button key={m} type="button" role="radio" aria-checked={mode === m} className={mode === m ? 'on' : ''} onClick={() => pick(m)}
            onKeyDown={e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); pick(m === 'honest' ? 'lookup' : 'honest') } }}>{t('lp2.in.' + m)}</button>
        ))}
      </div>

      <div className="il-box">
        <div key={mode + run} className={'il-track' + (seen ? ' go' : '')} style={{ '--run': RUN + 'ms' }}>
          <span className="il-t0 mono">0:00</span><span className="il-t1 mono">10:00</span>
          <i className="il-line" aria-hidden="true"><b /></i>
          <i className="il-head" aria-hidden="true" />
          <ol className="il-evs">
            {ev.map((e, i) => (
              <li key={e.k} className={'il-ev ' + (e.p === 0 ? 'ign' : e.p >= 6 ? 'high' : 'med') + (i < hit ? ' on' : '') + (i % 2 ? ' dn' : '')} style={{ '--x': e.at / 10 }}
                tabIndex={0} aria-label={t('lp2.in.' + e.k) + ', ' + (e.p ? '+' + e.p : t('lp2.in.' + e.s))} title={t('lp2.in.' + e.k)}>
                <i aria-hidden="true" />
                <span><b>{t('lp2.in.' + e.k)}</b><small>{e.p ? '+' + e.p : t('lp2.in.' + e.s)}</small></span>
              </li>
            ))}
          </ol>
        </div>
        <div className="il-res">
          <div className="il-pts"><span>{t('lp2.in.pts')}</span><b className="mono">{pts}</b></div>
          <div className="il-scale" aria-hidden="true">
            <i className="z1" /><i className="z2" /><i className="z3" />
            <em style={{ transform: `translateX(${Math.min(pts, 16) / 16 * 100}%)` }}><s /></em>
          </div>
          <ul className="il-zl"><li>{t('lp2.in.z1')}</li><li>{t('lp2.in.z2')}</li><li>{t('lp2.in.z3')}</li></ul>
          <p className={'il-grade ' + b + (done ? ' in' : '')} aria-live="off">
            <i aria-hidden="true" />{done ? t(mode === 'honest' ? 'lp2.in.r0' : 'lp2.in.r1') : t('lp2.in.' + b)}
          </p>
        </div>
      </div>

      <div className="il-cards">
        <article className="il-card">
          <h3>{t('lp2.in.c1')}</h3>
          <ul>{['c1a', 'c1b', 'c1c', 'c1d'].map(k => <li key={k}>{t('lp2.in.' + k)}</li>)}</ul>
        </article>
        <article className="il-card">
          <h3>{t('lp2.in.c2')}</h3>
          <ul className="il-never">{W.map((k, i) => <li key={k} style={{ '--i': i }}><span>{t('lp2.in.' + k)}</span></li>)}</ul>
          <p>{t('lp2.in.c2p')}</p>
        </article>
      </div>

      <div className="il-stat">
        <b>0.4%</b>
        <p>{t('lp2.in.stat')} <em className="il-sim">{t('lp2.res.sim')}</em></p>
      </div>
      <p className="il-sent">{t('lp2.in.sent')}</p>
      <p className="il-foot">{t('lp2.in.foot')} <Link href="/fairness">{t('land.fairLink')} <span aria-hidden="true">{'\u2192'}</span></Link></p>
    </section>
  )
}
