'use client'
// Your feedback: one explainable report from interviews, challenges, projects, hackathons, certificates and applications.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { api } from '@/lib/api'
import { useLang, useT } from '@/lib/i18n'
import { useAuth } from '@/lib/auth'
import { Empty, Icon, SkelCard } from '@/components/ui'
import { ActionCard, ActLink, Cites, headline, tps } from '@/components/feedback/Feedback'

const TABS = ['interviews', 'challenges', 'projects', 'certificates', 'applications']
const tk = (t, pre, v) => (v != null && t.has(pre + v) ? t(pre + v) : v)
const ivDate = (t, iv) => (iv.at ? t.date(iv.at, { year: undefined }) : iv.date)
const band = (t, b) => tk(t, 'fb.band.', b)
const stage = (t, s) => tk(t, 'c.stage.', s)

function Score({ v, of = 4, label }) {
  if (v == null) return <span className="fb-score">-</span>
  const r = v / of
  return <span className={'fb-score' + (r >= .7 ? ' hi' : r < .4 ? ' lo' : '')}>{label ?? `${v}/${of}`}</span>
}

function Row({ score, title, sub, children, open }) {
  return (
    <details className="fb-row" open={open}>
      <summary>{score}<span className="main"><b>{title}</b>{sub && <small>{sub}</small>}</span><span className="chev"><Icon n="arrow" size={16} /></span></summary>
      <div className="body">{children}</div>
    </details>
  )
}

function Interviews({ list }) {
  const t = useT()
  if (!list.length) return <Empty title={t('fb.noIv.t')} body={t('fb.noIv.b')}
    action={<Link className="btn" href="/l/interview">{t('fb.startIv')}</Link>} />
  return list.map((iv, i) => (
    <Row key={iv.id} open={i === 0} score={<Score v={iv.score} />}
      title={iv.job ? t('fb.ivTitleJob', { date: ivDate(t, iv), job: iv.job.title }) : t('fb.ivTitle', { date: ivDate(t, iv) })}
      sub={[t('fb.answers', { n: iv.answers }), iv.status !== 'done' && t('fb.notFinished'), iv.integrity && iv.integrity !== 'clear' && t('fb.integrity', { v: tk(t, 'fb.risk.', iv.integrity) })].filter(Boolean).join(', ')}>
      <div>
        <h4>{t('fb.bestAnswer', { s: iv.best_answer.score })}</h4>
        <div className="muted">{iv.best_answer.question}</div>
        <blockquote className="quote">{iv.best_answer.quote}</blockquote>
        <Cites cite={iv.best_answer.cite} />
      </div>
      {iv.weakest.text && <div><h4>{t('fb.weakest')}</h4><div>{t('fb.weakestText', { count: iv.weakest.count, of: iv.weakest.of, text: t.p(iv.weakest.text) })}</div></div>}
      <div>
        <h4>{t('fb.nextTime')}</h4>
        <div className="muted">{iv.next_time.question}</div>
        {iv.next_time.missing.length > 0 && <div className="note">{t('fb.missing', { list: iv.next_time.missing.map(t.p).join('; ') })}</div>}
        <ol className="fb-outline">{iv.next_time.outline.map((s, k) => <li key={k}>{tps(t, s)}</li>)}</ol>
        <Cites cite={iv.next_time.cite} />
      </div>
      <details>
        <summary className="note" style={{ cursor: 'pointer' }}>{t('fb.allAnswers', { n: iv.answers })}</summary>
        <div style={{ display: 'grid', gap: 8, marginTop: 8 }}>
          {iv.answers_list.map(a => (
            <div key={a.n} className="fb-ans">
              <div className="q">{a.n}. {a.question} <b>{a.score}/4</b></div>
              <div className="a">{a.answer || <i className="note">{t('fb.noAnswer')}</i>}</div>
              {a.missing.length > 0 && <div className="note fb-bad">{a.missing.map(t.p).join('; ')}</div>}
            </div>))}
        </div>
      </details>
      <Link className="btn ghost sm" href="/l/interview">{t('fb.practiceAgain')}</Link>
    </Row>
  ))
}

