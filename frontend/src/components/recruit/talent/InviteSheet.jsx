'use client'
// Invite one or more blind candidates to apply to a job. The learner accepts before they become an applicant.
// Props: { open, onClose, aliases: ['K-XXXXX'], jobs?: [{id,title}], defaultJob?, onDone(result) }
import { useEffect, useState } from 'react'
import { useT } from '@/lib/i18n'
import { Sheet, useUI } from '@/components/ui'
import { talent } from '@/lib/api_talent'
import { Results } from './parts'
import './talent.css'

export default function InviteSheet({ open, onClose, aliases = [], jobs, defaultJob, onDone }) {
  const t = useT()
  const { toast } = useUI()
  const [js, setJs] = useState(jobs || null), [job, setJob] = useState(defaultJob || ''), [note, setNote] = useState('')
  const [left, setLeft] = useState(null), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [res, setRes] = useState(null)
  useEffect(() => {
    if (!open) return
    setErr(''); setRes(null); setNote('')
    talent.options().then(o => { setJs(o.jobs); setLeft(o.invites.left); setJob(j => j || defaultJob || o.jobs[0]?.id || '') }).catch(e => setErr(e.message))
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
  async function go() {
    setBusy(true); setErr('')
    try {
      const r = await talent.invite({ aliases, job_id: job, note })
      setRes(r.results); setLeft(r.left)
      toast(t('rtl.inv.sent', { n: r.sent }))
      onDone?.(r)
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  const over = left != null && aliases.length > left
  return (
    <Sheet open={open} onClose={onClose} title={t('rtl.inv.title')}>
      <div className="ptl-sheet">
        <h2>{t('rtl.inv.title')}</h2>
        <p className="muted">{t('rtl.inv.body', { n: aliases.length })}</p>
        <div className="ptl-tags" style={{ margin: '4px 0 10px' }}>{aliases.slice(0, 12).map(a => <span key={a} className="ptl-tag st">{a}</span>)}
          {aliases.length > 12 && <span className="ptl-tag dim">+{aliases.length - 12}</span>}</div>
        <label className="l" htmlFor="ptl-inv-job">{t('rtl.inv.job')}</label>
        <select id="ptl-inv-job" value={job} onChange={e => setJob(e.target.value)} disabled={!js?.length}>
          {(js || []).map(j => <option key={j.id} value={j.id}>{j.title}</option>)}
        </select>
        {js && !js.length && <div className="ptl-note warn">{t('rtl.inv.noJobs')}</div>}
        <label className="l" htmlFor="ptl-inv-note">{t('rtl.inv.note')}</label>
        <textarea id="ptl-inv-note" style={{ minHeight: 70 }} maxLength={400} value={note} onChange={e => setNote(e.target.value)} placeholder={t('rtl.inv.notePh')} />
        <div className="ptl-note">{t('rtl.inv.hidden')}</div>
        {left != null && <div className={'ptl-note' + (over ? ' warn' : '')}>{t('rtl.inv.left', { n: left, m: 20 })}</div>}
        {err && <div className="note bad-t" role="alert">{err}</div>}
        <Results list={res} />
        <div className="sheet-actions">
          <button className="btn ghost" onClick={onClose}>{res ? t('r.kit.close') : t('r.kit.cancel')}</button>
          {!res && <button className="btn" disabled={busy || !job || !aliases.length || over} onClick={go}>{t('rtl.inv.send', { n: aliases.length })}</button>}
        </div>
      </div>
    </Sheet>
  )
}
