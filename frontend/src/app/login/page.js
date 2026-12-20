'use client'
import { useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { api, getMeta } from '@/lib/api'
import { useLang, useT } from '@/lib/i18n'
import { useAuth } from '@/lib/auth'

export default function Login() {
  const t = useT(), { lang } = useLang()
  const q = useSearchParams(), router = useRouter()
  const { signIn } = useAuth()
  const [as, setAs] = useState(q.get('as') === 'recruiter' ? 'recruiter' : 'learner')
  const [mode, setMode] = useState('login')
  const [roles, setRoles] = useState([])
  const [f, setF] = useState({ handle: '', pin: '', display_name: '', target_role: 'J01', weekly_hours: 6, connectivity: 'patchy', org: '' })
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  useEffect(() => { getMeta().then(m => setRoles(m.roles)) }, [])
  const set = k => e => setF({ ...f, [k]: e.target.value })

  async function go(handle = f.handle, pin = f.pin) {
    setBusy(true); setErr('')
    try {
      const r = mode === 'register' && handle === f.handle
        ? await api.register({ ...f, role: as, lang, weekly_hours: +f.weekly_hours })
        : await api.login({ handle, pin })
      const u = await signIn(r.token, r.user)
      router.push(u.role === 'recruiter' ? '/r' : mode === 'register' ? '/l/verify-me?next=/l' : '/l')
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  const demo = as === 'learner' ? [['asha', 'Asha, Tier 3, Kannada, basic phone'], ['imran', 'Imran, self-taught, English']]
    : [['rao', 'Mr Rao, 40-person software firm'], ['menon', 'Dr Menon, college placement cell']]

  return (
    <div className="narrow">
      <div className="tabs" style={{ marginBottom: 18 }}>
        <button className={as === 'learner' ? 'on' : ''} onClick={() => setAs('learner')}>{t('imLearner')}</button>
        <button className={as === 'recruiter' ? 'on' : ''} onClick={() => setAs('recruiter')}>{t('imRecruiter')}</button>
      </div>
      <h1>{mode === 'login' ? t('login') : t('register')}</h1>
      <div className="card">
        <label>{t('handle')}</label>
        <input value={f.handle} onChange={set('handle')} autoCapitalize="none" autoComplete="username" />
        <label>{t('pin')}</label>
        <input value={f.pin} onChange={set('pin')} type="password" inputMode="numeric" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
        {mode === 'register' && as === 'learner' && <>
          <label>{t('name')}</label><input value={f.display_name} onChange={set('display_name')} maxLength={40} />
          <label>{t('role')}</label>
          <select value={f.target_role} onChange={set('target_role')}>{roles.map(r => <option key={r.role_id} value={r.role_id}>{r.title}</option>)}</select>
          <div className="row">
            <div style={{ flex: 1 }}><label>{t('hours')}</label><input type="number" min="1" max="60" value={f.weekly_hours} onChange={set('weekly_hours')} /></div>
            <div style={{ flex: 1 }}><label>{t('net')}</label>
              <select value={f.connectivity} onChange={set('connectivity')}>
                <option value="patchy">patchy</option><option value="daily data limit">daily data limit</option><option value="stable">stable</option>
              </select></div>
          </div>
          <div className="note">No email, no college, no marks asked. Ever.</div>
        </>}
        {mode === 'register' && as === 'recruiter' && <><label>{t('org')}</label><input value={f.org} onChange={set('org')} /></>}
        {err && <p className="bad-t">{err}</p>}
        <button className="btn block" style={{ marginTop: 10 }} disabled={busy || !f.handle || f.pin.length < 4} onClick={() => go()}>
          {busy ? t('loading') : mode === 'login' ? t('login') : t('register')}</button>
        <p className="muted" style={{ textAlign: 'center' }}>
          <a href="#" onClick={e => { e.preventDefault(); setMode(mode === 'login' ? 'register' : 'login') }}>
            {mode === 'login' ? t('register') : t('login')}</a></p>
      </div>
      <div className="card">
        <div className="kicker">{t('tryDemo')}</div>
        {demo.map(([h, d]) => <button key={h} className="opt" disabled={busy} onClick={() => go(h, '1234')}>
          <b>{h}</b> <span className="muted"> {d}</span></button>)}
        <div className="note">Demo accounts use mock data from the organiser kit.</div>
      </div>
    </div>
  )
}
