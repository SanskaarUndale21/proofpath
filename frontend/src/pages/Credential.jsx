// Signed credential + QR. Owner: P4 (signing by P3).
import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { api, store } from '../api'
import { useT } from '../i18n'

export default function Credential() {
  const t = useT(), me = store.get('learner')
  const [cred, setCred] = useState(null), [qr, setQr] = useState('')
  async function issue() {
    const c = await api.issue(me.learner_id)
    setCred(c)
    const url = `${location.origin}/#/verify/${encodeURIComponent(c.id)}`
    setQr(await QRCode.toDataURL(url, { margin: 1, width: 240 }))
  }
  useEffect(() => { if (me) issue() }, [])
  if (!cred) return <p>{t('loading')}</p>
  const download = () => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([JSON.stringify(cred, null, 2)], { type: 'application/json' }))
    a.download = 'proofpath-credential.json'; a.click()
  }
  return (
    <div className="card">
      <h1>{cred.credentialSubject.displayName}</h1>
      {cred.credentialSubject.skills.map(s => <div key={s.skill_id}>{s.skill} <span className="lvl">{s.level}</span></div>)}
      {qr && <img src={qr} alt="QR to verify" style={{ display: 'block', margin: '12px auto' }} />}
      <p className="muted">Scan to verify. No college, no marks inside.</p>
      <button className="btn ghost" onClick={download}>Download JSON</button>
    </div>
  )
}
