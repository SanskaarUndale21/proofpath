// Set up the learner: name, role, hours, connectivity. Owner: P4.
import { useContext, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, store } from '../api'
import { LangCtx, useT } from '../i18n'
import { Icon, ErrorBox, useAsync, Skeleton } from '../ui'

const NETS = [['patchy', 'netPatchy', 'netPatchyD'], ['daily data limit', 'netLimit', 'netLimitD'], ['stable', 'netStable', 'netStableD']]

export default function Onboard() {
  const t = useT(), nav = useNavigate(), { lang } = useContext(LangCtx)
  const meta = useAsync(() => api.meta(), [])
  const prev = store.get('learner')
  const [f, setF] = useState({ display_name: prev?.display_name || '', target_role: prev?.target_role || 'J04', weekly_hours: prev?.weekly_hours || 6, connectivity: prev?.connectivity || 'patchy' })
  const [busy, setBusy] = useState(false), [err, setErr] = useState(null)
  const set = (k, v) => setF(x => ({ ...x, [k]: v }))
  const roles = meta.data?.roles || []
  const skillName = id => meta.data?.skills.find(s => s.id === id)?.name || id
  const role = roles.find(r => r.role_id === f.target_role)

  async function go(e) {
    e.preventDefault(); setBusy(true); setErr(null)
    try {
      const { learner_id } = await api.newLearner({ ...f, display_name: f.display_name.trim(), weekly_hours: +f.weekly_hours, lang })
      store.set('learner', { learner_id, ...f, lang })
      const s = await api.start({ learner_id, role_id: f.target_role, lang })
      store.set('session', s); store.del('profile'); store.del('cred_id'); store.del('task_i')
      Object.keys(localStorage).filter(k => k.startsWith('pp_task_')).forEach(k => localStorage.removeItem(k))
      nav('/assess')
    } catch (e2) { setErr(e2); setBusy(false) }
  }

  return (
    <form className="narrow page-in" onSubmit={go}>
      <div className="page-head"><span className="eyebrow">1 / 4</span><h1 style={{ marginTop: 8 }}>{t('onbTitle')}</h1><p>{t('onbSub')}</p></div>
      <div className="card">
        <label className="field"><span>{t('name')}</span>
          <input type="text" required maxLength={40} autoComplete="given-name" value={f.display_name} placeholder={t('namePh')} onChange={e => set('display_name', e.target.value)} /></label>

        <div className="field" role="radiogroup" aria-label={t('role')}>
          <span className="label">{t('role')}</span>
          {meta.loading ? <div className="stack"><Skeleton h={52} /><Skeleton h={52} /><Skeleton h={52} /></div> :
            meta.error ? <ErrorBox error={meta.error} onRetry={meta.reload} /> :
            <div className="role-list">{roles.map(r => (
              <button type="button" key={r.role_id} role="radio" aria-checked={f.target_role === r.role_id} className="role-opt" onClick={() => set('target_role', r.role_id)}>
                <span className="dot"><Icon n="check" /></span>{r.title}</button>))}</div>}
          {role && <div style={{ marginTop: 12 }}><div className="tiny muted" style={{ marginBottom: 6 }}>{t('needs')}</div>
            <div className="req-list">{role.required_skills.map(s => <span className="badge" key={s.skill_id}>{skillName(s.skill_id)} · {s.min_level}+</span>)}</div></div>}
        </div>

        <div className="field">
          <span className="label">{t('hours')}</span>
          <div className="row between"><span className="hours-val">{f.weekly_hours} <small>{t('hrs')}</small></span></div>
          <input type="range" min="1" max="30" value={f.weekly_hours} onChange={e => set('weekly_hours', e.target.value)} aria-label={t('hours')} />
        </div>

        <div className="field" role="radiogroup" aria-label={t('net')}>
          <span className="label">{t('net')}</span>
          <div className="net-opts">{NETS.map(([v, k, d]) => (
            <button type="button" key={v} role="radio" aria-checked={f.connectivity === v} className="net-opt" onClick={() => set('connectivity', v)}>
              <Icon n="wifi" size={20} />{t(k)}<small>{t(d)}</small></button>))}</div>
        </div>

        <p className="small muted row" style={{ marginBottom: 14 }}><Icon n="mic" size={16} /><span>{t('langNote')} <b>{t(lang)}</b>. {t('timeNote')}</span></p>
        {err && <div className="err-box" role="alert" style={{ marginBottom: 12 }}><Icon n="alert" /><span>{t('errorD')}</span></div>}
        <button className="btn block" disabled={!f.display_name.trim() || busy || !roles.length}>{busy ? <><span className="spin" />{t('starting')}</> : <>{t('start')}<Icon n="arrow" /></>}</button>
      </div>
    </form>
  )
}
