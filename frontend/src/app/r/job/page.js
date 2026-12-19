'use client'
// Applicants for one job, ranked by verified proof. Toggle shows how a keyword ATS would have ranked them.
// Blind first screen: codes only. The name is revealed once the recruiter shortlists.
import { Suspense, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { api, store } from '@/lib/api'
import { Empty, Icon, SkelCard } from '@/components/ui'
import { REC } from '@/components/Screening'
import { BANDS, Meter, STAGE_NAMES, TrustChip } from '@/components/recruit/Trust'
import '@/components/recruit/recruit.css'

const RECS = [['shortlist', 'Shortlist'], ['review', 'Review'], ['not_yet', 'Not yet']]

function bestProject(items) {
  if (!items?.length) return null
  return [...items].sort((a, b) => (b.score || 0) - (a.score || 0))[0]
}

function Row({ a, i, sort, isNew }) {
  const r = a.report, rec = REC[r.recommendation] || REC.not_yet
  const met = r.skills.rows.filter(s => s.status === 'met').length
  const bp = bestProject(r.projects.items), band = bp && (BANDS[bp.band] || ['', bp.band])
  const certs = r.certificates.items, certOk = certs.filter(c => c.band === 'verified').length
  const iv = r.interview
  return (
    <Link href={`/r/applicant?id=${a.id}`} className="rx-tr">
      <span className="rx-rank">{i + 1}<small>{sort === 'proof' ? `kw #${a.keyword_rank}` : `proof #${a.proof_rank}`}</small></span>
      <span className="rx-who">
        <b>{a.revealed ? a.name : a.code}{isNew && <span className="rx-new">new</span>}</b>
        <span className="muted">{a.revealed ? <>{a.code}, revealed at shortlist</> : <><Icon n="lock" size={12} /> name revealed at shortlist</>}</span>
        <span className={'tag ' + rec[0]} style={{ alignSelf: 'flex-start', marginTop: 4 }}>{rec[1]}</span>
      </span>
      <span className="rx-num"><span className="rx-lbl">Proof</span><b>{r.proof_score}</b><small>proof /100</small><Meter value={r.proof_score} /></span>
      <span className="rx-cell"><span className="rx-lbl">Trust</span><TrustChip t={r.trust} /></span>
      <span className="rx-num"><span className="rx-lbl">Skills</span><b>{met}/{r.skills.rows.length}</b><small>skills proven</small></span>
      <span className="rx-cell"><span className="rx-lbl">Projects</span>{bp ? <><span className={'rx-band ' + band[0]}>{band[1]}</span><div className="muted">{r.projects.items.length} checked{bp.defense != null ? `, defended ${bp.defense}/4` : ''}</div></> : <span className="muted">None added</span>}</span>
      <span className="rx-cell"><span className="rx-lbl">Certificates</span>{certs.length ? <><b>{certOk}/{certs.length}</b> <span className="muted">confirmed</span></> : <span className="muted">None</span>}</span>
      <span className="rx-cell"><span className="rx-lbl">Interview</span>{iv.done ? <><b>{iv.score}</b><span className="muted">/100</span> <div className={'rx-risk ' + iv.risk}>integrity {iv.risk}</div></> : <span className="muted">Not taken</span>}</span>
      <span className="rx-num dim"><span className="rx-lbl">Keywords</span><b>{r.keyword.score}%</b><small>not used</small></span>
      <span className="rx-cell rx-stagecell"><span className="rx-lbl">Stage</span><span className="rx-stage">{STAGE_NAMES[a.stage] || a.stage}</span></span>
    </Link>
  )
}

function Job() {
  const id = useSearchParams().get('id')
  const [d, setD] = useState(null), [sort, setSort] = useState('proof'), [err, setErr] = useState('')
  const [stage, setStage] = useState('all'), [rec, setRec] = useState('all'), [seen, setSeen] = useState(null)
  useEffect(() => {   // remember the last visit so new applicants stand out
    const k = 'seen_' + id
    setSeen(store.get(k) || '')
    store.set(k, new Date().toISOString())
  }, [id])
  useEffect(() => { api.applicants(id, sort).then(setD).catch(e => setErr(e.message)) }, [id, sort])
  const list = useMemo(() => (d?.applicants || []).filter(a => (stage === 'all' || a.stage === stage) && (rec === 'all' || a.report.recommendation === rec)), [d, stage, rec])
  if (!d) return err ? <Empty title="Could not load" body={err} /> : <><SkelCard /><SkelCard /></>
  const { job, applicants } = d
  const flips = applicants.filter(a => Math.abs(a.proof_rank - a.keyword_rank) >= 2).length
  const count = s => applicants.filter(a => a.stage === s).length
  const rcount = s => applicants.filter(a => a.report.recommendation === s).length
  return (
    <div className="rx-wide">
      <Link href="/r/jobs" className="rx-back"><Icon n="back" size={16} /> Jobs</Link>
      <h1 style={{ marginTop: 6 }}>{job.title}</h1>
      <p className="rx-sub">{job.location || 'Any location'}. Needs {job.skills.map(s => `${s.name} ${s.min_level}+`).join(', ')}.</p>

      <div className="rx-bar">
        <div className="seg">
          <button className={sort === 'proof' ? 'on' : ''} onClick={() => setSort('proof')}>Ranked by proof</button>
          <button className={sort === 'keyword' ? 'on' : ''} onClick={() => setSort('keyword')}>How a keyword ATS ranks</button>
        </div>
        <span className="muted" style={{ fontSize: 13 }}><Icon n="lock" size={13} /> Blind first screen. Names show once you shortlist.</span>
      </div>
      {sort === 'keyword' && <p className="note"><b>This is the old way.</b> A keyword ATS sorts by how many of the job post's words the resume repeats. Keyword-stuffed resumes rise, self-taught people with proof sink. ProofPath does not use this order.</p>}
      <div className="rx-bar">
        <div className="rx-filter"><span>Stage</span>
          <button className={'rx-pill' + (stage === 'all' ? ' on' : '')} onClick={() => setStage('all')}>All<small>{applicants.length}</small></button>
          {Object.entries(STAGE_NAMES).filter(([k]) => count(k)).map(([k, l]) => <button key={k} className={'rx-pill' + (stage === k ? ' on' : '')} onClick={() => setStage(k)}>{l}<small>{count(k)}</small></button>)}
        </div>
        <div className="rx-filter"><span>Verdict</span>
          <button className={'rx-pill' + (rec === 'all' ? ' on' : '')} onClick={() => setRec('all')}>All</button>
          {RECS.map(([k, l]) => <button key={k} className={'rx-pill' + (rec === k ? ' on' : '')} onClick={() => setRec(k)}>{l}<small>{rcount(k)}</small></button>)}
        </div>
      </div>

      {applicants.length === 0 && <Empty title="No applicants yet" body="Learners see this job in their feed and Jobs tab. Each application arrives already verified." />}
      {applicants.length > 0 && list.length === 0 && <Empty title="Nobody matches these filters" body="Clear a filter to see everyone." />}
      {list.length > 0 && <div className="rx-table" role="table" aria-label="Applicants">
        <div className="rx-tr rx-th" role="row">
          <span>#</span><span>Candidate</span><span>Proof</span><span>Trust</span><span>Skills proven</span><span>Projects</span><span>Certificates</span><span>Interview</span>
          <span title="Keyword match, not used for ranking">Keyword match, not used</span><span>Stage</span>
        </div>
        {list.map((a, i) => <Row key={a.id} a={a} i={i} sort={sort} isNew={seen !== null && seen !== '' && a.created_at > seen} />)}
      </div>}

      {applicants.length > 1 && <div className="rx-ats">
        <div className="card">
          <div className="kicker">Proof vs keywords</div>
          <p style={{ margin: '4px 0 0' }}>{flips} of {applicants.length} applicants move two or more places when ranked by proof instead of keywords.
            Keyword match is shown for contrast only and never changes the order.</p>
        </div>
      </div>}
    </div>
  )
}
export default function Page() { return <Suspense><Job /></Suspense> }
