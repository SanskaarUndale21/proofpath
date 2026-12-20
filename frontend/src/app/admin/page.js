'use client'
// Admin overview: counts, product funnel, weekly cohorts, time to hire, page views, fairness slices (reused insights).
import { useState } from 'react'
import { useT } from '@/lib/i18n'
import { SkelCard } from '@/components/ui'
import { useLoad, ErrorState } from '@/components/recruit/kit'
import { Card } from '@/components/recruit/insights/parts'
import { admin } from '@/lib/api_ops'
import { Columns, Cohorts, FairnessSlices, FunnelBars } from '@/components/ops/admin/Charts'

const RANGES = [['', 'op.an.all'], ['90', 'op.an.d90'], ['30', 'op.an.d30']]

export default function AdminHome() {
  const t = useT()
  const [days, setDays] = useState('')
  const [org, setOrg] = useState('')
  const { data: o } = useLoad(() => admin.overview(), [])
  const { data: a, err, reload } = useLoad(() => admin.analytics({ days, org_id: org }), [days, org])
  const tth = a?.time_to_hire
  return (
    <div>
      <div className="op-head"><div><h1>{t('op.a.overview')}</h1><p className="op-sub">{t('op.a.overviewSub')}</p></div></div>
      {o && <div className="op-tiles">
        <div className="op-tile"><span>{t('op.a.learners')}</span><b>{t.num(o.users.learner || 0)}</b><small>{t('op.a.accounts')}</small></div>
        <div className="op-tile"><span>{t('op.a.recruiters')}</span><b>{t.num(o.users.recruiter || 0)}</b><small>{t('op.a.accounts')}</small></div>
        <div className="op-tile"><span>{t('op.a.nav.reports')}</span><b>{t.num(o.open_reports)}</b><small>{t('op.a.open')}</small></div>
        <div className="op-tile"><span>{t('op.a.nav.orgs')}</span><b>{t.num(o.pending_orgs)}</b><small>{t('op.a.waiting')}</small></div>
      </div>}
      {err ? <ErrorState err={err} onRetry={reload} /> : !a ? <><SkelCard /><SkelCard /></> : <>
        <div className="op-sec op-grid2">
          <Card title={t('op.an.funnel')} sub={t('op.an.funnelSub')} right={
            <div className="op-pills">{RANGES.map(([k, l]) => <button key={k} className={'op-pill' + (days === k ? ' on' : '')} onClick={() => setDays(k)}>{t(l)}</button>)}</div>}>
            <FunnelBars steps={a.funnel} />
          </Card>
          <Card title={t('op.an.tth')} sub={t('op.an.tthSub')}>
            <div className="op-tiles">
              <div className="op-tile"><span>{t('op.an.median')}</span><b>{tth.median == null ? '-' : t('op.an.days', { n: tth.median })}</b></div>
              <div className="op-tile"><span>{t('op.an.mid50')}</span><b style={{ fontSize: 20 }}>{tth.p25 == null ? '-' : t('op.an.range', { a: tth.p25, b: tth.p75 })}</b>
                <small>{t('op.an.hires', { n: tth.n })}</small></div>
            </div>
            <h3 style={{ margin: '16px 0 4px', fontSize: 15 }}>{t('op.an.views')}</h3>
            <p className="op-sub">{t('op.an.viewsSub', { n: a.page_views.total, v: a.page_views.visitors })}</p>
            <Columns rows={a.page_views.series.map(s => ({ k: s.day, n: s.n, label: s.day }))} label={t('op.an.views')}
              fmt={r => r.k.slice(8)} />
          </Card>
        </div>
        <div className="op-sec op-grid2">
          <Card title={t('op.an.cohorts')} sub={t('op.an.cohortsSub')}><Cohorts rows={a.cohorts} /></Card>
          <Card title={t('op.an.top')} sub={t('op.an.topSub')}>
            {!a.page_views.top.length ? <p className="pi-sub">{t('op.an.noData')}</p> :
              <table className="op-table"><tbody>{a.page_views.top.map(p => <tr key={p.path}><td className="op-mono">{p.path}</td><td className="num">{t.num(p.n)}</td></tr>)}</tbody></table>}
          </Card>
        </div>
        <section className="op-sec">
          <header><div><h2>{t('op.an.fair')}</h2><p className="op-sub">{t('op.an.fairLede')}</p></div></header>
          <FairnessSlices data={a.fairness} onOrg={setOrg} />
        </section>
        <p className="op-sub" style={{ marginTop: 14 }}>{t('op.an.privacy')}</p>
      </>}
    </div>
  )
}