function Challenges({ list }) {
  const t = useT()
  if (!list.length) return <Empty title={t('fb.noCh.t')} body={t('fb.noCh.b')}
    action={<Link className="btn" href="/l/challenge">{t('fb.takeCh')}</Link>} />
  return list.map(c => (
    <Row key={c.skill_id} score={<Score v={c.level} label={c.need != null ? `${c.level}/${c.need}` : t('fb.lvlShort', { n: c.level })} of={c.need || 4} />}
      title={c.skill} sub={[c.need != null ? t('fb.roleNeeds', { n: c.need }) : t('fb.extraSkill'), c.practice_only && t('fb.practiceOnly')].filter(Boolean).join(', ')}>
      {c.went_right.length > 0 && <div><h4>{t('fb.wentRight')}</h4><ul>{c.went_right.map((x, k) => <li key={k} className="fb-good"><span style={{ color: 'var(--tx)' }}>{tps(t, x)}</span></li>)}</ul></div>}
      {c.went_wrong.length > 0 && <div><h4>{t('fb.toFix')}</h4><ul>{c.went_wrong.map((x, k) => <li key={k}>{tps(t, x)}</li>)}</ul></div>}
      <div><h4>{t('next2')}</h4><div>{tps(t, c.next)}</div></div>
      <Cites cite={c.cite} />
      <Link className="btn ghost sm" href={`/l/challenge?skill=${c.skill_id}`}>{t('fb.prove', { skill: c.skill })}</Link>
    </Row>
  ))
}

function ProofItem({ p, kind }) {
  const t = useT()
  return (
    <Row score={<Score v={p.score} of={100} label={p.score ?? '-'} />} title={p.name}
      sub={[kind && t('fb.kind.' + kind), t.p(p.kind), band(t, p.band), p.defense != null && t('fb.defended', { n: p.defense }), p.issuer].filter(Boolean).join(', ')}>
      {p.passed.length > 0 && <div><h4>{t('fb.passed')}</h4><div className="muted">{p.passed.map(t.p).join(', ')}</div></div>}
      {p.lowered_by.length > 0 && <div><h4>{t('fb.lowered')}</h4><ul>{p.lowered_by.map((x, k) => <li key={k}><b>{t.p(x.check)}</b>{x.detail ? `: ${t.p(x.detail)}` : ''}</li>)}</ul></div>}
      {p.how_to_raise.length > 0 && <div><h4>{t('fb.howRaise')}</h4><ol className="fb-outline">{p.how_to_raise.map((x, k) => <li key={k}>{tps(t, x)}</li>)}</ol></div>}
      {'confirmed_at_issuer' in p && kind === 'Certificate' && <div className={p.confirmed_at_issuer ? 'fb-good' : 'fb-bad'}><b>{p.confirmed_at_issuer ? t('fb.confirmed') : t('fb.notConfirmed')}</b></div>}
      <Cites cite={p.cite} />
      <Link className="btn ghost sm" href="/l/resume">{p.band === 'verified' ? t('fb.viewResume') : kind === 'Certificate' ? t('fb.fixIt') : t('fb.defendUpdate')}</Link>
    </Row>
  )
}

function Projects({ projects, hackathons }) {
  const t = useT()
  if (!projects.length && !hackathons.length) return <Empty title={t('fb.noProj.t')}
    body={t('fb.noProj.b')}
    action={<Link className="btn" href="/l/resume">{t('fb.addProject')}</Link>} />
  return <>
    {hackathons.length > 0 && <h4 className="muted" style={{ margin: '4px 0 0' }}>{t('fb.hackHead')}</h4>}
    {hackathons.map(p => <ProofItem key={p.id} p={p} kind="Hackathon" />)}
    {projects.length > 0 && hackathons.length > 0 && <h4 className="muted" style={{ margin: '8px 0 0' }}>{t('fb.projHead')}</h4>}
    {projects.map(p => <ProofItem key={p.id} p={p} />)}
  </>
}

