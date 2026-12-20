'use client'
// First sign-in after email sign-up: choose a role, name, language; learners pick the job they want; recruiters and
// colleges create their organisation or join one with an invite code. Creates the app account (POST /api/auth/onboard).
import { useContext, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { getMeta } from '@/lib/api'
import { account } from '@/lib/api_account'
import { LangCtx, useT } from '@/lib/i18n'
import { homeFor, useAuth } from '@/lib/auth'
import { Icon } from '@/components/ui'
import '@/components/account/account.css'

const ROLES = [['learner', 'user'], ['recruiter', 'brief'], ['institution', 'landmark']]

export default function Onboarding() {
  const t = useT(), router = useRouter(), q = useSearchParams()
  const { lang, setLang } = useContext(LangCtx)
  const { user, ready, pending, signIn, signOut } = useAuth()
  const [meta, setMeta] = useState(null)
  const [f, setF] = useState({ role: 'learner', display_name: '', lang, target_role: 'J01', weekly_hours: 6, connectivity: 'patchy',
    org_mode: 'new', org_name: '', invite_code: '', accept_terms: false })
  const [inv, setInv] = useState(null), [invErr, setInvErr] = useState(false)
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  useEffect(() => { getMeta().then(setMeta).catch(() => {}) }, [])
  useEffect(() => {
    if (!ready) return
    if (user) router.replace(homeFor(user.role))
    else if (!pending) router.replace('/login')
  }, [ready, user, pending])
  useEffect(() => {   // prefill what the person chose when signing up
    if (!pending) return
    setF(x => ({ ...x, display_name: x.display_name || pending.name || '', role: pending.role || x.role, lang: pending.lang || x.lang }))
  }, [pending])
  useEffect(() => {   // invite code preview
    const code = f.invite_code.trim()
    setInv(null); setInvErr(false)
    if (f.org_mode !== 'join' || code.length < 9) return
    const id = setTimeout(() => account.invitePreview(code).then(setInv).catch(() => setInvErr(true)), 350)
    return () => clearTimeout(id)
  }, [f.invite_code, f.org_mode])
  const set = k => e => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })
  const learner = f.role === 'learner'
  const okOrg = learner || (f.org_mode === 'new' ? f.org_name.trim().length >= 2 : !!inv)
  const canGo = f.display_name.trim() && f.accept_terms && okOrg && !busy

  async function go(e) {
    e.preventDefault(); setErr(''); setBusy(true)
    try {
      const body = { role: f.role, display_name: f.display_name.trim(), lang: f.lang, accept_terms: f.accept_terms }
      if (learner) Object.assign(body, { target_role: f.target_role, weekly_hours: +f.weekly_hours, connectivity: f.connectivity })
      else if (f.org_mode === 'join') body.invite_code = f.invite_code.trim()
      else body.org_name = f.org_name.trim()
      const r = await account.onboard(body)
      if (f.lang !== lang) setLang(f.lang)
      const u = await signIn(null, r.user)
      const next = q.get('next')
      router.replace(next && next.startsWith('/') && !next.startsWith('//') ? next : learner ? '/l/verify-me?next=/l' : homeFor(u.role))
    } catch (x) { setErr(t.p(x.message)); setBusy(false) }
  }
  if (!ready || !pending) return <div className="au-wrap"><div className="skel" style={{ height: 320, borderRadius: 6 }} /></div>

  return (
    <div className="au-wrap wide">
      <form className="au-card" onSubmit={go}>
        <div className="au-head"><h1>{t('au.ob.title')}</h1><p>{t('au.ob.sub')}</p></div>
        <p className="au-who"><span>{t('au.ob.signedAs', { email: pending.email })}</span>
          <button type="button" className="au-link" onClick={async () => { await signOut(); router.replace('/login') }}>{t('au.ob.notMe')}</button></p>
        {err && <p className="au-err" role="alert">{err}</p>}

        <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="au-field" style={{ padding: 0 }}><span>{t('au.ob.who')}</span></legend>
          <div className="au-roles" role="radiogroup">
            {ROLES.map(([r, ic]) => (
              <button type="button" key={r} role="radio" aria-checked={f.role === r} className={'au-role' + (f.role === r ? ' on' : '')}
                onClick={() => setF({ ...f, role: r })}>
                <span className="au-ric"><Icon n={ic} size={20} /></span>
                <span><b>{t('au.ob.' + r)}</b><small>{t('au.ob.' + r + 'B')}</small></span>
              </button>))}
          </div>
        </fieldset>

        <div className="au-row">
          <label className="au-field"><span>{t('au.ob.name')}</span><input value={f.display_name} onChange={set('display_name')} maxLength={60} autoComplete="name" /></label>
          <label className="au-field"><span>{t('au.ob.lang')}</span>
            <select value={f.lang} onChange={set('lang')}><option value="en">English</option><option value="hi">हिन्दी</option><option value="kn">ಕನ್ನಡ</option></select></label>
        </div>

        {learner ? <>
          <label className="au-field"><span>{t('au.ob.job')}</span>
            <select value={f.target_role} onChange={set('target_role')}>{(meta?.roles || []).map(r => <option key={r.role_id} value={r.role_id}>{r.title}</option>)}</select></label>
          <div className="au-row">
            <label className="au-field"><span>{t('au.ob.hours')}</span><input type="number" min="1" max="60" value={f.weekly_hours} onChange={set('weekly_hours')} /></label>
            <label className="au-field"><span>{t('au.ob.net')}</span>
              <select value={f.connectivity} onChange={set('connectivity')}>
                <option value="patchy">{t('me.net.patchy')}</option><option value="daily data limit">{t('me.net.daily')}</option><option value="stable">{t('me.net.stable')}</option>
              </select></label>
          </div>
        </> : <>
          <div className="au-seg" role="radiogroup">
            {[['new', 'au.ob.orgNew'], ['join', 'au.ob.orgJoin']].map(([m, k]) => (
              <button type="button" key={m} role="radio" aria-checked={f.org_mode === m} className={f.org_mode === m ? 'on' : ''} onClick={() => setF({ ...f, org_mode: m })}>{t(k)}</button>))}
          </div>
          {f.org_mode === 'new'
            ? <label className="au-field"><span>{t(f.role === 'institution' ? 'au.ob.instName' : 'au.ob.orgName')}</span>
                <input value={f.org_name} onChange={set('org_name')} maxLength={80} autoComplete="organization" /></label>
            : <>
              <label className="au-field"><span>{t('au.ob.code')}</span>
                <input value={f.invite_code} onChange={e => setF({ ...f, invite_code: e.target.value.toUpperCase() })} maxLength={12} autoCapitalize="characters" placeholder="ABCD-2345" /></label>
              {inv && <p className="au-ok">{t('au.ob.codeOk', { org: inv.org_name, role: t('rt.role.' + inv.team_role) })}</p>}
              {invErr && <p className="au-err">{t('au.ob.codeBad')}</p>}
              {!inv && !invErr && <p className="au-note" style={{ marginTop: -6, marginBottom: 14 }}>{t('au.ob.codeHint')}</p>}
            </>}
        </>}

        <label className="au-check"><input type="checkbox" checked={f.accept_terms} onChange={set('accept_terms')} />
          <span>{t('au.ob.terms')} (<Link href="/terms" target="_blank">{t('au.terms')}</Link>, <Link href="/privacy" target="_blank">{t('au.privacy')}</Link>)</span></label>
        <button className="au-btn" type="submit" disabled={!canGo}>{busy ? t('au.working') : t('au.ob.go')}</button>
      </form>
    </div>
  )
}
