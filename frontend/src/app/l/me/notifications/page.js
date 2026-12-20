'use client'
// Learner notification settings: channels (in-app always on; email, WhatsApp, SMS when a provider is set up), contact,
// language of messages, which events go outside the app, and the recent delivery log.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useT } from '@/lib/i18n'
import { notifyApi } from '@/lib/api_trust'
import { Icon, SkelCard, useUI } from '@/components/ui'
import { StatusTag, Toggle, evLabel } from '@/components/trust/parts'
import '@/components/trust/trust.css'

export default function NotificationsPage() {
  const t = useT()
  const { toast } = useUI()
  const [p, setP] = useState(null), [log, setLog] = useState(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  useEffect(() => { notifyApi.prefs().then(setP).catch(e => setErr(e.message)); notifyApi.mine().then(r => setLog(r.items)).catch(() => setLog([])) }, [])
  if (!p) return <div className="tx-wrap narrow">{err ? <p className="tx-err">{t.p(err)}</p> : <><SkelCard /><SkelCard /></>}</div>
  const ch = (k, v) => setP({ ...p, channels: { ...p.channels, [k]: v } })
  const mode = k => p.providers?.[k]?.mode
  const sub = k => mode(k) === 'off' ? t('tr.np.off') : mode(k) === 'dry_run' ? t('tr.np.dry') : null
  async function save() {
    setBusy(true); setErr('')
    try {
      const r = await notifyApi.save({ channels: p.channels, events: p.events, lang: p.lang, email: p.email, phone: p.phone })
      setP(r); toast(t('tr.np.saved'))
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  return (
    <div className="tx-wrap narrow">
      <Link href="/l/me" className="tx-back"><Icon n="back" size={16} /> {t('tr.np.back')}</Link>
      <h1>{t('tr.np.title')}</h1>
      <p className="muted">{t('tr.np.sub')}</p>
      <section className="tx-sec">
        <h2>{t('tr.np.channels')}</h2>
        <Toggle checked disabled title={t('tr.ch.inapp')} sub={t('tr.np.always')} />
        <Toggle checked={p.channels.email} onChange={v => ch('email', v)} title={t('tr.ch.email')} sub={sub('email')} />
        <Toggle checked={p.channels.whatsapp} onChange={v => ch('whatsapp', v)} title={t('tr.ch.whatsapp')} sub={sub('whatsapp')} />
        <Toggle checked={p.channels.sms} onChange={v => ch('sms', v)} title={t('tr.ch.sms')} sub={sub('sms')} />
        <div className="tx-grid2">
          <div className="tx-field">
            <label htmlFor="np-email">{t('tr.np.email')}</label>
            <input id="np-email" type="email" autoComplete="email" value={p.email} onChange={e => setP({ ...p, email: e.target.value })} />
          </div>
          <div className="tx-field">
            <label htmlFor="np-phone">{t('tr.np.phone')}</label>
            <input id="np-phone" inputMode="tel" autoComplete="tel" value={p.phone} placeholder="98765 43210" onChange={e => setP({ ...p, phone: e.target.value })} />
            <div className="tx-hint">{t('tr.np.phoneHint')}</div>
          </div>
        </div>
        <div className="tx-field" style={{ maxWidth: 280 }}>
          <label htmlFor="np-lang">{t('tr.np.lang')}</label>
          <select id="np-lang" value={p.lang} onChange={e => setP({ ...p, lang: e.target.value })}>
            <option value="en">English</option><option value="hi">हिन्दी</option><option value="kn">ಕನ್ನಡ</option>
          </select>
        </div>
        {(p.channels.whatsapp || p.channels.sms) && <p className="tx-hint" style={{ marginTop: 12 }}>{t('tr.np.consent')}</p>}
      </section>
      <section className="tx-sec">
        <h2>{t('tr.np.events')}</h2>
        <div className="tx-grid2" style={{ gap: 0 }}>
          {(p.event_list || []).map(ev => (
            <Toggle key={ev} checked={p.events[ev]} onChange={v => setP({ ...p, events: { ...p.events, [ev]: v } })} title={evLabel(t, ev)} />
          ))}
        </div>
      </section>
      {err && <p className="tx-err" role="alert">{t.p(err)}</p>}
      <div className="tx-actions"><button className="btn" onClick={save} disabled={busy}>{t('tr.np.save')}</button></div>
      <section className="tx-sec">
        <h2>{t('tr.np.log')}</h2>
        {!log?.length ? <p className="tx-empty" style={{ padding: 0 }}>{t('tr.np.logEmpty')}</p> : (
          <div className="tx-tablewrap"><table className="tx-table">
            <thead><tr><th>{t('tr.rn.col.when')}</th><th>{t('tr.rn.col.event')}</th><th>{t('tr.rn.col.channel')}</th><th>{t('tr.rn.col.status')}</th></tr></thead>
            <tbody>{log.map(r => (
              <tr key={r.id}><td>{t.dateTime(r.created_at)}</td><td>{evLabel(t, r.event)}{r.to && <div className="tx-hint tx-mono">{r.to}</div>}</td>
                <td>{t('tr.ch.' + r.channel)}</td><td><StatusTag status={r.status} /></td></tr>))}</tbody>
          </table></div>)}
      </section>
    </div>
  )
}
