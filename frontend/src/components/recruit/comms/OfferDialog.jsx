'use client'
// Offer (package C). Props: { open, onClose, app, onDone }. Needs the name revealed (the backend refuses before).
// From Team interview with no submitted scorecard, or from Shortlisted (skips the team interview), a reason is needed.
import { useEffect, useState } from 'react'
import { useT } from '@/lib/i18n'
import { comms } from '@/lib/api_comms'
import { AliasName } from '@/components/recruit/kit'
import { Icon, Sheet, useUI } from '@/components/ui'
import './comms.css'

const day = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10) }

export default function OfferDialog({ open, onClose, app, onDone }) {
  const t = useT()
  const { toast } = useUI()
  const [f, setF] = useState({ pay: '', start_date: day(21), location: '', reply_by: day(5), note: '', reason: '' }), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  useEffect(() => { if (open) { setErr(''); setF(x => ({ ...x, start_date: day(21), reply_by: day(5), reason: '' })) } }, [open])
  if (!app) return null
  const set = k => e => setF({ ...f, [k]: e.target.value })
  const blocked = app.blocked?.offer
  const needOverride = !!blocked && app.revealed
  const valid = f.pay.trim() && f.start_date && f.reply_by && f.reply_by <= f.start_date && (!needOverride || f.reason.trim().length >= 5)
  async function send() {
    setBusy(true); setErr('')
    try { await comms.offer(app.id, { ...f, override: needOverride }); toast(t('rc.offer.sent')); onDone?.() }
    catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  return (
    <Sheet open={open} onClose={onClose} title={t('rc.offer.title')}>
      <h2 style={{ marginTop: 0 }}>{t('rc.offer.title')}</h2>
      <p className="muted" style={{ marginTop: -6 }}><AliasName app={app} /></p>
      {!app.revealed ? <div className="pc-box"><p><Icon n="lock" size={16} /> {t('rc.offer.reveal')}</p><p className="note">{t('r.blind.notYet')}</p></div> : <>
        <div className="grid2 pc-grid">
          <div><label className="lbl">{t('rc.offer.pay')}</label><input value={f.pay} maxLength={80} onChange={set('pay')} placeholder={t('rc.offer.payPh')} /></div>
          <div><label className="lbl">{t('rc.offer.where')}</label><input value={f.location} maxLength={120} onChange={set('location')} placeholder={t('rc.offer.wherePh')} /></div>
          <div><label className="lbl">{t('rc.offer.start')}</label><input type="date" value={f.start_date} min={day(0)} onChange={set('start_date')} /></div>
          <div><label className="lbl">{t('rc.offer.replyBy')}</label><input type="date" value={f.reply_by} min={day(0)} onChange={set('reply_by')} /></div>
        </div>
        {f.reply_by > f.start_date && <p className="note bad-t">{t('rc.offer.order')}</p>}
        <label className="lbl">{t('rc.offer.note')}</label>
        <textarea value={f.note} maxLength={300} onChange={set('note')} placeholder={t('rc.offer.notePh')} style={{ minHeight: 60 }} />
        {needOverride && <div className="pc-box warn"><p><Icon n="alert" size={16} /> {t.p(blocked)}</p>
          <label className="lbl">{t('rc.offer.why')}</label>
          <input value={f.reason} maxLength={300} onChange={set('reason')} placeholder={t('rc.offer.whyPh')} /></div>}
        <p className="note">{t('rc.offer.flow')}</p>
      </>}
      {err && <p className="note bad-t" role="alert">{t.p(err)}</p>}
      <div className="sheet-actions">
        <button className="btn ghost" onClick={onClose}>{t('r.kit.cancel')}</button>
        {app.revealed && <button className="btn" disabled={busy || !valid} onClick={send}><Icon n="send" size={16} /> {t('rc.offer.send')}</button>}
      </div>
    </Sheet>
  )
}
