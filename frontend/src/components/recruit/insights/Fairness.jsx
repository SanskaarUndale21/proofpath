'use client'
// Fairness tab: how to read it, the four-fifths check per dimension and stage, keyword vs proof, reveal analytics,
// human and AI agreement, proxy filters in use. Aggregates only, never a person's attribute.
import { useState } from 'react'
import Link from 'next/link'
import { useT } from '@/lib/i18n'
import { Icon } from '@/components/ui'
import { Card, Status, gLabel } from './parts'
import ImpactTable from './ImpactTable'
import KeywordVsProof from './KeywordVsProof'
import RevealStats from './RevealStats'
import AgreementTable from './AgreementTable'

export function countStatus(data) {
  const c = { pass: 0, review: 0, insufficient: 0 }
  for (const d of data.dimensions) for (const tr of d.transitions) for (const g of tr.groups) c[g.status] = (c[g.status] || 0) + 1
  return c
}

export function HowToRead({ guard }) {
  const t = useT()
  return (
    <div className="pi-how">
      <p>{t('ri.fx.how1')}</p>
      <ul>
        <li><Status s="pass" /> {t('ri.fx.howPass', { x: guard.threshold })}</li>
        <li><Status s="review" /> {t('ri.fx.howReview', { x: guard.threshold })}</li>
        <li><Status s="insufficient" /> {t('ri.fx.howNone', { n: guard.min_n, s: guard.min_share * 100, c: guard.min_cell })}</li>
      </ul>
      <p className="pi-sub">{t('ri.fx.how2')}</p>
      <svg className="pi-howsvg" viewBox="0 0 100 16" preserveAspectRatio="none" aria-hidden="true">
        <rect x="2" y="7" width="96" height="2" className="pi-axis" />
        <rect x="30" y="4" width="26" height="8" className="pi-ci" />
        <line x1="34" x2="34" y1="0" y2="16" className="pi-45" />
        <rect x="41.7" y="2" width="2.6" height="12" className="pi-dot" />
      </svg>
      <div className="pi-legend">
        <span><i className="sw dotk" /> {t('ri.fx.lRate')}</span>
        <span><i className="sw ci" /> {t('ri.fx.lBand')}</span>
        <span><i className="sw line45" /> {t('ri.fx.lLine')}</span>
      </div>
    </div>
  )
}

export default function FairnessPanel({ data, jobId, kvpJob, onKvpJob }) {
  const t = useT()
  const reviewDims = new Set(data.dimensions.filter(x => x.transitions.some(tr => tr.status === 'review')).map(x => x.key))
  // open on the first group type that needs a look, so a problem is never one click away
  const [dim, setDim] = useState(() => data.dimensions.find(x => reviewDims.has(x.key))?.key || 'tier')
  const c = countStatus(data)
  const d = data.dimensions.find(x => x.key === dim) || data.dimensions[0]
  const jobs = (data.jobs || []).filter(j => j.applicants > 0)
  return (
    <>
      <div className="pi-sum" role="status">
        <span className="pi-st bad"><Icon n="alert" size={14} /> {t('ri.fx.nReview', { n: c.review })}</span>
        <span className="pi-st ok"><Icon n="check" size={14} /> {t('ri.fx.nPass', { n: c.pass })}</span>
        <span className="pi-st na"><Icon n="help" size={14} /> {t('ri.fx.nNone', { n: c.insufficient })}</span>
        <span className="pi-sub">{t('ri.fx.mock', { n: data.total })}</span>
      </div>
      <div className="pi-grid">
        <Card title={t('ri.fx.howTitle')}><HowToRead guard={data.guard} /></Card>
        <Card title={t('ri.fx.whatTitle')}>
          <ul className="pi-what">
            {['proof', 'ai_interview', 'shortlist', 'offer'].map(k => <li key={k}><b>{t('ri.tr.' + k)}</b> <span className="pi-sub">{t('ri.trd.' + k, { p: data.interview_pass })}</span></li>)}
          </ul>
          <p className="pi-sub">{t('ri.fx.private')}</p>
        </Card>
      </div>

      <Card title={t('ri.fx.title')} sub={t('ri.fx.sub')}>
        <div className="pi-dims" role="tablist" aria-label={t('ri.fx.dims')}>
          {data.dimensions.map(x => (
            <button key={x.key} role="tab" aria-selected={x.key === d.key} className={'rx-pill' + (x.key === d.key ? ' on' : '')} onClick={() => setDim(x.key)}>
              {t('ri.dim.' + x.key)}{reviewDims.has(x.key) && <i className="pi-dotbad" aria-label={t('ri.st.review')} />}
            </button>))}
        </div>
        <div className="pi-imps">
          {d.transitions.map(tr => <ImpactTable key={tr.key} dim={d.key} tr={tr} guard={data.guard} />)}
        </div>
      </Card>

      <KeywordVsProof jobId={kvpJob} jobs={jobId ? null : jobs} onJob={onKvpJob} />

      <div className="pi-grid">
        <Card title={t('ri.rv.title')} sub={t('ri.rv.sub')}><RevealStats r={data.reveal} /></Card>
        <Card title={t('ri.ag.title')} sub={t('ri.ag.sub')}><AgreementTable rows={data.agreement} /></Card>
      </div>

      <Card title={t('ri.px.title')} sub={t('ri.px.sub')}>
        {data.proxies.length ? <ul className="pi-people">{data.proxies.map((p, i) => (
          <li key={i} className="pi-person">
            <div className="spread"><b>{t.has('ri.px.k.' + p.key) ? t('ri.px.k.' + p.key, { v: p.value ?? '' }) : p.key}</b><span className="pi-sub">{p.job}</span></div>
            <p className="pi-sub" style={{ margin: '4px 0 0' }}>{t('ri.px.reason', { r: p.reason || '-' })}</p>
          </li>))}</ul> : <p className="pi-sub">{t('ri.px.none')}</p>}
      </Card>

      <p className="pi-sub"><Link href="/fairness">{t('ri.fx.scoring')}</Link></p>
    </>
  )
}

export { gLabel }
