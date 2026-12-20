'use client'
// Recruiter Home: "Your jobs". One big Post a job button, a short "Needs your attention" list, then one card per open
// job with plain counts (New, Shortlisted, Interviewing, Offer) and one next step. Placement cells get their campus
// card first. An empty org gets the three step starter. Data: GET /api/hire/home.
import Link from 'next/link'
import { useT } from '@/lib/i18n'
import { Icon, SkelCard } from '@/components/ui'
import { ErrorState, PageHead, useLoad } from '@/components/recruit/kit'
import { CampusPanel, Starter } from '@/components/recruit/home/HomeParts'
import { Attention, JobCards } from '@/components/recruit/simple/HomeSimple'
import { team } from '@/lib/api_team'
import EmptyArt from '@/components/viz/Empty'

export default function RecruiterHome() {
  const t = useT()
  const { data: d, err, loading, reload } = useLoad(() => team.home(), [])
  const head = <PageHead title={t('rs.home.title')} />
  if (err && !d) return <div className="rx-wide">{head}<ErrorState err={err} onRetry={reload} /></div>
  if (loading && !d) return <div className="rx-wide">{head}<SkelCard /><SkelCard /><SkelCard /></div>
  const inst = d.org.kind === 'institution'
  const panelOnly = d.me.team_role === 'interviewer'
  const post = !panelOnly && <Link className="btn rs-post" href="/r/jobs/new"><Icon n="brief" size={18} /> {t('rt.postJob')}</Link>

  if (d.starter) return (
    <div className="rx-wide">
      <PageHead kicker={d.org.name} title={t('rt.start.title', { name: d.me.name })} sub={t('rt.start.sub')} actions={post} />
      <section className="pt-sec" style={{ maxWidth: 720 }}>
        <Starter steps={d.steps} />
        <p className="note" style={{ marginTop: 14 }}>{t('rt.start.note')}</p>
      </section>
    </div>
  )

  const n = d.totals.today
  return (
    <div className="rx-wide rs-home">
      <PageHead kicker={d.org.name} title={panelOnly ? t('rt.pipe.mine') : t('rs.home.title')}
        sub={n ? t('rt.head.todo', { n }) : t('rt.head.clear')} actions={post} />
      {inst && <CampusPanel c={d.campus} />}
      <Attention items={d.today} />
      <section className="rs-sec" aria-labelledby="rs-jobs-h">
        <header className="rs-sech"><h2 id="rs-jobs-h">{t('rs.home.open', { n: d.jobs.length })}</h2>
          <Link href="/r/jobs">{t('rs.home.allJobs')} <Icon n="arrow" size={15} /></Link></header>
        {d.jobs.length ? <JobCards jobs={d.jobs} />
          : <EmptyArt kind="jobs" title={t('rs.home.noJobsT')} body={t('rs.home.noJobsB')}
            action={!panelOnly && <Link className="btn" href="/r/jobs/new"><Icon n="brief" size={16} /> {t('rt.postJob')}</Link>} />}
      </section>
      {d.steps && d.steps.some(s => !s.done) && <section className="rs-sec" style={{ maxWidth: 720 }}><Starter steps={d.steps.filter(s => !s.done)} /></section>}
    </div>
  )
}
