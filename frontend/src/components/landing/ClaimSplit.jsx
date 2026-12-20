'use client'
// S4 Claims and evidence. A resume card of four claims beside the evidence each one became. On view a scan line
// sweeps the resume; as it passes a claim, a dot travels across and the matching evidence row lands with its check.
// The last claim was never tested and stays a claim (hollow circle). Under it, the claim to job flow row with the
// loop back for people who are not selected. Hover or focus a row to pair it with its other half.
import { useState } from 'react'
import { useT } from '@/lib/i18n'
import { useInView } from '@/components/viz/motion'
import { MarkText } from './LandingFX'
import { Flow } from './Bold'
import './claims.css'

const N = 4

export default function ClaimSplit() {
  const t = useT()
  const [ref, seen] = useInView(0.3)
  const [hot, setHot] = useState(-1)
  const k = 'lp2.cl.'
  const row = i => ({ onMouseEnter: () => setHot(i), onMouseLeave: () => setHot(-1), onFocus: () => setHot(i), onBlur: () => setHot(-1), tabIndex: 0 })
  return (
    <section ref={ref} className={'lp-sec bx-flow cl' + (seen ? ' in go' : '')} id="insight" aria-labelledby="cl-h">
      <div className="lp-head center">
        <p className="lp-eb">{t(k + 'eb')}</p>
        <h2 className="lp-h2" id="cl-h"><MarkText text={t(k + 'h')} mark={t(k + 'hm')} /></h2>
      </div>
      <div className="cl-split">
        <div className="cl-card cl-res">
          <p className="cl-top"><b>{t(k + 'res')}</b><span>{t(k + 'resT')}</span></p>
          <i className="cl-scan" aria-hidden="true" />
          <ul>
            {Array.from({ length: N }, (_, i) => (
              <li key={i} {...row(i)} className={hot === i ? 'hot' : ''} style={{ '--i': i }}>
                <span className="cl-q">{t(k + 'r' + (i + 1))}</span><em>{t(k + 'claim')}</em>
              </li>
            ))}
          </ul>
        </div>
        <div className="cl-mid" aria-hidden="true">
          <svg viewBox="0 0 60 24"><path d="M2 12 H52" /><path d="M46 6 L54 12 L46 18" /></svg>
          {[0, 1, 2].map(i => <i key={i} style={{ '--i': i }} />)}
        </div>
        <div className="cl-card cl-ev">
          <p className="cl-top"><b>{t(k + 'ev')}</b><span>{t(k + 'evT')}</span></p>
          <ul>
            {Array.from({ length: N }, (_, i) => (
              <li key={i} {...row(i)} className={(hot === i ? 'hot' : '') + (i === 3 ? ' open' : '')} style={{ '--i': i }}>
                <span><b>{t(k + 'v' + (i + 1))}</b><small>{t(k + 'v' + (i + 1) + 's')}</small></span>
                <svg className="cl-ok" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="8.5" />{i < 3 && <path d="M6 10.4l2.6 2.6 5.4-5.6" pathLength="1" />}</svg>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <Flow bare />
    </section>
  )
}
