'use client'
// Printable application report for the recruiter who owns the job: /report/application?id=app_...
// Same blind rule as the dossier: a code until shortlist.
import { Suspense, useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { api } from '@/lib/api'
import { Guard } from '@/lib/auth'
import { Bars, ReportFrame } from '@/components/report/Report'
import { useT } from '@/lib/i18n'
import { tps } from '@/components/feedback/Feedback'
import { PrintIntegrity } from '@/components/integrity/Timeline'

const tk = (t, pre, v) => (v != null && t.has(pre + v) ? t(pre + v) : v)

function Body() {
  const id = useSearchParams().get('id')
  const T = useT()
  const [d, setD] = useState(null), [err, setErr] = useState('')
  useEffect(() => { if (id) api.application(id).then(setD).catch(e => setErr(e.message)) }, [id])
  if (!id) return <p className="muted">{T('report.noAppId')}</p>
  if (err) return <p className="bad-t">{err}</p>
  if (!d) return <div className="skel" style={{ height: 320 }} />
  const r = d.report || {}, t = d.trust, iv = d.interview || {}
  const rows = r.skills?.rows || []
  return (
    <ReportFrame kind={T('report.a.kind')} title={T('report.a.title', { who: d.revealed ? d.name : d.code, job: d.job.title })}
      meta={T('report.a.meta', { org: d.job.org, date: T.date(d.created_at), stage: tk(T, 'c.stage.', d.stage), r: d.rank.proof, of: d.rank.of, k: d.rank.keyword })}
      big={r.proof_score} bigLabel={T('report.proofScore')}>
      <div className="rp-grid" style={{ marginTop: 12 }}>
        <div className="rp-stat"><b>{tk(T, 'fb.rec.', r.recommendation)}</b><small>{T('report.screening')}</small></div>
        <div className="rp-stat"><b>{t?.score ?? '-'}</b><small>{T('report.trust')}{t?.band ? `, ${T.p(t.band)}` : ''}</small></div>
        <div className="rp-stat"><b>{r.skills?.score ?? '-'}</b><small>{T('report.skills100')}</small></div>
        <div className="rp-stat"><b>{iv.done ? iv.score : '-'}</b><small>{T('report.iv100')}</small></div>
      </div>
      {r.why?.length > 0 && <><h2>{T('fb.whyScore')}</h2><ul>{r.why.map((w, i) => <li key={i}>{tps(T, w)}</li>)}</ul></>}

      <h2>{T('report.trustHead')}</h2>
      {t ? <>
        <Bars rows={t.factors.map(f => ({ label: T.p(f.name), value: f.points ?? 0, max: f.max, text: f.points == null ? T('report.noData') : `${f.points}/${f.max}` }))} />
        <ul>{t.factors.map(f => <li key={f.key}><b>{T.p(f.name)}:</b> {tps(T, f.reason)}</li>)}</ul>
        <p className="rp-cite">{tps(T, t.formula)} {tps(T, t.note)}</p>
      </> : <p>{T('report.noTrust')}</p>}

      <h2>{T('report.skillsVsJob')}</h2>
      {rows.length ? <table><thead><tr><th>{T('report.th.skill')}</th><th>{T('report.th.needed')}</th><th>{T('report.th.proven')}</th><th>{T('report.th.status')}</th><th>{T('report.th.claimed')}</th></tr></thead>
        <tbody>{rows.map(s => <tr key={s.skill_id}><td>{s.name}</td><td>{s.min_level}</td><td>{s.proven_level ?? '-'}</td><td className={s.status === 'met' ? 'rp-ok' : 'rp-no'}>{tk(T, 'report.st.', s.status)}</td><td>{s.claimed ? T('c.yes') : T('c.no')}</td></tr>)}</tbody></table> : <p>{T('report.noSkills')}</p>}

      <h2>{T('report.projCerts')}</h2>
      {[...(r.projects?.items || []), ...(r.certificates?.items || [])].length ? <table><thead><tr><th>{T('report.th.kind')}</th><th>{T('report.th.band')}</th><th>{T('report.th.score')}</th><th>{T('report.th.checks')}</th></tr></thead>
        <tbody>{[...(r.projects?.items || []), ...(r.certificates?.items || [])].map((p, i) => (
          <tr key={i}><td>{T.p(p.kind)}{p.defense != null ? `, ${T('fb.defended', { n: p.defense })}` : ''}</td><td>{tk(T, 'fb.band.', p.band)}</td><td>{p.score ?? '-'}</td>
            <td>{T('c.of', { a: (p.checks || []).filter(c => c.ok).length, b: (p.checks || []).length })}</td></tr>))}</tbody></table> : <p>{T('report.noneSubmitted')}</p>}

      <h2>{T('report.interview')}</h2>
      {iv.done ? <>
        <p>{T('report.ivLine', { s: iv.score, r: tk(T, 'fb.risk.', iv.risk) })}{iv.for_this_job ? T('report.forJob') : ''}.</p>
        {(iv.turns || []).map((x, i) => (
          <div key={i} className="rp-item"><div className="top"><h3>{T('report.answerN', { n: i + 1 })}</h3><b>{x.score}/4</b></div>
            <div className="q">{x.q}</div><p className="a">{x.a}</p>{x.reason && <p className="rp-cite" style={{ margin: 0 }}>{T('report.rubric', { r: x.reason })}</p>}</div>))}
      </> : <p>{T('report.notTaken')}</p>}

      {r.next_steps?.length > 0 && <><h2>{T('report.raise')}</h2><ul>{r.next_steps.map((x, i) => <li key={i}>{tps(T, x)}</li>)}</ul></>}
      <h2>{T('report.integrityHead')}</h2>
      <p>{T('report.a.integrity')}</p>
      <h3>{T('ig.title')}</h3>
      <PrintIntegrity aid={id} />
    </ReportFrame>
  )
}

export default function ApplicationReport() {
  return <Guard role="recruiter"><Suspense fallback={null}><Body /></Suspense></Guard>
}
