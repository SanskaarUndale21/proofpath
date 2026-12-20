'use client'
// Opportunity feed. Recruiters post jobs, internships and opportunities. Learners apply in place:
// resume upload, then the verification pipeline runs and they see their proof report right away.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { api } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { useT } from '@/lib/i18n'
import { Empty, Icon, Sheet, SkelCard, useUI } from '@/components/ui'
import Screening from '@/components/Screening'
import { my } from '@/lib/api_comms'
import AppList from '@/components/learner/apps/AppList'
import NextAction from '@/components/learner/apps/NextAction'
import VerifiedBadge from '@/components/ops/VerifiedBadge'
import { useVerifiedOrgs } from '@/lib/api_ops'

const KIND = k => 'feed.kind.' + k
const STAGE = s => 'ma.stage.' + s
const toB64 = f => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(f) })
const ago = (t, iso) => { const m = (Date.now() - new Date(iso)) / 6e4; return m < 60 ? t('feed.agoMin', { n: Math.max(1, Math.round(m)) }) : m < 1440 ? t('feed.agoH', { n: Math.round(m / 60) }) : t('feed.agoD', { n: Math.round(m / 1440) }) }

export default function Feed() {
  const t = useT()
  const verified = useVerifiedOrgs()
  const { user } = useAuth()
  const [d, setD] = useState(null), [kind, setKind] = useState(''), [err, setErr] = useState('')
  const [compose, setCompose] = useState(false), [applyTo, setApplyTo] = useState(null)
  const [tab, setTab] = useState('jobs'), [apps, setApps] = useState(null)
  useEffect(() => { if (new URLSearchParams(window.location.search).get('tab') === 'apps') setTab('apps') }, [])
  const learner = user?.role === 'learner'
  const load = () => api.feed(kind).then(setD).catch(e => setErr(e.message))
  const loadApps = () => learner && my.apps().then(setApps).catch(() => {})
  useEffect(() => { load() }, [kind])
  useEffect(() => { loadApps() }, [learner])
  const pickTab = k => { setTab(k); try { const u = new URL(window.location.href); if (k === 'apps') u.searchParams.set('tab', 'apps'); else u.searchParams.delete('tab'); window.history.replaceState(null, '', u) } catch { /* old browser */ } }
  const like = async p => { if (!user) return; const n = await api.like(p.id); setD({ ...d, posts: d.posts.map(x => x.id === p.id ? n : x) }) }
  if (!d) return err ? <Empty title={t('feed.loadErr')} body={err} action={<button className="btn" onClick={load}>{t('c.retry')}</button>} /> : <><SkelCard /><SkelCard /></>
  const rec = user?.role === 'recruiter'
  const unread = (apps?.items || []).reduce((n, a) => n + (a.unread || 0), 0)
  return (
    <div className="feed">
      <div className="spread"><h1>{t('feed.title')}</h1>
        {rec && <button className="btn" onClick={() => setCompose(true)}><Icon n="send" size={18} /> {t('rc.feed.post')}</button>}
        {learner && <Link className="btn ghost sm" href="/l/inbox"><Icon n="send" size={16} /> {t('ma.inbox')}{unread > 0 && <span className="pcl-unread" style={{ marginLeft: 6 }}>{unread}</span>}</Link>}</div>
      <p className="lede" style={{ marginTop: -6 }}>{rec ? t('rc.feed.lede') : t('feed.ledeLearner')}</p>

      {d.invites?.filter(i => i.next_action).map(i => (
        <div key={i.id} className={'invite pcl-invite ' + (i.next_action.type === 'start_interview' ? 'interview' : i.stage)}>
          <Icon n={{ start_technical: 'code', start_interview: 'mic', pick_slot: 'people', answer_offer: 'star', open_path: 'path', reapply: 'again' }[i.next_action.type] || 'check'} />
          <div style={{ flex: 1, minWidth: 0 }}><b>{t('ma.next.' + i.next_action.type, { skill: i.next_action.skill || '' })}</b>
            <div className="muted"><Link href={`/l/applications?id=${i.id}`}>{i.title}</Link>, {i.org}</div></div>
          <NextAction action={i.next_action} appId={i.id} compact />
        </div>))}

      {learner && <div className="seg pcl-tabs" role="tablist">{[['jobs', t('ma.tabJobs')], ['apps', t('ma.tabApps', { n: apps?.total ?? '' })]].map(([k, l]) =>
        <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => pickTab(k)}>{l}{k === 'apps' && apps?.needs_you > 0 && <small>{apps.needs_you}</small>}</button>)}</div>}
      {learner && tab === 'apps' ? <><AppList data={apps} onChange={() => { loadApps(); load() }} />{!apps && <><SkelCard /><SkelCard /></>}</> : <>

      <div className="seg">{[['', 'feed.f.all'], ['job', 'feed.f.job'], ['internship', 'feed.f.internship'], ['opportunity', 'feed.f.opportunity']].map(([k, l]) =>
        <button key={k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>{t(l)}</button>)}</div>

      {d.posts.length === 0 && <Empty title={t('feed.empty')} body={rec ? t('rc.feed.emptyRec') : t('feed.emptyLearner')} />}
      <div className="wlist">{d.posts.map(p => (
        <article key={p.id} className="post">
          <header>
            <span className="avatar-i">{(p.org || p.author || '?').slice(0, 1)}</span>
            <div style={{ flex: 1, minWidth: 0 }}><b>{p.org || p.author}</b>{p.org && verified.has(p.org) && <VerifiedBadge />}<div className="muted">{t(KIND(p.kind))}, {ago(t, p.created_at)}</div></div>
            <span className={'tag ' + (p.kind === 'internship' ? 'ac' : p.kind === 'job' ? 'ok' : '')}>{t(KIND(p.kind))}</span>
          </header>
          <h2>{p.title}</h2>
          <div className="facts">
            {p.location && <span><Icon n="home" size={15} /> {p.location}</span>}
            {p.pay && <span><Icon n="star" size={15} /> {p.pay}</span>}
            {p.deadline && <span><Icon n="flame" size={15} /> {t('feed.applyBy', { date: t.date(p.deadline) })}</span>}
          </div>
          <p className="body">{p.body}</p>
          {p.job && <div className="row">{p.job.skills.map(s => <span key={s.skill_id} className="chip">{s.name} {s.min_level}+</span>)}</div>}
          <footer>
            <button className={'linkbtn' + (p.liked ? ' on' : '')} onClick={() => like(p)} disabled={!user}><Icon n="up" size={17} /> {p.likes}</button>
            {p.job && <span className="muted">{t('feed.appliedN', { n: p.job.applicants })}</span>}
            <span style={{ flex: 1 }} />
            {p.job && user?.role === 'learner' && (p.application
              ? <Link className="tag ok" href={`/l/applications?id=${p.application.id}`}>{t(STAGE(p.application.stage))}</Link>
              : <button className="btn sm" onClick={() => setApplyTo(p)}>{t('feed.apply')}</button>)}
            {p.job && p.mine && <Link className="btn sm ghost" href={`/r/job?id=${p.job_id}`}>{t('rc.feed.applicants')}</Link>}
            {p.job && !user && <Link className="btn sm" href="/login">{t('feed.loginToApply')}</Link>}
          </footer>
        </article>))}</div>
      </>}

      {rec && <Compose open={compose} onClose={() => setCompose(false)} onDone={() => { setCompose(false); load() }} />}
      <Apply post={applyTo} user={user} onClose={() => setApplyTo(null)} onDone={() => { load(); loadApps() }} />
    </div>
  )
}

