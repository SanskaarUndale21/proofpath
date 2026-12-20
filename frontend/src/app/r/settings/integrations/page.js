'use client'
// Recruiter integrations: org webhook (URL, events, signing secret shown once, test, delivery log with retry) and
// ATS shaped CSV export per job (blind rows carry the code name). Payload reference: docs/ATS.md.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useT } from '@/lib/i18n'
import { hookApi, atsCsv } from '@/lib/api_trust'
import { jobsApi } from '@/lib/api_jobs'
import { Icon, SkelCard, useUI } from '@/components/ui'
import { ErrorState, PageHead, useLoad } from '@/components/recruit/kit'
import { StatusTag, Toggle } from '@/components/trust/parts'
import '@/components/trust/trust.css'

const FMTS = ['generic', 'greenhouse', 'lever', 'zoho']

export default function Integrations() {
  const t = useT()
  const { toast } = useUI()
  const d = useLoad(() => hookApi.get(), [])
  const jobs = useLoad(() => jobsApi.list(), [])
  const [f, setF] = useState(null), [secret, setSecret] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const [job, setJob] = useState(''), [fmt, setFmt] = useState('generic')
  useEffect(() => { if (d.data && !f) setF({ url: d.data.url || '', events: d.data.events || [], active: d.data.configured ? d.data.active : true }) }, [d.data, f])
  useEffect(() => { if (!job && jobs.data?.items?.length) setJob(jobs.data.items[0].id) }, [jobs.data, job])
  if (d.err) return <div className="rx-wide"><PageHead title={t('tr.ig.title')} /><ErrorState err={d.err} onRetry={d.reload} /></div>
  if (!d.data || !f) return <div className="rx-wide"><SkelCard /><SkelCard /></div>
  const x = d.data, can = x.can_edit
  const act = async (fn, msg) => {
    setBusy(true); setErr('')
    try { const r = await fn(); if (r?.secret) setSecret(r.secret); if (msg) toast(typeof msg === 'function' ? msg(r) : msg); await d.reload() }
    catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  const evToggle = (ev, v) => setF({ ...f, events: v ? [...new Set([...f.events, ev])] : f.events.filter(e => e !== ev) })
  const jobTitle = jobs.data?.items?.find(j => j.id === job)?.title
  return (
    <div className="rx-wide tx-wrap">
      <Link href="/r/me" className="tx-back"><Icon n="back" size={16} /> {t('r.tab.account')}</Link>
      <PageHead title={t('tr.ig.title')} sub={t('tr.ig.sub')} actions={<Link className="btn sm ghost" href="/r/settings/notifications">{t('tr.ig.notifLink')}</Link>} />
      <div className="tx-side">
        <section className="tx-sec">
          <h2>{t('tr.ig.hookH')}</h2>
          {!can && <p className="tx-hint">{t('tr.ig.adminOnly')}</p>}
          <div className="tx-field">
            <label htmlFor="ig-url">{t('tr.ig.url')}</label>
            <input id="ig-url" type="url" inputMode="url" placeholder="https://ats.example.com/proofpath" value={f.url} disabled={!can}
              onChange={e => setF({ ...f, url: e.target.value })} />
          </div>
          <label className="tx-l">{t('tr.ig.events')}</label>
          {x.all_events.map(ev => <Toggle key={ev} checked={f.events.includes(ev)} disabled={!can} title={t('tr.ig.ev.' + ev)}
            sub={<code className="tx-mono">{ev}</code>} onChange={v => evToggle(ev, v)} />)}
          <Toggle checked={f.active} disabled={!can} title={t('tr.ig.active')} onChange={v => setF({ ...f, active: v })} />
          {x.configured && <><label className="tx-l">{t('tr.ig.secret')}</label><div className="tx-link"><span>{x.secret_hint}</span>
            {can && <button className="btn ghost sm" disabled={busy} onClick={() => window.confirm(t('tr.ig.rotateQ')) && act(hookApi.rotate)}>{t('tr.ig.rotate')}</button>}</div></>}
          {secret && <div className="tx-secret" role="status"><code>{secret}</code>
            <button className="btn ghost sm" onClick={() => navigator.clipboard?.writeText(secret)}>{t('tr.sh.copy')}</button></div>}
          {secret && <p className="tx-hint">{t('tr.ig.secretOnce')}</p>}
          {err && <p className="tx-err" role="alert">{t.p(err)}</p>}
          {can && <div className="tx-actions">
            <button className="btn" disabled={busy || !f.url} onClick={() => act(() => hookApi.save(f), t('tr.ig.saved'))}>{t('tr.ig.save')}</button>
            {x.configured && <button className="btn ghost" disabled={busy} onClick={() => act(hookApi.test, r => t('tr.ig.testDone', { s: t('tr.st.' + r.status) }))}>{t('tr.ig.test')}</button>}
          </div>}
          <p className="tx-hint" style={{ marginTop: 12 }}>{t('tr.ig.sigHow')}</p>
          <p className="tx-hint">{t('tr.ig.docs')}</p>
        </section>
        <section className="tx-sec">
          <h2>{t('tr.ig.csvH')}</h2>
          <p className="tx-lead">{t('tr.ig.csvB')}</p>
          {!jobs.data?.items?.length ? <p className="tx-hint">{t('tr.ig.noJobs')}</p> : <>
            <div className="tx-field"><label htmlFor="ig-job">{t('tr.ig.job')}</label>
              <select id="ig-job" value={job} onChange={e => setJob(e.target.value)}>{jobs.data.items.map(j => <option key={j.id} value={j.id}>{j.title}</option>)}</select></div>
            <div className="tx-field"><label htmlFor="ig-fmt">{t('tr.ig.fmt')}</label>
              <select id="ig-fmt" value={fmt} onChange={e => setFmt(e.target.value)}>{FMTS.map(k => <option key={k} value={k}>{t('tr.ig.fmt.' + k)}</option>)}</select></div>
            <div className="tx-actions"><button className="btn ghost" onClick={() => atsCsv(job, fmt, jobTitle).catch(e => toast(e.message))}>
              <Icon n="download" size={16} /> {t('tr.ig.download')}</button></div></>}
        </section>
      </div>
      <section className="tx-sec">
        <h2>{t('tr.ig.log')}</h2>
        {!x.deliveries?.length ? <p className="tx-empty" style={{ padding: 0 }}>{t('tr.ig.logEmpty')}</p> : (
          <div className="tx-tablewrap"><table className="tx-table">
            <thead><tr><th>{t('tr.ig.col.when')}</th><th>{t('tr.ig.col.event')}</th><th>{t('tr.ig.col.status')}</th><th className="num">{t('tr.ig.col.code')}</th>
              <th className="num">{t('tr.ig.col.tries')}</th><th /></tr></thead>
            <tbody>{x.deliveries.map(r => (
              <tr key={r.id}><td>{t.dateTime(r.created_at)}</td><td>{t('tr.ig.ev.' + r.event)}<div className="tx-hint tx-mono">{r.event_id}</div></td>
                <td><StatusTag status={r.status} />{r.error && r.status !== 'delivered' && <div className="tx-hint">{r.error}</div>}</td>
                <td className="num">{r.response_code ?? '-'}</td><td className="num">{r.attempts}</td>
                <td>{can && r.status !== 'delivered' && <button className="btn ghost sm" disabled={busy} onClick={() => act(() => hookApi.retry(r.id))}>{t('tr.ig.retry')}</button>}</td></tr>))}</tbody>
          </table></div>)}
      </section>
    </div>
  )
}
