'use client'
// Your feedback: one explainable report from interviews, challenges, projects, hackathons, certificates and applications.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { api } from '@/lib/api'
import { useLang } from '@/lib/i18n'
import { useAuth } from '@/lib/auth'
import { Empty, Icon, SkelCard } from '@/components/ui'
import { ActionCard, ActLink, Cites } from '@/components/feedback/Feedback'

const TABS = [
  ['interviews', 'Interviews'], ['challenges', 'Challenges'], ['projects', 'Projects and hackathons'],
  ['certificates', 'Certificates'], ['applications', 'Applications'],
]
const BAND = { verified: 'verified', needs_defense: 'needs defense', unverified: 'unverified' }
const STAGE = { applied: 'applied', shortlisted: 'shortlisted', interview: 'interview', offer: 'offer', hired: 'hired', not_now: 'not now' }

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
  if (!list.length) return <Empty title="No interview yet" body="Take the AI interview. Your answers turn into feedback here, answer by answer."
    action={<Link className="btn" href="/l/interview">Start the interview</Link>} />
  return list.map((iv, i) => (
    <Row key={iv.id} open={i === 0} score={<Score v={iv.score} />}
      title={`Interview ${iv.date}${iv.job ? `: ${iv.job.title}` : ''}`}
      sub={`${iv.answers} answer${iv.answers === 1 ? '' : 's'}${iv.status !== 'done' ? ', not finished' : ''}${iv.integrity && iv.integrity !== 'clear' ? `, integrity ${iv.integrity}` : ''}`}>
      <div>
        <h4>Best answer ({iv.best_answer.score}/4)</h4>
        <div className="muted">{iv.best_answer.question}</div>
        <blockquote className="quote">{iv.best_answer.quote}</blockquote>
        <Cites cite={iv.best_answer.cite} />
      </div>
      {iv.weakest.text && <div><h4>Weakest habit</h4><div>In {iv.weakest.count} of {iv.weakest.of} answers you {iv.weakest.text}.</div></div>}
      <div>
        <h4>What to say next time</h4>
        <div className="muted">{iv.next_time.question}</div>
        {iv.next_time.missing.length > 0 && <div className="note">Missing: {iv.next_time.missing.join('; ')}</div>}
        <ol className="fb-outline">{iv.next_time.outline.map((s, k) => <li key={k}>{s}</li>)}</ol>
        <Cites cite={iv.next_time.cite} />
      </div>
      <details>
        <summary className="note" style={{ cursor: 'pointer' }}>All {iv.answers} answers</summary>
        <div style={{ display: 'grid', gap: 8, marginTop: 8 }}>
          {iv.answers_list.map(a => (
            <div key={a.n} className="fb-ans">
              <div className="q">{a.n}. {a.question} <b>{a.score}/4</b></div>
              <div className="a">{a.answer || <i className="note">no answer</i>}</div>
              {a.missing.length > 0 && <div className="note fb-bad">{a.missing.join('; ')}</div>}
            </div>))}
        </div>
      </details>
      <Link className="btn ghost sm" href="/l/interview">Practice again</Link>
    </Row>
  ))
}

function Challenges({ list }) {
  if (!list.length) return <Empty title="No challenge yet" body="Take a skill challenge. Each one shows what went right and what to fix."
    action={<Link className="btn" href="/l/challenge">Take a challenge</Link>} />
  return list.map(c => (
    <Row key={c.skill_id} score={<Score v={c.level} label={c.need != null ? `${c.level}/${c.need}` : `L${c.level}`} of={c.need || 4} />}
      title={c.skill} sub={`${c.need != null ? `role needs level ${c.need}` : 'extra skill'}${c.practice_only ? ', practice checks only' : ''}`}>
      {c.went_right.length > 0 && <div><h4>Went right</h4><ul>{c.went_right.map((x, k) => <li key={k} className="fb-good"><span style={{ color: 'var(--tx)' }}>{x}</span></li>)}</ul></div>}
      {c.went_wrong.length > 0 && <div><h4>To fix</h4><ul>{c.went_wrong.map((x, k) => <li key={k}>{x}</li>)}</ul></div>}
      <div><h4>Next</h4><div>{c.next}</div></div>
      <Cites cite={c.cite} />
      <Link className="btn ghost sm" href={`/l/challenge?skill=${c.skill_id}`}>Prove {c.skill}</Link>
    </Row>
  ))
}