function Certificates({ list }) {
  const t = useT()
  if (!list.length) return <Empty title={t('fb.noCert.t')} body={t('fb.noCert.b')}
    action={<Link className="btn" href="/l/resume">{t('fb.addCert')}</Link>} />
  return list.map(p => <ProofItem key={p.id} p={p} kind="Certificate" />)
}

function Applications({ list, decisions }) {
  const t = useT()
  if (!list.length && !decisions.length) return <Empty title={t('fb.noApp.t')} body={t('fb.noApp.b')}
    action={<Link className="btn" href="/l/jobs">{t('fb.seeJobs')}</Link>} />
  return <>
    {list.map(a => (
      <Row key={a.id} score={<Score v={a.proof_score} of={100} label={a.proof_score ?? '-'} />} title={`${a.job.title}${a.job.org ? `, ${a.job.org}` : ''}`}
        sub={[t('fb.stage', { s: stage(t, a.stage) }), a.recommendation && t('fb.screening', { r: tk(t, 'fb.rec.', a.recommendation) })].filter(Boolean).join(', ')}>
        <div><h4>{t('fb.oneThing')}</h4><div><b>{tps(t, a.one_thing)}</b></div></div>
        {a.recruiter && <div><h4>{t('fb.recruiterSaid')}</h4><div>{stage(t, a.recruiter.decision)}{a.recruiter.reasons.length > 0 && `, ${t('fb.about', { list: a.recruiter.reasons.join(', ') })}`}</div>
          {a.recruiter.note && <blockquote className="quote">{a.recruiter.note}</blockquote>}</div>}
        {a.why.length > 0 && <div><h4>{t('fb.whyScore')}</h4><ul>{a.why.map((x, k) => <li key={k}>{tps(t, x)}</li>)}</ul></div>}
        <Cites cite={a.cite} />
        <div className="row">
          {a.gap_skill && <Link className="btn sm" href={`/l/challenge?skill=${a.gap_skill}`}>{t('ns_reprove_b')}</Link>}
          <Link className="btn ghost sm" href="/l/jobs">{t('fb.openApp')}</Link>
        </div>
      </Row>))}
    {decisions.map((d, i) => (
      <div key={i} className="card fb-item">
        <div className="ttl">{d.org}: {stage(t, d.decision)}</div>
        {d.reasons.length > 0 && <div className="muted">{t('fb.About', { list: d.reasons.join(', ') })}</div>}
        {d.note && <blockquote className="quote">{d.note}</blockquote>}
        <Cites cite={d.cite} />
      </div>))}
  </>
}

