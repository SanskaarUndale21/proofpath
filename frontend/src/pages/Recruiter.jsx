// Blind search by proven ability. Owner: P4 (ranking by P2).
import { useEffect, useState } from 'react'
import { api } from '../api'
import { useT } from '../i18n'

export default function Recruiter() {
  const t = useT()
  const [qs, setQs] = useState([]), [need, setNeed] = useState(''), [res, setRes] = useState(null), [meta, setMeta] = useState(null)
  useEffect(() => { api.queries().then(setQs); api.meta().then(setMeta) }, [])
  const name = id => meta?.skills.find(s => s.id === id)?.name || id
  async function go(text = need) { setNeed(text); setRes(await api.search({ need_text: text, blind: true })) }
  return (
    <>
      <h1>{t('recruiter')}</h1>
      <div>{qs.map(q => <span key={q.query_id} className="chip" onClick={() => go(q.need)}>{q.query_id}</span>)}</div>
      <textarea value={need} onChange={e => setNeed(e.target.value)} style={{ minHeight: 70 }} />
      <button className="btn" onClick={() => go()}>{t('search')}</button>
      {res && <>
        <p className="muted">Looking for: {res.parsed.skills.map(s => `${name(s.skill_id)} ${s.min_level}+`).join(', ') || 'nothing parsed'} {res.parsed.languages.join(', ')}</p>
        {res.results.map(c => (
          <div className="card" key={c.learner_id}>
            <div className="row"><b>{c.alias}</b><span style={{ textAlign: 'right' }}>{Math.round(c.match * 100)}%</span></div>
            {c.skills.map(s => <span key={s.skill_id} className="muted">{name(s.skill_id)} <span className="lvl">{s.min_level}</span> </span>)}
          </div>
        ))}
      </>}
    </>
  )
}
