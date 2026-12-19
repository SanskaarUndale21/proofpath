// Gap vs role + week by week plan from free resources. Owner: P4 (data from P3).
import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { api, store } from '../api'
import { useT } from '../i18n'
import { Icon, Ring, Meter, ErrorBox, Empty, PageSkeleton, useAsync } from '../ui'

const DATA = { low: 'lowData', medium: 'medData', high: 'highData' }

export default function Roadmap() {
  const t = useT(), me = store.get('learner')
  const q = useAsync(async () => {
    if (!me) return null
    const [gap, rm, meta] = await Promise.all([api.gap(me.learner_id), api.roadmap(me.learner_id), api.meta()])
    return { gap, rm, meta }
  }, [])
  const role = useMemo(() => q.data?.meta.roles.find(r => r.role_id === q.data.gap.role_id), [q.data])
  if (!me) return <Empty icon="target" title={t('noSession')}><Link className="btn" to="/onboard">{t('start')}</Link></Empty>
  if (q.loading) return <PageSkeleton />
  if (q.error) return <ErrorBox error={q.error} onRetry={q.reload} />
  const { gap, rm } = q.data
  const total = rm.weeks.reduce((a, w) => a + w.minutes, 0)
  const rows = [...gap.rows].sort((a, b) => (a.status === 'met') - (b.status === 'met') || (b.need - b.have) - (a.need - a.have))

  return (
    <div className="page-in">
      <div className="page-head"><span className="eyebrow">4 / 4</span><h1 style={{ marginTop: 8 }}>{t('gap')}</h1></div>

      <div className="card row" style={{ gap: 18 }}>
        <Ring pct={gap.ready_pct} label={t('ready')} />
        <div className="grow stack">
          <b style={{ fontSize: 18 }}>{role ? `${gap.ready_pct}% ${t('readyFor')} ${role.title}` : ''}</b>
          <div className="row wrap"><span className="badge ok"><Icon n="clock" />{rm.weeks.length} {t('totalWeeks')}</span><span className="badge"><Icon n="book" />{Math.round(total / 60)} {t('totalHours')}</span><span className="badge tan">{t('free')}</span></div>
        </div>
      </div>

      <div className="card" style={{ marginTop: 12 }}>
        {rows.length === 0 ? <p>{t('noGap')}</p> : rows.map(r => (
          <div className="gap-row" key={r.skill_id}>
            <div className="nm"><span>{r.skill}{r.prereq_of?.length > 0 && <span className="badge tan" style={{ marginLeft: 8 }}>{t('firstPrereq')}</span>}</span>
              <span className={'badge ' + (r.status === 'met' ? 'ok' : r.status === 'gap' ? 'bad' : '')}>{r.status === 'met' ? t('met') : r.status === 'gap' ? t('gapSt') : t('unassessed')}</span></div>
            <div className="gap-bar" role="img" aria-label={`${t('have')} ${r.have}, ${t('need')} ${r.need}`}><div className="have" style={{ width: `${(r.have / 4) * 100}%` }} /><div className="need" style={{ left: `calc(${(r.need / 4) * 100}% - 1px)` }} /></div>
            <div className="row between tiny muted"><span>{t('have')} {r.have}</span><span>{t('need')} {r.need}</span></div>
          </div>))}
      </div>

      <h2 style={{ margin: '32px 0 16px' }}>{t('roadmap')}</h2>
      <div className="timeline">
        {rm.weeks.map(w => (
          <div className="card wk" data-w={w.week} key={w.week}>
            <div className="row between"><b>{t('week')} {w.week}</b><span className="badge"><Icon n="clock" />{w.minutes} {t('min')}</span></div>
            <div style={{ marginTop: 6 }}>
              {w.items.map(i => (
                <div className="res" key={i.resource_id + i.skill_id}>
                  <div className="t">{i.title}</div>
                  <div className="meta">
                    <span className="badge ok">{i.minutes} {t('min')}</span><span className="badge">{i.language}</span>
                    <span className={'badge ' + (i.data_use === 'low' ? 'ok' : 'tan')}>{t(DATA[i.data_use] || 'medData')}</span>
                  </div>
                  <div className="tiny muted" style={{ marginTop: 6 }}>{t('whyPick')}: {i.why}</div>
                </div>))}
            </div>
            <div className="checkpoint"><Icon n="flag" />{t('checkpoint')}: {w.checkpoint}</div>
          </div>))}
      </div>
      <div className="sticky-cta no-print"><Link className="btn block tan" to="/credential"><Icon n="award" />{t('getCred')}</Link></div>
    </div>
  )
}
