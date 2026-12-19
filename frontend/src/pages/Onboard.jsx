import { useEffect, useState, useContext } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, store } from '../api'
import { LangCtx, useT } from '../i18n'

export default function Onboard() {
  const t = useT(), nav = useNavigate(), { lang } = useContext(LangCtx)
  const [roles, setRoles] = useState([])
  const [f, setF] = useState({ display_name: '', target_role: 'J01', weekly_hours: 6, connectivity: 'patchy' })
  const [busy, setBusy] = useState(false)
  useEffect(() => { api.meta().then(m => setRoles(m.roles)) }, [])
  const set = k => e => setF({ ...f, [k]: e.target.value })

  async function go() {
    setBusy(true)
    const { learner_id } = await api.newLearner({ ...f, weekly_hours: +f.weekly_hours, lang })
    store.set('learner', { learner_id, ...f, lang })
    const s = await api.start({ learner_id, role_id: f.target_role, lang })
    store.set('session', s)
    nav('/assess')
  }

  return (
    <div className="card">
      <label>{t('name')}</label>
      <input value={f.display_name} onChange={set('display_name')} maxLength={40} />
      <label>{t('role')}</label>
      <select value={f.target_role} onChange={set('target_role')}>
        {roles.map(r => <option key={r.role_id} value={r.role_id}>{r.title}</option>)}
      </select>
      <div className="row">
        <div><label>{t('hours')}</label><input type="number" min="1" max="60" value={f.weekly_hours} onChange={set('weekly_hours')} /></div>
        <div><label>{t('net')}</label>
          <select value={f.connectivity} onChange={set('connectivity')}>
            <option value="patchy">patchy</option><option value="daily data limit">daily data limit</option><option value="stable">stable</option>
          </select></div>
      </div>
      <button className="btn" disabled={!f.display_name || busy} onClick={go}>{busy ? t('loading') : t('start')}</button>
    </div>
  )
}
