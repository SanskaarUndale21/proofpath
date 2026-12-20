'use client'
// My applications (package C): the learner's mirror of the hiring pipeline. Without ?id: the list. With ?id: one
// application with where it is, the one next action, interview times, offer, feedback, messages and withdraw.
// The last loaded copy is kept in local storage so the page still opens on a weak connection.
import { Suspense, useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useT } from '@/lib/i18n'
import { store } from '@/lib/api'
import { my } from '@/lib/api_comms'
import { Empty, Icon, Sheet, SkelCard, useUI } from '@/components/ui'
import Screening from '@/components/Screening'
import AppList from '@/components/learner/apps/AppList'
import StatusTracker, { stageLabel } from '@/components/learner/apps/StatusTracker'
import NextAction from '@/components/learner/apps/NextAction'
import SlotPicker from '@/components/learner/apps/SlotPicker'
import OfferCard from '@/components/learner/apps/OfferCard'
import FeedbackCard from '@/components/learner/apps/FeedbackCard'
import MessageThread from '@/components/learner/apps/MessageThread'
import ConsentToggles from '@/components/learner/apps/ConsentToggles'
import '@/components/learner/apps/apps.css'

const scoped = k => { try { return k + '_' + (store.get('user')?.id || 'anon') } catch { return k } }   // never show one learner's copy to another

function useCached(rawKey, fn, deps) {
  const key = scoped(rawKey)
  const [data, setData] = useState(null), [err, setErr] = useState(null), [stale, setStale] = useState(false)
  const load = useCallback(() => fn().then(d => { setData(d); setErr(null); setStale(false); try { store.set(key, d) } catch { /* storage full */ } return d },
    e => { setErr(e); setStale(true) }), deps)   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const c = store.get(key); if (c) setData(c); load() }, [load, key])
  return { data, err, stale, load }
}

function List() {
  const t = useT()
  const { data, err, stale, load } = useCached('myapps', () => my.apps(), [])
  return (
    <>
      <div className="spread"><h1>{t('ma.title')}</h1><Link className="btn ghost sm" href="/l/inbox"><Icon n="send" size={16} /> {t('ma.inbox')}</Link></div>
      <p className="lede" style={{ marginTop: -6 }}>{t('ma.lede')}</p>
      {stale && data && <p className="note"><Icon n="alert" size={14} /> {t('ma.offline')} <button className="linkbtn" onClick={load}>{t('c.retry')}</button></p>}
      {!data && (err ? <Empty title={t('ma.loadErr')} body={t.p(err.message)} action={<button className="btn" onClick={load}>{t('c.retry')}</button>} /> : <><SkelCard /><SkelCard /></>)}
      {data && <AppList data={data} onChange={id => id ? (window.location.href = `/l/applications?id=${id}`) : load()} />}
      {data && <ConsentToggles />}
    </>
  )
}

