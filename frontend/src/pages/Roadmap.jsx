// Gap table + weekly plan. Owner: P4 (data from P3).
import { useEffect, useState } from 'react'
import { api, store } from '../api'
import { useT } from '../i18n'

export default function Roadmap() {
  const t = useT(), me = store.get('learner')
  const [gap, setGap] = useState(null), [rm, setRm] = useState(null)
  useEffect(() => { if (me) { api.gap(me.learner_id).then(setGap); api.roadmap(me.learner_id).then(setRm) } }, [])
  if (!gap || !rm) return <p>{t('loading')}</p>
  return (
    <>
      <h1>{t('gap')}: {gap.ready_pct}%</h1>
      <table><tbody>
        <tr><th>Skill</th><th>Have</th><th>Need</th><th></th></tr>
        {gap.rows.map(r => <tr key={r.skill_id} className={r.status === 'met' ? 'ok' : ''}>
          <td>{r.skill}{r.prereq_of.length ? ' (first)' : ''}</td><td>{r.have}</td><td>{r.need}</td><td>{r.status}</td></tr>)}
      </tbody></table>
      <h2>{t('roadmap')}</h2>
      {rm.weeks.map(w => (
        <div className="card" key={w.week}>
          <b>{t('week')} {w.week}</b> <span className="muted">{w.minutes} min</span>
          {w.items.map(i => <div key={i.resource_id + i.skill_id}>{i.title} <span className="muted">({i.minutes} min, {i.why})</span></div>)}
          <div className="muted">Checkpoint: {w.checkpoint}</div>
        </div>
      ))}
    </>
  )
}
