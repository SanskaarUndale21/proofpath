'use client'
// Recruiter / placement cell: the notification outbox for this org. Candidates by code name, addresses and text hidden.
import { useState } from 'react'
import Link from 'next/link'
import { useT } from '@/lib/i18n'
import { notifyApi } from '@/lib/api_trust'
import { Icon, SkelCard, useUI } from '@/components/ui'
import { ErrorState, PageHead, useLoad } from '@/components/recruit/kit'
import { StatusTag, evLabel } from '@/components/trust/parts'
import '@/components/trust/trust.css'

const CH = ['inapp', 'email', 'whatsapp', 'sms']

export default function OrgNotifications() {
  const t = useT()
  const { toast } = useUI()
  const [q, setQ] = useState({ channel: '', status: '' })
  const d = useLoad(() => notifyApi.org(q), [q.channel, q.status])
  const [busy, setBusy] = useState(false)
  if (d.err) return <div className="rx-wide"><PageHead title={t('tr.rn.title')} /><ErrorState err={d.err} onRetry={d.reload} /></div>
  if (!d.data) return <div className="rx-wide"><SkelCard /><SkelCard /></div>
  const x = d.data
  const anyOff = CH.some(c => x.providers[c]?.mode === 'off')
  async function run() {
    setBusy(true)
    try { const r = await notifyApi.process(); toast(t('tr.rn.processed', { n: r.done.length })); d.reload() } catch (e) { toast(e.message) } finally { setBusy(false) }
  }
  return (
    <div className="rx-wide tx-wrap">
      <Link href="/r/me" className="tx-back"><Icon n="back" size={16} /> {t('r.tab.account')}</Link>
      <PageHead title={t('tr.rn.title')} sub={t('tr.rn.sub')}
        actions={x.can_process && <button className="btn sm ghost" onClick={run} disabled={busy}><Icon n="again" size={15} /> {t('tr.rn.process')}</button>} />
      <section className="tx-sec">
        <h2>{t('tr.rn.providers')}</h2>
        <div className="tx-prov">
          {CH.map(c => {
            const m = x.providers[c]?.mode
            return <div key={c}><b>{t('tr.ch.' + c)}</b><span className={'tx-tag ' + (m === 'live' ? 'ok' : m === 'dry_run' ? 'warn' : '')}>{t('tr.rn.mode.' + m)}</span>
              {x.providers[c]?.provider && c !== 'inapp' && <small>{x.providers[c].provider}</small>}</div>
          })}
        </div>
        {anyOff && <p className="tx-hint" style={{ marginTop: 10 }}><b>{t('tr.rn.envH')}.</b> {t('tr.rn.envB')}</p>}
      </section>
      <div className="rk-filters" style={{ marginTop: 6 }}>
        <select value={q.channel} onChange={e => setQ({ ...q, channel: e.target.value })} aria-label={t('tr.rn.col.channel')}>
          <option value="">{t('tr.rn.col.channel')}: {t('tr.rn.all')}</option>{CH.map(c => <option key={c} value={c}>{t('tr.ch.' + c)}</option>)}
        </select>
        <select value={q.status} onChange={e => setQ({ ...q, status: e.target.value })} aria-label={t('tr.rn.col.status')}>
          <option value="">{t('tr.rn.col.status')}: {t('tr.rn.all')}</option>
          {['sent', 'skipped', 'retry', 'failed'].map(s => <option key={s} value={s}>{s === 'skipped' ? t('tr.st.skip_prov') : t('tr.st.' + s)}</option>)}
        </select>
      </div>
      <div className="tx-tablewrap" style={{ marginTop: 10 }}>
        {!x.items.length ? <p className="tx-empty">{t('tr.rn.empty')}</p> : (
          <table className="tx-table">
            <thead><tr><th>{t('tr.rn.col.when')}</th><th>{t('tr.rn.col.who')}</th><th>{t('tr.rn.col.event')}</th><th>{t('tr.rn.col.channel')}</th>
              <th>{t('tr.rn.col.status')}</th><th className="num">{t('tr.rn.col.tries')}</th></tr></thead>
            <tbody>{x.items.map(r => (
              <tr key={r.id}><td>{t.dateTime(r.created_at)}</td><td className="tx-mono">{r.candidate || '-'}</td><td>{evLabel(t, r.event)}</td>
                <td>{t('tr.ch.' + r.channel)}</td><td><StatusTag status={r.status} />{r.error && <div className="tx-hint">{r.error}</div>}</td>
                <td className="num">{r.attempts}</td></tr>))}</tbody>
          </table>)}
      </div>
    </div>
  )
}
