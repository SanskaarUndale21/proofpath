'use client'
// Offer: pay, start date, place, reply by. Accept, or decline with an optional reason. Props: { offer, job, onChange }
import { useState } from 'react'
import { useT } from '@/lib/i18n'
import { my } from '@/lib/api_comms'
import { Icon, Sheet, useUI } from '@/components/ui'
import './apps.css'

const REASONS = ['pay', 'place', 'other_offer', 'study', 'other']

export default function OfferCard({ offer: o, job, onChange }) {
  const t = useT()
  const { toast } = useUI()
  const [sheet, setSheet] = useState(''), [why, setWhy] = useState(''), [note, setNote] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  if (!o) return null
  async function go(accept) {
    setBusy(true); setErr('')
    try {
      await my.answer(o.id, accept, accept ? '' : [why && t('ma.offer.why.' + why), note].filter(Boolean).join(': '))
      toast(accept ? t('ma.offer.acceptedToast') : t('ma.offer.declinedToast')); setSheet(''); onChange?.()
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  const open = o.status === 'sent' && !o.expired
  return (
    <section className={'card pcl-card' + (open ? ' hot' : '')} id="offer">
      <div className="spread"><h3>{t('ma.offer.title')}</h3><span className={'tag' + (o.status === 'accepted' ? ' ok' : o.status === 'sent' ? ' ac' : ' bad')}>{t('ma.offer.st.' + (o.expired ? 'expired' : o.status))}</span></div>
      <dl className="pcl-facts">
        <div><dt>{t('ma.offer.role')}</dt><dd>{job.title}, {job.org}</dd></div>
        <div><dt>{t('ma.offer.pay')}</dt><dd>{o.pay}</dd></div>
        <div><dt>{t('ma.offer.start')}</dt><dd>{t.date(o.start_date)}</dd></div>
        {o.location && <div><dt>{t('ma.offer.where')}</dt><dd>{o.location}</dd></div>}
        <div><dt>{t('ma.offer.replyBy')}</dt><dd>{t.date(o.reply_by)}</dd></div>
      </dl>
      {o.note && <p className="quote">{o.note}</p>}
      {open && <>
        <div className="row pcl-two">
          <button className="btn" disabled={busy} onClick={() => setSheet('accept')}><Icon n="check" size={17} /> {t('ma.offer.accept')}</button>
          <button className="btn ghost" disabled={busy} onClick={() => setSheet('decline')}>{t('ma.offer.decline')}</button>
        </div>
        <p className="note">{t('ma.offer.honest')}</p>
      </>}
      {o.expired && <p className="note">{t('ma.offer.expiredBody')}</p>}
      {o.status === 'accepted' && <p className="muted">{t('ma.offer.acceptedBody', { org: job.org })}</p>}
      {o.status === 'declined' && <p className="muted">{t('ma.offer.declinedBody')}</p>}
      {o.status === 'withdrawn' && <p className="muted">{t('ma.offer.withdrawnBody')}</p>}
      {err && <p className="note bad-t" role="alert">{t.p(err)}</p>}
      <Sheet open={!!sheet} onClose={() => setSheet('')} title={t('ma.offer.title')}>
        {sheet === 'accept' && <>
          <h2 style={{ marginTop: 0 }}>{t('ma.offer.acceptQ')}</h2>
          <p className="muted">{t('ma.offer.acceptBody', { org: job.org, pay: o.pay, date: t.date(o.start_date) })}</p>
          <div className="sheet-actions"><button className="btn ghost" onClick={() => setSheet('')}>{t('ma.cancel')}</button>
            <button className="btn" disabled={busy} onClick={() => go(true)}>{t('ma.offer.acceptYes')}</button></div>
        </>}
        {sheet === 'decline' && <>
          <h2 style={{ marginTop: 0 }}>{t('ma.offer.declineQ')}</h2>
          <p className="muted">{t('ma.offer.declineBody')}</p>
          <div className="pcl-reasons">{REASONS.map(r => <label key={r} className={'rk-reason' + (why === r ? ' on' : '')}>
            <input type="radio" name="pcl-why" checked={why === r} onChange={() => setWhy(r)} /> {t('ma.offer.why.' + r)}</label>)}</div>
          <textarea value={note} maxLength={250} onChange={e => setNote(e.target.value)} placeholder={t('ma.offer.declinePh')} style={{ marginTop: 8 }} />
          <div className="sheet-actions"><button className="btn ghost" onClick={() => setSheet('')}>{t('ma.cancel')}</button>
            <button className="btn" disabled={busy} onClick={() => go(false)}>{t('ma.offer.declineYes')}</button></div>
        </>}
      </Sheet>
    </section>
  )
}
