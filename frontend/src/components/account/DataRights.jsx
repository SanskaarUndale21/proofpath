'use client'
// Your data (DPDP): download everything stored about you as JSON, see what you agreed to, delete your account.
// Used on /l/me and /r/me. Backend: GET /api/me/export, GET /api/me/consents, POST /api/me/delete.
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { account } from '@/lib/api_account'
import { useT } from '@/lib/i18n'
import { useAuth } from '@/lib/auth'
import { Icon, useUI } from '@/components/ui'
import './account.css'

export default function DataRights() {
  const t = useT(), router = useRouter()
  const { user, signOut } = useAuth()
  const { toast } = useUI()
  const [cons, setCons] = useState(null)
  const [busy, setBusy] = useState(''), [err, setErr] = useState('')
  const [ask, setAsk] = useState(false), [typed, setTyped] = useState('')
  useEffect(() => { account.consents().then(setCons).catch(() => setCons({ history: [] })) }, [])
  const rec = user?.role === 'recruiter'

  async function download() {
    setBusy('export'); setErr('')
    try {
      const data = await account.exportMe()
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
      const a = Object.assign(document.createElement('a'), { href: url, download: `proofpath-data-${user.handle}-${new Date().toISOString().slice(0, 10)}.json` })
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000)
    } catch (e) { setErr(t.p(e.message)) } finally { setBusy('') }
  }
  async function del() {
    setBusy('delete'); setErr('')
    try {
      await account.deleteMe()
      setAsk(false); await signOut(); toast(t('au.dr.done')); router.replace('/')
    } catch (e) { setErr(t.p(e.message)); setAsk(false) } finally { setBusy('') }
  }
  return (
    <section className="card au-data" aria-labelledby="au-data-h">
      <h2 id="au-data-h">{t('au.dr.title')}</h2>
      <p>{t('au.dr.sub')}</p>
      {err && <p className="au-err" role="alert">{err}</p>}
      <div className="au-act">
        <div><b>{t('au.dr.export')}</b><small>{t('au.dr.exportB')}</small></div>
        <button className="au-btn ghost" disabled={!!busy} onClick={download}><Icon n="download" size={17} /> {busy === 'export' ? t('au.dr.exporting') : t('au.dr.export')}</button>
      </div>
      <div className="au-act">
        <div style={{ flex: 1 }}><b>{t('au.dr.consentsT')}</b>
          {cons && !cons.history.length && <small>{t('au.dr.none')}</small>}
          {cons?.history?.length > 0 && <ul className="au-cons">{Object.entries(cons.latest || {}).map(([purpose, c]) => ({ ...c, purpose })).map((c, i) => (
            <li key={i}><span>{t.has('au.p.' + c.purpose) ? t('au.p.' + c.purpose) : c.purpose}
              <span className={'au-tag' + (c.granted ? '' : ' no')}>{c.granted ? t('au.dr.granted') : t('au.dr.withdrawn')}</span></span>
              <span>{t.date(c.at)} · {t('au.dr.version', { v: c.version })}</span></li>))}</ul>}
        </div>
      </div>
      <div className="au-act">
        <div><b className="bad-t">{t('au.dr.delete')}</b><small>{t(rec ? 'au.dr.recDeleteB' : 'au.dr.deleteB')}</small></div>
        <button className="au-btn ghost" disabled={!!busy} onClick={() => { setTyped(''); setAsk(true) }}><span className="bad-t">{t('au.dr.delete')}</span></button>
      </div>
      {ask && (
        <div className="au-dlg-back" role="presentation" onClick={e => { if (e.target === e.currentTarget) setAsk(false) }}>
          <div className="au-dlg" role="alertdialog" aria-modal="true" aria-labelledby="au-del-h" aria-describedby="au-del-b">
            <h2 id="au-del-h">{t('au.dr.confirmT')}</h2>
            <p id="au-del-b">{t('au.dr.confirmB')}</p>
            <label className="au-field"><input value={typed} onChange={e => setTyped(e.target.value)} placeholder="DELETE" autoFocus autoCapitalize="characters" aria-label={t('au.dr.confirmB')} /></label>
            <div className="au-row">
              <button className="au-btn ghost" onClick={() => setAsk(false)}>{t('c.cancel')}</button>
              <button className="au-btn danger" disabled={typed.trim().toUpperCase() !== 'DELETE' || busy === 'delete'} onClick={del}>
                {busy === 'delete' ? t('au.working') : t('au.dr.confirmGo')}</button>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
