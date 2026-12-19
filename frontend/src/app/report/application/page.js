'use client'
// Printable application report for the recruiter who owns the job: /report/application?id=app_...
// Same blind rule as the dossier: a code until shortlist.
import { Suspense, useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { api } from '@/lib/api'
import { Guard } from '@/lib/auth'
import { Bars, ReportFrame, fmtDate } from '@/components/report/Report'

const REC = { shortlist: 'shortlist', review: 'review', not_yet: 'not yet' }
const BAND = { verified: 'verified', needs_defense: 'needs defense', unverified: 'unverified' }

function Body() {
  const id = useSearchParams().get('id')
  const [d, setD] = useState(null), [err, setErr] = useState('')
  useEffect(() => { if (id) api.application(id).then(setD).catch(e => setErr(e.message)) }, [id])
  if (!id) return <p className="muted">No application id.</p>
  if (err) return <p className="bad-t">{err}</p>
  if (!d) return <div className="skel" style={{ height: 320 }} />
  const r = d.report || {}, t = d.trust, iv = d.interview || {}
  const rows = r.skills?.rows || []
  return (
    <ReportFrame kind="Application report, recruiter copy" title={`${d.revealed ? d.name : d.code} for ${d.job.title}`}
      meta={<>{d.job.org} · applied {fmtDate(d.created_at)} · stage {d.stage} · rank {d.rank.proof} of {d.rank.of} by proof ({d.rank.keyword} by keywords)</>}
      big={r.proof_score} bigLabel="proof score / 100">
      <div className="rp-grid" style={{ marginTop: 12 }}>
        <div className="rp-stat"><b>{REC[r.recommendation] || r.recommendation}</b><small>screening</small></div>
        <div className="rp-stat"><b>{t?.score ?? '-'}</b><small>trust / 100{t?.band ? `, ${t.band}` : ''}</small></div>
        <div className="rp-stat"><b>{r.skills?.score ?? '-'}</b><small>skills / 100</small></div>
        <div className="rp-stat"><b>{iv.done ? iv.score : '-'}</b><small>interview / 100</small></div>
      </div>
      {r.why?.length > 0 && <><h2>Why this score</h2><ul>{r.why.map((w, i) => <li key={i}>{w}</li>)}</ul></>}

      <h2>Trust breakdown</h2>
      {t ? <>
        <Bars rows={t.factors.map(f => ({ label: f.name, value: f.points ?? 0, max: f.max, text: f.points == null ? 'no data' : `${f.points}/${f.max}` }))} />
        <ul>{t.factors.map(f => <li key={f.key}><b>{f.name}:</b> {f.reason}</li>)}</ul>
        <p className="rp-cite">{t.formula} {t.note}</p>
      </> : <p>No trust data.</p>}

      <h2>Skills against the job</h2>
      {rows.length ? <table><thead><tr><th>Skill</th><th>Needed</th><th>Proven</th><th>Status</th><th>Claimed</th></tr></thead>
        <tbody>{rows.map(s => <tr key={s.skill_id}><td>{s.name}</td><td>{s.min_level}</td><td>{s.proven_level ?? '-'}</td><td className={s.status === 'met' ? 'rp-ok' : 'rp-no'}>{s.status}</td><td>{s.claimed ? 'yes' : 'no'}</td></tr>)}</tbody></table> : <p>No skills listed.</p>}

      <h2>Projects and certificates</h2>
      {[...(r.projects?.items || []), ...(r.certificates?.items || [])].length ? <table><thead><tr><th>Kind</th><th>Band</th><th>Score</th><th>Checks passed</th></tr></thead>
        <tbody>{[...(r.projects?.items || []), ...(r.certificates?.items || [])].map((p, i) => (
          <tr key={i}><td>{p.kind}{p.defense != null ? `, defended ${p.defense}/4` : ''}</td><td>{BAND[p.band] || p.band}</td><td>{p.score ?? '-'}</td>
            <td>{(p.checks || []).filter(c => c.ok).length} of {(p.checks || []).length}</td></tr>))}</tbody></table> : <p>None submitted.</p>}

      <h2>Interview</h2>
      {iv.done ? <>
        <p>Score {iv.score}/100, integrity {iv.risk}{iv.for_this_job ? ', taken for this job' : ''}.</p>
        {(iv.turns || []).map((x, i) => (
          <div key={i} className="rp-item"><div className="top"><h3>Answer {i + 1}</h3><b>{x.score}/4</b></div>
            <div className="q">{x.q}</div><p className="a">{x.a}</p>{x.reason && <p className="rp-cite" style={{ margin: 0 }}>Rubric: {x.reason}</p>}</div>))}
      </> : <p>Not taken yet.</p>}

      {r.next_steps?.length > 0 && <><h2>What would raise this candidate</h2><ul>{r.next_steps.map((x, i) => <li key={i}>{x}</li>)}</ul></>}
      <h2>Integrity note</h2>
      <p>Integrity and trust signals show what to look at more closely. They never reject anyone: a person decides.</p>
    </ReportFrame>
  )
}

export default function ApplicationReport() {
  return <Guard role="recruiter"><Suspense fallback={null}><Body /></Suspense></Guard>
}