function Compose({ open, onClose, onDone }) {
  // Jobs and internships are posted from the job builder (/r/jobs/new); the feed composer is for opportunities and updates.
  const t = useT()
  const { toast } = useUI()
  const [f, setF] = useState({ kind: 'opportunity', title: '', body: '', location: '', pay: '', deadline: '' }), [err, setErr] = useState('')
  const set = k => e => setF({ ...f, [k]: e.target.value })
  async function post() { try { await api.createPost(f); toast(t('rc.feed.posted')); onDone() } catch (e) { setErr(e.message) } }
  return (
    <Sheet open={open} onClose={onClose} title={t('rc.feed.newPost')}>
      <h2 style={{ marginTop: 0 }}>{t('rc.feed.newPost')}</h2>
      <p className="note">{t('rc.feed.jobsHint')} <Link href="/r/jobs/new">{t('rc.feed.jobBuilder')}</Link></p>
      <div className="seg">{['opportunity', 'update'].map(k => <button key={k} className={f.kind === k ? 'on' : ''} onClick={() => setF({ ...f, kind: k })}>{t(KIND(k))}</button>)}</div>
      <label className="lbl">{t('rc.feed.titleL')}</label><input value={f.title} maxLength={140} onChange={set('title')} placeholder={t('rc.feed.titlePh')} />
      <label className="lbl">{t('rc.feed.details')}</label><textarea value={f.body} maxLength={4000} onChange={set('body')} placeholder={t('rc.feed.detailsPh')} />
      <div className="grid2">
        <div><label className="lbl">{t('rc.feed.where')}</label><input value={f.location} maxLength={80} onChange={set('location')} placeholder={t('rc.feed.wherePh')} /></div>
        <div><label className="lbl">{t('rc.feed.when')}</label><input type="date" value={f.deadline} onChange={set('deadline')} /></div>
      </div>
      {err && <p className="bad-t">{t.p(err)}</p>}
      <div className="sheet-actions"><button className="btn" disabled={!f.title.trim() || !f.body.trim()} onClick={post}>{t('rc.feed.post')}</button></div>
    </Sheet>
  )
}

