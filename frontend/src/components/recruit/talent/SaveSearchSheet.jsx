'use client'
// Save the current Discover search with a match alert (daily, weekly or off). In-app alerts; new matches show on
// Saved searches and Home. Props: { open, onClose, query, suggest, onSaved }
import { useEffect, useState } from 'react'
import { useT } from '@/lib/i18n'
import { Sheet, useUI } from '@/components/ui'
import { talent } from '@/lib/api_talent'
import './talent.css'

export default function SaveSearchSheet({ open, onClose, query, suggest = '', onSaved }) {
  const t = useT()
  const { toast } = useUI()
  const [name, setName] = useState(''), [freq, setFreq] = useState('daily'), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  useEffect(() => { if (open) { setName(suggest.slice(0, 80)); setFreq('daily'); setErr('') } }, [open, suggest])
  async function go() {
    setBusy(true); setErr('')
    try { const s = await talent.saveSearch({ name: name.trim(), query, frequency: freq }); toast(t('rtl.save.done')); onSaved?.(s); onClose() }
    catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  return (
    <Sheet open={open} onClose={onClose} title={t('rtl.save.title')}>
      <div className="ptl-sheet">
        <h2>{t('rtl.save.title')}</h2>
        <p className="muted">{t('rtl.save.body')}</p>
        <label className="l" htmlFor="ptl-save-name">{t('rtl.save.name')}</label>
        <input id="ptl-save-name" type="text" maxLength={80} value={name} onChange={e => setName(e.target.value)} placeholder={t('rtl.save.namePh')} />
        <div className="cap">{t('rtl.save.freq')}</div>
        {['daily', 'weekly', 'off'].map(f => (
          <label key={f} className={'ptl-opt' + (freq === f ? ' on' : '')}>
            <input type="radio" name="ptl-freq" checked={freq === f} onChange={() => setFreq(f)} /> {t('rtl.freq.' + f)}
            <small>{t('rtl.freq.' + f + 'Help')}</small>
          </label>))}
        <div className="ptl-note">{t('rtl.save.channel')}</div>
        {err && <div className="note bad-t" role="alert">{err}</div>}
        <div className="sheet-actions">
          <button className="btn ghost" onClick={onClose}>{t('r.kit.cancel')}</button>
          <button className="btn" disabled={busy || name.trim().length < 2} onClick={go}>{t('rtl.save.btn')}</button>
        </div>
      </div>
    </Sheet>
  )
}
