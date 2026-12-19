'use client'
// Printable interview report: /report/interview?id=iv_... (the learner, or the recruiter whose application it belongs to).
import { Suspense, useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { api } from '@/lib/api'
import { Guard } from '@/lib/auth'
import { useLang } from '@/lib/i18n'
import { Actions, Bars, Cite, ReportFrame, fmtDate } from '@/components/report/Report'

const CAT = { warmup: 'Warm-up', job: 'Job', resume: 'Resume', project: 'Project', behaviour: 'Behaviour', wrap: 'Wrap-up' }
const RISK = { clear: 'clear: no signals worth a look', review: 'review: a few focus signals, a person should look', high: 'high: many focus signals, a person must review' }

function Body() {
  const id = useSearchParams().get('id'), { lang } = useLang()
  const [d, setD] = useState(null), [err, setErr] = useState('')
  useEffect(() => { if (id) api.interviewReport(id, lang).then(setD).catch(e => setErr(e.message)) }, [id, lang])
  if (!id) return <p className="muted">No interview id.</p>
  if (err) return <p className="bad-t">{err}</p>
  if (!d) return <div className="skel" style={{ height: 320 }} />
  const learner = d.viewer === 'learner'
  return (
    <ReportFrame kind={learner ? 'Interview report' : 'Interview report, recruiter copy'}
      title={d.job?.title ? `${d.job.title}${d.job.org ? `, ${d.job.org}` : ''}` : d.role}
      meta={<>{learner ? 'Your AI interview' : `Candidate ${d.who}`} on {fmtDate(d.date)} · {d.answers.length} answers · {d.status === 'done' ? 'finished' : 'not finished'}</>}
      big={d.overall} bigLabel="overall / 100">
      {learner && d.headline && <p className="rp-lead">{d.headline}</p>}

      <h2>Scores by category</h2>
      {d.categories.length ? <Bars rows={d.categories.map(c => ({ label: c.label || CAT[c.cat] || c.cat, value: c.score, max: 4 }))} /> : <p>No category scores yet.</p>}
      {d.criteria.length > 0 && <>
        <h3 style={{ marginTop: 12 }}>Rubric parts across answers</h3>
        <Bars rows={d.criteria.map(c => ({ label: c.name, value: c.met, max: c.of, text: `${c.met} of ${c.of}` }))} />
      </>}
      <p className="rp-cite" style={{ marginTop: 6 }}>{d.scoring_note}</p>

      {d.application && <>
        <h2>Application</h2>
        <div className="rp-grid">
          <div className="rp-stat"><b>{d.application.proof_score}</b><small>proof score / 100</small></div>
          <div className="rp-stat"><b>{d.application.trust?.score ?? '-'}</b><small>trust / 100</small></div>
          <div className="rp-stat"><b>{d.application.stage}</b><small>stage</small></div>
        </div>
        {d.application.trust?.factors && <Bars rows={d.application.trust.factors.filter(f => f.points != null).map(f => ({ label: f.name, value: f.points, max: f.max }))} />}
        <ul>{d.application.why.map((w, i) => <li key={i}>{w}</li>)}</ul>
      </>}

      {learner && d.strengths?.length > 0 && <>
        <h2>Strengths</h2>
        {d.strengths.map((s, i) => <div key={i} className="rp-item"><h3>{s.title}</h3>{s.quote && <p className="a">&ldquo;{s.quote}&rdquo;</p>}<Cite cite={s.cite} /></div>)}
      </>}
      {learner && d.patterns?.length > 0 && <>
        <h2>Patterns</h2>
        <ul>{d.patterns.map(p => <li key={p.id}>{p.text} {p.tip && <i>Try: {p.tip}</i>}</li>)}</ul>
      </>}
      {learner && <><h2>Next 3 actions</h2><Actions list={d.actions} /></>}

      <h2>Every answer, with the rubric result</h2>
      {d.answers.map(a => (
        <div key={a.n} className="rp-item">
          <div className="top"><h3>Answer {a.n}{a.cat ? ` · ${CAT[a.cat] || a.cat}` : ''}{a.kind && a.kind !== 'main' ? ` · follow-up` : ''}</h3><b>{a.score}/4</b></div>
          <div className="q">{a.question}</div>
          <p className="a">{a.answer || <i>no answer</i>}</p>
          {a.rubric.length > 0 && <div className="rp-crit">{a.rubric.map(r => <span key={r.name} className={r.ok ? 'rp-ok' : 'rp-no'}>{r.ok ? 'Yes' : 'No'}: {r.name}</span>)}</div>}
          {a.reason && <p className="rp-cite" style={{ margin: '4px 0 0' }}>Rubric: {a.reason}</p>}
          {a.tip && <p style={{ margin: '4px 0 0' }}><b>Tip:</b> {a.tip}</p>}
        </div>))}

      <h2>Integrity note</h2>
      <p>{d.integrity ? <>Risk <b>{RISK[d.integrity.risk] || d.integrity.risk}</b> ({d.integrity.points} points).{Object.keys(d.integrity.signals).length > 0 && ` Signals: ${Object.entries(d.integrity.signals).map(([k, v]) => `${k.replace(/_/g, ' ')} ${v}`).join(', ')}.`}</> : 'No proctoring signals were recorded.'} {d.integrity_note}</p>
    </ReportFrame>
  )
}

export default function InterviewReport() {
  return <Guard><Suspense fallback={null}><Body /></Suspense></Guard>
}
