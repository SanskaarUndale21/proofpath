'use client'
// Organisation invite codes (admins only): make a code with a team role, share it; a colleague signs up with email
// or email, picks "join with an invite code" in onboarding and lands in this team. Backend: /api/org/invites.
import { useEffect, useState } from 'react'
import { account } from '@/lib/api_account'
import { useT } from '@/lib/i18n'
import { Icon, useUI } from '@/components/ui'
import './account.css'

export default function OrgInvites() {
  const t = useT()
  const { toast } = useUI()
  const [d, setD] = useState(null), [hidden, setHidden] = useState(false)
  const [f, setF] = useState({ team_role: 'recruiter', max_uses: 5 })
  const [busy, setBusy] = useState(false), [err, setErr] = useState('')
  useEffect(() => { account.invites().then(x => { setD(x); setF(f => ({ ...f, team_role: x.roles.includes('recruiter') ? 'recruiter' : x.roles[0] })) }).catch(() => setHidden(true)) }, [])
  if (hidden || !d) return null
  async function make() {
    setBusy(true); setErr('')
    try { const c = await account.createInvite({ ...f, max_uses: +f.max_uses }); setD({ ...d, items: [c, ...d.items] }) } catch (e) { setErr(t.p(e.message)) } finally { setBusy(false) }
  }
  async function stop(code) {
    await account.revokeInvite(code).catch(() => {})
    setD({ ...d, items: d.items.map(i => (i.code === code ? { ...i, revoked: 1 } : i)) })
  }
  const live = i => !i.revoked && i.uses < i.max_uses && i.expires_at > new Date().toISOString()
  return (
    <section className="card au-data" aria-labelledby="au-inv-h">
      <h2 id="au-inv-h">{t('au.inv.title')}</h2>
      <p>{t('au.inv.sub')}</p>
      {err && <p className="au-err" role="alert">{err}</p>}
      <div className="au-inv-form">
        <label className="au-field"><span>{t('au.inv.role')}</span>
          <select value={f.team_role} onChange={e => setF({ ...f, team_role: e.target.value })}>{d.roles.map(r => <option key={r} value={r}>{t('rt.role.' + r)}</option>)}</select></label>
        <label className="au-field"><span>{t('au.inv.uses')}</span>
          <input type="number" min="1" max="200" value={f.max_uses} onChange={e => setF({ ...f, max_uses: e.target.value })} /></label>
        <button className="au-btn inline" disabled={busy} onClick={make}>{busy ? t('au.working') : t('au.inv.make')}</button>
      </div>
      {!d.items.length && <p className="au-note">{t('au.inv.none')}</p>}
      {d.items.map(i => (
        <div key={i.code} className={'au-inv' + (live(i) ? '' : ' off')}>
          <div><code>{i.code}</code>
            <small>{t('rt.role.' + i.team_role)} · {t('au.inv.used', { n: i.uses, m: i.max_uses })} · {i.revoked ? t('au.inv.revoked') : t('au.inv.expires', { d: t.date(i.expires_at) })}</small></div>
          {live(i) && <div style={{ display: 'flex', gap: 8 }}>
            <button className="au-btn ghost inline" onClick={() => { navigator.clipboard?.writeText(i.code); toast(t('c.copied')) }}><Icon n="share" size={15} /> {t('c.copy')}</button>
            <button className="au-btn ghost inline" onClick={() => stop(i.code)}>{t('au.inv.revoke')}</button>
          </div>}
        </div>))}
    </section>
  )
}
