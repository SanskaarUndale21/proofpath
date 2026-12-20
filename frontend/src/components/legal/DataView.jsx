'use client'
// /data: everything we collect, why, who sees it and how long we keep it, plus the live retention schedule from the server.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useT } from '@/lib/i18n'
import { req } from '@/lib/api'
import { Icon } from '@/components/ui'
import { Blocks, LegalHead } from './LegalDoc'
import './legal.css'

export function keepText(t, days) {
  if (days >= 365 && days % 365 === 0) return t('lg.dt.years', { n: days / 365 })
  if (days >= 60 && days % 30 === 0) return t('lg.dt.months', { n: days / 30 })
  return t('lg.dt.days', { n: days })
}

export default function DataView() {
  const t = useT()
  const [pol, setPol] = useState(null)
  useEffect(() => { req('GET', '/legal/retention').then(r => setPol(r.policies)).catch(() => setPol([])) }, [])
  const n = +t('lg.dt.rows') || 0
  const rows = Array.from({ length: n }, (_, i) => i + 1)
  return (
    <div className="lg-wrap">
      <LegalHead p="lg.dt" />
      <div className="lg-table" role="table" aria-label={t('lg.dt.title')}>
        <div className="lg-tr lg-th" role="row">
          <span role="columnheader">{t('lg.dt.what')}</span><span role="columnheader">{t('lg.dt.why')}</span>
          <span role="columnheader">{t('lg.dt.who')}</span><span role="columnheader">{t('lg.dt.keep')}</span>
        </div>
        {rows.map(i => (
          <div className="lg-tr" role="row" key={i}>
            <b role="cell">{t(`lg.dt.r${i}.what`)}</b>
            <span role="cell"><i>{t('lg.dt.why')}</i>{t(`lg.dt.r${i}.why`)}</span>
            <span role="cell"><i>{t('lg.dt.who')}</i>{t(`lg.dt.r${i}.who`)}</span>
            <span role="cell"><i>{t('lg.dt.keep')}</i>{t(`lg.dt.r${i}.keep`)}</span>
          </div>
        ))}
      </div>
      <section className="lg-sec">
        <h2>{t('lg.dt.autoH')}</h2>
        <p>{t('lg.dt.autoP')}</p>
        <div className="lg-pol">
          {(pol || []).map(p => (
            <span key={p.key}><b>{keepText(t, p.days)}</b>{t.p(p.what)} ({t(p.action === 'strip' ? 'lg.dt.strip' : 'lg.dt.del')})</span>
          ))}
        </div>
      </section>
      <section className="lg-sec">
        <h2>{t('lg.dt.rightsH')}</h2>
        <Blocks text={t('lg.dt.rightsP')} />
        <p><Link href="/grievance">{t('lg.foot.grievance')} <Icon n="arrow" size={14} /></Link></p>
      </section>
      <section className="lg-sec" id="storage">
        <h2>{t('lg.dt.storageH')}</h2>
        <p>{t('lg.dt.storageP')}</p>
      </section>
      <div className="lg-note"><Icon n="shield" size={16} /> {t('lg.dt.never')}</div>
    </div>
  )
}
