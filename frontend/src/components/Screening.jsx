'use client'
// One application's verification report: the same view for the learner (what to fix) and the recruiter (why this rank).
import Link from 'next/link'
import { Icon, LevelDots } from '@/components/ui'
import Trust from '@/components/recruit/Trust'

export const REC = { shortlist: ['ok', 'Shortlist'], review: ['ac', 'Review'], not_yet: ['', 'Not yet'] }
const BAND = { verified: ['ok', 'Verified'], needs_defense: ['ac', 'Needs defense'], unverified: ['bad', 'Not verified'] }

export function Steps({ steps }) {
  return <ol className="vsteps">{steps.map(s => (
    <li key={s.name} className={s.ok ? 'ok' : s.ok === false ? 'bad' : ''}>
      <span className="dot"><Icon n={s.ok ? 'tick' : s.ok === false ? 'x' : 'help'} size={13} /></span>
      <div><b>{s.name}</b><div className="muted">{s.detail}</div></div>
    </li>))}</ol>
}

export function Bar({ label, value, hint }) {
  return <div className="mbar"><div className="spread"><span>{label}</span><b>{value}</b></div>
    <div className="mbar-t"><i style={{ width: `${Math.max(2, value)}%` }} /></div>{hint && <div className="muted" style={{ fontSize: 13 }}>{hint}</div>}</div>
}

export default function Screening({ r, learner }) {
  const rec = REC[r.recommendation] || REC.not_yet
  return (
    <div className="screen">
      <div className="screen-head">
        <div><div className="big2">{r.proof_score}</div><div className="muted">proof score out of 100</div></div>
        <span className={'tag ' + rec[0]}>{rec[1]}</span>
      </div>
      <Steps steps={r.steps} />
      <div className="sec"><h3>Why</h3></div>
      <ul className="why">{r.why.map((w, i) => <li key={i}>{w}</li>)}</ul>
      {learner && r.next_steps?.length > 0 && <><div className="sec"><h3>Raise your score</h3></div>
        <ul className="why">{r.next_steps.map((w, i) => <li key={i}>{w}</li>)}</ul></>}

      {r.trust && <><div className="sec"><h3>Trust</h3><span className="muted">{learner ? 'what a recruiter sees' : 'is the evidence honest'}</span></div>
        <Trust t={r.trust} learner={learner} /></>}

      <div className="sec"><h3>Score breakdown</h3><span className="muted">weights 50, 25, 10, 15</span></div>
      <Bar label="Skills proven" value={r.skills.score} />
      <Bar label="Projects verified" value={r.projects.score} />
      <Bar label="Certificates" value={r.certificates.score} />
      <Bar label="AI interview" value={r.interview.score} hint={r.interview.done ? `Integrity ${r.interview.risk}. Never auto-rejected.` : 'Not taken yet'} />
      <div className="kw-note">Keyword match {r.keyword.score}%. Shown for comparison only: a keyword ATS ranks on this number alone. Here it does not count.</div>

      <div className="sec"><h3>Required skills</h3></div>
      <div className="card" style={{ padding: '4px 16px' }}>{r.skills.rows.map(s => (
        <div key={s.skill_id} className="claim">
          <span style={{ flex: 1 }}>{s.name}{s.claimed && <span className="muted" style={{ fontSize: 13 }}> (on resume)</span>}</span>
          <LevelDots level={s.proven_level || 0} need={s.min_level} />
          <span className={'tag ' + (s.status === 'met' ? 'ok' : s.status === 'below' ? 'ac' : '')}>{s.status === 'met' ? 'Proven' : s.status === 'below' ? 'Below need' : 'Not proven'}</span>
          {learner && s.status !== 'met' && <Link className="btn sm" href={`/l/challenge?skill=${s.skill_id}`}>Prove</Link>}
        </div>))}</div>

      {r.projects.items.length > 0 && <><div className="sec"><h3>Projects</h3></div>
        {r.projects.items.map((p, k) => <div key={k} className="card">
          <div className="spread"><b>{p.kind}</b><span className={'tag ' + (BAND[p.band] || ['', ''])[0]}>{(BAND[p.band] || ['', p.band])[1]} {p.score}/100</span></div>
          <div className="muted" style={{ fontSize: 14, margin: '4px 0 8px' }}>{p.defense != null ? `Defended ${p.defense}/4` : 'Not defended yet'}{p.relevant ? ', uses skills this job needs' : ''}</div>
          <div className="row">{p.checks.map(c => <span key={c.name} title={`Checked by ${c.by}`} className={'tag ' + (c.ok ? 'ok' : c.ok === null ? '' : 'bad')}><Icon n={c.ok ? 'tick' : c.ok === null ? 'help' : 'x'} size={12} /> {c.name}</span>)}</div>
        </div>)}</>}

      {r.certificates.items.length > 0 && <><div className="sec"><h3>Certificates</h3></div>
        {r.certificates.items.map((p, k) => <div key={k} className="card">
          <div className="spread"><b>{p.title}</b><span className={'tag ' + (BAND[p.band] || ['', ''])[0]}>{(BAND[p.band] || ['', p.band])[1]} {p.score}/100</span></div>
          <div className="muted" style={{ fontSize: 14, margin: '4px 0 8px' }}>{p.kind}{p.issuer ? `, ${p.issuer}` : ''}</div>
          <div className="row">{p.checks.map(c => <span key={c.name} title={`Checked by ${c.by}`} className={'tag ' + (c.ok ? 'ok' : c.ok === null ? '' : 'bad')}><Icon n={c.ok ? 'tick' : c.ok === null ? 'help' : 'x'} size={12} /> {c.name}</span>)}</div>
        </div>)}</>}
    </div>
  )
}