export default function FeedbackPage() {
  const { user } = useAuth()
  const { lang } = useLang()
  const t = useT()
  const lid = user.learner_id
  const [d, setD] = useState(null), [err, setErr] = useState(''), [tab, setTab] = useState('interviews'), [busy, setBusy] = useState(false)

  async function load(refresh) {
    setBusy(true); setErr('')
    try { setD(await api.coach(lid, { lang, refresh: refresh ? 1 : '' })) } catch (e) { setErr(e.message) }
    setBusy(false)
  }
  useEffect(() => { load(false) }, [lid, lang])  // eslint-disable-line react-hooks/exhaustive-deps

  if (err && !d) return <Empty title={t('fb.loadErr')} body={err} action={<button className="btn" onClick={() => load(false)}>{t('c.tryAgain')}</button>} />
  if (!d) return <div className="fb"><SkelCard /><SkelCard /><SkelCard /></div>

  const counts = { interviews: d.interviews.length, challenges: d.challenges.length, projects: d.projects.length + d.hackathons.length,
    certificates: d.certificates.length, applications: d.applications.length + d.decisions.length }
  return (
    <div className="fb">
      <div>
        <div className="kicker">{t('fb.your')}</div>
        <h1 style={{ margin: '2px 0 0' }}>{d.role.title}</h1>
      </div>

      <div className="card hot fb-hero">
        <div className="head">{headline(t, d)}</div>
        <div className="ready"><span>{t('fb.ready', { n: d.ready_pct })}</span><div className="meter"><i style={{ width: `${d.ready_pct}%` }} /></div><span>{t('fb.skillsOf', { a: d.met, b: d.required })}</span></div>
        <div className="src">
          <span className="tag">{d.ai.used ? t('fb.byAi') : t('fb.byRules')}</span>
          <button className="btn ghost sm" onClick={() => load(true)} disabled={busy}><Icon n="again" size={16} />{busy ? t('fb.updating') : t('fb.refresh')}</button>
          <Link className="btn ghost sm" href="/report/learner"><Icon n="download" size={16} />{t('fb.pdf')}</Link>
          <Link className="btn ghost sm" href="/l/rank"><Icon n="up" size={16} />{t('fb.leaderboard')}</Link>
        </div>
        <div className="note" style={{ marginTop: 8 }}>{t.p(d.ai.note)}</div>
      </div>

      <section>
        <h2>{t('fb.doNext')}</h2>
        <p className="muted sub">{t('fb.rankedBy', { role: d.role.title })}</p>
        {d.actions.length
          ? <div className="fb-acts">{d.actions.map((a, i) => <ActionCard key={a.id} a={a} first={i === 0} />)}</div>
          : <Empty title={t('fb.nothing.t')} body={t('fb.nothing.b')} action={<Link className="btn" href="/l/jobs">{t('fb.seeJobs')}</Link>} />}
        {d.more_actions?.length > 0 && <details style={{ marginTop: 10 }}><summary className="note" style={{ cursor: 'pointer' }}>{t('fb.moreIdeas', { n: d.more_actions.length })}</summary>
          <div className="fb-list" style={{ marginTop: 8 }}>{d.more_actions.map(a => (
            <ActLink key={a.id} a={a} className="card fb-item linkrow" ><div><div className="ttl">{tps(t, a.title)}</div><div className="muted">{tps(t, a.effect)}</div><Cites cite={a.cite} /></div></ActLink>))}</div>
        </details>}
      </section>

      <section>
        <h2>{t('fb.strengths')}</h2>
        {d.strengths.length
          ? <div className="fb-list">{d.strengths.map((s, i) => (
            <div key={i} className="card fb-item">
              <div className="ttl"><Icon n="star" size={16} /> {tps(t, s.title)}</div>
              {s.detail && <div className="muted" style={{ marginTop: 4 }}>{tps(t, s.detail)}</div>}
              {s.quote && <blockquote className="quote">&ldquo;{s.quote}&rdquo;</blockquote>}
              <Cites cite={s.cite} />
            </div>))}</div>
          : <Empty title={t('fb.noStr.t')} body={t('fb.noStr.b')} action={<Link className="btn" href="/l/challenge">{t('fb.takeCh')}</Link>} />}
      </section>

      <section>
        <h2>{t('fb.patterns')}</h2>
        <p className="muted sub">{t('fb.patternsSub')}</p>
        {d.patterns.length
          ? <div className="fb-list">{d.patterns.map(p => (
            <div key={p.id} className={'card fb-item fb-pat ' + p.tone}>
              <div className="ttl">{tps(t, p.text)}</div>
              {p.tip && <div className="tip"><b>{p.tone === 'good' ? t('fb.keepIt') : t('fb.try')}</b>{tps(t, p.tip)}</div>}
              <Cites cite={p.cite} />
            </div>))}</div>
          : <div className="note">{t('fb.noPat')}</div>}
      </section>

      <section>
        <h2>{t('fb.bySource')}</h2>
        <div className="fb-tabs" role="tablist">
          {TABS.map(k => <button key={k} role="tab" aria-selected={tab === k} className={'chip' + (tab === k ? ' on' : '')} onClick={() => setTab(k)}>{t('fb.tab.' + k)} <i>{counts[k]}</i></button>)}
        </div>
        <div style={{ marginTop: 8 }}>
          {tab === 'interviews' && <Interviews list={d.interviews} />}
          {tab === 'challenges' && <Challenges list={d.challenges} />}
          {tab === 'projects' && <Projects projects={d.projects} hackathons={d.hackathons} />}
          {tab === 'certificates' && <Certificates list={d.certificates} />}
          {tab === 'applications' && <Applications list={d.applications} decisions={d.decisions} />}
        </div>
      </section>
    </div>
  )
}
