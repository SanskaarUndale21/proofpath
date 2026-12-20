'use client'
// Growth tab: what moved since applying, learning activity since applying, then the signed credential chain chart
// (this job's skills first, then all skills).
import { useT } from '@/lib/i18n'
import Growth from '@/components/recruit/Growth'
import { Card } from './parts'

export default function GrowthTab({ d }) {
  const t = useT()
  const g = d.growth
  const act = Object.entries(g.activity || {})
  return (
    <div>
      <div className="pd-cols even">
        <Card title={t('rd.gr.since')} aside={t('rd.gr.sinceSub', { d: t.date(d.app.applied_at) })}>
          {g.since_applying.length === 0 ? <p className="pd-sub" style={{ margin: 0 }}>{t('rd.gr.noChange')}</p>
            : <div className="pd-deltas">{g.since_applying.map(x => <span key={x.skill_id} className="pd-delta">{x.skill} <b>{x.from ?? 0} {'->'} {x.to}</b></span>)}</div>}
        </Card>
        <Card title={t('rd.gr.activity')} aside={t('rd.gr.activitySub')}>
          {act.length === 0 ? <p className="pd-sub" style={{ margin: 0 }}>{t('rd.gr.noActivity')}</p>
            : <div className="pd-kv">{act.flatMap(([k, v]) => [<span key={k + 'l'}>{t.has('rd.gr.k.' + k) ? t('rd.gr.k.' + k) : k}</span>,
              <span key={k + 'v'}>{t('rd.gr.kv', { n: v.n, m: v.minutes })}</span>])}</div>}
        </Card>
      </div>
      {g.chart ? <Growth g={g.chart} /> : <div className="pd-empty"><b>{t('rd.gr.none')}</b>{t('rd.gr.noneSub')}</div>}
    </div>
  )
}
