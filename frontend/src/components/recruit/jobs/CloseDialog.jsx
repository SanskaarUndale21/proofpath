'use client'
// Close a job (reason: filled, cancelled, paused). Optional close-out moves every active applicant to Not selected
// with reason "role closed" (each one is told); without it they stay on record, read only, and get a "job closed" note.
// Also: ReopenDialog (asks for a new last date when the old one passed) and useJobActions (the job menu used by the
// Jobs list and the job workspace).
import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useT } from '@/lib/i18n'
import { Icon, Sheet, useUI } from '@/components/ui'
import { jobsApi, CLOSE_REASONS } from '@/lib/api_jobs'
import { shareLink } from './JobCard'
import '../pipeline/pipeline.css'
import './jobs.css'

export default function CloseDialog({ job, open, onClose, onDone }) {
  const t = useT()
  const [reason, setReason] = useState(''), [out, setOut] = useState(false), [note, setNote] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const reset = () => { setReason(''); setOut(false); setNote(''); setErr('') }
  async function go() {
    setBusy(true); setErr('')
    try { const r = await jobsApi.close(job.id, { reason, close_out: out, feedback_note: note.trim() }); reset(); onDone?.(r) } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  const active = job?.active ?? 0
  return (
    <Sheet open={open} onClose={() => { reset(); onClose() }} title={t('rj.close.title')}>
      {job && <>
        <h2 style={{ marginTop: 0 }}>{t('rj.close.title')}</h2>
        <p className="muted">{t('rj.close.body', { t: job.title })}</p>
        <div className="cap">{t('rj.close.why')}</div>
        <div className="rk-reasons">{CLOSE_REASONS.map(r => (
          <label key={r} className={'rk-reason' + (reason === r ? ' on' : '')}>
            <input type="radio" name="pj-close" checked={reason === r} onChange={() => setReason(r)} /> {t('rj.close.r.' + r)}
          </label>))}</div>
        <label className={'rk-reason' + (out ? ' on' : '')} style={{ marginTop: 12, alignItems: 'flex-start' }}>
          <input type="checkbox" checked={out} onChange={e => setOut(e.target.checked)} disabled={!active} />
          <span><b>{t('rj.close.out', { n: active })}</b><br /><span className="muted" style={{ fontSize: 13 }}>{t(out ? 'rj.close.outOn' : 'rj.close.outOff')}</span></span>
        </label>
        <label className="lbl" htmlFor="pj-cnote">{t('rj.close.note')}</label>
        <textarea id="pj-cnote" style={{ minHeight: 60 }} value={note} maxLength={300} onChange={e => setNote(e.target.value)} placeholder={t('rj.close.notePh')} />
        {err && <p className="bad-t">{err}</p>}
        <div className="sheet-actions">
          <button className="btn ghost" onClick={onClose}>{t('r.kit.cancel')}</button>
          <button className="btn" disabled={!reason || busy} onClick={go}>{t('rj.close.go')}</button>
        </div>
      </>}
    </Sheet>
  )
}

export function ReopenDialog({ job, open, onClose, onDone }) {
  const t = useT()
  const [dl, setDl] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const need = job?.deadline_passed
  async function go() {
    setBusy(true); setErr('')
    try { const r = await jobsApi.reopen(job.id, dl ? { deadline: dl } : {}); setDl(''); onDone?.(r) } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  return (
    <Sheet open={open} onClose={onClose} title={t('rj.reopen.title')}>
      {job && <>
        <h2 style={{ marginTop: 0 }}>{t('rj.reopen.title')}</h2>
        <p className="muted">{t('rj.reopen.body')}</p>
        <label className="lbl" htmlFor="pj-rdl">{need ? t('rj.reopen.newDate') : t('rj.reopen.dateOpt')}</label>
        <input id="pj-rdl" type="date" value={dl} min={new Date().toISOString().slice(0, 10)} onChange={e => setDl(e.target.value)} />
        {err && <p className="bad-t">{err}</p>}
        <div className="sheet-actions">
          <button className="btn ghost" onClick={onClose}>{t('r.kit.cancel')}</button>
          <button className="btn" disabled={busy || (need && !dl)} onClick={go}>{t('rj.reopen.go')}</button>
        </div>
      </>}
    </Sheet>
  )
}

export function useJobActions({ onChanged, can = true } = {}) {
  const t = useT(), router = useRouter()
  const { toast } = useUI()
  const [menu, setMenu] = useState(null), [closing, setClosing] = useState(null), [opening, setOpening] = useState(null)
  async function copy(job) {
    try { await navigator.clipboard.writeText(shareLink(job)); toast(t('rj.job.copied')) } catch { toast(shareLink(job)) }
  }
  async function dup(job) {
    setMenu(null)
    try { const d = await jobsApi.duplicate(job.id); toast(t('rj.job.duplicated')); router.push(`/r/jobs/edit?id=${d.id}`) } catch (e) { toast(e.message) }
  }
  async function publish(job) {
    setMenu(null)
    try { await jobsApi.publish(job.id); toast(t('rj.job.published')); onChanged?.() } catch (e) { toast(e.message); router.push(`/r/jobs/edit?id=${job.id}&step=3`) }
  }
  const items = job => [
    job.status !== 'draft' && ['open', t('rj.job.openBoard'), () => router.push(`/r/job?id=${job.id}`), 'cols'],
    can && ['edit', t('rj.job.edit'), () => router.push(`/r/jobs/edit?id=${job.id}`), 'list'],
    can && job.status === 'draft' && ['pub', t('rj.job.publish'), () => publish(job), 'send'],
    can && ['dup', t('rj.job.duplicate'), () => dup(job), 'again'],
    can && job.status === 'open' && ['close', t('rj.job.close'), () => { setMenu(null); setClosing(job) }, 'lock'],
    can && job.status === 'closed' && ['reopen', t('rj.job.reopen'), () => { setMenu(null); setOpening(job) }, 'again'],
    job.status === 'open' && ['link', t('rj.job.copyLink'), () => { setMenu(null); copy(job) }, 'share'],
  ].filter(Boolean)
  const ui = <>
    <Sheet open={!!menu} onClose={() => setMenu(null)} title={menu?.title || ''}>
      {menu && <>
        <h2 style={{ marginTop: 0 }}>{menu.title}</h2>
        <div className="pj-moves">{items(menu).map(([k, label, fn, ic]) => <button key={k} className="pj-move" onClick={fn}><span>{label}</span><Icon n={ic} size={16} /></button>)}</div>
      </>}
    </Sheet>
    <CloseDialog job={closing} open={!!closing} onClose={() => setClosing(null)} onDone={r => {
      setClosing(null); toast(r.closed_out ? t('rj.close.doneOut', { n: r.closed_out }) : t('rj.close.done', { n: r.told || 0 })); onChanged?.()
    }} />
    <ReopenDialog job={opening} open={!!opening} onClose={() => setOpening(null)} onDone={() => { setOpening(null); toast(t('rj.reopen.done')); onChanged?.() }} />
  </>
  return { menu: setMenu, close: setClosing, reopen: setOpening, copy, dup, publish, ui }
}

export function FindTalentLink({ job }) {
  const t = useT()
  return <Link className="btn ghost" href={`/r/talent?job=${job.id}`}><Icon n="search" size={16} /> {t('rj.ws.findTalent')}</Link>
}
