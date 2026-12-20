'use client'
// Accounts: "Sign in" / "Create account" with email + password (Supabase Auth), forgot password, a clear "check your
// email" state with resend, then onboarding. Demo accounts (handle + PIN, server flag DEMO_LOGIN) sit in a small
// secondary section below. Without Supabase keys the forms still render with a clear "not configured yet" message.
import { useContext, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { api, getMeta } from '@/lib/api'
import { account } from '@/lib/api_account'
import { LangCtx, useT } from '@/lib/i18n'
import { homeFor, useAuth } from '@/lib/auth'
import { authErrorKey, callbackUrl, supabase, supabaseReady } from '@/lib/supabase'
import { Icon } from '@/components/ui'
import '@/components/account/account.css'

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const ROLES = [['learner', 'user'], ['recruiter', 'brief'], ['institution', 'landmark']]

// 0..4: length, mixed case, digits, symbols
function strength(p) {
  if (!p) return 0
  let s = p.length >= 8 ? 1 : 0
  if (p.length >= 12) s++
  if (/[a-z]/.test(p) && /[A-Z]/.test(p)) s++
  if (/\d/.test(p) && /[^A-Za-z0-9]/.test(p)) s++
  return p.length < 8 ? 0 : Math.min(4, s)
}

export default function Login() {
  const t = useT()
  const { lang } = useContext(LangCtx)
  const q = useSearchParams(), router = useRouter()
  const next = q.get('next') || ''
  const { user, ready, pending, signIn } = useAuth()
  const [cfg, setCfg] = useState(null)
  const [mode, setMode] = useState(q.get('mode') === 'signup' ? 'up' : 'in')
  const [f, setF] = useState({ name: '', email: '', password: '', role: q.get('as') === 'recruiter' ? 'recruiter' : 'learner', lang })
  const [sent, setSent] = useState('')
  const [err, setErr] = useState(''), [busy, setBusy] = useState(''), [info, setInfo] = useState('')
  const [showDemo, setShowDemo] = useState(false)
  const on = supabaseReady() && cfg?.supabase !== false
  useEffect(() => { account.config().then(setCfg).catch(() => setCfg({ supabase: false, demo_login: true, pin_signup: false })) }, [])
  useEffect(() => { setF(x => ({ ...x, lang })) }, [lang])
  useEffect(() => {
    if (!ready) return
    if (user) router.replace(next || homeFor(user.role))
    else if (pending) router.replace('/onboarding')
  }, [ready, user, pending])
  const set = k => e => setF({ ...f, [k]: e.target.value })
  const sw = m => { setMode(m); setErr(''); setInfo('') }
  const st = strength(f.password)

  async function submit(e) {
    e.preventDefault()
    if (!on) return setErr(t('au.notConfigured'))
    if (!EMAIL.test(f.email.trim())) return setErr(t('au.err.email'))
    if (mode === 'up' && !f.name.trim()) return setErr(t('au.err.name'))
    if (mode === 'up' && f.password.length < 8) return setErr(t('au.err.weak'))
    setErr(''); setBusy('email')
    const sb = supabase()
    try {
      if (mode === 'in') {
        const { error } = await sb.auth.signInWithPassword({ email: f.email.trim(), password: f.password })
        if (error) throw error
        router.replace('/auth/callback' + (next ? `?next=${encodeURIComponent(next)}` : ''))
      } else {
        const { data, error } = await sb.auth.signUp({ email: f.email.trim(), password: f.password,
          options: { emailRedirectTo: callbackUrl(next), data: { full_name: f.name.trim(), role: f.role, lang: f.lang } } })
        if (error) throw error
        if (data?.session) router.replace('/auth/callback')   // project without email confirmation
        else if (data?.user && !data.user.identities?.length) setErr(t('au.err.exists'))
        else setSent(f.email.trim())
      }
    } catch (x) {
      const k = authErrorKey(x)
      setErr(t(k))
      if (k === 'au.err.unconfirmed') setSent(f.email.trim())
    } finally { setBusy('') }
  }
  async function resend() {
    setBusy('resend'); setErr(''); setInfo('')
    const { error } = await supabase().auth.resend({ type: 'signup', email: sent, options: { emailRedirectTo: callbackUrl(next) } })
    setBusy(''); if (error) setErr(t(authErrorKey(error))); else setInfo(t('au.resent'))
  }
  async function demo(handle) {
    setErr(''); setBusy(handle)
    try {
      const r = await api.login({ handle, pin: '1234' })
      const u = await signIn(r.token, r.user)
      router.push(next || homeFor(u.role))
    } catch (x) { setErr(t.p(x.message)) } finally { setBusy('') }
  }

  if (sent) return (
    <div className="au-wrap">
      <div className="au-card au-mail">
        <span className="au-ic"><Icon n="send" size={22} /></span>
        <div className="au-head"><h1>{t('au.checkMail')}</h1><p>{t('au.checkMailB', { email: sent })}</p></div>
        <p className="au-note" style={{ margin: '0 0 16px' }}>{t('au.checkMailTip')}</p>
        {info && <p className="au-ok" role="status">{info}</p>}
        {err && <p className="au-err" role="alert">{err}</p>}
        <button className="au-btn ghost" disabled={!!busy} onClick={resend}>{busy ? t('au.working') : t('au.resend')}</button>
        <div className="au-links" style={{ justifyContent: 'center' }}>
          <button onClick={() => { setSent(''); sw('in') }}>{t('au.backToIn')}</button>
          <button onClick={() => { setSent(''); sw('up') }}>{t('au.useOther')}</button>
        </div>
      </div>
    </div>
  )

  return (
    <div className="au-wrap">
      <div className="au-card">
        <div className="au-tabs" role="tablist">
          <button role="tab" aria-selected={mode === 'in'} className={mode === 'in' ? 'on' : ''} onClick={() => sw('in')}>{t('au.signIn')}</button>
          <button role="tab" aria-selected={mode === 'up'} className={mode === 'up' ? 'on' : ''} onClick={() => sw('up')}>{t('au.signUp')}</button>
        </div>
        <div className="au-head">
          <h1>{mode === 'in' ? t('au.title.in') : t('au.title.up')}</h1>
          <p>{mode === 'in' ? t('au.sub.in') : t('au.sub.up')}</p>
        </div>
        {cfg && !on && <p className="au-warn" role="status"><Icon n="alert" size={16} /> {t('au.notConfigured')}</p>}
        {err && <p className="au-err" role="alert">{err}</p>}
        <form onSubmit={submit} noValidate>
          {mode === 'up' && <>
            <fieldset className="au-fs">
              <legend>{t('au.ob.who')}</legend>
              <div className="au-roles compact" role="radiogroup">
                {ROLES.map(([r, ic]) => (
                  <button type="button" key={r} role="radio" aria-checked={f.role === r} className={'au-role' + (f.role === r ? ' on' : '')} onClick={() => setF({ ...f, role: r })}>
                    <span className="au-ric"><Icon n={ic} size={18} /></span><span><b>{t('au.ob.' + r)}</b><small>{t('au.ob.' + r + 'B')}</small></span>
                  </button>))}
              </div>
            </fieldset>
            <label className="au-field"><span>{t(f.role === 'learner' ? 'au.ob.name' : 'au.ob.nameWork')}</span>
              <input value={f.name} onChange={set('name')} autoComplete="name" maxLength={60} /></label>
          </>}
          <label className="au-field"><span>{t('au.email')}</span>
            <input type="email" value={f.email} onChange={set('email')} autoComplete="email" inputMode="email" autoCapitalize="none" /></label>
          <label className="au-field"><span>{mode === 'in' ? t('au.password') : t('au.passwordNew')}</span>
            <input type="password" value={f.password} onChange={set('password')} autoComplete={mode === 'in' ? 'current-password' : 'new-password'} /></label>
          {mode === 'up' && f.password && (
            <div className="au-meter" aria-live="polite">
              <div className="au-bars">{[1, 2, 3, 4].map(i => <i key={i} className={i <= st ? 's' + st : ''} />)}</div>
              <span>{t('au.pw.' + st)}</span>
            </div>)}
          {mode === 'up' && (
            <label className="au-field"><span>{t('au.ob.lang')}</span>
              <select value={f.lang} onChange={set('lang')}><option value="en">English</option><option value="hi">हिन्दी</option><option value="kn">ಕನ್ನಡ</option></select></label>)}
          {mode === 'in' && <div className="au-links" style={{ margin: '-4px 0 14px', justifyContent: 'flex-end' }}><Link href="/reset-password">{t('au.forgot')}</Link></div>}
          <button className="au-btn" type="submit" disabled={!!busy || !on || !f.email || !f.password || (mode === 'up' && !f.name.trim())}>
            {busy === 'email' ? t('au.working') : mode === 'in' ? t('au.signIn') : t('au.signUp')}</button>
        </form>
        <div className="au-links" style={{ justifyContent: 'center' }}>
          <button onClick={() => sw(mode === 'in' ? 'up' : 'in')}>{mode === 'in' ? t('au.toUp') : t('au.toIn')}</button>
        </div>
        {mode === 'up' && <p className="au-legal">{t('au.legalPre')} <Link href="/terms">{t('au.terms')}</Link> {t('au.and')} <Link href="/privacy">{t('au.privacy')}</Link>.</p>}
        {cfg?.pin_signup && !on && <PinForm onDone={async r => { const u = await signIn(r.token, r.user); router.push(next || homeFor(u.role)) }} />}
      </div>

      {cfg?.demo_login !== false && (
        <section className="au-demo" aria-labelledby="au-demo-h">
          <button className="au-demo-toggle" aria-expanded={showDemo} onClick={() => setShowDemo(!showDemo)} id="au-demo-h">
            <span>{t('au.demoT')}</span><small>{t('au.demoB')}</small><Icon n={showDemo ? 'x' : 'next'} size={16} />
          </button>
          {showDemo && <>
            <h3>{t('au.demoLearner')}</h3>
            <div className="au-demo-list">
              {[['asha', 'login.demo.asha'], ['imran', 'login.demo.imran']].map(([h, k]) => (
                <button key={h} className="au-demo-btn" disabled={!!busy} onClick={() => demo(h)}><b>{h}</b><span>{busy === h ? t('au.working') : t(k)}</span></button>))}
            </div>
            <h3>{t('au.demoRecruiter')}</h3>
            <div className="au-demo-list">
              {[['rao', 'login.demo.rao'], ['menon', 'login.demo.menon']].map(([h, k]) => (
                <button key={h} className="au-demo-btn" disabled={!!busy} onClick={() => demo(h)}><b>{h}</b><span>{busy === h ? t('au.working') : t(k)}</span></button>))}
            </div>
            <p className="au-note">{t('login.demoNote')}</p>
          </>}
        </section>
      )}
    </div>
  )
}

// Handle + PIN accounts, only when the server allows PIN sign-up (offline / local runs without Supabase keys).
function PinForm({ onDone }) {
  const t = useT(), { lang } = useContext(LangCtx)
  const [mode, setMode] = useState('login'), [roles, setRoles] = useState([])
  const [f, setF] = useState({ handle: '', pin: '', display_name: '', target_role: 'J01', role: 'learner' })
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  useEffect(() => { getMeta().then(m => setRoles(m.roles)).catch(() => {}) }, [])
  const set = k => e => setF({ ...f, [k]: e.target.value })
  async function go(e) {
    e.preventDefault(); setBusy(true); setErr('')
    try {
      onDone(mode === 'login' ? await api.login({ handle: f.handle, pin: f.pin })
        : await api.register({ ...f, lang, weekly_hours: 6, connectivity: 'patchy' }))
    } catch (x) { setErr(t.p(x.message)) } finally { setBusy(false) }
  }
  return (
    <details className="au-pin">
      <summary>{t('au.pinT')}</summary>
      <form onSubmit={go}>
        {mode === 'register' && <div className="au-seg" role="radiogroup">
          {['learner', 'recruiter'].map(r => <button type="button" key={r} role="radio" aria-checked={f.role === r} className={f.role === r ? 'on' : ''} onClick={() => setF({ ...f, role: r })}>{t(r === 'learner' ? 'imLearner' : 'imRecruiter')}</button>)}
        </div>}
        <label className="au-field"><span>{t('handle')}</span><input value={f.handle} onChange={set('handle')} autoCapitalize="none" autoComplete="username" /></label>
        <label className="au-field"><span>{t('pin')}</span><input value={f.pin} onChange={set('pin')} type="password" inputMode="numeric" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} /></label>
        {mode === 'register' && f.role === 'learner' && <>
          <label className="au-field"><span>{t('au.ob.name')}</span><input value={f.display_name} onChange={set('display_name')} maxLength={40} /></label>
          <label className="au-field"><span>{t('au.ob.job')}</span>
            <select value={f.target_role} onChange={set('target_role')}>{roles.map(r => <option key={r.role_id} value={r.role_id}>{r.title}</option>)}</select></label>
        </>}
        {err && <p className="au-err" role="alert">{err}</p>}
        <button className="au-btn ghost" type="submit" disabled={busy || !f.handle || f.pin.length < 4}>{busy ? t('au.working') : mode === 'login' ? t('login') : t('register')}</button>
        <div className="au-links"><button type="button" onClick={() => setMode(mode === 'login' ? 'register' : 'login')}>{mode === 'login' ? t('register') : t('login')}</button></div>
      </form>
    </details>
  )
}