function Detail({ id }) {
  const t = useT()
  const { toast } = useUI()
  const { data: d, err, stale, load } = useCached('myapp_' + id, () => my.app(id), [id])
  const [wd, setWd] = useState(false), [note, setNote] = useState(''), [busy, setBusy] = useState(false), [actErr, setActErr] = useState(''), [proof, setProof] = useState(false)
  useEffect(() => {   // reading the application reads its messages
    if (!d?.messages?.some(m => m.from !== 'learner' && !m.read_at)) return
    my.readAll(id).catch(() => {})
  }, [d, id])
  useEffect(() => {   // deep links: #offer, #schedule, #feedback, #messages
    if (!d || typeof window === 'undefined' || !window.location.hash) return
    const el = document.getElementById(window.location.hash.slice(1))
    if (el) setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'start' }), 150)
  }, [!!d])
  if (!d) return err ? <Empty title={t('ma.loadErr')} body={t.p(err.message)} action={<button className="btn" onClick={load}>{t('c.retry')}</button>} /> : <><SkelCard /><SkelCard /><SkelCard /></>
  const a = d.app, job = a.job
  async function withdraw() {
    setBusy(true); setActErr('')
    try { await my.withdraw(id, note); toast(t('ma.wd.done')); setWd(false); load() } catch (e) { setActErr(e.message) } finally { setBusy(false) }
  }
  async function reapply() {
    setBusy(true); setActErr('')
    try { await my.reapply(id, ''); toast(t('ma.reapplied')); load() } catch (e) { setActErr(e.message); toast(t.p(e.message)) } finally { setBusy(false) }
  }
  const waiting = ({ applied: 'applied', review: 'review', interview: 'interview', shortlisted: 'shortlisted', panel: 'panel', offer: 'offer', hired: 'hired', withdrawn: 'withdrawn' })[a.stage]
  const view = { stage: a.stage, interview: d.interview, offer: d.offer }
  return (
    <>
      <Link href="/l/applications" className="linkbtn"><Icon n="back" size={16} /> {t('ma.back')}</Link>
      <header className="pcl-head" style={{ marginTop: 8 }}>
        <div className="kicker">{job.org}</div>
        <h1>{job.title}</h1>
        <div className="pcl-meta">
          <span className={'pcl-stage s-' + a.stage}>{stageLabel(t, view)}</span>
          {job.location && <span><Icon n="home" size={14} /> {job.location}</span>}
          <span>{t('ma.appliedOn', { date: t.date(a.applied_at) })}</span>
          {a.cycle > 1 && <span className="tag">{t('ma.cycle', { n: a.cycle })}</span>}
        </div>
      </header>
      {stale && <p className="note"><Icon n="alert" size={14} /> {t('ma.offline')} <button className="linkbtn" onClick={load}>{t('c.retry')}</button></p>}
      {job.status !== 'open' && a.stage !== 'hired' && <div className="banner bad" style={{ marginTop: 12 }}><Icon n="lock" /> {t('ma.jobClosed')}</div>}
      {a.stage === 'hired' && <div className="banner ok" style={{ marginTop: 12 }}><Icon n="star" /> {t('ma.hired', { org: job.org })}</div>}

      <NextAction action={d.next_action} appId={id} waiting={waiting} onDo={reapply} />

      <section className="card pcl-card">
        <h3>{t('ma.whereTitle')}</h3>
        <StatusTracker steps={d.steps} />
        <p className="note"><Icon n={d.revealed ? 'eye' : 'lock'} size={14} /> {d.revealed ? t('ma.nameSeen', { org: job.org, date: t.date(d.revealed_at) }) : t('ma.nameHidden', { org: job.org })}</p>
      </section>

      {d.offer && <OfferCard offer={d.offer} job={job} onChange={load} />}
      {d.schedule && ['shortlisted', 'panel', 'offer', 'hired'].includes(a.stage) && <SlotPicker schedule={d.schedule} job={job} onChange={load} />}
      {a.stage === 'not_now' && <FeedbackCard feedback={d.feedback} job={job} reapply={d.reapply} onReapply={reapply} />}
      {a.stage === 'withdrawn' && d.reapply && <section className="card pcl-card"><h3>{t('ma.wd.title2')}</h3>
        {d.reapply.ok ? <button className="btn" disabled={busy} onClick={reapply}><Icon n="again" size={16} /> {t('ma.act.reapply')}</button>
          : <p className="note">{d.reapply.why === 'closed' ? t('ma.fb.closed') : t('ma.fb.wait', { n: d.reapply.days })}</p>}</section>}

      {d.requests?.length > 0 && <section className="card pcl-card"><h3>{t('ma.req.title')}</h3>
        {d.requests.map(r => <div key={r.id} className="spread block"><span>{t('ma.req.item', { skill: r.skill || '' })} <small className="muted">{t.date(r.at)}</small></span>
          {r.skill_id && !r.done_at ? <Link className="btn sm" href={`/l/challenge?skill=${r.skill_id}`}>{t('ma.act.prove', { skill: r.skill })}</Link> : <span className="tag ok">{t('ma.req.done')}</span>}</div>)}
      </section>}

      {d.technical && <section className="card pcl-card" id="technical"><h3>{t('tx.app.title')}</h3>
        <p className="muted">{t(d.technical.status === 'invited' ? 'tx.app.invited' : 'tx.app.going')}</p>
        <Link className="btn sm" href={`/l/technical?round=${d.technical.round_id}`}><Icon n="code" size={15} /> {t('ma.act.start_technical')}</Link></section>}

      {d.interview.ai_on && (d.interview.done || ['applied', 'review', 'interview'].includes(a.stage)) && <section className="card pcl-card" id="interview"><h3>{t('ma.iv.title')}</h3>
        {d.interview.done ? <><p>{t('ma.iv.done', { n: d.interview.score ?? '-' })}</p>
          {d.interview.report_id && <Link className="btn ghost sm" href={`/report/interview?id=${d.interview.report_id}`}><Icon n="download" size={15} /> {t('ma.iv.report')}</Link>}</>
          : d.interview.invited ? <><p className="muted">{t('ma.iv.invited')}</p>
            {a.stage === 'interview' && <Link className="btn sm" href={`/l/interview?app=${id}`}><Icon n="mic" size={15} /> {t('ma.act.start_interview')}</Link>}</>
            : <p className="muted">{d.interview.practice_done ? t('ma.iv.practice') : t('ma.iv.notYet')}</p>}
      </section>}

      <section className="card pcl-card">
        <div className="spread"><h3 style={{ margin: 0 }}>{t('ma.proof.title', { n: d.report.proof_score ?? '-' })}</h3>
          <button className="btn ghost sm" aria-expanded={proof} onClick={() => setProof(!proof)}>{proof ? t('ma.proof.hide') : t('ma.proof.show')}</button></div>
        <p className="note">{t('ma.proof.body')}</p>
        {proof && <Screening r={d.report} learner />}
      </section>

      <MessageThread appId={id} items={d.messages} org={job.org} revealed={d.revealed} onSent={load} />

      {actErr && <p className="note bad-t" role="alert">{t.p(actErr)}</p>}
      {d.can_withdraw && <div className="pcl-actions-row"><button className="btn ghost sm" onClick={() => setWd(true)}>{t('ma.wd.btn')}</button></div>}
      <Sheet open={wd} onClose={() => setWd(false)} title={t('ma.wd.title')}>
        <h2 style={{ marginTop: 0 }}>{t('ma.wd.title')}</h2>
        <p className="muted">{t('ma.wd.body', { org: job.org })}</p>
        <textarea value={note} maxLength={300} onChange={e => setNote(e.target.value)} placeholder={t('ma.wd.ph')} />
        <div className="sheet-actions"><button className="btn ghost" onClick={() => setWd(false)}>{t('ma.cancel')}</button>
          <button className="btn" disabled={busy} onClick={withdraw}>{t('ma.wd.yes')}</button></div>
      </Sheet>
    </>
  )
}

function Page() {
  const id = useSearchParams().get('id')
  return id ? <Detail key={id} id={id} /> : <List />
}

export default function ApplicationsPage() { return <Suspense><Page /></Suspense> }
