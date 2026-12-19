// Skill levels with WHY. Owner: P4.
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, store } from '../api'
import { useT } from '../i18n'

export default function Results() {
  const t = useT(), me = store.get('learner')
  const [p, setP] = useState(store.get('profile'))
  const [open, setOpen] = useState(null)
  useEffect(() => { if (me) api.profile(me.learner_id).then(setP) }, [])
  if (!p) return <p>{t('loading')}</p>
  return (
    <>
      <h1>{t('results')}</h1>
      {p.skills.map(s => (
        <div className="card" key={s.skill_id} onClick={() => setOpen(open === s.skill_id ? null : s.skill_id)}>
          <div className="row"><b>{s.skill}</b><span style={{ textAlign: 'right' }}><span className="lvl">{s.level}</span></span></div>
          <div className="muted">{t('why')} ({s.confidence})</div>
          {open === s.skill_id && s.why.map((e, i) => (
            <div key={i} style={{ marginTop: 8 }}>
              <div>{e.source}: {e.detail}</div>
              {e.quotes.map(q => <div key={q} className="muted">"{q}"</div>)}
            </div>
          ))}
        </div>
      ))}
      <Link className="btn" to="/roadmap">{t('roadmap')}</Link>
      <Link className="btn ghost" to="/credential">{t('getCred')}</Link>
    </>
  )
}
