'use client'
// "Report this question" under a challenge item. Sends only the item id, a reason and an optional note.
import { useState } from 'react'
import { useT } from '@/lib/i18n'
import { useAuth } from '@/lib/auth'
import { Icon, Sheet, useUI } from '@/components/ui'
import { reportQuestion } from '@/lib/api_ops'
import './ops.css'

const REASONS = ['wrong_answer', 'unclear', 'translation', 'offensive', 'other']

export default function ReportQuestion({ itemId }) {
  const t = useT()
  const { user } = useAuth() || {}
  const { toast } = useUI()
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  if (!user || !itemId) return null
  async function send() {
    setBusy(true); setErr('')
    try {
      await reportQuestion({ item_id: itemId, reason, note: note.trim() })
      setOpen(false); setReason(''); setNote('')
      toast(t('op.rq.thanks'))
    } catch (e) { setErr(t.p(e.message)) } finally { setBusy(false) }
  }
  return (
    <div className="op-report">
      <button type="button" className="op-linkbtn" onClick={() => setOpen(true)}><Icon n="alert" size={14} /> {t('op.rq.open')}</button>
      <Sheet open={open} onClose={() => setOpen(false)} title={t('op.rq.title')}>
        <h2 style={{ marginTop: 0 }}>{t('op.rq.title')}</h2>
        <p className="op-sub">{t('op.rq.sub')}</p>
        <div className="op-reasons" role="radiogroup" aria-label={t('op.rq.title')}>
          {REASONS.map(r => (
            <label key={r} className={reason === r ? 'on' : ''}>
              <input type="radio" name="rq" checked={reason === r} onChange={() => setReason(r)} /> {t('op.rq.r.' + r)}
            </label>))}
        </div>
        <label className="op-sub" htmlFor="rq-note">{t('op.rq.note')}</label>
        <textarea id="rq-note" value={note} maxLength={500} onChange={e => setNote(e.target.value)} placeholder={t('op.rq.notePh')} />
        {err && <p className="bad-t">{err}</p>}
        <button className="btn block" disabled={!reason || busy} onClick={send}>{busy ? t('op.sending') : t('op.rq.send')}</button>
      </Sheet>
    </div>
  )
}
