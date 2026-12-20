'use client'
// Public impact page: aggregate numbers only (learners verified, skills proven, hires, median time to hire).
// Counts come from the first-party event table and the system of record; no person is ever shown.
import Link from 'next/link'
import { useT } from '@/lib/i18n'
import { SkelCard } from '@/components/ui'
import { useLoad, ErrorState } from '@/components/recruit/kit'
import { Card } from '@/components/recruit/insights/parts'
import { impact } from '@/lib/api_ops'
import { Columns, FunnelBars } from '@/components/ops/admin/Charts'
import '@/components/ops/ops.css'

const LANG = { en: 'English', hi: 'हिन्दी', kn: 'ಕನ್ನಡ' }

export default function Impact() {
  const t = useT()
  const { data: d, err, reload } = useLoad(() => impact(), [])
  const langs = d ? Object.entries(d.langs).sort((a, b) => b[1] - a[1]) : []
  const totalL = langs.reduce((a, [, n]) => a + n, 0) || 1
  return (
    <div className="op-impact">
      <div className="kicker">{t('op.i.kicker')}</div>
      <h1 style={{ marginTop: 4 }}>{t('op.i.title')}</h1>
      <p className="lede">{t('op.i.lede')}</p>
      {err ? <ErrorState err={err} onRetry={reload} /> : !d ? <><SkelCard /><SkelCard /></> : <>
        <div className="op-tiles op-sec">
          <div className="op-tile"><span>{t('op.i.verified')}</span><b>{t.num(d.learners_verified)}</b><small>{t('op.i.verifiedS')}</small></div>
          <div className="op-tile"><span>{t('op.i.skills')}</span><b>{t.num(d.skills_proven)}</b><small>{t('op.i.skillsS')}</small></div>
          <div className="op-tile"><span>{t('op.i.hires')}</span><b>{t.num(d.hires)}</b><small>{t('op.i.hiresS')}</small></div>
          <div className="op-tile"><span>{t('op.i.tth')}</span><b>{d.median_days_to_hire == null ? '-' : t('op.an.days', { n: d.median_days_to_hire })}</b>
            <small>{t('op.i.tthS', { n: d.hires_timed })}</small></div>
        </div>
        <div className="op-sec op-grid2">
          <Card title={t('op.i.weekly')} sub={t('op.i.weeklyS')}>
            {d.weekly_skills.length ? <Columns rows={d.weekly_skills.map(w => ({ k: w.week, n: w.n, label: w.week }))} label={t('op.i.weekly')}
              fmt={r => t.date(r.k).replace(/\s?\d{4}$/, '')} /> : <p className="pi-sub">{t('op.an.noData')}</p>}
          </Card>
          <Card title={t('op.i.langs')} sub={t('op.i.langsS')}>
            <div className="op-cards" style={{ gap: 8 }}>{langs.map(([l, n]) => (
              <div key={l} className="op-meter"><div className="spread"><span>{LANG[l] || l}</span><b>{t.num(n)}</b></div>
                <div className="bar"><i style={{ width: (n / totalL) * 100 + '%' }} /></div></div>))}</div>
          </Card>
        </div>
        <div className="op-sec"><Card title={t('op.i.path')} sub={t('op.i.pathS')}><FunnelBars steps={d.funnel} /></Card></div>
        <p className="note">{t('op.i.note', { d: t.dateTime(d.as_of) })} <Link href="/fairness">{t('op.i.fair')}</Link></p>
      </>}
    </div>
  )
}
