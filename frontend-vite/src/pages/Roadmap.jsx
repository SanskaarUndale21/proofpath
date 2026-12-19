// Gap vs role + week by week plan from free resources. Owner: P4 (data from P3).
import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { api, store } from '../api'
import { useT } from '../i18n'
import { Icon, Ring, ErrorBox, Empty, PageSkeleton, useAsync } from '../ui'
import { m, Reveal, EASE } from '../motion'

const DATA = { low: 'lowData', medium: 'medData', high: 'highData' }

export default function Roadmap() {
  const t = useT(), me = store.get('learner')
  const q = useAsync(async () => {
    if (!me) return null
    const [gap, rm, meta] = await Promise.all([api.gap(me.learner_id), api.roadmap(me.learner_id), api.meta()])
    return { gap, rm, meta }
  }, [])
  const role = useMemo(() => q.data?.meta.roles.find(r => r.role_id === q.data.gap.role_id), [q.data])
  if (!me) return <div className="wrap page"><Empty icon="target" title={t('noSession')}><Link className="btn" to="/onboard">{t('start')}</Link></Empty></div>
  if (q.loading) return <div className="wrap page"><PageSkeleton /></div>
  if (q.error) return <div className="wrap page"><ErrorBox error={q.error} onRetry={q.reload} /></div>
  const { gap, rm } = q.data
  const total = rm.weeks.reduce((a, w) => a + w.minutes, 0)
  const rows = [...gap.rows].sort((a, b) => (a.status === 'met') - (b.status === 'met') || (b.need - b.have) - (a.need - a.have))

  return (
    <div className="wrap page">
      <div className="page-head"><span className="eyebrow">{t('stepLabel')} 4 / 4</span><h1>{role ? role.title : t('gap')}</h1><p>{t('gap')}</p></div>
      <div className="split wide-l">
        <Reveal className="stick" y={20}>
          <div className="card">
            <div className="row" style={{ gap: 22 }}>
              <Ring pct={gap.ready_pct} label={t('ready')} />
              <div className="grow stack"><b style={{ fontSize: 18, lineHeight: 1.3 }}>{gap.ready_pct}% {t('readyFor')} {role?.title}</b>
                <div className="row wrap" style={{ gap: 6 }}><span className="badge ok"><Icon n="clock" />{rm.weeks.length} {t('totalWeeks')}</span><span className="badge"><Icon n="book" />{Math.round(total / 60)} {t('totalHours')}</span><span className="badge tan">{t('free')}</span></div></div>
            </div>
            <div style={{ marginTop: 18 }}>
              {rows.length === 0 ? <p>{t('noGap')}</p> : rows.map(r => (
                <div className="gap-row" key={r.skill_id}>
                  <div className="nm"><span>{r.skill}{r.prereq_of?.length > 0 && <span className="badge tan" style={{ marginLeft: 8 }}>{t('firstPrereq')}</span>}</span>
                    <span className={'badge ' + (r.status === 'met' ? 'ok' : r.status === 'gap' ? 'bad' : '')}>{r.status === 'met' ? t('met') : r.status === 'gap' ? t('gapSt') : t('unassessed')}</span></div>
                  <div className="gap-bar" role="img" aria-label={`${t('have')} ${r.have}, ${t('need')} ${r.need}`}><div className="have" style={{ width: `${(r.have / 4) * 100}%` }} /><div className="need" style={{ left: `calc(${(r.need / 4) * 100}% - 1px)` }} /></div>
                  <div className="row between tiny muted"><span>{t('have')} {r.have}</span><span>{t('need')} {r.need}</span></div>
                </div>))}
            </div>
            <Link className="btn block tan no-print" style={{ marginTop: 14 }} to="/credential"><Icon n="award" />{t('getCred')}</Link>
          </div>
        </Reveal>

        <div>
          <h2 style={{ marginBottom: 24 }}>{t('roadmap')}</h2>
          <div className="timeline">
            {rm.weeks.map((w, wi) => (
              <m.div className="card wk" data-w={w.week} key={w.week} initial={{ opacity: 0, x: 40 }} whileInView={{ opacity: 1, x: 0 }} viewport={{ once: true, margin: '0px 0px -60px 0px' }} transition={{ duration: .6, delay: .05, ease: EASE }}>
                <div className="row between"><b style={{ fontSize: 20 }}>{t('week')} {w.week}</b><span className="badge"><Icon n="clock" />{w.minutes} {t('min')}</span></div>
                <div style={{ marginTop: 6 }}>
                  {w.items.map(i => (
                    <div className="res" key={i.resource_id + i.skill_id}>
                      <div className="t">{i.title}</div>
                      <div className="meta">
                        <span className="badge ok">{i.minutes} {t('min')}</span><span className="badge">{i.language}</span>
                        <span className={'badge ' + (i.data_use === 'low' ? 'ok' : 'tan')}>{t(DATA[i.data_use] || 'medData')}</span>
                      </div>
                      <div className="tiny muted" style={{ marginTop: 8 }}>{t('whyPick')}: {i.why}</div>
                    </div>))}
                </div>
                <div className="checkpoint"><Icon n="flag" />{t('checkpoint')}: {w.checkpoint}</div>
              </m.div>))}
          </div>
        </div>
      </div>
    </div>
  )
}
