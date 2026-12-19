'use client'
// Signed credential: QR (works offline when small), share, download, growth chain, revoke.
import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { api } from '@/lib/api'
import { useT } from '@/lib/i18n'
import { useAuth } from '@/lib/auth'
import { packCredential } from '@/lib/verify'
import { Lvl, Spark } from '@/components/Viz'

export default function CredentialPage() {
  const t = useT()
  const { user } = useAuth()
  const lid = user.learner_id
  const [list, setList] = useState(null), [cred, setCred] = useState(null), [qr, setQr] = useState(''), [link, setLink] = useState('')
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState('')

  async function show(c) {
    setCred(c)
    const packed = await packCredential(c)
    const url = packed.length < 1700 ? `${location.origin}/verify?c=${packed}` : `${location.origin}/verify?id=${encodeURIComponent(c.id)}`
    setLink(url); setQr(await QRCode.toDataURL(url, { margin: 1, width: 280, color: { dark: '#0B1220', light: '#F3EFE6' } }))
  }
  async function load() { const l = await api.credentials(lid); setList(l); if (l.length) show(l[l.length - 1]) }
  useEffect(() => { load() }, [])
  async function issue() { setBusy(true); const c = await api.issue(lid); await load(); setBusy(false); setMsg('New credential signed and linked to your previous one.') }
  async function revoke() { await api.revoke(cred.id); setMsg('Revoked. Anyone verifying it now sees "Revoked".') }
  const download = () => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([JSON.stringify(cred, null, 2)], { type: 'application/json' }))
    a.download = 'proofpath-credential.json'; a.click()
  }
  const totals = (list || []).map(c => c.credentialSubject.skills.reduce((a, s) => a + s.level, 0))

  return (
    <>
      <div className="kicker">{t('credential')}</div>
      <h1>Proof anyone can check in seconds.</h1>
      <div className="row"><button className="btn" disabled={busy} onClick={issue}>{busy ? t('loading') : 'Sign a new credential from my latest evidence'}</button></div>
      {msg && <p className="ok-t">{msg}</p>}
      {cred && <div className="grid2" style={{ marginTop: 12 }}>
        <div className="card hot" style={{ textAlign: 'center' }}>
          {qr && <img src={qr} alt="QR code to verify this credential" width="260" height="260" style={{ borderRadius: 12 }} />}
          <p className="note" style={{ wordBreak: 'break-all' }}>{link.includes('?c=') ? 'QR holds the whole signed credential: verifies even offline' : 'QR links to the verify page'}</p>
          <div className="row" style={{ justifyContent: 'center' }}>
            <button className="btn ghost sm" onClick={() => { navigator.clipboard?.writeText(link); setMsg('Link copied') }}>Copy link</button>
            <button className="btn ghost sm" onClick={download}>Download JSON</button>
            <a className="btn ghost sm" href={link} target="_blank">Open verify page</a>
          </div>
        </div>
        <div className="card">
          <div className="spread"><h2 style={{ margin: 0 }}>{cred.credentialSubject.displayName}</h2><span className="tag ok">signed</span></div>
          <div className="note">issued {cred.validFrom.slice(0, 10)} · valid until {cred.validUntil?.slice(0, 10)}</div>
          {cred.credentialSubject.skills.map(s => <div key={s.skill_id} className="spread" style={{ padding: '6px 0', borderBottom: '1px solid var(--line)' }}>
            <span>{s.skill}</span><Lvl v={s.level} /></div>)}
          <div className="note" style={{ marginTop: 10 }}>no college · no marks · no gender · every level has an evidence fingerprint</div>
          <button className="btn ghost sm" style={{ marginTop: 10 }} onClick={revoke}>Revoke this credential</button>
        </div>
      </div>}
      {list?.length > 0 && <>
        <div className="spread"><h2>History chain</h2><Spark points={totals} /></div>
        <p className="muted">Each credential carries the fingerprint of the one before it, so history can't be rewritten quietly.</p>
        {list.slice().reverse().map(c => (
          <div key={c.id} className="card" style={{ cursor: 'pointer' }} onClick={() => show(c)}>
            <div className="spread"><span>{c.validFrom.slice(0, 10)}</span>
              <span className="muted">{c.credentialSubject.skills.length} skills · total level {c.credentialSubject.skills.reduce((a, s) => a + s.level, 0)}</span></div>
          </div>
        ))}
      </>}
    </>
  )
}
