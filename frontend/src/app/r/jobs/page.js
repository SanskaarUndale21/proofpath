'use client'
// Recruiter jobs: post a role, applicants arrive already verified.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { api } from '@/lib/api'
import { Empty, Icon, Sheet, SkelCard, useUI } from '@/components/ui'

export default function RJobs() {
  const { toast } = useUI()
  const [jobs, setJobs] = useState(null), [roles, setRoles] = useState([]), [form, setForm] = useState(null), [err, setErr] = useState('')
  const load = () => api.jobs(true).then(setJobs).catch(e => setErr(e.message))
  useEffect(() => { load(); api.meta().then(m => setRoles(m.roles || [])) }, [])
  async function post() {
    try { await api.createJob(form); toast('Job posted'); setForm(null); load() } catch (e) { setErr(e.message) }
  }
  if (!jobs) return err ? <Empty title="Could not load" body={err} /> : <><SkelCard /><SkelCard /></>
  return (
    <>
      <div className="spread"><h1>Jobs</h1><button className="btn" onClick={() => setForm({ role_id: roles[0]?.role_id || '', title: '', location: '' })}><Icon n="brief" size={18} /> Post a job</button></div>
      <p className="lede" style={{ marginTop: -6 }}>Applicants are checked when they apply: skills proven against your levels, GitHub and project work verified, certificates confirmed. You get a shortlist ranked by proof, not keywords.</p>
      {jobs.length === 0 && <Empty title="No jobs posted" body="Post your first job. Required skills are filled in from the role and you can see every applicant's proof." />}
      <div className="wlist">{jobs.map(j => (
        <Link key={j.id} href={`/r/job?id=${j.id}`} className="card listrow">
          <div style={{ flex: 1 }}><b style={{ fontFamily: 'var(--serif)', fontSize: 20 }}>{j.title}</b><div className="muted">{j.location || 'Any location'}, {j.skills.length} required skills</div></div>
          <div style={{ textAlign: 'right' }}><div className="big2">{j.applicants}</div><div className="muted">applicants</div></div>
        </Link>))}</div>
      <Sheet open={!!form} onClose={() => setForm(null)} title="Post a job">
        {form && <>
          <h2 style={{ marginTop: 0 }}>Post a job</h2>
          <label className="lbl">Role</label>
          <select value={form.role_id} onChange={e => setForm({ ...form, role_id: e.target.value })}>
            {roles.map(r => <option key={r.role_id} value={r.role_id}>{r.title}</option>)}</select>
          <label className="lbl">Title shown to applicants</label>
          <input value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} placeholder={roles.find(r => r.role_id === form.role_id)?.title} />
          <label className="lbl">Location</label>
          <input value={form.location} onChange={e => setForm({ ...form, location: e.target.value })} placeholder="Hubballi, hybrid" />
          <p className="note">Required skills and levels come from the role. Applicants are screened on proof of those skills.</p>
          {err && <p className="bad-t">{err}</p>}
          <div className="sheet-actions"><button className="btn" disabled={!form.role_id} onClick={post}>Post job</button></div>
        </>}
      </Sheet>
    </>
  )
}
