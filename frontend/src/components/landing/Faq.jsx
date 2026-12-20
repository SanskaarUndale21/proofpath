'use client'
// S16 Questions: native <details name="faq"> rows (one open at a time where supported), the first open by default.
// The answer opens with a grid-template-rows 0fr to 1fr transition where the browser animates details content.
// Also the open jobs chips for S15 (live titles from the public jobs list; nothing extra if it fails).
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { api } from '@/lib/api'
import { useT } from '@/lib/i18n'
import { MarkText } from './LandingFX'
import './faq.css'

const SRC = 'https://github.com/SanskaarUndale21/proofpath/blob/main/docs/RESULTS.md'

export default function Faq() {
  const t = useT()
  return (
    <section className="lp-sec fq" aria-labelledby="fq-h">
      <div className="fq-l">
        <p className="lp-eb">{t('lp2.fq.eb')}</p>
        <h2 className="lp-h2" id="fq-h"><MarkText text={t('lp2.fq.h')} mark={t('lp2.fq.hm')} /></h2>
        <Link className="fq-how" href="/how">{t('land.howLink')} <span aria-hidden="true">{'\u2192'}</span></Link>
      </div>
      <div className="fq-list">
        {[1, 2, 3, 4, 5, 6, 7].map(n => (
          <details key={n} name="faq" open={n === 1}>
            <summary><span>{t('lp2.fq.q' + n)}</span><i aria-hidden="true" /></summary>
            <div className="fq-a"><div><p>{t('lp2.fq.a' + n)}{n === 6 && <> <Link href={SRC} target="_blank" rel="noopener noreferrer">{t('vz.l.method')}</Link></>}</p></div></div>
          </details>
        ))}
      </div>
    </section>
  )
}

export function JobChips() {
  const t = useT()
  const [jobs, setJobs] = useState([])
  useEffect(() => {
    let live = true
    api.jobs().then(js => { if (live) setJobs((js || []).filter(j => j.status === 'open').slice(0, 3)) }).catch(() => {})
    return () => { live = false }
  }, [])
  if (!jobs.length) return null
  return (
    <ul className="jb-chips" aria-label={t('lp2.jobs.live')}>
      {jobs.map((j, i) => (
        <li key={j.id} style={{ '--i': i }}><Link href="/feed"><b>{j.title}</b><span>{j.org}</span></Link></li>
      ))}
    </ul>
  )
}
