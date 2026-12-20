'use client'
// Add candidates to a talent pool (pick a pool or make a new one), with tags and a note. Mounted by A (bulk bar),
// B (applicant) and E (Discover). Props: { open, onClose, appIds?: [appId], aliases?: ['K-XXXXX'], onDone }
import { useEffect, useState } from 'react'
import { useT } from '@/lib/i18n'
import { Sheet, useUI } from '@/components/ui'
import { talent } from '@/lib/api_talent'
import { Results } from './parts'
import './talent.css'

export default function AddToPoolSheet({ open, onClose, appIds = [], aliases = [], onDone }) {
  const t = useT()
  const { toast } = useUI()
  const [pools, setPools] = useState(null), [pick, setPick] = useState(''), [name, setName] = useState(''), [tags, setTags] = useState('')
  const [note, setNote] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [res, setRes] = useState(null)
  const n = (appIds?.length || 0) + (aliases?.length || 0)
  useEffect(() => {
    if (!open) return
    setErr(''); setRes(null); setTags(''); setNote(''); setName('')
    talent.pools().then(r => { setPools(r.items); setPick(p => p || r.items[0]?.id || 'new') }).catch(e => setErr(e.message))
  }, [open])
  async function go() {
    setBusy(true); setErr('')
    try {
      let id = pick
      if (pick === 'new') id = (await talent.newPool({ name: name.trim() })).id
      const r = await talent.addMembers(id, { aliases, app_ids: appIds, tags: tags.split(',').map(x => x.trim()).filter(Boolean), note })
      setRes(r.results)
      toast(t('rtl.pool.added', { n: r.added }))
      onDone?.(r, id)
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  const ok = n > 0 && (pick !== 'new' || name.trim().length >= 2)
  return (
    <Sheet open={open} onClose={onClose} title={t('rtl.pool.addTitle')}>
      <div className="ptl-sheet">
        <h2>{t('rtl.pool.addTitle')}</h2>
        <p className="muted">{t('rtl.pool.addBody', { n })}</p>
        {!pools && !err && <p className="muted">{t('r.kit.loading')}</p>}
        {(pools || []).map(p => (
          <label key={p.id} className={'ptl-opt' + (pick === p.id ? ' on' : '')}>
            <input type="radio" name="ptl-pool" checked={pick === p.id} onChange={() => setPick(p.id)} /> {p.name}
            <small>{t('rtl.pool.members', { n: p.members })}</small>
          </label>))}
        {pools && <label className={'ptl-opt' + (pick === 'new' ? ' on' : '')}>
          <input type="radio" name="ptl-pool" checked={pick === 'new'} onChange={() => setPick('new')} /> {t('rtl.pool.new')}
        </label>}
        {pick === 'new' && <input type="text" value={name} maxLength={80} onChange={e => setName(e.target.value)} placeholder={t('rtl.pool.namePh')} aria-label={t('rtl.pool.name')} />}
        <label className="l" htmlFor="ptl-pool-tags">{t('rtl.pool.tags')}</label>
        <input id="ptl-pool-tags" type="text" value={tags} onChange={e => setTags(e.target.value)} placeholder={t('rtl.pool.tagsPh')} />
        <label className="l" htmlFor="ptl-pool-note">{t('rtl.pool.note')}</label>
        <textarea id="ptl-pool-note" style={{ minHeight: 60 }} maxLength={300} value={note} onChange={e => setNote(e.target.value)} placeholder={t('rtl.pool.notePh')} />
        <div className="ptl-note">{t('rtl.pool.consent')}</div>
        {err && <div className="note bad-t" role="alert">{err}</div>}
        <Results list={res} />
        <div className="sheet-actions">
          <button className="btn ghost" onClick={onClose}>{res ? t('r.kit.close') : t('r.kit.cancel')}</button>
          {!res && <button className="btn" disabled={busy || !ok} onClick={go}>{t('rtl.pool.addBtn')}</button>}
        </div>
      </div>
    </Sheet>
  )
}
