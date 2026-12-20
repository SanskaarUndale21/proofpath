'use client'
// /grievance: the Grievance Officer's contact details, a form stored on the server (ticket number back), and a status check.
import { useEffect, useState } from 'react'
import { useT } from '@/lib/i18n'
import { req } from '@/lib/api'
import { LegalHead } from './LegalDoc'
import './legal.css'

const CATS = ['privacy', 'data_correction', 'data_erasure', 'consent', 'assessment', 'hiring', 'account', 'other']

export default function GrievanceView() {
  const t = useT()
  const [info, setInfo] = useState(null)
  const [f, setF] = useState({ name: '', contact: '', category: 'privacy', message: '', website: '' })
  const [busy, setBusy] = useState(false), [err, setErr] = useState(''), [done, setDone] = useState(null)
  const [q, setQ] = useState({ ticket: '', contact: '' }), [st, setSt] = useState(null), [qErr, setQErr] = useState('')
  useEffect(() => { req('GET', '/legal/info').then(setInfo).catch(() => {}) }, [])
  const days = info?.officer?.reply_days || 30
  const set = k => e => setF({ ...f, [k]: e.target.value })
  async function send(e) {
    e.preventDefault(); setBusy(true); setErr('')
    try { const r = await req('POST', '/legal/grievance', { ...f, lang: t.lang }); setDone(r); setQ({ ticket: r.ticket, contact: f.contact }); setF({ ...f, message: '' }) }
    catch (x) { setErr(t.p(x.message)) } finally { setBusy(false) }
  }
  async function check(e) {
    e.preventDefault(); setQErr(''); setSt(null)
    try { setSt(await req('GET', `/legal/grievance/${encodeURIComponent(q.ticket.trim())}?contact=${encodeURIComponent(q.contact.trim())}`)) }
    catch (x) { setQErr(t.p(x.message)) }
  }
  const o = info?.officer
  return (
    <div className="lg-wrap">
      <LegalHead p="lg.gr" sub={t('lg.gr.sub', { n: days })} />
      <div className="lg-two">
        <form className="lg-card lg-form" onSubmit={send}>
          <h2>{t('lg.gr.formH')}</h2>
          <label htmlFor="gr-name">{t('lg.gr.name')}</label>
          <input id="gr-name" required minLength={2} maxLength={80} value={f.name} onChange={set('name')} autoComplete="name" />
          <label htmlFor="gr-contact">{t('lg.gr.contact')}</label>
          <input id="gr-contact" required minLength={5} maxLength={120} value={f.contact} onChange={set('contact')} autoComplete="email" />
          <label htmlFor="gr-cat">{t('lg.gr.category')}</label>
          <select id="gr-cat" value={f.category} onChange={set('category')}>{CATS.map(c => <option key={c} value={c}>{t('lg.gr.cat.' + c)}</option>)}</select>
          <label htmlFor="gr-msg">{t('lg.gr.message')}</label>
          <textarea id="gr-msg" required minLength={10} maxLength={3000} value={f.message} onChange={set('message')} placeholder={t('lg.gr.msgPh')} />
          <div className="lg-hp" aria-hidden="true"><input tabIndex={-1} autoComplete="off" value={f.website} onChange={set('website')} /></div>
          {err && <div className="lg-err" role="alert">{err}</div>}
          <button className="btn" style={{ marginTop: 14 }} disabled={busy}>{busy ? t('lg.gr.sending') : t('lg.gr.send')}</button>
          {done && <div className="lg-ok" role="status">{t('lg.gr.done', { t: done.ticket, n: done.reply_days })}</div>}
        </form>
        <div>
          <div className="lg-card">
            <h2>{t('lg.gr.officer')}</h2>
            {o ? <dl>
              <dt>{t('lg.gr.name')}</dt><dd>{o.name}</dd>
              <dt>{t('lg.gr.email')}</dt><dd><a href={'mailto:' + o.email}>{o.email}</a></dd>
              {o.phone && <><dt>{t('lg.gr.phone')}</dt><dd>{o.phone}</dd></>}
              <dt>{t('lg.gr.address')}</dt><dd>{o.address}</dd>
            </dl> : <p className="muted">...</p>}
          </div>
          <form className="lg-card lg-form" style={{ marginTop: 14 }} onSubmit={check}>
            <h2>{t('lg.gr.statusH')}</h2>
            <label htmlFor="gr-t">{t('lg.gr.ticket')}</label>
            <input id="gr-t" required value={q.ticket} onChange={e => setQ({ ...q, ticket: e.target.value })} placeholder="GRV-2612-ABC123" />
            <label htmlFor="gr-c">{t('lg.gr.contact')}</label>
            <input id="gr-c" required value={q.contact} onChange={e => setQ({ ...q, contact: e.target.value })} />
            <button className="btn ghost sm" style={{ marginTop: 10 }}>{t('lg.gr.check')}</button>
            {qErr && <div className="lg-err" role="alert">{qErr}</div>}
            {st && <div className="lg-ok" role="status">{t('lg.gr.statusLine', { s: t('lg.gr.status.' + st.status), d: t.date(st.created_at) })}</div>}
          </form>
          <p className="note" style={{ marginTop: 12 }}>{t('lg.gr.board')}</p>
        </div>
      </div>
    </div>
  )
}
