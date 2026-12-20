'use client'
// Job workspace Insights tab (mounted by package A): funnel and time in stage for this job, a fairness summary
// with a link to the full table, and the keyword vs proof card. Props: { jobId }
import Link from 'next/link'
import { useT } from '@/lib/i18n'
import { useLoad, ErrorState } from '@/components/recruit/kit'
import { Icon } from '@/components/ui'
import { insights } from '@/lib/api_insights'
import FunnelPanel from './Funnel'
import KeywordVsProof from './KeywordVsProof'
import { countStatus } from './Fairness'
import { plainLine } from './ImpactTable'
import { Card, Loading } from './parts'

export default function JobInsights({ jobId }) {
  const t = useT()
  const f = useLoad(() => insights.funnel({ job_id: jobId }), [jobId])
  const fx = useLoad(() => insights.fairness({ job_id: jobId }), [jobId])
  if (f.err) return <ErrorState err={f.err} onRetry={f.reload} />
  if (!f.data) return <Loading />
  const c = fx.data && countStatus(fx.data)
  const reviews = fx.data ? fx.data.dimensions.flatMap(d => d.transitions.filter(tr => tr.status === 'review').map(tr => ({ d, tr }))) : []
  return (
    <div className="pi-job">
      <FunnelPanel data={f.data} compact />
      <Card title={t('ri.job.fairTitle')} sub={t('ri.job.fairSub')}
        right={<Link className="btn ghost sm" href={`/r/insights?tab=fairness&job=${jobId}`}>{t('ri.job.open')} <Icon n="arrow" size={14} /></Link>}>
        {fx.err ? <ErrorState err={fx.err} onRetry={fx.reload} /> : !fx.data ? <Loading /> : <>
          <div className="pi-sum">
            <span className="pi-st bad"><Icon n="alert" size={14} /> {t('ri.fx.nReview', { n: c.review })}</span>
            <span className="pi-st ok"><Icon n="check" size={14} /> {t('ri.fx.nPass', { n: c.pass })}</span>
            <span className="pi-st na"><Icon n="help" size={14} /> {t('ri.fx.nNone', { n: c.insufficient })}</span>
          </div>
          {reviews.length ? <ul className="pi-people">{reviews.map(({ d, tr }) => (
            <li key={d.key + tr.key} className="pi-person"><b>{t('ri.dim.' + d.key)}: {t('ri.tr.' + tr.key)}</b>
              <p className="pi-sub" style={{ margin: '4px 0 0' }}>{plainLine(t, d.key, tr, fx.data.guard).text}</p></li>))}</ul>
            : <p className="pi-sub">{t('ri.job.noReview', { n: fx.data.guard.min_n })}</p>}
        </>}
      </Card>
      <KeywordVsProof jobId={jobId} />
    </div>
  )
}
