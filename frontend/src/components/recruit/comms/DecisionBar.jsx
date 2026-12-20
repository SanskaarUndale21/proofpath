'use client'
// Decision bar for one application (package C). Props: { app, onChange }. app is the lite shape (allowed, blocked, offer,
// revealed, read_only). The primary button is the next legal step; Message, Schedule, Reject, Offer and More sit beside it.
// Every action goes through the backend state machine; onChange() runs after any success so the page reloads the app.
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useT } from '@/lib/i18n'
import { hire } from '@/lib/api_hire'
import { comms } from '@/lib/api_comms'
import { Icon, Sheet, useUI } from '@/components/ui'
import ComposeSheet from './ComposeSheet'
import RejectDialog from './RejectDialog'
import ScheduleSheet from './ScheduleSheet'
import OfferDialog from './OfferDialog'
import ThreadDrawer from './ThreadDrawer'
import './comms.css'

const ORDER = ['applied', 'review', 'interview', 'shortlisted', 'panel', 'offer', 'hired']
const BACK = { review: 'applied', interview: 'review', shortlisted: 'interview', panel: 'shortlisted' }

// The forward step a recruiter would normally take next from each stage.
function primaryOf(app) {
  const a = app.allowed || [], st = app.stage
  if (st === 'applied') return a.includes('review') ? { kind: 'move', to: 'review' } : null
  if (st === 'review') return a.includes('interview') ? { kind: 'move', to: 'interview' } : a.includes('shortlisted') ? { kind: 'move', to: 'shortlisted' } : null
  if (st === 'interview') return { kind: 'move', to: 'shortlisted', off: !a.includes('shortlisted'), why: app.blocked?.shortlisted }
  if (st === 'shortlisted') return { kind: 'schedule' }
  if (st === 'panel') return { kind: 'offer', off: !app.revealed, why: !app.revealed ? app.blocked?.offer : null }
  if (st === 'offer') return app.offer === 'accepted' ? { kind: 'move', to: 'hired' } : { kind: 'wait' }
  if (st === 'not_now') return { kind: 'reopen' }
  return null
}

// Sheets render at the body so a sticky bar or column (its own stacking context) never covers them.
function Portal({ children }) {
  const [ok, setOk] = useState(false)
  useEffect(() => setOk(true), [])
  return ok ? createPortal(children, document.body) : null
}

