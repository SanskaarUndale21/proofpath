'use client'
// Insights (package F): Funnel | Fairness | Audit log, for all jobs or one job, over a date range.
import { Suspense, useMemo } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useT } from '@/lib/i18n'
import { Icon } from '@/components/ui'
import { PageHead, SubTabs, FilterBar, useLoad, ErrorState } from '@/components/recruit/kit'
import { useHireMe } from '@/lib/api_hire'
import { insights } from '@/lib/api_insights'
import FunnelPanel from '@/components/recruit/insights/Funnel'
import FairnessPanel from '@/components/recruit/insights/Fairness'
import AuditTable from '@/components/recruit/insights/AuditTable'
import { Loading } from '@/components/recruit/insights/parts'

const RANGES = ['all', '30', '90']
const since = r => (r === 'all' ? '' : new Date(Date.now() - +r * 864e5).toISOString().slice(0, 10))

function Inner() {
  const t = useT(), router = useRouter(), sp = useSearchParams()
  const me = useHireMe(true)
  const tab = ['funnel', 'fairness', 'audit'].includes(sp.get('tab')) ? sp.get('tab') : 'funnel'
  const job = sp.get('job') || '', range = RANGES.includes(sp.get('range')) ? sp.get('range') : 'all'
  const kvp = sp.get('kvp') || ''
  const set = patch => {
    const p = new URLSearchParams(sp.toString())
    for (const [k, v] of Object.entries(patch)) v ? p.set(k, v) : p.delete(k)
    router.replace('/r/insights?' + p.toString(), { scroll: false })
  }
  const from = useMemo(() => since(range), [range])
  const canAudit = !me || ['admin', 'recruiter', 'tpo'].includes(me.team_role)
  const funnel = useLoad(() => tab === 'funnel' ? insights.funnel({ job_id: job, from }) : null, [tab, job, from])
  const fair = useLoad(() => tab === 'fairness' ? insights.fairness({ job_id: job }) : null, [tab, job])
  const jobs = (funnel.data || fair.data)?.jobs
  const jobsQ = useLoad(() => jobs ? jobs : insights.funnel({}).then(r => r.jobs), [!!jobs])
  const jobList = jobs || jobsQ.data || []
  const kvpJob = job || kvp || [...jobList].sort((a, b) => b.applicants - a.applicants)[0]?.id

  const cur = tab === 'funnel' ? funnel : fair
  return (
    <div className="rx-wide pi-page">
      <PageHead kicker={me?.org_name} title={t('ri.title')} sub={t('ri.sub')}
        actions={<>
          <Link className="btn ghost sm" href="/r/me/privacy"><Icon n="lock" size={16} /> {t('ri.privacy')}</Link>
          <Link className="btn ghost sm" href="/fairness"><Icon n="scale" size={16} /> {t('ri.scoring')}</Link>
        </>} />
      <SubTabs value={tab} onChange={k => set({ tab: k })}
        tabs={[['funnel', t('ri.tab.funnel')], ['fairness', t('ri.tab.fairness')], ...(canAudit ? [['audit', t('ri.tab.audit')]] : [])]} />
      <FilterBar>
        <select value={job} onChange={e => set({ job: e.target.value })} aria-label={t('ri.filter.job')}>
          <option value="">{t('ri.filter.allJobs')}</option>
          {jobList.map(j => <option key={j.id} value={j.id}>{j.title}{j.status !== 'open' ? ' (' + t('ri.filter.st.' + j.status) + ')' : ''}</option>)}
        </select>
        {tab !== 'fairness' && <select value={range} onChange={e => set({ range: e.target.value === 'all' ? '' : e.target.value })} aria-label={t('ri.filter.range')}>
          {RANGES.map(r => <option key={r} value={r}>{t('ri.filter.r.' + r)}</option>)}
        </select>}
        {tab === 'fairness' && <span className="pi-sub">{t('ri.filter.allTime')}</span>}
      </FilterBar>

      {tab === 'audit' ? (canAudit ? <AuditTable jobId={job} from={from} /> : null)
        : cur.err ? <ErrorState err={cur.err} onRetry={cur.reload} />
          : !cur.data ? <Loading />
            : tab === 'funnel' ? (cur.data.total ? <FunnelPanel data={cur.data} /> : <p className="pi-sub">{t('ri.f.empty')}</p>)
              : <FairnessPanel data={cur.data} jobId={job} kvpJob={kvpJob} onKvpJob={id => set({ kvp: id })} />}
    </div>
  )
}

export default function Page() {
  return <Suspense fallback={<Loading />}><Inner /></Suspense>
}
