'use client'
// Placement cell: nominate selected students to one of the drives the cell is part of.
// Props: { open, onClose, learnerIds: [id], names: {id: name}, onDone }
import { useEffect, useState } from 'react'
import { useT } from '@/lib/i18n'
import { Sheet, useUI } from '@/components/ui'
import { campus } from '@/lib/api_talent'
import { Results } from '../talent/parts'
import '../talent/talent.css'

export default function NominateSheet({ open, onClose, learnerIds = [], names = {}, onDone }) {
  const t = useT()
  const { toast } = useUI()
  const [drives, setDrives] = useState(null), [pick, setPick] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [res, setRes] = useState(null)
  useEffect(() => {
    if (!open) return
    setErr(''); setRes(null)
    campus.drives().then(r => { const open_ = r.items.filter(d => d.status === 'open'); setDrives(open_); setPick(p => p || open_[0]?.id || '') }).catch(e => setErr(e.message))
  }, [open])
  async function go() {
    setBusy(true); setErr('')
    try {
      const r = await campus.nominate(pick, learnerIds)
      setRes(r.results.map(x => ({ ...x, name: names[x.learner_id] || x.learner_id })))
      toast(t('rtl.drv.nominated', { n: r.nominated })); onDone?.(r)
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  return (
    <Sheet open={open} onClose={onClose} title={t('rtl.nom.title')}>
      <div className="ptl-sheet">
        <h2>{t('rtl.nom.title')}</h2>
        <p className="muted">{t('rtl.nom.body', { n: learnerIds.length })}</p>
        {drives && !drives.length && <div className="ptl-note warn">{t('rtl.nom.none')}</div>}
        {(drives || []).map(d => (
          <label key={d.id} className={'ptl-opt' + (pick === d.id ? ' on' : '')}>
            <input type="radio" name="ptl-nom" checked={pick === d.id} onChange={() => setPick(d.id)} />
            <span>{d.title}<div className="note">{d.org} · {d.jobs.map(j => j.title).join(', ')}</div></span>
            <small>{t('rtl.nom.in', { n: d.total })}</small>
          </label>))}
        <div className="ptl-note">{t('rtl.nom.blind')}</div>
        {err && <div className="note bad-t" role="alert">{err}</div>}
        <Results list={res} />
        <div className="sheet-actions">
          <button className="btn ghost" onClick={onClose}>{res ? t('r.kit.close') : t('r.kit.cancel')}</button>
          {!res && <button className="btn" disabled={busy || !pick || !learnerIds.length} onClick={go}>{t('rtl.drv.nominate', { n: learnerIds.length })}</button>}
        </div>
      </div>
    </Sheet>
  )
}