export default function DecisionBar({ app, onChange }) {
  const t = useT()
  const { toast } = useUI()
  const [open, setOpen] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [more, setMore] = useState(false)
  const [reason, setReason] = useState({ to: null, note: '' }), [offerId, setOfferId] = useState(null), [sched, setSched] = useState(null)
  useEffect(() => { setErr(''); setMore(false) }, [app?.id, app?.stage])
  useEffect(() => {
    if (!app?.id || app.stage !== 'offer') { setOfferId(null); return }
    comms.getOffer(app.id).then(r => setOfferId(r.offer?.status === 'sent' || r.offer?.status === 'accepted' ? r.offer.id : null)).catch(() => {})
  }, [app?.id, app?.stage, app?.offer])
  useEffect(() => {
    if (!app?.id || !['interview', 'shortlisted', 'panel'].includes(app.stage)) { setSched(null); return }
    comms.schedule(app.id).then(r => setSched(r.schedule)).catch(() => setSched(null))
  }, [app?.id, app?.stage])
  if (!app) return null

  const done = msg => { if (msg) toast(msg); setOpen(''); setReason({ to: null, note: '' }); onChange?.() }
  async function move(to, note = '') {
    setBusy(true); setErr('')
    try { await hire.stage(app.id, { to, note, override: false }); done(t('rc.db.moved', { stage: t('r.stage.' + to) })) }
    catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  async function withdrawOffer() {
    setBusy(true); setErr('')
    try { await comms.withdrawOffer(offerId, reason.note); done(t('rc.offer.withdrawn')) } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  async function remind() {
    setErr('')
    try {
      if (sched && ['offered', 'booked'].includes(sched.status)) await comms.remind(sched.id)
      else await comms.send({ app_ids: [app.id], template_key: app.stage === 'interview' ? 'ai_interview_invite' : 'reminder', channel: 'in_app' })
      toast(t('rc.db.reminded'))
    } catch (e) { setErr(e.message) }
  }

  const ro = app.read_only || ['hired', 'withdrawn'].includes(app.stage)
  const p = primaryOf(app)
  const active = ORDER.slice(0, 6).includes(app.stage)
  const canSchedule = ['shortlisted', 'panel'].includes(app.stage) && !ro
  const canOffer = ['shortlisted', 'panel'].includes(app.stage) && !ro
  const back = BACK[app.stage]
  const backOk = back && (app.allowed || []).includes(back)
  const label = p && {
    move: t('rc.db.to.' + p.to), schedule: sched?.status === 'booked' ? t('rc.db.seeInterview') : sched?.status === 'offered' ? t('rc.db.seeTimes') : t('rc.db.schedule'),
    offer: t('rc.db.offer'), wait: t('rc.db.waitOffer'), reopen: t('rc.db.reopen'),
  }[p.kind]
  function primary() {
    if (!p || p.off) return
    if (p.kind === 'move') return move(p.to)
    if (p.kind === 'schedule') return setOpen('schedule')
    if (p.kind === 'offer') return setOpen('offer')
    if (p.kind === 'reopen') return setReason({ to: 'review', note: '' })
  }
  const waitIv = app.stage === 'interview' && !app.interview?.done

  return (
    <div className="pc-decide" aria-label={t('rc.db.aria')}>
      {ro ? <div className="pc-final"><Icon n={app.stage === 'hired' ? 'check' : 'lock'} size={18} /> {app.stage === 'hired' ? t('rc.db.hiredFinal') : app.stage === 'withdrawn' ? t('rc.db.withdrawnFinal') : t('rc.db.closed')}</div>
        : <>
          {p && <button className="btn pc-primary" disabled={busy || p.off || p.kind === 'wait'} title={p.why || undefined} onClick={primary}>
            {p.kind === 'wait' ? <Icon n="flame" size={17} /> : <Icon n="arrow" size={17} />} {label}</button>}
          {p?.off && p.why && <p className="pc-why"><Icon n="alert" size={14} /> {t.p(p.why)}</p>}
          {waitIv && <p className="pc-why"><Icon n="flame" size={14} /> {t('rc.db.waitIv')}</p>}
          {app.stage === 'offer' && app.offer === 'sent' && <p className="pc-why"><Icon n="flame" size={14} /> {t('rc.db.offerSent')}</p>}
          {app.stage === 'offer' && app.offer === 'accepted' && <p className="pc-why ok"><Icon n="check" size={14} /> {t('rc.db.offerAccepted')}</p>}
        </>}
      <div className="pc-actions">
        <button className="btn ghost sm" onClick={() => setOpen('message')} disabled={ro && app.stage !== 'hired'}><Icon n="send" size={16} /> {t('rc.db.message')}</button>
        <button className="btn ghost sm" onClick={() => setOpen('thread')}><Icon n="list" size={16} /> {t('rc.db.thread')}{app.unread > 0 && <span className="pc-dot">{app.unread}</span>}</button>
        {canSchedule && p?.kind !== 'schedule' && <button className="btn ghost sm" onClick={() => setOpen('schedule')}><Icon n="people" size={16} /> {t('rc.db.scheduleShort')}</button>}
        {active && !ro && <button className="btn ghost sm pc-bad" onClick={() => setOpen('reject')}><Icon n="x" size={16} /> {t('rc.db.reject')}</button>}
        {!ro && <button className="btn ghost sm" aria-expanded={more} onClick={() => setMore(!more)}>{t('rc.db.more')}</button>}
      </div>
      {more && !ro && <div className="pc-more">
        {canOffer && p?.kind !== 'offer' && <button className="linkrow" onClick={() => { setMore(false); setOpen('offer') }}>{t('rc.db.offer')}<Icon n="arrow" size={16} /></button>}
        {(waitIv || ['offered', 'booked'].includes(sched?.status)) && <button className="linkrow" onClick={() => { setMore(false); remind() }}>{t('rc.db.remind')}<Icon n="send" size={16} /></button>}
        {back && <button className="linkrow" disabled={!backOk} title={!backOk ? t.p(app.blocked?.[back] || '') : undefined}
          onClick={() => { setMore(false); setReason({ to: back, note: '' }) }}>{t('rc.db.back', { stage: t('r.stage.' + back) })}<Icon n="back" size={16} /></button>}
        {app.stage === 'offer' && offerId && <button className="linkrow pc-bad" onClick={() => { setMore(false); setReason({ to: 'withdraw_offer', note: '' }) }}>{t('rc.db.withdrawOffer')}<Icon n="x" size={16} /></button>}
      </div>}
      {err && <p className="note bad-t" role="alert">{t.p(err)}</p>}

      <Portal>
      <Sheet open={!!reason.to} onClose={() => setReason({ to: null, note: '' })} title={t('rc.db.reasonTitle')}>
        {reason.to && <>
          <h2 style={{ marginTop: 0 }}>{reason.to === 'withdraw_offer' ? t('rc.db.withdrawOffer') : reason.to === 'review' && app.stage === 'not_now' ? t('rc.db.reopen') : t('rc.db.back', { stage: t('r.stage.' + reason.to) })}</h2>
          <p className="muted">{reason.to === 'withdraw_offer' ? t('rc.offer.withdrawBody') : t('rc.db.reasonBody')}</p>
          <textarea value={reason.note} maxLength={300} onChange={e => setReason({ ...reason, note: e.target.value })} placeholder={t('rc.db.reasonPh')} />
          {err && <p className="note bad-t">{t.p(err)}</p>}
          <div className="sheet-actions">
            <button className="btn ghost" onClick={() => setReason({ to: null, note: '' })}>{t('r.kit.cancel')}</button>
            <button className="btn" disabled={busy || reason.note.trim().length < 5}
              onClick={() => reason.to === 'withdraw_offer' ? withdrawOffer() : move(reason.to, reason.note)}>{t('r.kit.confirm')}</button>
          </div>
        </>}
      </Sheet>
      <ComposeSheet open={open === 'message'} onClose={() => setOpen('')} apps={[app]} onSent={() => done()} />
      <ScheduleSheet open={open === 'schedule'} onClose={() => setOpen('')} app={app} onDone={() => done()} />
      <RejectDialog open={open === 'reject'} onClose={() => setOpen('')} apps={[app]} onDone={() => done()} />
      <OfferDialog open={open === 'offer'} onClose={() => setOpen('')} app={app} onDone={() => done()} />
      <ThreadDrawer open={open === 'thread'} onClose={() => { setOpen(''); if (app.unread) onChange?.() }} app={app} onWrite={() => setOpen('message')} />
      </Portal>
    </div>
  )
}
