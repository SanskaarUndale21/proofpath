'use client'
// S10 Recruiter before and after (micro demo M1). One job, the same five demo resumes, two orders. Rows sit in fixed
// slots and move with translateY when the order changes (the FLIP end state, transform only); bars morph with scaleX
// and the number counts to the new value. On view the list switches itself from keywords to proof once.
// Data: docs/RESULTS.md section a. Codes are display only.
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useT } from '@/lib/i18n'
import { useAuth } from '@/lib/auth'
import { Icon } from '@/components/ui'
import { reducedMotion, useInView } from '@/components/viz/motion'
import { MarkText } from './LandingFX'
import { Laptop } from './Device'
import './rerank.css'

const ROWS = [
  { code: 'K-7QD2M', type: 'k', kw: 14, kr: 1, pf: 29, pr: 4, out: 3 },
  { code: 'A-3XN8P', type: 'g', kw: 7, kr: 2, pf: 57, pr: 3, out: 2 },
  { code: 'M-9TR4C', type: 'g', kw: 7, kr: 3, pf: 70, pr: 1, out: 1 },
  { code: 'P-2HV6K', type: 'g', kw: 7, kr: 4, pf: 68, pr: 2, out: 1 },
  { code: 'N-5LW1J', type: 'b', kw: 7, kr: 5, pf: 8, pr: 5, out: 3 },
]
const SRC = 'https://github.com/SanskaarUndale21/proofpath/blob/main/docs/RESULTS.md'
const H = 62, XH = 40

function Count({ to }) {
  const [v, setV] = useState(to)
  const from = useRef(to)
  useEffect(() => {
    if (reducedMotion()) { setV(to); from.current = to; return }
    const a = from.current, t0 = performance.now()
    let raf
    const step = now => { const k = Math.min(1, (now - t0) / 600), e = 1 - Math.pow(1 - k, 3); setV(Math.round(a + (to - a) * e)); if (k < 1) raf = requestAnimationFrame(step); else from.current = to }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [to])
  return <>{v}</>
}

export default function ReRank() {
  const t = useT()
  const { user } = useAuth()
  const hire = user?.role === 'recruiter' ? '/r' : '/login?as=recruiter'
  const [ref, seen] = useInView(0.45)
  const [proof, setProof] = useState(false)
  const [open, setOpen] = useState(null)
  const touched = useRef(false)

  useEffect(() => {
    if (reducedMotion()) { setProof(true); return }
    if (!seen) return
    const id = setTimeout(() => { if (!touched.current) setProof(true) }, 1400)
    return () => clearTimeout(id)
  }, [seen])

  const choose = p => { touched.current = true; setProof(p) }
  // slot tops from the current order, leaving room under an opened row
  const order = [...ROWS].sort((a, b) => (proof ? a.pr - b.pr : a.kr - b.kr))
  const top = {}
  let y = 0
  for (const r of order) { top[r.code] = y; y += H + (open === r.code ? XH : 0) }
  const outKey = ['', 'o1', 'o2', 'o3']

  return (
    <section ref={ref} className={'lp-sec rr' + (seen ? ' seen' : '') + (proof ? ' proof' : '')} id="recruiters" aria-labelledby="rr-h">
      <div className="rr-txt">
        <p className="lp-eb">{t('lp2.rr.eb')}</p>
        <h2 className="lp-h2" id="rr-h"><MarkText text={t('lp2.rr.h')} mark={t('lp2.rr.hm')} /></h2>
        <p className="lp-intro">{t('lp2.rr.body')}</p>
        <ul className="rr-ticks">{['t1', 't2', 't3'].map(k => <li key={k}><i aria-hidden="true" />{t('lp2.rr.' + k)}</li>)}</ul>
        <Link className="btn lp-go rr-go" href={hire}>{t('imRecruiter')} <Icon n="arrow" size={16} /></Link>
      </div>

      <div className="rr-side">
        <div className="rr-panel">
          <div className="rr-top">
            <div className="rr-tog" role="radiogroup" aria-label={t('lp2.rr.order')}>
              {[false, true].map(p => (
                <button key={String(p)} type="button" role="radio" aria-checked={proof === p} className={proof === p ? 'on' : ''} onClick={() => choose(p)}
                  onKeyDown={e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); choose(!proof) } }}>
                  {t(p ? 'lp2.rr.pf' : 'lp2.rr.kw')}
                </button>
              ))}
            </div>
            <span className="rr-shown">{t('lp2.rr.shown')}</span>
          </div>
          <ol className="rr-list" style={{ height: y }} aria-label={t(proof ? 'lp2.rr.pf' : 'lp2.rr.kw')}>
            {ROWS.map((r, i) => {
              const rank = proof ? r.pr : r.kr
              const val = proof ? r.pf : r.kw
              const w = proof ? r.pf / 100 : r.kw / 20
              const why = r.type === 'k' ? 'lp2.rr.why.k' : r.type === 'b' ? 'lp2.rr.why.b' : 'lp2.rr.why.g'
              return (
                <li key={r.code} className={'rr-row t-' + r.type + (open === r.code ? ' open' : '') + (proof && r.out === 1 ? ' top' : '')}
                  style={{ transform: `translateY(${top[r.code]}px)`, zIndex: proof ? (r.pr < r.kr ? 3 : 2) : (r.kr < r.pr ? 3 : 2), '--i': i, '--o': rank }}
                  aria-posinset={rank} aria-setsize={5}>
                  <button type="button" className="rr-btn" aria-expanded={open === r.code} onClick={() => setOpen(open === r.code ? null : r.code)}>
                    <span className="rr-n">{rank}</span>
                    <span className="rr-code mono">{r.code}</span>
                    <span className="rr-bar" aria-hidden="true"><i style={{ transform: `scaleX(${w})` }} /></span>
                    <span className="rr-val mono">{proof ? t('lp2.rr.pfn', { n: '' }).trim() : t('lp2.rr.kwn', { n: '' }).replace('%', '').trim()} <b><Count to={val} />{proof ? '' : '%'}</b></span>
                    <span className="rr-tags">
                      {proof && <em className={'rr-out o' + r.out}>{t('lp2.rr.' + outKey[r.out])}</em>}
                      {proof && r.type !== 'g' && <em className="rr-type">{t(r.type === 'k' ? 'lp2.rr.stuffed' : 'lp2.rr.borrowed')}</em>}
                    </span>
                  </button>
                  <p className="rr-why"><span>{t('lp2.rr.why')}:</span> {t(why)}</p>
                </li>
              )
            })}
          </ol>
          <p className="rr-cap">{t('lp2.rr.cap')}</p>
        </div>
        <p className="rr-foot">{t('lp2.rr.foot')} <Link href={SRC} target="_blank" rel="noopener noreferrer">{t('vz.l.method')}</Link></p>
        <div className="rr-shot"><Laptop name="recruiter-job-1440" alt={t('lp2.alt.rjob')} /></div>
      </div>
    </section>
  )
}
