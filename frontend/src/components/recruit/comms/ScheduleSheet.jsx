'use client'
// Team interview scheduling (package C). Props: { open, onClose, app, onDone }.
// Offer 3 to 6 times; the candidate picks one in the app (or on the no-login /slot page). Booking moves Shortlisted
// to Team interview. After booking: reminders plan, Send reminder, Mark done, No-show, Cancel, Send new times.
import { useEffect, useState } from 'react'
import { useT } from '@/lib/i18n'
import { comms, isoToLocal, localToIso } from '@/lib/api_comms'
import { AliasName } from '@/components/recruit/kit'
import { Icon, Sheet, useUI } from '@/components/ui'
import './comms.css'

const MIN = [20, 30, 45, 60]
const MODES = ['video', 'phone', 'in_person']

function defaults() {
  const d = (days, h) => { const x = new Date(); x.setDate(x.getDate() + days); x.setHours(h, 0, 0, 0); return isoToLocal(x.toISOString()) }
  return [d(1, 10), d(1, 15), d(2, 11)]
}

export default function ScheduleSheet({ open, onClose, app, onDone }) {
  const t = useT()
  const { toast } = useUI()
  const [data, setData] = useState(null), [form, setForm] = useState(false), [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  const [f, setF] = useState({ interviewers: [], minutes: 30, mode: 'video', place: '', note: '', slots: defaults() })
  const load = () => app && comms.schedule(app.id).then(r => {
    setData(r)
    const live = r.schedule && ['offered', 'booked', 'reschedule'].includes(r.schedule.status)
    setForm(!live)
    setF(x => ({ ...x, interviewers: x.interviewers.length ? x.interviewers : r.team.filter(m => ['admin', 'recruiter', 'tpo'].includes(m.team_role)).slice(0, 1).map(m => m.user_id) }))
  }).catch(e => setErr(e.message))
  useEffect(() => { if (open) { setErr(''); setData(null); setF(x => ({ ...x, slots: defaults(), note: '' })); load() } }, [open, app?.id])
  if (!app) return null
  const s = data?.schedule
  const set = k => v => setF({ ...f, [k]: v })
  const toggleIv = id => set('interviewers')(f.interviewers.includes(id) ? f.interviewers.filter(x => x !== id) : [...f.interviewers, id])
  const okStage = ['shortlisted', 'panel'].includes(app.stage)
  const valid = f.interviewers.length > 0 && f.slots.filter(Boolean).length >= 3 && (f.mode !== 'in_person' || f.place.trim().length >= 5)

  async function send() {
    setBusy(true); setErr('')
    try {
      const slots = f.slots.map(localToIso).filter(Boolean)
      await comms.offerTimes(app.id, { ...f, slots })
      toast(t('rc.sch.sentToast')); onDone?.()
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  async function outcome(status) {
    setBusy(true); setErr('')
    try { await comms.outcome(s.id, { status }); toast(t('rc.sch.out.' + status)); onDone?.() } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  async function remind() {
    setErr('')
    try { await comms.remind(s.id); toast(t('rc.db.reminded')) } catch (e) { setErr(e.message) }
  }

  return (
    <Sheet open={open} onClose={onClose} title={t('rc.sch.title')}>
      <h2 style={{ marginTop: 0 }}>{t('rc.sch.title')}</h2>
      <p className="muted" style={{ marginTop: -6 }}><AliasName app={app} /></p>
      {!data && !err && <p className="muted">{t('r.kit.loading')}</p>}

      {s && !form && <div className="pc-box">
        <div className="spread"><b>{t('rc.sch.st.' + s.status)}</b><span className="tag">{t('rc.sch.mode.' + s.mode)}, {t('rc.sch.mins', { n: s.minutes })}</span></div>
        {s.booked ? <p className="pc-when"><Icon n="check" size={16} /> {t.dateTime(s.booked.start_at, { weekday: 'short' })}</p>
          : <ul className="pc-slots">{s.slots.map(x => <li key={x.id} className={'s-' + x.status}>{t.dateTime(x.start_at, { weekday: 'short' })} <small>{t('rc.sch.slot.' + x.status)}</small></li>)}</ul>}
        {s.place && <p className="note">{s.place}</p>}
        <p className="note">{t('rc.sch.panel')}: {s.interviewers.map(i => i.name).join(', ')}</p>
        {s.status === 'reschedule' && <p className="pc-why"><Icon n="alert" size={14} /> {t('rc.sch.asked')}</p>}
        <p className="note">{t('rc.sch.left', { n: s.reschedules_left })}</p>
        {s.reminders?.length > 0 && <div className="pc-rem">{s.reminders.map(r => <span key={r.key} className={'tag' + (r.due ? ' ok' : '')}>{t('rc.sch.rem.' + r.key)}: {r.due ? t('rc.sch.remDue') : t.dateTime(r.at)}</span>)}</div>}
        {s.status === 'offered' && <p className="note">{t('rc.sch.link')} <code>/slot?t={s.token}</code></p>}
        <div className="row" style={{ marginTop: 10 }}>
          {['offered', 'booked'].includes(s.status) && <button className="btn ghost sm" disabled={busy} onClick={remind}><Icon n="send" size={15} /> {t('rc.db.remind')}</button>}
          {s.status === 'booked' && <button className="btn sm" disabled={busy} onClick={() => outcome('done')}><Icon n="check" size={15} /> {t('rc.sch.markDone')}</button>}
          {s.status === 'booked' && <button className="btn ghost sm" disabled={busy} onClick={() => outcome('no_show')}>{t('rc.sch.noShow')}</button>}
          {['offered', 'booked', 'reschedule'].includes(s.status) && <button className="btn ghost sm pc-bad" disabled={busy} onClick={() => outcome('cancelled')}>{t('rc.sch.cancel')}</button>}
          {okStage && <button className="btn ghost sm" onClick={() => setForm(true)}>{t('rc.sch.newTimes')}</button>}
        </div>
      </div>}

      {form && (okStage ? <>
        {s && ['done', 'no_show'].includes(s.status) && <p className="note">{t('rc.sch.prev', { st: t('rc.sch.st.' + s.status) })}</p>}
        <div className="cap" style={{ marginTop: 6 }}>{t('rc.sch.who')}</div>
        <div className="pc-chips">{(data?.team || []).map(m => <button key={m.user_id} type="button" className={'chip' + (f.interviewers.includes(m.user_id) ? ' on' : '')}
          aria-pressed={f.interviewers.includes(m.user_id)} onClick={() => toggleIv(m.user_id)}>{m.name} <small className="muted">{t('rc.role.' + m.team_role)}</small></button>)}</div>
        <div className="cap" style={{ marginTop: 12 }}>{t('rc.sch.length')}</div>
        <div className="seg">{MIN.map(m => <button key={m} className={f.minutes === m ? 'on' : ''} onClick={() => set('minutes')(m)}>{t('rc.sch.mins', { n: m })}</button>)}</div>
        <div className="cap">{t('rc.sch.how')}</div>
        <div className="seg">{MODES.map(m => <button key={m} className={f.mode === m ? 'on' : ''} onClick={() => set('mode')(m)}>{t('rc.sch.mode.' + m)}</button>)}</div>
        {f.mode === 'in_person' && <><label className="lbl">{t('rc.sch.place')}</label><input value={f.place} maxLength={200} onChange={e => set('place')(e.target.value)} placeholder={t('rc.sch.placePh')} /></>}
        <label className="lbl">{t('rc.sch.times')}</label>
        <div className="pc-times">{f.slots.map((v, i) => <div key={i} className="row">
          <input type="datetime-local" value={v} onChange={e => set('slots')(f.slots.map((x, j) => j === i ? e.target.value : x))} aria-label={t('rc.sch.timeN', { n: i + 1 })} style={{ flex: 1, minWidth: 0 }} />
          {f.slots.length > 3 && <button className="btn ghost sm" aria-label={t('rc.sch.remove')} onClick={() => set('slots')(f.slots.filter((_, j) => j !== i))}><Icon n="x" size={15} /></button>}
        </div>)}</div>
        {f.slots.length < 6 && <button className="btn ghost sm" style={{ marginTop: 6 }} onClick={() => set('slots')([...f.slots, defaults()[2]])}>{t('rc.sch.addTime')}</button>}
        <p className="note">{t('rc.sch.tz')}</p>
        <label className="lbl">{t('rc.sch.note')}</label>
        <input value={f.note} maxLength={300} onChange={e => set('note')(e.target.value)} placeholder={t('rc.sch.notePh')} />
        {err && <p className="note bad-t" role="alert">{t.p(err)}</p>}
        <div className="sheet-actions">
          {s && ['offered', 'booked', 'reschedule'].includes(s.status) && <button className="btn ghost" onClick={() => setForm(false)}>{t('r.kit.cancel')}</button>}
          <button className="btn" disabled={busy || !valid} onClick={send}><Icon n="send" size={16} /> {t('rc.sch.send')}</button>
        </div>
        {s && ['offered', 'booked'].includes(s.status) && <p className="note">{t('rc.sch.replaceNote')}</p>}
      </> : <p className="muted">{t('rc.sch.stageOnly')}</p>)}
      {!form && err && <p className="note bad-t" role="alert">{t.p(err)}</p>}
    </Sheet>
  )
}
