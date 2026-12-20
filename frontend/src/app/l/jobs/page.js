'use client'
// Jobs for learners: apply with your resume, then watch every claim get verified. No keyword filter decides.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { api } from '@/lib/api'
import { Empty, Icon, Sheet, SkelCard, useUI } from '@/components/ui'
import Screening, { REC } from '@/components/Screening'
import { useT } from '@/lib/i18n'

const STAGE = s => 'c.stage.' + s

export default function Jobs() {
  const t = useT()
  const { toast } = useUI()
  const [jobs, setJobs] = useState(null), [apps, setApps] = useState(null), [err, setErr] = useState(''), [open, setOpen] = useState(null), [busy, setBusy] = useState('')
  const load = () => Promise.all([api.jobs(), api.myApplications()]).then(([j, a]) => { setJobs(j); setApps(a) }).catch(e => setErr(e.message))
  useEffect(() => { load() }, [])
  async function apply(j) {
    setBusy(j.id); setErr('')
    try { const a = await api.apply(j.id); toast(t('jobs.toastApplied')); await load(); setOpen(a) }
    catch (e) { setErr(e.message) } finally { setBusy('') }
  }
  if (!jobs) return err ? <Empty title={t('jobs.loadErr')} body={err} action={<button className="btn" onClick={load}>{t('c.retry')}</button>} /> : <><SkelCard /><SkelCard /></>
  const applied = new Set(apps.map(a => a.job.id))
  return (
    <>
      <h1>{t('jobs.title')}</h1>
      <p className="lede" style={{ marginTop: -6 }}>{t('jobs.lede')}</p>
      {err && <div className="banner bad"><Icon n="alert" /> {err} {/resume/i.test(err) && <Link className="btn sm" href="/l/resume">{t('jobs.addResume')}</Link>}</div>}

      {apps.length > 0 && <><div className="sec"><h3>{t('jobs.yourApps')}</h3></div>
        {apps.map(a => (
          <button key={a.id} className="card listrow" onClick={() => setOpen(a)}>
            <div style={{ flex: 1, textAlign: 'left' }}><b>{a.job.title}</b><div className="muted">{a.job.org}{a.job.location ? `, ${a.job.location}` : ''}</div></div>
            <div style={{ textAlign: 'right' }}><div className="big2">{a.report.proof_score}</div><span className="tag">{t(STAGE(a.stage))}</span></div>
          </button>))}</>}

      <div className="sec"><h3>{t('jobs.open')}</h3><span className="muted">{jobs.length}</span></div>
      {jobs.length === 0 && <Empty title={t('jobs.none')} body={t('jobs.noneBody')} />}
      {jobs.map(j => (
        <div key={j.id} className="card">
          <div className="spread"><div><b style={{ fontFamily: 'var(--serif)', fontSize: 20 }}>{j.title}</b><div className="muted">{j.org}{j.location ? `, ${j.location}` : ''}</div></div>
            {applied.has(j.id) ? <span className="tag ok">{t('jobs.applied')}</span> : <button className="btn sm" disabled={!!busy} onClick={() => apply(j)}>{busy === j.id ? t('jobs.checking') : t('jobs.apply')}</button>}</div>
          <p className="muted" style={{ margin: '8px 0' }}>{j.description.slice(0, 180)}</p>
          <div className="row">{j.skills.map(s => <span key={s.skill_id} className="chip">{s.name} {s.min_level}+</span>)}</div>
        </div>))}

      <Sheet open={!!open} onClose={() => setOpen(null)} title={t('jobs.application')}>
        {open && <><h2 style={{ marginTop: 0 }}>{open.job.title}</h2><p className="muted" style={{ marginTop: -8 }}>{t('jobs.status', { org: open.job.org, stage: t(STAGE(open.stage)) })}</p>
          <Screening r={open.report} learner /></>}
      </Sheet>
    </>
  )
}
