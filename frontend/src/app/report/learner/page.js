'use client'
// Printable learner report: everything on /l/feedback on paper. /report/learner
import { useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { Guard, useAuth } from '@/lib/auth'
import { useLang } from '@/lib/i18n'
import { Actions, Bars, Cite, ReportFrame, fmtDate } from '@/components/report/Report'

const BAND = { verified: 'verified', needs_defense: 'needs defense', unverified: 'unverified' }

function Body() {
  const { user } = useAuth()
  const { lang } = useLang()
  const [d, setD] = useState(null), [err, setErr] = useState('')
  useEffect(() => { api.coach(user.learner_id, { lang }).then(setD).catch(e => setErr(e.message)) }, [user.learner_id, lang])
  if (err) return <p className="bad-t">{err}</p>
  if (!d) return <div className="skel" style={{ height: 320 }} />
  const proofs = [...d.hackathons.map(p => ({ ...p, k: 'Hackathon' })), ...d.projects.map(p => ({ ...p, k: 'Project' })), ...d.certificates.map(p => ({ ...p, k: 'Certificate' }))]
  const flagged = d.interviews.filter(i => i.integrity && i.integrity !== 'clear')
  return (
    <ReportFrame kind="Learner feedback report" title={user.learner?.display_name || 'Your report'}
      meta={<>Target role: {d.role.title} · {d.met} of {d.required} skills met · {fmtDate(d.at)}</>} big={`${d.ready_pct}%`} bigLabel="job ready">
      <p className="rp-lead">{d.headline}</p>

      <h2>Next 3 actions</h2>
      <Actions list={d.actions} />

      <h2>Skills (challenges and quizzes)</h2>
      {d.challenges.length ? <Bars rows={d.challenges.map(c => ({ label: c.skill, value: c.level, max: c.need || 4, text: c.need != null ? `L${c.level} of ${c.need}` : `L${c.level}` }))} /> : <p>No challenge taken yet.</p>}
      {d.challenges.filter(c => c.went_wrong.length).slice(0, 6).map(c => (
        <div key={c.skill_id} className="rp-item"><h3>{c.skill}</h3>
          {c.went_right.length > 0 && <p style={{ margin: 0 }}><span className="rp-ok">Right:</span> {c.went_right.join(' ')}</p>}
          <p style={{ margin: 0 }}><span className="rp-no">Fix:</span> {c.went_wrong.join(' ')} <b>Next:</b> {c.next}</p><Cite cite={c.cite} /></div>))}

      <h2>Strengths</h2>
      {d.strengths.length ? d.strengths.map((s, i) => <div key={i} className="rp-item"><h3>{s.title}</h3>{s.detail && <p style={{ margin: 0 }}>{s.detail}</p>}{s.quote && <p className="a">&ldquo;{s.quote}&rdquo;</p>}<Cite cite={s.cite} /></div>)
        : <p>No strengths proven yet.</p>}

      <h2>Patterns</h2>
      {d.patterns.length ? d.patterns.map(p => <div key={p.id} className="rp-item"><h3>{p.text}</h3>{p.tip && <p style={{ margin: 0 }}><b>Try:</b> {p.tip}</p>}<Cite cite={p.cite} /></div>)
        : <p>Not enough answers yet to see a pattern.</p>}

      <h2>Interviews</h2>
      {d.interviews.length ? <table><thead><tr><th>Date</th><th>Score</th><th>Answers</th><th>Weakest habit</th><th>Integrity</th></tr></thead>
        <tbody>{d.interviews.map(iv => <tr key={iv.id}><td>{iv.date}{iv.status !== 'done' ? ' (not finished)' : ''}</td><td>{iv.score ?? '-'}/4</td><td>{iv.answers}</td><td>{iv.weakest.text || '-'}</td><td>{iv.integrity || '-'}</td></tr>)}</tbody></table>
        : <p>No interview yet.</p>}

      <h2>Projects, hackathons and certificates</h2>
      {proofs.length ? proofs.map(p => (
        <div key={p.id} className="rp-item"><div className="top"><h3>{p.k}: {p.name}</h3><b>{p.score ?? '-'}/100</b></div>
          <p style={{ margin: 0 }}>{p.kind}, {BAND[p.band] || p.band}{p.defense != null ? `, defended ${p.defense}/4` : ''}{p.k === 'Certificate' ? (p.confirmed_at_issuer ? ', confirmed at the issuer' : ', not confirmed at the issuer') : ''}</p>
          {p.how_to_raise.length > 0 && <p style={{ margin: 0 }}><b>To raise it:</b> {p.how_to_raise.slice(0, 2).join(' ')}</p>}</div>))
        : <p>None added yet.</p>}

      <h2>Applications</h2>
      {d.applications.length ? <table><thead><tr><th>Job</th><th>Stage</th><th>Proof</th><th>One thing to move forward</th></tr></thead>
        <tbody>{d.applications.map(a => <tr key={a.id}><td>{a.job.title}{a.job.org ? `, ${a.job.org}` : ''}</td><td>{a.stage}</td><td>{a.proof_score ?? '-'}</td><td>{a.one_thing}{a.recruiter ? ` (recruiter: ${a.recruiter.decision}${a.recruiter.note ? `, "${a.recruiter.note}"` : ''})` : ''}</td></tr>)}</tbody></table>
        : <p>No applications yet.</p>}

      <h2>Integrity note</h2>
      <p>{flagged.length ? `${flagged.length} interview(s) had focus signals marked for review.` : 'No interview had integrity signals worth a look.'} Signals inform a person; they never fail anyone automatically.</p>
    </ReportFrame>
  )
}

export default function LearnerReport() { return <Guard role="learner"><Body /></Guard> }
