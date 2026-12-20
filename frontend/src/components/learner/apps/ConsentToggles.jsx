'use client'
// Who can find and contact me: discoverable by employers, shared with my placement cell, WhatsApp or SMS from employers
// after they see my name. Each switch is saved at once and can be turned off any time.
import { useEffect, useState } from 'react'
import { useT } from '@/lib/i18n'
import { my } from '@/lib/api_comms'
import './apps.css'

export default function ConsentToggles() {
  const t = useT()
  const [d, setD] = useState(null), [busy, setBusy] = useState(''), [err, setErr] = useState('')
  useEffect(() => { my.consents().then(setD).catch(e => setErr(e.message)) }, [])
  async function flip(p, v) {
    setBusy(p); setErr('')
    try { setD(await my.consent(p, v)) } catch (e) { setErr(e.message) } finally { setBusy('') }
  }
  if (!d) return err ? <p className="note bad-t">{t.p(err)}</p> : null
  return (
    <section className="card pcl-card">
      <h3>{t('ma.cs.title')}</h3>
      <p className="note">{t('ma.cs.lede')}</p>
      {d.items.map(c => <label key={c.purpose} className="pcl-toggle">
        <span><b>{t('ma.cs.' + c.purpose, { org: d.institution || '' })}</b><small className="muted">{t('ma.cs.' + c.purpose + 'Body', { org: d.institution || '' })}</small></span>
        <input type="checkbox" role="switch" checked={c.granted} disabled={busy === c.purpose} onChange={e => flip(c.purpose, e.target.checked)} aria-label={t('ma.cs.' + c.purpose, { org: d.institution || '' })} />
      </label>)}
      {err && <p className="note bad-t">{t.p(err)}</p>}
    </section>
  )
}
