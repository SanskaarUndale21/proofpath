'use client'
// Opportunity feed. Recruiters post jobs, internships and opportunities. Learners apply in place:
// resume upload, then the verification pipeline runs and they see their proof report right away.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { api } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { Empty, Icon, Sheet, SkelCard, useUI } from '@/components/ui'
import Screening from '@/components/Screening'

const KIND = { job: 'Job', internship: 'Internship', opportunity: 'Opportunity', update: 'Update' }
const STAGE = { applied: 'Applied, under review', shortlisted: 'Shortlisted', interview: 'Invited to interview', offer: 'Offer', hired: 'Hired', not_now: 'Not now' }
const toB64 = f => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(f) })
const ago = iso => { const m = (Date.now() - new Date(iso)) / 6e4; return m < 60 ? `${Math.max(1, Math.round(m))} min` : m < 1440 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} d` }

export default function Feed() {
  const { user } = useAuth()
  const [d, setD] = useState(null), [kind, setKind] = useState(''), [err, setErr] = useState('')
  const [compose, setCompose] = useState(false), [applyTo, setApplyTo] = useState(null)
  const load = () => api.feed(kind).then(setD).catch(e => setErr(e.message))
  useEffect(() => { load() }, [kind])
  const like = async p => { if (!user) return; const n = await api.like(p.id); setD({ ...d, posts: d.posts.map(x => x.id === p.id ? n : x) }) }
  if (!d) return err ? <Empty title="Could not load the feed" body={err} action={<button className="btn" onClick={load}>Retry</button>} /> : <><SkelCard /><SkelCard /></>
  const rec = user?.role === 'recruiter'
  return (
    <div className="feed">
      <div className="spread"><h1>Opportunities</h1>{rec && <button className="btn" onClick={() => setCompose(true)}><Icon n="send" size={18} /> Post</button>}</div>
      <p className="lede" style={{ marginTop: -6 }}>{rec ? 'Post a role and every applicant arrives with verified proof, ranked by what they can do.' : 'Apply with your resume. Your skills, projects and certificates are checked, and recruiters rank on proof, not keywords.'}</p>

      {d.invites?.filter(i => i.stage !== 'applied').map(i => (
        <div key={i.id} className={'invite ' + i.stage}>
          <Icon n={i.stage === 'interview' ? 'mic' : 'check'} />
          <div style={{ flex: 1 }}><b>{STAGE[i.stage]}: {i.title}</b><div className="muted">{i.org}</div></div>
          {i.stage === 'interview' && <Link className="btn sm" href={`/l/interview?role=${i.role_id}`}>Start interview</Link>}
        </div>))}

      <div className="seg">{[['', 'All'], ['job', 'Jobs'], ['internship', 'Internships'], ['opportunity', 'Opportunities']].map(([k, l]) =>
        <button key={k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>{l}</button>)}</div>

      {d.posts.length === 0 && <Empty title="Nothing posted yet" body={rec ? 'Post the first opportunity.' : 'Recruiters post jobs and internships here.'} />}
      <div className="wlist">{d.posts.map(p => (
        <article key={p.id} className="post">
          <header>
            <span className="avatar-i">{(p.org || p.author || '?').slice(0, 1)}</span>
            <div style={{ flex: 1, minWidth: 0 }}><b>{p.org || p.author}</b><div className="muted">{KIND[p.kind]}, {ago(p.created_at)} ago</div></div>
            <span className={'tag ' + (p.kind === 'internship' ? 'ac' : p.kind === 'job' ? 'ok' : '')}>{KIND[p.kind]}</span>
          </header>
          <h2>{p.title}</h2>
          <div className="facts">
            {p.location && <span><Icon n="home" size={15} /> {p.location}</span>}
            {p.pay && <span><Icon n="star" size={15} /> {p.pay}</span>}
            {p.deadline && <span><Icon n="flame" size={15} /> Apply by {p.deadline}</span>}
          </div>
          <p className="body">{p.body}</p>
          {p.job && <div className="row">{p.job.skills.map(s => <span key={s.skill_id} className="chip">{s.name} {s.min_level}+</span>)}</div>}
          <footer>
            <button className={'linkbtn' + (p.liked ? ' on' : '')} onClick={() => like(p)} disabled={!user}><Icon n="up" size={17} /> {p.likes}</button>
            {p.job && <span className="muted">{p.job.applicants} applied, all verified</span>}
            <span style={{ flex: 1 }} />
            {p.job && user?.role === 'learner' && (p.application
              ? <span className="tag ok">{STAGE[p.application.stage]}</span>
              : <button className="btn sm" onClick={() => setApplyTo(p)}>Apply</button>)}
            {p.job && p.mine && <Link className="btn sm ghost" href={`/r/job?id=${p.job_id}`}>Applicants</Link>}
            {p.job && !user && <Link className="btn sm" href="/login">Log in to apply</Link>}
          </footer>
        </article>))}</div>

      {rec && <Compose open={compose} onClose={() => setCompose(false)} onDone={() => { setCompose(false); load() }} />}
      <Apply post={applyTo} user={user} onClose={() => setApplyTo(null)} onDone={load} />
    </div>
  )
}

function Compose({ open, onClose, onDone }) {
  const { toast } = useUI()
  const [f, setF] = useState({ kind: 'job', title: '', body: '', role_id: '', location: '', pay: '', deadline: '' }), [roles, setRoles] = useState([]), [err, setErr] = useState('')
  useEffect(() => { api.meta().then(m => { setRoles(m.roles); setF(x => ({ ...x, role_id: m.roles[0]?.role_id })) }) }, [])
  const set = k => e => setF({ ...f, [k]: e.target.value })
  async function post() { try { await api.createPost(f); toast('Posted'); onDone() } catch (e) { setErr(e.message) } }
  const job = f.kind === 'job' || f.kind === 'internship'
  return (
    <Sheet open={open} onClose={onClose} title="New post">
      <h2 style={{ marginTop: 0 }}>New post</h2>
      <div className="seg">{['job', 'internship', 'opportunity', 'update'].map(k => <button key={k} className={f.kind === k ? 'on' : ''} onClick={() => setF({ ...f, kind: k })}>{KIND[k]}</button>)}</div>
      <label className="lbl">Title</label><input value={f.title} onChange={set('title')} placeholder={job ? 'Support associate, Kannada speaking' : 'Free workshop on Excel for finance'} />
      {job && <><label className="lbl">Role it maps to</label>
        <select value={f.role_id} onChange={set('role_id')}>{roles.map(r => <option key={r.role_id} value={r.role_id}>{r.title}</option>)}</select>
        <p className="note" style={{ marginTop: 6 }}>Applicants are checked against this role's skills and levels.</p></>}
      <label className="lbl">Details</label><textarea value={f.body} onChange={set('body')} placeholder="What the work is, who it suits, how you hire" />
      <div className="grid2">
        <div><label className="lbl">Location</label><input value={f.location} onChange={set('location')} placeholder="Hubballi, hybrid" /></div>
        <div><label className="lbl">{f.kind === 'internship' ? 'Stipend' : 'Pay'}</label><input value={f.pay} onChange={set('pay')} placeholder="Rs 18,000 a month" /></div>
      </div>
      <label className="lbl">Apply by</label><input type="date" value={f.deadline} onChange={set('deadline')} />
      {err && <p className="bad-t">{err}</p>}
      <div className="sheet-actions"><button className="btn" disabled={!f.title.trim() || !f.body.trim()} onClick={post}>Post</button></div>
    </Sheet>
  )
}

function Apply({ post, user, onClose, onDone }) {
  const [step, setStep] = useState('resume'), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [text, setText] = useState(''), [res, setRes] = useState(null), [has, setHas] = useState(false)
  useEffect(() => {
    if (!post || !user?.learner_id) return
    setStep('resume'); setRes(null); setErr('')
    api.claims(user.learner_id).then(c => setHas(!!c.resume)).catch(() => setHas(false))
  }, [post?.id])
  async function upload(body) {
    setBusy(true); setErr('')
    try { await api.resume(user.learner_id, body); setHas(true); await go() } catch (e) { setErr(e.message); setBusy(false) }
  }
  async function go() {
    setBusy(true); setStep('checking'); setErr('')
    try { const a = await api.apply(post.job_id); setRes(a); setStep('done'); onDone() } catch (e) { setErr(e.message); setStep('resume') } finally { setBusy(false) }
  }
  return (
    <Sheet open={!!post} onClose={onClose} title="Apply">
      {post && <h2 style={{ marginTop: 0 }}>{post.title}</h2>}
      {step === 'resume' && <>
        {has && <button className="btn block" disabled={busy} onClick={go}>Apply with my saved resume</button>}
        <p className="muted" style={{ textAlign: 'center' }}>{has ? 'or upload a new one' : 'Upload your resume to apply'}</p>
        <label className="btn ghost block" style={{ cursor: 'pointer' }}><Icon n="download" size={18} /> Upload resume PDF
          <input type="file" accept=".pdf,application/pdf" hidden onChange={async e => { const f = e.target.files[0]; if (f) upload({ pdf_b64: await toB64(f) }) }} /></label>
        <textarea style={{ marginTop: 10 }} value={text} onChange={e => setText(e.target.value)} placeholder="Or paste your resume text" />
        <button className="btn block" disabled={busy || text.trim().length < 30} onClick={() => upload({ text })}>Apply with this text</button>
        {err && <p className="bad-t">{err}</p>}
      </>}
      {step === 'checking' && <div className="checking">
        {['Reading your resume', 'Checking skills you have proven', 'Verifying projects and GitHub', 'Checking certificates', 'Ranking by proof'].map((s, i) =>
          <div key={s} className="checkline" style={{ animationDelay: `${i * .5}s` }}><span className="spin" /> {s}</div>)}
      </div>}
      {step === 'done' && res && <>
        <div className="banner ok"><Icon n="check" /> Applied. The recruiter sees this report.</div>
        <Screening r={res.report} learner />
        <div className="sheet-actions"><button className="btn" onClick={onClose}>Done</button></div>
      </>}
    </Sheet>
  )
}
