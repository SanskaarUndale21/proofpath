'use client'
// Printable resume for the recruiter: /report/resume?app=app_...  The copy the candidate applied with, identity hidden
// while the review is blind, each claim checked against proof. Package B.
import { Suspense, useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { Guard } from '@/lib/auth'
import { useT } from '@/lib/i18n'
import { ReportFrame } from '@/components/report/Report'
import { dossier } from '@/lib/api_dossier'
import { Redacted } from '@/components/recruit/dossier/parts'

function Body() {
  const id = useSearchParams().get('app')
  const t = useT()
  const [d, setD] = useState(null), [err, setErr] = useState('')
  useEffect(() => { if (id) dossier.get(id).then(setD).catch(e => setErr(e.message)) }, [id])
  if (!id) return <p className="muted">{t('rd.noId')}</p>
  if (err) return <p className="bad-t">{err}</p>
  if (!d) return <div className="skel" style={{ height: 320 }} />
  const r = d.resume, who = d.blind ? t('r.blind.alias', { a: d.app.alias }) : d.name
  return (
    <ReportFrame kind={t('rd.rp.kind')} title={t('rd.rp.title', { who, job: d.job.title })}
      meta={t('rd.rp.meta', { org: d.job.org, d: t.date(r.snapshot_at), c: r.cycle })} big={`${r.summary.proven}/${r.summary.total}`} bigLabel={t('rd.rp.big')}>
      {r.redacted && <p className="rp-cite">{t('rd.r.blindNote')}</p>}
      {r.sections.map((s, i) => (
        <div key={i}>
          {s.title ? <h2>{s.title}</h2> : null}
          {s.lines.map((l, k) => <p key={k} style={{ margin: '0 0 4px', whiteSpace: 'pre-wrap', fontWeight: !s.title && k === 0 ? 800 : 400, fontSize: !s.title && k === 0 ? 20 : undefined }}>
            <Redacted text={l.text} /></p>)}
        </div>))}
      <h2>{t('rd.r.claims')}</h2>
      {r.claims.length ? <table><thead><tr><th>{t('rd.rp.skill')}</th><th>{t('rd.rp.claimed')}</th><th>{t('rd.rp.proven')}</th><th>{t('rd.rp.status')}</th></tr></thead>
        <tbody>{r.claims.map(c => <tr key={c.skill_id}><td>{c.skill}</td><td>{c.claimed_level}</td><td>{c.proven_level ?? '-'}</td>
          <td className={c.status === 'proven' ? 'rp-ok' : 'rp-no'}>{t('rd.cl.' + c.status)}</td></tr>)}</tbody></table> : <p>{t('rd.r.noClaims')}</p>}
      {r.later_versions?.length > 0 && <p className="rp-cite">{t('rd.r.later', { n: r.later_versions.length })}</p>}
      <p className="rp-cite">{t('rd.rp.foot')}</p>
    </ReportFrame>
  )
}

export default function ResumeReport() {
  return <Guard role="recruiter"><Suspense fallback={null}><Body /></Suspense></Guard>
}
