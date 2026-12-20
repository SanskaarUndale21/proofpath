'use client'
// Forgot password: ask for the email, Supabase sends a reset link back to this page; the link signs the person in
// for recovery (PASSWORD_RECOVERY), then they set a new password here.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useT } from '@/lib/i18n'
import { homeFor, useAuth } from '@/lib/auth'
import { authErrorKey, resetUrl, supabase, supabaseReady } from '@/lib/supabase'
import '@/components/account/account.css'

export default function ResetPassword() {
  const t = useT(), router = useRouter()
  const { syncSupabase } = useAuth()
  const [stage, setStage] = useState('ask')   // ask | sent | set
  const [email, setEmail] = useState(''), [p1, setP1] = useState(''), [p2, setP2] = useState('')
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  useEffect(() => {
    const sb = supabase()
    if (!sb) return
    const { data } = sb.auth.onAuthStateChange(ev => { if (ev === 'PASSWORD_RECOVERY') setStage('set') })
    if (/[?&](code|type=recovery)/.test(location.search + location.hash)) {
      sb.auth.getSession().then(({ data: d }) => { if (d?.session) setStage('set') })
    }
    return () => data?.subscription?.unsubscribe()
  }, [])
  async function ask(e) {
    e.preventDefault(); setErr(''); setBusy(true)
    const { error } = await supabase().auth.resetPasswordForEmail(email.trim(), { redirectTo: resetUrl() })
    setBusy(false)
    if (error) setErr(t(authErrorKey(error))); else setStage('sent')
  }
  async function save(e) {
    e.preventDefault(); setErr('')
    if (p1.length < 8) return setErr(t('au.err.weak'))
    if (p1 !== p2) return setErr(t('au.rs.mismatch'))
    setBusy(true)
    const { error } = await supabase().auth.updateUser({ password: p1 })
    if (error) { setBusy(false); return setErr(t(authErrorKey(error))) }
    const r = await syncSupabase().catch(() => ({}))
    setBusy(false)
    router.replace(r.needsOnboarding ? '/onboarding' : r.user ? homeFor(r.user.role) : '/login')
  }
  if (!supabaseReady()) return <div className="au-wrap"><div className="au-card"><p className="au-note">{t('au.off')}</p><Link href="/login" className="au-link">{t('au.cb.back')}</Link></div></div>
  return (
    <div className="au-wrap">
      <div className="au-card">
        {stage === 'set' ? <form onSubmit={save}>
          <div className="au-head"><h1>{t('au.rs.newT')}</h1></div>
          {err && <p className="au-err" role="alert">{err}</p>}
          <label className="au-field"><span>{t('au.passwordNew')}</span><input type="password" value={p1} onChange={e => setP1(e.target.value)} autoComplete="new-password" /></label>
          <label className="au-field"><span>{t('au.rs.confirm')}</span><input type="password" value={p2} onChange={e => setP2(e.target.value)} autoComplete="new-password" /></label>
          <button className="au-btn" disabled={busy || !p1 || !p2}>{busy ? t('au.working') : t('au.rs.save')}</button>
        </form> : <form onSubmit={ask}>
          <div className="au-head"><h1>{t('au.rs.title')}</h1><p>{t('au.rs.sub')}</p></div>
          {stage === 'sent' && <p className="au-ok" role="status">{t('au.rs.sent', { email: email.trim() })}</p>}
          {err && <p className="au-err" role="alert">{err}</p>}
          <label className="au-field"><span>{t('au.email')}</span><input type="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" inputMode="email" autoCapitalize="none" /></label>
          <button className="au-btn" disabled={busy || !email.includes('@')}>{busy ? t('au.working') : t('au.rs.send')}</button>
          <div className="au-links"><Link href="/login">{t('au.cb.back')}</Link></div>
        </form>}
      </div>
    </div>
  )
}