function Apply({ post, user, onClose, onDone }) {
  const t = useT()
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
    <Sheet open={!!post} onClose={onClose} title={t('feed.apply')}>
      {post && <h2 style={{ marginTop: 0 }}>{post.title}</h2>}
      {step === 'resume' && <>
        {has && <button className="btn block" disabled={busy} onClick={go}>{t('feed.applySaved')}</button>}
        <p className="muted" style={{ textAlign: 'center' }}>{has ? t('feed.orUpload') : t('feed.uploadToApply')}</p>
        <label className="btn ghost block" style={{ cursor: 'pointer' }}><Icon n="download" size={18} /> {t('feed.uploadPdf')}
          <input type="file" accept=".pdf,application/pdf" hidden onChange={async e => { const f = e.target.files[0]; if (f) upload({ pdf_b64: await toB64(f) }) }} /></label>
        <textarea style={{ marginTop: 10 }} value={text} onChange={e => setText(e.target.value)} placeholder={t('feed.phPaste')} />
        <button className="btn block" disabled={busy || text.trim().length < 30} onClick={() => upload({ text })}>{t('feed.applyText')}</button>
        {err && <p className="bad-t">{err}</p>}
      </>}
      {step === 'checking' && <div className="checking">
        {['feed.chk1', 'feed.chk2', 'feed.chk3', 'feed.chk4', 'feed.chk5'].map((s, i) =>
          <div key={s} className="checkline" style={{ animationDelay: `${i * .5}s` }}><span className="spin" /> {t(s)}</div>)}
      </div>}
      {step === 'done' && res && <>
        <div className="banner ok"><Icon n="check" /> {t('feed.appliedBanner')}</div>
        <Screening r={res.report} learner />
        <div className="sheet-actions"><Link className="btn ghost" href={`/l/applications?id=${res.id}`}>{t('ma.seeApp')}</Link><button className="btn" onClick={onClose}>{t('done')}</button></div>
      </>}
    </Sheet>
  )
}
