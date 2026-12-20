'use client'
// Me: language, target job, time, data. Changes re-plan everything.
import { useContext, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { api, getMeta } from '@/lib/api'
import { LangCtx, useT } from '@/lib/i18n'
import { useAuth } from '@/lib/auth'
import { Icon, useUI } from '@/components/ui'
import DataRights from '@/components/account/DataRights'

export default function Me() {
  const t = useT(), router = useRouter()
  const { lang, setLang } = useContext(LangCtx)
  const { user, refresh, signOut } = useAuth()
  const { toast } = useUI()
  const L = user.learner || {}
  const [meta, setMeta] = useState(null)
  const [f, setF] = useState({ target_role: L.target_role, weekly_hours: L.weekly_hours || 6, connectivity: L.connectivity || 'patchy', lang: L.lang || lang })
  useEffect(() => { getMeta().then(setMeta) }, [])
  const set = k => e => setF({ ...f, [k]: e.target.value })
  async function save() {
    await api.patchLearner(user.learner_id, { ...f, weekly_hours: +f.weekly_hours })
    setLang(f.lang); await refresh(); toast(t('saved'))
  }
  return (
    <>
      <div className="kicker">@{user.handle}</div>
      <h1>{L.display_name}</h1>
      <div className="split">
      <div className="card split-main">
        <label>{t('role')}</label>
        <select value={f.target_role} onChange={set('target_role')}>{meta?.roles.map(r => <option key={r.role_id} value={r.role_id}>{r.title}</option>)}</select>
        <label>{t('c.language')}</label>
        <select value={f.lang} onChange={set('lang')}><option value="en">English</option><option value="hi">हिन्दी</option><option value="kn">ಕನ್ನಡ</option></select>
        <div className="row">
          <div style={{ flex: 1 }}><label>{t('hours')}</label><input type="number" min="1" max="60" value={f.weekly_hours} onChange={set('weekly_hours')} /></div>
          <div style={{ flex: 1 }}><label>{t('net')}</label><select value={f.connectivity} onChange={set('connectivity')}>
            <option value="patchy">{t('me.net.patchy')}</option><option value="daily data limit">{t('me.net.daily')}</option><option value="stable">{t('me.net.stable')}</option></select></div>
        </div>
        <button className="btn block" onClick={save}>{t('save')}</button>
        <div className="note" style={{ marginTop: 8 }}>{t('me.note')}</div>
      </div>
      <div className="card split-side" style={{ padding: '4px 16px' }}>
        <Link href="/l/me/notifications" className="linkrow" style={{ textDecoration: 'none' }}><span>{t('tr.me.notif')}</span><Icon n="arrow" size={16} /></Link>
        <Link href="/l/me/share" className="linkrow" style={{ textDecoration: 'none' }}><span>{t('tr.me.share')}</span><Icon n="arrow" size={16} /></Link>
        <Link href="/l/verify-me" className="linkrow" style={{ textDecoration: 'none' }}><span>{t('me.verifyYou')}</span><Icon n="arrow" size={16} /></Link>
        <Link href="/fairness" className="linkrow" style={{ textDecoration: 'none' }}><span>{t('fairness')}</span><Icon n="arrow" size={16} /></Link>
        <Link href="/verify" className="linkrow" style={{ textDecoration: 'none' }}><span>{t('verifyCred')}</span><Icon n="arrow" size={16} /></Link>
        <button className="linkrow" onClick={() => { signOut(); router.push('/') }}><span className="bad-t">{t('logout')}</span></button>
      </div>
      </div>
      <DataRights />
      <div className="note">{t('me.never')}</div>
    </>
  )
}
