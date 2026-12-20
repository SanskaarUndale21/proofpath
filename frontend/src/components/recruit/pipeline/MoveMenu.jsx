'use client'
// "Move to" for one applicant, and the single place that performs a move from the board, the list and the card menu.
//   const mover = useMove({ onDone, admin })   mover.start(app, to)   mover.menu(app)   {mover.ui}
// Rules come from the server (lite.allowed / lite.blocked): legal targets are buttons, the rest are shown greyed with why.
// Not now always goes through Reject with feedback (C), Offer through the offer dialog (C). Moving back, reopening and
// a job admin's override ask for a reason, which is logged with the move.
import { useCallback, useState } from 'react'
import Link from 'next/link'
import { useT } from '@/lib/i18n'
import { Icon, Sheet, useUI } from '@/components/ui'
import { hire } from '@/lib/api_hire'
import { ORDER, needsReason } from '@/lib/api_jobs'
import { StageBadge } from '@/components/recruit/kit'
import RejectDialog from '@/components/recruit/comms/RejectDialog'
import OfferDialog from '@/components/recruit/comms/OfferDialog'
import './pipeline.css'

const who = (t, a) => (a?.revealed && a?.name ? a.name : a?.alias || '')

export function MoveSheet({ app, open, onClose, onPick, admin }) {
  const t = useT()
  if (!app) return <Sheet open={false} onClose={onClose} title="" />
  const allowed = new Set(app.allowed || [])
  const blocked = app.blocked || {}
  const targets = ORDER.filter(s => s !== app.stage && (allowed.has(s) || blocked[s]))
  return (
    <Sheet open={open} onClose={onClose} title={t('rj.move.title', { who: who(t, app) })}>
      <h2 style={{ marginTop: 0 }}>{t('rj.move.title', { who: who(t, app) })}</h2>
      <p className="muted" style={{ marginTop: -4 }}>{t('rj.move.now')} <StageBadge stage={app.stage} /></p>
      {app.read_only && <p className="pj-ro"><Icon n="lock" size={16} /> {t('rj.move.readOnly')}</p>}
      {!targets.length && <p className="muted">{t('rj.move.none')}</p>}
      <div className="pj-moves">
        {targets.map(s => {
          const ok = allowed.has(s)
          if (s === 'not_now') {
            return <button key={s} className="pj-move rej" disabled={!ok} onClick={() => onPick(app, s)}>
              <span>{t('rj.move.reject')}<small style={{ display: 'block' }}>{t('rj.move.rejectSub')}</small></span><Icon n="arrow" size={16} /></button>
          }
          return <div key={s}>
            <button className="pj-move" disabled={!ok} onClick={() => onPick(app, s)}>
              <span>{t('rj.move.to', { s: t('r.stage.' + s) })}
                {ok && needsReason(app.stage, s) && <small style={{ display: 'block' }}>{t('rj.move.needReason')}</small>}
                {!ok && <span className="pj-move-why">{t.p(blocked[s])}</span>}</span>
              {ok && <Icon n="arrow" size={16} />}
            </button>
            {!ok && admin && <button className="pj-ovr" onClick={() => onPick(app, s, { override: true })}>{t('rj.move.override')}</button>}
          </div>
        })}
      </div>
      <div className="sheet-actions">
        <Link className="btn ghost" href={`/r/applicant?id=${app.id}`}>{t('rj.move.openApp')}</Link>
        <button className="btn ghost" onClick={onClose}>{t('r.kit.close')}</button>
      </div>
    </Sheet>
  )
}

export function ReasonSheet({ ask, onClose, onConfirm }) {
  const t = useT()
  const [note, setNote] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const key = ask ? (ask.override ? 'override' : ask.app?.stage === 'not_now' ? 'reopen' : 'back') : 'back'
  async function go() {
    setBusy(true); setErr('')
    try { await onConfirm(note.trim()); setNote('') } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  return (
    <Sheet open={!!ask} onClose={() => { setNote(''); setErr(''); onClose() }} title={t('rj.reason.title.' + key)}>
      {ask && <>
        <h2 style={{ marginTop: 0 }}>{t('rj.reason.title.' + key)}</h2>
        <p className="muted">{t('rj.reason.body.' + key, { who: who(t, ask.app), s: t('r.stage.' + ask.to), n: ask.count || 1 })}</p>
        <label className="lbl" htmlFor="pj-why">{t('rj.reason.label')}</label>
        <textarea id="pj-why" style={{ minHeight: 70 }} value={note} maxLength={300} onChange={e => setNote(e.target.value)} placeholder={t('rj.reason.ph')} />
        <div className="pj-count">{t('rj.reason.min')}</div>
        {err && <p className="bad-t">{err}</p>}
        <div className="sheet-actions">
          <button className="btn ghost" onClick={onClose}>{t('r.kit.cancel')}</button>
          <button className="btn" disabled={busy || note.trim().length < 5} onClick={go}>{t('rj.move.to', { s: t('r.stage.' + ask.to) })}</button>
        </div>
      </>}
    </Sheet>
  )
}

export function useMove({ onDone, admin } = {}) {
  const t = useT()
  const { toast } = useUI()
  const [menuApp, setMenuApp] = useState(null)
  const [rej, setRej] = useState(null), [offer, setOffer] = useState(null), [ask, setAsk] = useState(null)
  const done = useCallback(() => { onDone?.() }, [onDone])

  const go = useCallback(async (app, to, extra = {}) => {
    try {
      await hire.stage(app.id, { to, ...extra })
      toast(t('rj.move.done', { who: who(t, app), s: t('r.stage.' + to) }))
      done()
    } catch (e) { toast(e.message); throw e }
  }, [t, toast, done])

  const start = useCallback((app, to, opts = {}) => {
    setMenuApp(null)
    if (!app || to === app.stage) return
    const allowed = (app.allowed || []).includes(to)
    if (!allowed && !opts.override) { toast(t.p(app.blocked?.[to]) || t('rj.move.cannot', { s: t('r.stage.' + to) })); return }
    if (to === 'not_now') return setRej([app])
    if (to === 'offer' && !opts.override) return setOffer(app)
    if (opts.override || needsReason(app.stage, to)) return setAsk({ app, to, override: !!opts.override })
    go(app, to).catch(() => {})
  }, [go, t, toast])

  const ui = <>
    <MoveSheet app={menuApp} open={!!menuApp} onClose={() => setMenuApp(null)} onPick={start} admin={admin} />
    <ReasonSheet ask={ask} onClose={() => setAsk(null)} onConfirm={async note => {
      const code = ask.override ? 'override' : ask.app.stage === 'not_now' ? 'reopened' : 'moved_back'
      await go(ask.app, ask.to, { reason_code: code, note, override: !!ask.override })
      setAsk(null)
    }} />
    <RejectDialog open={!!rej} onClose={() => setRej(null)} apps={rej || []} onDone={() => { setRej(null); done() }} />
    <OfferDialog open={!!offer} onClose={() => setOffer(null)} app={offer} onDone={() => { setOffer(null); done() }} />
  </>
  return { start, menu: setMenuApp, ui }
}