function ProofItem({ p, kind }) {
  return (
    <Row score={<Score v={p.score} of={100} label={p.score ?? '-'} />} title={p.name}
      sub={`${kind ? kind + ', ' : ''}${p.kind}, ${BAND[p.band] || p.band}${p.defense != null ? `, defended ${p.defense}/4` : ''}${p.issuer ? `, ${p.issuer}` : ''}`}>
      {p.passed.length > 0 && <div><h4>Passed</h4><div className="muted">{p.passed.join(', ')}</div></div>}
      {p.lowered_by.length > 0 && <div><h4>What lowered it</h4><ul>{p.lowered_by.map((x, k) => <li key={k}><b>{x.check}</b>{x.detail ? `: ${x.detail}` : ''}</li>)}</ul></div>}
      {p.how_to_raise.length > 0 && <div><h4>How to raise it</h4><ol className="fb-outline">{p.how_to_raise.map((x, k) => <li key={k}>{x}</li>)}</ol></div>}
      {'confirmed_at_issuer' in p && kind === 'Certificate' && <div className={p.confirmed_at_issuer ? 'fb-good' : 'fb-bad'}><b>{p.confirmed_at_issuer ? 'Confirmed at the issuer' : 'Not confirmed at the issuer yet'}</b></div>}
      <Cites cite={p.cite} />
      <Link className="btn ghost sm" href="/l/resume">{p.band === 'verified' ? 'View on resume' : kind === 'Certificate' ? 'Fix it' : 'Defend or update it'}</Link>
    </Row>
  )
}

function Projects({ projects, hackathons }) {
  if (!projects.length && !hackathons.length) return <Empty title="No projects or hackathons yet"
    body="Add a GitHub repo, a live site, a Kaggle notebook, or a hackathon page (Devpost, Unstop). We check it and tell you how to raise it."
    action={<Link className="btn" href="/l/resume">Add a project</Link>} />
  return <>
    {hackathons.length > 0 && <h4 className="muted" style={{ margin: '4px 0 0' }}>Hackathons and competitions</h4>}
    {hackathons.map(p => <ProofItem key={p.id} p={p} kind="Hackathon" />)}
    {projects.length > 0 && hackathons.length > 0 && <h4 className="muted" style={{ margin: '8px 0 0' }}>Projects</h4>}
    {projects.map(p => <ProofItem key={p.id} p={p} />)}
  </>
}

function Certificates({ list }) {
  if (!list.length) return <Empty title="No certificates yet" body="Upload a certificate or paste its verify link. We confirm it at the issuer when we can."
    action={<Link className="btn" href="/l/resume">Add a certificate</Link>} />
  return list.map(p => <ProofItem key={p.id} p={p} kind="Certificate" />)
}

function Applications({ list, decisions }) {
  if (!list.length && !decisions.length) return <Empty title="No applications yet" body="Apply to a job. You will see where you stand and the one thing that moves you forward."
    action={<Link className="btn" href="/l/jobs">See jobs</Link>} />
  return <>
    {list.map(a => (
      <Row key={a.id} score={<Score v={a.proof_score} of={100} label={a.proof_score ?? '-'} />} title={`${a.job.title}${a.job.org ? `, ${a.job.org}` : ''}`}
        sub={`stage: ${STAGE[a.stage] || a.stage}${a.recommendation ? `, screening: ${a.recommendation.replace('_', ' ')}` : ''}`}>
        <div><h4>One thing that moves it to shortlist</h4><div><b>{a.one_thing}</b></div></div>
        {a.recruiter && <div><h4>Recruiter said</h4><div>{STAGE[a.recruiter.decision] || a.recruiter.decision}{a.recruiter.reasons.length > 0 && `, about ${a.recruiter.reasons.join(', ')}`}</div>
          {a.recruiter.note && <blockquote className="quote">{a.recruiter.note}</blockquote>}</div>}
        {a.why.length > 0 && <div><h4>Why this score</h4><ul>{a.why.map((x, k) => <li key={k}>{x}</li>)}</ul></div>}
        <Cites cite={a.cite} />
        <div className="row">
          {a.gap_skill && <Link className="btn sm" href={`/l/challenge?skill=${a.gap_skill}`}>Prove it now</Link>}
          <Link className="btn ghost sm" href="/l/jobs">Open application</Link>
        </div>
      </Row>))}
    {decisions.map((d, i) => (
      <div key={i} className="card fb-item">
        <div className="ttl">{d.org}: {STAGE[d.decision] || d.decision}</div>
        {d.reasons.length > 0 && <div className="muted">About {d.reasons.join(', ')}</div>}
        {d.note && <blockquote className="quote">{d.note}</blockquote>}
        <Cites cite={d.cite} />
      </div>))}
  </>
}

