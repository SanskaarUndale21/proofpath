'use client'
// Recruiter Home (package D): what needs me today, best new applicants, pipeline counts per job, alerts.
// Placement cells get campus cards first. An empty org gets a three step starter.
import Link from 'next/link'
import { useT } from '@/lib/i18n'
import { Icon, SkelCard } from '@/components/ui'
import { ErrorState, PageHead, useLoad } from '@/components/recruit/kit'
import { AlertList, CampusPanel, MatchCards, PipelineTable, Starter, TodayList, Tile } from '@/components/recruit/home/HomeParts'
import { team } from '@/lib/api_team'

function greet(t) {
  const h = new Date().getHours()
  return t(h < 12 ? 'rt.hi.morning' : h < 17 ? 'rt.hi.afternoon' : 'rt.hi.evening')
}

export default function RecruiterHome() {
  const t = useT()
  const { data: d, err, loading, reload } = useLoad(() => team.home(), [])
  if (err && !d) return <div className="rx-wide"><PageHead title={t('r.tab.home')} /><ErrorState err={err} onRetry={reload} /></div>
  if (loading && !d) return <div className="rx-wide"><PageHead title={t('r.tab.home')} /><SkelCard /><SkelCard /><SkelCard /></div>
  const inst = d.org.kind === 'institution'
  const role = d.me.team_role
  const panelOnly = role === 'interviewer'
  const n = d.totals.today
  const date = t.date(new Date().toISOString(), { weekday: 'long', day: 'numeric', month: 'long', year: undefined })
  const actions = panelOnly ? null : <>
    <Link className="btn" href="/r/jobs/new"><Icon n="brief" size={18} /> {t('rt.postJob')}</Link>
    {!inst && <Link className="btn ghost" href="/r/talent"><Icon n="search" size={18} /> {t('rt.findTalent')}</Link>}
    {inst && <Link className="btn ghost" href="/r/campus"><Icon n="people" size={18} /> {t('rt.campus.open')}</Link>}
  </>

  if (d.starter) return (
    <div className="rx-wide">
      <PageHead kicker={d.org.name} title={t('rt.start.title', { name: d.me.name })} sub={t('rt.start.sub')} />
      <section className="pt-sec" style={{ maxWidth: 720 }}>
        <Starter steps={d.steps} />
        <p className="note" style={{ marginTop: 14 }}>{t('rt.start.note')}</p>
      </section>
    </div>
  )

  return (
    <div className="rx-wide">
      <PageHead kicker={d.org.name} title={`${greet(t)}, ${d.me.name}`}
        sub={<><span className="pt-date">{date}</span> · {n ? t('rt.head.todo', { n }) : t('rt.head.clear')}</>} actions={actions} />

      {inst && <CampusPanel c={d.campus} />}

      {!inst && !panelOnly && (
        <div className="rk-stats pt-statrow">
          <Tile href="/r/jobs" label={t('rt.stat.open')} value={d.totals.open_jobs} />
          <Tile label={t('rt.stat.active')} value={d.totals.active} sub={t('rt.stat.new', { n: d.totals.applied })} />
          <Tile label={t('rt.stat.review')} value={d.totals.in_review} />
          <Tile label={t('rt.stat.short')} value={d.totals.shortlisted} />
          <Tile label={t('rt.stat.offers')} value={d.totals.offers} sub={t('rt.stat.hired', { n: d.totals.hired_30d })} tone="ok" />
        </div>
      )}

      <div className="pt-grid">
        <div>
          <section className="pt-hero pt-sec" aria-labelledby="pt-today">
            <div className="pt-hh"><h2 id="pt-today">{t('rt.today.title')}{n > 0 && <span>{t.num(n)}</span>}</h2>
              <button className="btn ghost sm" onClick={reload} aria-label={t('rt.refresh')} title={t('rt.refresh')}><Icon n="again" size={16} /></button></div>
            <TodayList items={d.today} total={n} />
          </section>
          {!panelOnly && (
            <section className="pt-sec">
              <header><h2>{t('rt.match.title')}</h2><span className="muted">{t('rt.match.sub')}</span></header>
              <MatchCards items={d.matches} hits={d.hits} />
            </section>
          )}
        </div>
        <aside>
          {!panelOnly && (
            <section className="pt-sec">
              <header><h2>{t('rt.alert.title')}</h2></header>
              <AlertList items={d.alerts} />
            </section>
          )}
          <section className="pt-sec">
            <header><h2>{t('rt.quick.title')}</h2></header>
            <div className="card" style={{ padding: '2px 14px', margin: 0, border: '1.5px solid var(--tx)' }}>
              <Link href="/r/inbox" className="linkrow" style={{ textDecoration: 'none' }}><span>{t('rt.quick.inbox')}</span><Icon n="arrow" size={16} /></Link>
              {!panelOnly && <Link href="/r/jobs" className="linkrow" style={{ textDecoration: 'none' }}><span>{t('rt.quick.jobs')}</span><Icon n="arrow" size={16} /></Link>}
              {!inst && !panelOnly && <Link href="/r/insights" className="linkrow" style={{ textDecoration: 'none' }}><span>{t('rt.quick.insights')}</span><Icon n="arrow" size={16} /></Link>}
              <Link href="/r/me/team" className="linkrow" style={{ textDecoration: 'none' }}><span>{t('rt.quick.team')}</span><Icon n="arrow" size={16} /></Link>
            </div>
            {d.steps && <div style={{ marginTop: 12 }}><Starter steps={d.steps.filter(s => !s.done)} /></div>}
          </section>
        </aside>
      </div>

      <section className="pt-sec" style={{ marginTop: 8 }}>
        <header><h2>{panelOnly ? t('rt.pipe.mine') : t('rt.pipe.title')}</h2><span className="muted">{t('rt.pipe.sub')}</span></header>
        <PipelineTable jobs={d.jobs} />
      </section>
    </div>
  )
}
