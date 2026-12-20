'use client'
// Interview times: pick one, or ask for other times (at most twice). After booking: date, mode, add to calendar.
// Props: { schedule, job, onChange }
import { useState } from 'react'
import { useT } from '@/lib/i18n'
import { my, icsFor } from '@/lib/api_comms'
import { Icon, Sheet, useUI } from '@/components/ui'
import './apps.css'

export default function SlotPicker({ schedule: s, job, onChange }) {
  const t = useT()
  const { toast } = useUI()
  const [pick, setPick] = useState(null), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [ask, setAsk] = useState(false), [note, setNote] = useState('')
  if (!s) return null
  async function book() {
    setBusy(true); setErr('')
    try { await my.book(s.id, pick); toast(t('ma.slot.booked')); onChange?.() } catch (e) { setErr(e.message); onChange?.(true) } finally { setBusy(false) }
  }
  async function other() {
    setBusy(true); setErr('')
    try { await my.reschedule(s.id, note); toast(t('ma.slot.asked')); setAsk(false); onChange?.() } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  function cal() {
    const txt = icsFor({ title: t('ma.slot.calTitle', { job: job.title, org: job.org }), start: s.booked.start_at, minutes: s.minutes,
      where: s.mode === 'in_person' ? s.place : t('ma.slot.mode.' + s.mode), note: s.note })
    const a = document.createElement('a')
    a.href = 'data:text/calendar;charset=utf-8,' + encodeURIComponent(txt)
    a.download = 'interview.ics'
    a.click()
  }
  const mode = <span className="tag"><Icon n={s.mode === 'phone' ? 'mic' : s.mode === 'video' ? 'cam' : 'home'} size={14} /> {t('ma.slot.mode.' + s.mode)}, {t('ma.slot.mins', { n: s.minutes })}</span>
  return (
    <section className="card pcl-card" id="schedule">
      <div className="spread"><h3>{t('ma.slot.title')}</h3>{mode}</div>
      {s.status === 'offered' && <>
        <p className="muted">{t('ma.slot.pickBody', { n: s.panel_size })}</p>
        <div className="pcl-slots" role="radiogroup" aria-label={t('ma.slot.title')}>
          {s.slots.filter(x => x.status === 'open').map(x => <button key={x.id} role="radio" aria-checked={pick === x.id} className={'pcl-slot' + (pick === x.id ? ' on' : '')} onClick={() => setPick(x.id)}>
            <b>{t.date(x.start_at, { weekday: 'short', day: 'numeric', month: 'short', year: undefined })}</b>
            <span>{new Date(x.start_at).toLocaleTimeString(t.locale, { hour: 'numeric', minute: '2-digit' })}</span></button>)}
        </div>
        {s.mode === 'in_person' && s.place && <p className="note"><Icon n="home" size={14} /> {s.place}</p>}
        {s.note && <p className="note">{s.note}</p>}
        <button className="btn block" disabled={!pick || busy} onClick={book}><Icon n="check" size={17} /> {t('ma.slot.confirm')}</button>
        {s.reschedules_left > 0 ? <button className="btn ghost block" style={{ marginTop: 8 }} onClick={() => setAsk(true)}>{t('ma.slot.other', { n: s.reschedules_left })}</button>
          : <p className="note">{t('ma.slot.noMore')}</p>}
      </>}
      {s.status === 'booked' && s.booked && <>
        <p className="pcl-when"><Icon n="check" size={18} /> {t.dateTime(s.booked.start_at, { weekday: 'long' })}</p>
        <p className="muted">{s.mode === 'in_person' ? s.place : t('ma.slot.modeBody.' + s.mode)}</p>
        {s.note && <p className="note">{s.note}</p>}
        <div className="row">
          <button className="btn sm" onClick={cal}><Icon n="download" size={16} /> {t('ma.slot.cal')}</button>
          {s.reschedules_left > 0 && <button className="btn ghost sm" onClick={() => setAsk(true)}>{t('ma.slot.change', { n: s.reschedules_left })}</button>}
        </div>
      </>}
      {s.status === 'reschedule' && <p className="muted"><Icon n="flame" size={16} /> {t('ma.slot.waitNew')}</p>}
      {s.status === 'done' && <p className="muted"><Icon n="check" size={16} /> {t('ma.slot.done')}</p>}
      {s.status === 'no_show' && <p className="muted"><Icon n="alert" size={16} /> {t('ma.slot.noShow')}</p>}
      {err && <p className="note bad-t" role="alert">{t.p(err)}</p>}
      <Sheet open={ask} onClose={() => setAsk(false)} title={t('ma.slot.otherTitle')}>
        <h2 style={{ marginTop: 0 }}>{t('ma.slot.otherTitle')}</h2>
        <p className="muted">{t('ma.slot.otherBody', { n: s.reschedules_left })}</p>
        <textarea value={note} maxLength={300} onChange={e => setNote(e.target.value)} placeholder={t('ma.slot.otherPh')} />
        <div className="sheet-actions"><button className="btn ghost" onClick={() => setAsk(false)}>{t('ma.cancel')}</button>
          <button className="btn" disabled={busy} onClick={other}>{t('ma.slot.otherSend')}</button></div>
      </Sheet>
    </section>
  )
}
