'use client'
// "Post an update": a short opportunity or news post to the learner feed. Jobs and internships are not posted here:
// they go through the job builder so every applicant is screened on the skills you choose.
import { useState } from 'react'
import Link from 'next/link'
import { useT } from '@/lib/i18n'
import { api } from '@/lib/api'
import { Sheet, useUI } from '@/components/ui'

const KINDS = ['opportunity', 'update']

export default function UpdateSheet({ open, onClose, onDone }) {
  const t = useT()
  const { toast } = useUI()
  const [f, setF] = useState({ kind: 'opportunity', title: '', body: '', location: '' }), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const set = p => setF(x => ({ ...x, ...p }))
  async function go() {
    setBusy(true); setErr('')
    try {
      await api.createPost({ kind: f.kind, title: f.title.trim(), body: f.body.trim(), location: f.location.trim() })
      toast(t('rj.upd.done')); setF({ kind: 'opportunity', title: '', body: '', location: '' }); onDone?.()
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  return (
    <Sheet open={open} onClose={onClose} title={t('rj.upd.title')}>
      <h2 style={{ marginTop: 0 }}>{t('rj.upd.title')}</h2>
      <p className="muted">{t('rj.upd.body')} <Link href="/r/jobs/new">{t('rj.upd.jobLink')}</Link></p>
      <div className="pj-opts" role="radiogroup" aria-label={t('rj.upd.kind')}>
        {KINDS.map(k => <button key={k} role="radio" aria-checked={f.kind === k} className={'pj-opt' + (f.kind === k ? ' on' : '')} onClick={() => set({ kind: k })}>{t('rj.upd.k.' + k)}</button>)}
      </div>
      <label className="lbl" htmlFor="pj-ut">{t('rj.upd.t')}</label>
      <input id="pj-ut" value={f.title} maxLength={140} onChange={e => set({ title: e.target.value })} placeholder={t('rj.upd.tPh')} />
      <label className="lbl" htmlFor="pj-ub">{t('rj.upd.b')}</label>
      <textarea id="pj-ub" style={{ minHeight: 100 }} value={f.body} maxLength={2000} onChange={e => set({ body: e.target.value })} placeholder={t('rj.upd.bPh')} />
      <label className="lbl" htmlFor="pj-ul">{t('rj.upd.loc')}</label>
      <input id="pj-ul" value={f.location} maxLength={80} onChange={e => set({ location: e.target.value })} placeholder={t('rj.upd.locPh')} />
      {err && <p className="bad-t">{err}</p>}
      <div className="sheet-actions">
        <button className="btn ghost" onClick={onClose}>{t('r.kit.cancel')}</button>
        <button className="btn" disabled={busy || !f.title.trim() || !f.body.trim()} onClick={go}>{t('rj.upd.go')}</button>
      </div>
    </Sheet>
  )
}
