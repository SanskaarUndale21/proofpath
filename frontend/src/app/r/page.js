'use client'
// Recruiter search: describe the job, see blind candidates ranked by proven ability.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { api, getMeta, skillName } from '@/lib/api'
import { useT } from '@/lib/i18n'
import { useAuth } from '@/lib/auth'
import { Lvl } from '@/components/Viz'

export default function Recruiter() {
  const t = useT()
  const { user } = useAuth()
  const [qs, setQs] = useState([]), [need, setNeed] = useState(''), [res, setRes] = useState(null), [meta, setMeta] = useState(null)
  const [busy, setBusy] = useState(false), [sl, setSl] = useState([])
  useEffect(() => { api.queries().then(setQs); getMeta().then(setMeta); api.shortlist().then(setSl) }, [])
  async function go(text = need) {
    setNeed(text); setBusy(true)
    try { setRes(await api.search({ need_text: text, blind: true, limit: 20 })) } finally { setBusy(false) }
  }
  return (
    <>
      <div className="kicker">{user.org || 'Recruiter'}</div>
      <h1>Who can actually do the job?</h1>
      <div className="card hot">
        <textarea style={{ minHeight: 80 }} value={need} onChange={e => setNeed(e.target.value)} placeholder="e.g. Junior developer, Python and SQL, can explain in Kannada" />
        <button className="btn block" disabled={!need.trim() || busy} onClick={() => go()}>{busy ? t('loading') : t('search')}</button>
        <div style={{ marginTop: 8 }}>{qs.map(q => <button key={q.query_id} className="chip" onClick={() => go(q.need)} title={q.need}>{q.query_id} · {q.need.slice(0, 34)}…</button>)}</div>
      </div>
      {sl.length > 0 && <div className="note">shortlisted: {sl.map(id => <Link key={id} href={`/r/candidate?id=${id}`} style={{ marginRight: 8 }}>{id}</Link>)}</div>}

      {res && <>
        <div className="row" style={{ margin: '14px 0' }}>
          <span className="muted">We read this as:</span>
          {res.parsed.skills.map(s => <span key={s.skill_id} className="tag ac">{skillName(meta, s.skill_id)} ≥ {s.min_level}</span>)}
          {res.parsed.languages.map(l => <span key={l} className="tag">{l}</span>)}
        </div>
        {res.no_proof_yet_for?.length > 0 && <div className="note">no one has proof yet for: {res.no_proof_yet_for.map(s => skillName(meta, s)).join(', ')}. listed candidates may still be fine, ask in interview</div>}
        <div className="note">blind by default: no names, colleges, marks or gender. ranked only by proven level and language</div>
        {res.results.length === 0 && <div className="card">No one has proven these skills yet.</div>}
        <div className="grid">
          {res.results.map(c => (
            <Link key={c.learner_id} href={`/r/candidate?id=${c.learner_id}`} className="card" style={{ color: 'inherit', textDecoration: 'none' }}>
              <div className="spread"><b>{c.alias}</b><span className="big" style={{ fontSize: 26, color: 'var(--ac)' }}>{Math.round(c.match * 100)}%</span></div>
              {c.skills.map(s => <div key={s.skill_id} className="spread" style={{ padding: '4px 0' }}>
                <span className={s.met ? '' : 'muted'}>{s.met ? '✓' : '·'} {skillName(meta, s.skill_id)}</span><span><Lvl v={s.level} /> <span className="note">/{s.min_level}</span></span></div>)}
              <div className="row" style={{ marginTop: 6 }}>
                {c.languages.map(l => <span key={l} className="tag">{l}</span>)}
                {c.growth > 0 && <span className="tag ok">↑ +{c.growth} {t('growth')}</span>}
                {c.credential_id && <span className="tag ac">signed</span>}
              </div>
            </Link>
          ))}
        </div>
      </>}
    </>
  )
}
