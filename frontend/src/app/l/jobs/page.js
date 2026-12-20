'use client'
// Jobs for learners: apply with your resume, then watch every claim get verified. No keyword filter decides.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { api } from '@/lib/api'
import { Empty, Icon, Sheet, SkelCard, useUI } from '@/components/ui'
import Screening, { REC } from '@/components/Screening'

const STAGE = { applied: 'Applied', shortlisted: 'Shortlisted', interview: 'Interview', offer: 'Offer', hired: 'Hired', not_now: 'Not now' }

export default function Jobs() {
  const { toast } = useUI()
  const [jobs, setJobs] = useState(null), [apps, setApps] = useState(null), [err, setErr] = useState(''), [open, setOpen] = useState(null), [busy, setBusy] = useState('')
  const load = () => Promise.all([api.jobs(), api.myApplications()]).then(([j, a]) => { setJobs(j); setApps(a) }).catch(e => setErr(e.message))
  useEffect(() => { load() }, [])
  async function apply(j) {
    setBusy(j.id); setErr('')
    try { const a = await api.apply(j.id); toast('Applied. Your proof was checked.'); await load(); setOpen(a) }
    catch (e) { setErr(e.message) } finally { setBusy('') }
  }
  if (!jobs) return err ? <Empty title="Could not load jobs" body={err} action={<button className="btn" onClick={load}>Retry</button>} /> : <><SkelCard /><SkelCard /></>
  const applied = new Set(apps.map(a => a.job.id))
  return (
    <>
      <h1>Jobs</h1>
      <p className="lede" style={{ marginTop: -6 }}>No keyword filter here. When you apply, your skills, projects and certificates are checked, and recruiters see a shortlist ranked by proof.</p>
      {err && <div className="banner bad"><Icon n="alert" /> {err} {/resume/i.test(err) && <Link className="btn sm" href="/l/resume">Add resume</Link>}</div>}

      {apps.length > 0 && <><div className="sec"><h3>Your applications</h3></div>
        <div className="wlist">{apps.map(a => (
          <button key={a.id} className="card listrow" onClick={() => setOpen(a)}>
            <div style={{ flex: 1, textAlign: 'left' }}><b>{a.job.title}</b><div className="muted">{a.job.org}{a.job.location ? `, ${a.job.location}` : ''}</div></div>
            <div style={{ textAlign: 'right' }}><div className="big2">{a.report.proof_score}</div><span className="tag">{STAGE[a.stage]}</span></div>
          </button>))}</div></>}

      <div className="sec"><h3>Open jobs</h3><span className="muted">{jobs.length}</span></div>
      {jobs.length === 0 && <Empty title="No open jobs yet" body="Recruiters post jobs here. Meanwhile, prove your skills so you are ready." />}
      <div className="wlist">{jobs.map(j => (
        <div key={j.id} className="card">
          <div className="spread"><div><b style={{ fontFamily: 'var(--serif)', fontSize: 20 }}>{j.title}</b><div className="muted">{j.org}{j.location ? `, ${j.location}` : ''}</div></div>
            {applied.has(j.id) ? <span className="tag ok">Applied</span> : <button className="btn sm" disabled={!!busy} onClick={() => apply(j)}>{busy === j.id ? 'Checking' : 'Apply'}</button>}</div>
          <p className="muted" style={{ margin: '8px 0' }}>{j.description.slice(0, 180)}</p>
          <div className="row">{j.skills.map(s => <span key={s.skill_id} className="chip">{s.name} {s.min_level}+</span>)}</div>
        </div>))}</div>

      <Sheet open={!!open} onClose={() => setOpen(null)} title="Application">
        {open && <><h2 style={{ marginTop: 0 }}>{open.job.title}</h2><p className="muted" style={{ marginTop: -8 }}>{open.job.org}, status {STAGE[open.stage].toLowerCase()}</p>
          <Screening r={open.report} learner /></>}
      </Sheet>
    </>
  )
}
