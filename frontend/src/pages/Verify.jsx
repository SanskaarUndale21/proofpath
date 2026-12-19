// Employer verify page: open by QR or upload JSON. Owner: P4 (+P3).
import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { api } from '../api'
import { useT } from '../i18n'
import { verifyLocal } from '../verify'

export default function Verify() {
  const t = useT(), { cid } = useParams()
  const [cred, setCred] = useState(null), [res, setRes] = useState(null), [local, setLocal] = useState(null)
  useEffect(() => { if (cid) api.credential(cid).then(check) }, [cid])

  async function check(c) {
    setCred(c)
    const iss = await api.issuer().catch(() => null)
    setLocal(await verifyLocal(c, iss?.public_key_b64))
    setRes(await api.verify(c).catch(() => null))
  }
  async function upload(e) { check(JSON.parse(await e.target.files[0].text())) }
  function tamper() {
    const c = structuredClone(cred)
    const s = c.credentialSubject.skills[0]; if (s) s.level = s.level === 4 ? 1 : 4
    check(c)
  }

  return (
    <>
      <h1>{t('verify')}</h1>
      {!cid && <input type="file" accept="application/json" onChange={upload} />}
      {res && <div className={'card ' + (res.valid ? 'ok' : 'bad')}>
        <h2>{res.valid ? t('valid') : t('invalid')}</h2>
        {res.checks.map(c => <div key={c.name}>{c.ok ? 'OK' : 'FAIL'} {c.name}: {c.detail}</div>)}
        {local && <div className="muted">On device: {local.detail}</div>}
      </div>}
      {cred && <div className="card">
        <b>{cred.credentialSubject.displayName}</b> <span className="muted">{cred.validFrom}</span>
        {cred.credentialSubject.skills.map(s => <div key={s.skill_id}>{s.skill} <span className="lvl">{s.level}</span></div>)}
        <button className="btn ghost" onClick={tamper}>Demo: change one level and re-check</button>
      </div>}
    </>
  )
}
