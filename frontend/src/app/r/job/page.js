'use client'
// Applicants for one job, ranked by verified proof. Toggle shows how a keyword ATS would have ranked them.
import { Suspense, useEffect, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { api } from '@/lib/api'
import { Empty, Icon, Sheet, SkelCard, useUI } from '@/components/ui'
import Screening, { REC } from '@/components/Screening'

const STAGES = [['shortlisted', 'Shortlist'], ['interview', 'Interview'], ['offer', 'Offer'], ['hired', 'Hired'], ['not_now', 'Not now']]

function Job() {
  const id = useSearchParams().get('id')
  const { toast } = useUI()
  const [d, setD] = useState(null), [sort, setSort] = useState('proof'), [open, setOpen] = useState(null), [err, setErr] = useState('')
  const load = () => api.applicants(id, sort).then(setD).catch(e => setErr(e.message))
  useEffect(() => { load() }, [id, sort])
  async function stage(a, s) { await api.appStage(a.id, s); toast('Moved'); setOpen(null); load() }
  if (!d) return err ? <Empty title="Could not load" body={err} /> : <><SkelCard /><SkelCard /></>
  const { job, applicants } = d
  const flips = applicants.filter(a => Math.abs(a.proof_rank - a.keyword_rank) >= 2).length
  return (
    <>
      <Link href="/r/jobs" className="muted"><Icon n="back" size={16} /> Jobs</Link>
      <h1 style={{ marginTop: 6 }}>{job.title}</h1>
      <p className="muted" style={{ marginTop: -8 }}>{job.location || 'Any location'}. Needs {job.skills.map(s => `${s.name} ${s.min_level}+`).join(', ')}.</p>
      <div className="seg">
        <button className={sort === 'proof' ? 'on' : ''} onClick={() => setSort('proof')}>Ranked by proof</button>
        <button className={sort === 'keyword' ? 'on' : ''} onClick={() => setSort('keyword')}>How a keyword ATS ranks</button>
      </div>
      {applicants.length > 1 && <p className="note">{flips} of {applicants.length} applicants move two or more places when ranked by proof instead of keywords. Names stay hidden until you shortlist.</p>}
      {applicants.length === 0 && <Empty title="No applicants yet" body="Learners see this job in their Jobs tab. Each application arrives already verified." />}
      <div className="apptable">
        {applicants.map((a, i) => {
          const r = a.report, rec = REC[r.recommendation]
          return <button key={a.id} className="approw" onClick={() => setOpen(a)}>
            <span className="rank">{i + 1}</span>
            <span className="who"><b>{a.code}</b><span className="muted">{a.stage.replace('_', ' ')}</span></span>
            <span className="num"><b>{r.proof_score}</b><small>proof</small></span>
            <span className="num dim"><b>{r.keyword.score}%</b><small>keywords</small></span>
            <span className="cells">{r.steps.map(s => <i key={s.name} title={`${s.name}: ${s.detail}`} className={s.ok ? 'ok' : s.ok === false ? 'bad' : ''} />)}</span>
            <span className={'tag ' + rec[0]}>{rec[1]}</span>
          </button>
        })}
      </div>
      <Sheet open={!!open} onClose={() => setOpen(null)} title="Applicant">
        {open && <><h2 style={{ marginTop: 0 }}>{open.code}</h2>
          <p className="muted" style={{ marginTop: -8 }}>Rank {open.proof_rank} by proof, {open.keyword_rank} by keywords. <Link href={`/r/candidate?id=${open.learner_id}`}>Full blind profile</Link></p>
          <div className="row" style={{ marginBottom: 12 }}>{STAGES.map(([k, l]) => <button key={k} className={'btn sm ' + (open.stage === k ? '' : 'ghost')} onClick={() => stage(open, k)}>{l}</button>)}</div>
          <Screening r={open.report} /></>}
      </Sheet>
    </>
  )
}
export default function Page() { return <Suspense><Job /></Suspense> }
