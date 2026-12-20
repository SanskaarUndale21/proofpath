'use client'
// Jobs for learners: apply with your resume, then watch every claim get verified. No keyword filter decides.
import { Suspense, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { api } from '@/lib/api'
import { Empty, Icon, Sheet, SkelCard, useUI } from '@/components/ui'
import Screening, { REC } from '@/components/Screening'
import { useT } from '@/lib/i18n'

const STAGE = s => 'ma.stage.' + s

export default function JobsPage() { return <Suspense><Jobs /></Suspense> }

// ?job=<id> (the copied apply link): scroll to that job and mark it; if already applied, point to the application.
function Jobs() {
  const t = useT()
  const want = useSearchParams().get('job'), jumped = useRef(false)
  const { toast } = useUI()
  const [jobs, setJobs] = useState(null), [apps, setApps] = useState(null), [err, setErr] = useState(''), [open, setOpen] = useState(null), [busy, setBusy] = useState('')
  const load = () => Promise.all([api.jobs(), api.myApplications()]).then(([j, a]) => { setJobs(j); setApps(a) }).catch(e => setErr(e.message))
  useEffect(() => { load() }, [])
  useEffect(() => {
    if (!want || !jobs || jumped.current) return
    jumped.current = true
    const el = document.getElementById('job-' + want)
    if (el) setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'center' }), 200)
  }, [want, jobs])
  async function apply(j) {
    setBusy(j.id); setErr('')
    try { const a = await api.apply(j.id); toast(t('jobs.toastApplied')); await load(); setOpen(a) }   // the sheet links on to the full application
    catch (e) { setErr(e.message) } finally { setBusy('') }
  }
  if (!jobs) return err ? <Empty title={t('jobs.loadErr')} body={err} action={<button className="btn" onClick={load}>{t('c.retry')}</button>} /> : <><SkelCard /><SkelCard /></>
  const applied = new Set(apps.map(a => a.job.id))
  const mine = want && apps.find(a => a.job.id === want), linked = want && jobs.find(j => j.id === want)
  return (
    <>
      <h1>{t('jobs.title')}</h1>
      <p className="lede" style={{ marginTop: -6 }}>{t('jobs.lede')}</p>
      {want && (mine ? <div className="banner ok"><Icon n="check" /> {t('ma.link.applied', { job: mine.job.title })} <Link className="btn sm" href={`/l/applications?id=${mine.id}`}>{t('ma.seeApp')}</Link></div>
        : !linked && <div className="banner bad"><Icon n="lock" /> {t('ma.link.closed')}</div>)}
      {err && <div className="banner bad"><Icon n="alert" /> {err} {/resume/i.test(err) && <Link className="btn sm" href="/l/resume">{t('jobs.addResume')}</Link>}</div>}

      {apps.length > 0 && <><div className="sec"><h3>{t('jobs.yourApps')}</h3></div>
        <div className="wlist">{apps.map(a => (
          <Link key={a.id} className="card listrow" href={`/l/applications?id=${a.id}`} style={{ padding: 14, margin: 0 }}>
            <div style={{ flex: 1, textAlign: 'left', minWidth: 0 }}><b>{a.job.title}</b><div className="muted">{a.job.org}{a.job.location ? `, ${a.job.location}` : ''}</div></div>
            <div style={{ textAlign: 'right' }}><div className="big2">{a.report.proof_score}</div><span className="tag">{t(STAGE(a.stage))}</span></div>
          </Link>))}</div>
        <Link className="linkbtn" href="/l/applications">{t('ma.seeAll')}</Link></>}

      <div className="sec"><h3>{t('jobs.open')}</h3><span className="muted">{jobs.length}</span></div>
      {jobs.length === 0 && <Empty title={t('jobs.none')} body={t('jobs.noneBody')} />}
      <div className="wlist">{jobs.map(j => (
        <div key={j.id} id={'job-' + j.id} className="card" style={j.id === want ? { outline: '3px solid var(--mk)', outlineOffset: 2 } : undefined}>
          {j.id === want && !applied.has(j.id) && <div className="kicker" style={{ marginBottom: 6 }}>{t('ma.link.here')}</div>}
          <div className="spread"><div><b style={{ fontFamily: 'var(--serif)', fontSize: 20 }}>{j.title}</b><div className="muted">{j.org}{j.location ? `, ${j.location}` : ''}</div></div>
            {applied.has(j.id) ? <span className="tag ok">{t('jobs.applied')}</span> : <button className="btn sm" disabled={!!busy} onClick={() => apply(j)}>{busy === j.id ? t('jobs.checking') : t('jobs.apply')}</button>}</div>
          <p className="muted" style={{ margin: '8px 0' }}>{j.description.slice(0, 180)}</p>
          <div className="row">{j.skills.map(s => <span key={s.skill_id} className="chip">{s.name} {s.min_level}+</span>)}</div>
        </div>))}</div>

      <Sheet open={!!open} onClose={() => setOpen(null)} title={t('jobs.application')}>
        {open && <><h2 style={{ marginTop: 0 }}>{open.job.title}</h2><p className="muted" style={{ marginTop: -8 }}>{t('jobs.status', { org: open.job.org, stage: t(STAGE(open.stage)) })}</p>
          <Screening r={open.report} learner />
          <div className="sheet-actions"><Link className="btn" href={`/l/applications?id=${open.id}`}>{t('ma.seeApp')}</Link></div></>}
      </Sheet>
    </>
  )
}
