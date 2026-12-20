'use client'
// Appears when applicants are selected. Every action re-checks each person on the server and shows who moved and
// who could not, with the reason (partial success is normal). Phone: a count and one "Actions" button that opens a sheet.
// Props: { apps:[lite], jobId, readOnly, onClear, onDone, onCompare(ids) }
import { useMemo, useState } from 'react'
import { useT } from '@/lib/i18n'
import { Icon, Sheet, useUI } from '@/components/ui'
import { jobsApi, BOARD, needsReason } from '@/lib/api_jobs'
import ComposeSheet from '@/components/recruit/comms/ComposeSheet'
import RejectDialog from '@/components/recruit/comms/RejectDialog'
import ScheduleSheet from '@/components/recruit/comms/ScheduleSheet'
import AddToPoolSheet from '@/components/recruit/talent/AddToPoolSheet'
import './pipeline.css'

const who = a => (a.revealed && a.name ? a.name : a.alias)

function BulkMove({ open, onClose, apps, onDone }) {
  const t = useT()
  const { toast } = useUI()
  const [to, setTo] = useState(''), [note, setNote] = useState(''), [busy, setBusy] = useState(false), [res, setRes] = useState(null), [err, setErr] = useState('')
  const can = useMemo(() => Object.fromEntries(BOARD.filter(s => s !== 'offer').map(s => [s, apps.filter(a => (a.allowed || []).includes(s)).length])), [apps])
  const back = to && apps.some(a => (a.allowed || []).includes(to) && needsReason(a.stage, to))
  // the page refresh after a move clears the selection and unmounts this sheet, so it runs only once the result is read
  const close = () => { const moved = !!res; setTo(''); setNote(''); setRes(null); setErr(''); onClose(); if (moved) onDone?.(res) }
  async function go() {
    setBusy(true); setErr('')
    try {
      const r = await jobsApi.bulk({ ids: apps.map(a => a.id), action: to === 'interview' ? 'invite_interview' : 'stage', to,
        ...(back ? { reason_code: 'moved_back', note: note.trim() } : {}) })
      if (r.failed) setRes(r)
      else { toast(t('rj.bulk.resOk', { n: r.ok })); setTo(''); setNote(''); onClose(); onDone?.(r) }
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  const byId = Object.fromEntries(apps.map(a => [a.id, a]))
  return (
    <Sheet open={open} onClose={close} title={t('rj.bulk.moveTitle', { n: apps.length })}>
      <h2 style={{ marginTop: 0 }}>{t('rj.bulk.moveTitle', { n: apps.length })}</h2>
      {!res && <>
        <p className="muted">{t('rj.bulk.moveBody')}</p>
        <div className="pj-moves">
          {BOARD.filter(s => s !== 'offer').map(s => (
            <button key={s} className="pj-move" disabled={!can[s]} onClick={() => setTo(s)} aria-pressed={to === s}
              style={to === s ? { background: 'var(--mk)', color: 'var(--onmk)' } : undefined}>
              <span>{t('rj.move.to', { s: t('r.stage.' + s) })}</span><small>{t('rj.bulk.canMove', { m: can[s], n: apps.length })}</small>
            </button>))}
        </div>
        <p className="note">{t('rj.bulk.rejectHint')}</p>
        {back && <>
          <label className="lbl" htmlFor="pj-bwhy">{t('rj.reason.label')}</label>
          <textarea id="pj-bwhy" style={{ minHeight: 60 }} value={note} maxLength={300} onChange={e => setNote(e.target.value)} placeholder={t('rj.reason.ph')} />
        </>}
        {err && <p className="bad-t">{err}</p>}
        <div className="sheet-actions">
          <button className="btn ghost" onClick={close}>{t('r.kit.cancel')}</button>
          <button className="btn" disabled={!to || busy || (back && note.trim().length < 5)} onClick={go}>
            {to ? t('rj.bulk.moveN', { n: can[to] || 0, s: t('r.stage.' + to) }) : t('rj.bulk.pick')}</button>
        </div>
      </>}
      {res && <Results res={res} byId={byId} onClose={close} />}
    </Sheet>
  )
}

export function Results({ res, byId, onClose }) {
  const t = useT()
  return <>
    <p><b>{t('rj.bulk.resOk', { n: res.ok })}</b>{res.failed > 0 && <> {t('rj.bulk.resFail', { n: res.failed })}</>}</p>
    <div className="pj-results">
      {res.results.filter(r => !r.ok).map(r => <div key={r.id} className="bad"><b>{byId[r.id] ? who(byId[r.id]) : r.id}</b><span>{t.p(r.detail)}</span></div>)}
    </div>
    <div className="sheet-actions"><button className="btn" onClick={onClose}>{t('r.kit.close')}</button></div>
  </>
}

export default function BulkBar({ apps, jobId, readOnly, onClear, onDone, onCompare }) {
  const t = useT()
  const { toast } = useUI()
  const [sheet, setSheet] = useState('')
  const [res, setRes] = useState(null)
  const n = apps.length
  if (!n) return null
  const ids = apps.map(a => a.id)
  const byId = Object.fromEntries(apps.map(a => [a.id, a]))
  const sameJob = new Set(apps.map(a => a.job_id)).size === 1
  const close = () => setSheet('')
  const after = () => { close(); onDone?.() }
  async function invite() {
    close()
    try {
      const r = await jobsApi.bulk({ ids, action: 'invite_interview' })
      if (r.failed) setRes(r)   // onDone runs when the result sheet closes (a refresh clears the selection and this bar)
      else { toast(t('rj.bulk.invited', { n: r.ok })); onDone?.() }
    } catch (e) { toast(e.message) }
  }
  async function exportCsv() {
    close()
    try { await jobsApi.exportCsv(jobId || apps[0].job_id, { ids }); toast(t('rj.bulk.exported', { n })) } catch (e) { toast(e.message) }
  }
  const canInvite = apps.some(a => (a.allowed || []).includes('interview'))
  const canReject = apps.some(a => (a.allowed || []).includes('not_now'))
  const actions = [
    !readOnly && ['move', t('rj.bulk.move'), () => setSheet('move'), 'arrow'],
    !readOnly && canInvite && ['invite', t('rj.bulk.invite'), invite, 'mic'],
    ['msg', t('rj.bulk.message'), () => setSheet('msg'), 'send'],
    !readOnly && n === 1 && ['sched', t('rj.bulk.schedule'), () => setSheet('sched'), 'list'],
    ['pool', t('rj.bulk.pool'), () => setSheet('pool'), 'people'],
    sameJob && n >= 2 && n <= 4 && ['cmp', t('rj.bulk.compare', { n }), () => { close(); onCompare?.(ids) }, 'cols'],
    sameJob && ['csv', t('rj.bulk.export'), exportCsv, 'download'],
    !readOnly && canReject && ['rej', t('rj.bulk.reject'), () => setSheet('rej'), 'x'],
  ].filter(Boolean)

  return (
    <>
      <div className="pj-bulk" role="region" aria-label={t('rj.bulk.aria')}>
        <b>{t('rj.bulk.selected', { n })}</b>
        {actions.map(([k, label, fn, ic]) => <button key={k} className={'btn ghost sm pj-bulk-act' + (k === 'rej' ? ' danger' : '')} onClick={fn}><Icon n={ic} size={15} /> {label}</button>)}
        <button className="btn sm pj-bulk-more" onClick={() => setSheet('more')}>{t('rj.bulk.actions')}</button>
        <button className="btn ghost sm" onClick={onClear} aria-label={t('rj.bulk.clear')}><Icon n="x" size={15} /> <span className="pj-bulk-act">{t('rj.bulk.clear')}</span></button>
      </div>

      <Sheet open={sheet === 'more'} onClose={close} title={t('rj.bulk.actions')}>
        <h2 style={{ marginTop: 0 }}>{t('rj.bulk.selected', { n })}</h2>
        <div className="pj-moves">
          {actions.map(([k, label, fn, ic]) => <button key={k} className={'pj-move' + (k === 'rej' ? ' rej' : '')} onClick={fn}><span>{label}</span><Icon n={ic} size={16} /></button>)}
        </div>
      </Sheet>
      <BulkMove open={sheet === 'move'} onClose={close} apps={apps} onDone={() => onDone?.()} />
      <Sheet open={!!res} onClose={() => { setRes(null); onDone?.() }} title={t('rj.bulk.resTitle')}>
        <h2 style={{ marginTop: 0 }}>{t('rj.bulk.resTitle')}</h2>
        {res && <Results res={res} byId={byId} onClose={() => { setRes(null); onDone?.() }} />}
      </Sheet>
      <ComposeSheet open={sheet === 'msg'} onClose={close} apps={apps} onSent={after} />
      <RejectDialog open={sheet === 'rej'} onClose={close} apps={apps.filter(a => (a.allowed || []).includes('not_now'))} onDone={after} />
      <ScheduleSheet open={sheet === 'sched'} onClose={close} app={apps[0]} onDone={after} />
      <AddToPoolSheet open={sheet === 'pool'} onClose={close} appIds={ids} onDone={after} />
    </>
  )
}