export default function FeedbackPage() {
  const { user } = useAuth()
  const { lang } = useLang()
  const lid = user.learner_id
  const [d, setD] = useState(null), [err, setErr] = useState(''), [tab, setTab] = useState('interviews'), [busy, setBusy] = useState(false)

  async function load(refresh) {
    setBusy(true); setErr('')
    try { setD(await api.coach(lid, { lang, refresh: refresh ? 1 : '' })) } catch (e) { setErr(e.message) }
    setBusy(false)
  }
  useEffect(() => { load(false) }, [lid, lang])  // eslint-disable-line react-hooks/exhaustive-deps

  if (err && !d) return <Empty title="Could not load your feedback" body={err} action={<button className="btn" onClick={() => load(false)}>Try again</button>} />
  if (!d) return <div className="fb"><SkelCard /><SkelCard /><SkelCard /></div>

  const counts = { interviews: d.interviews.length, challenges: d.challenges.length, projects: d.projects.length + d.hackathons.length,
    certificates: d.certificates.length, applications: d.applications.length + d.decisions.length }
  return (
    <div className="fb">
      <div>
        <div className="kicker">Your feedback</div>
        <h1 style={{ margin: '2px 0 0' }}>{d.role.title}</h1>
      </div>

      <div className="card hot fb-hero">
        <div className="head">{d.headline}</div>
        <div className="ready"><span>{d.ready_pct}% ready</span><div className="meter"><i style={{ width: `${d.ready_pct}%` }} /></div><span>{d.met}/{d.required} skills</span></div>
        <div className="src">
          <span className="tag">{d.ai.used ? 'written by AI from your evidence' : 'written from your evidence by rules'}</span>
          <button className="btn ghost sm" onClick={() => load(true)} disabled={busy}><Icon n="again" size={16} />{busy ? 'Updating' : 'Refresh'}</button>
          <Link className="btn ghost sm" href="/report/learner"><Icon n="download" size={16} />Download PDF</Link>
          <Link className="btn ghost sm" href="/l/rank"><Icon n="up" size={16} />Leaderboard</Link>
        </div>
        <div className="note" style={{ marginTop: 8 }}>{d.ai.note}</div>
      </div>

      <section>
        <h2>Do these next</h2>
        <p className="muted sub">Ranked by how much they move you toward {d.role.title}.</p>
        {d.actions.length
          ? <div className="fb-acts">{d.actions.map((a, i) => <ActionCard key={a.id} a={a} first={i === 0} />)}</div>
          : <Empty title="Nothing urgent" body="You meet the role's skills. Apply to jobs and keep your proof fresh." action={<Link className="btn" href="/l/jobs">See jobs</Link>} />}
        {d.more_actions?.length > 0 && <details style={{ marginTop: 10 }}><summary className="note" style={{ cursor: 'pointer' }}>More ideas ({d.more_actions.length})</summary>
          <div className="fb-list" style={{ marginTop: 8 }}>{d.more_actions.map(a => (
            <ActLink key={a.id} a={a} className="card fb-item linkrow" ><div><div className="ttl">{a.title}</div><div className="muted">{a.effect}</div><Cites cite={a.cite} /></div></ActLink>))}</div>
        </details>}
      </section>

      <section>
        <h2>Your strengths</h2>
        {d.strengths.length
          ? <div className="fb-list">{d.strengths.map((s, i) => (
            <div key={i} className="card fb-item">
              <div className="ttl"><Icon n="star" size={16} /> {s.title}</div>
              {s.detail && <div className="muted" style={{ marginTop: 4 }}>{s.detail}</div>}
              {s.quote && <blockquote className="quote">&ldquo;{s.quote}&rdquo;</blockquote>}
              <Cites cite={s.cite} />
            </div>))}</div>
          : <Empty title="No strengths proven yet" body="Strengths appear once a challenge, interview or project shows level 2 or more." action={<Link className="btn" href="/l/challenge">Take a challenge</Link>} />}
      </section>

      <section>
        <h2>Patterns we see</h2>
        <p className="muted sub">Habits across your interviews, challenges, projects and applications.</p>
        {d.patterns.length
          ? <div className="fb-list">{d.patterns.map(p => (
            <div key={p.id} className={'card fb-item fb-pat ' + p.tone}>
              <div className="ttl">{p.text}</div>
              {p.tip && <div className="tip"><b>{p.tone === 'good' ? 'Keep it: ' : 'Try: '}</b>{p.tip}</div>}
              <Cites cite={p.cite} />
            </div>))}</div>
          : <div className="note">Not enough answers yet to see a pattern. Two or more interview answers or tasks are needed.</div>}
      </section>

      <section>
        <h2>By source</h2>
        <div className="fb-tabs" role="tablist">
          {TABS.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={'chip' + (tab === k ? ' on' : '')} onClick={() => setTab(k)}>{l} <i>{counts[k]}</i></button>)}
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
