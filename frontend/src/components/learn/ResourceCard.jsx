'use client'
// One free learning resource: title, provider, kind, level, language, time, data use, a Free badge, when the link was
// last checked, and a "Report broken link" button that tells HireUp (backend/app/learn.py).
import { useState } from 'react'
import { learn } from '@/lib/api_learn'
import { useT } from '@/lib/i18n'
import { Icon, useUI } from '@/components/ui'
import { fmtTime } from '@/components/path/road'
import './learn.css'

const REASONS = ['dead', 'wrong_topic', 'paywall', 'wrong_language']

export function ReportLink({ rid }) {
  const t = useT()
  const { toast } = useUI()
  const [open, setOpen] = useState(false), [sent, setSent] = useState(false)
  async function send(reason) {
    try { await learn.report(rid, { reason }); setSent(true); setOpen(false); toast(t('lrn.reported')) } catch (e) { toast(e.message) }
  }
  if (sent) return <span className="lr-rep done"><Icon n="tick" size={14} /> {t('lrn.reportedShort')}</span>
  return (
    <span className="lr-repwrap">
      <button type="button" className="lr-rep" aria-expanded={open} onClick={() => setOpen(o => !o)}><Icon n="alert" size={14} /> {t('lrn.report')}</button>
      {open && <span className="lr-reasons" role="group" aria-label={t('lrn.reportWhy')}>
        {REASONS.map(r => <button type="button" key={r} className="chip" onClick={() => send(r)}>{t('lrn.why.' + r)}</button>)}
      </span>}
    </span>
  )
}

export function Meta({ r }) {
  const t = useT()
  const langs = (r.languages?.length ? r.languages : [r.language]).filter(Boolean)
  return (
    <span className="lr-meta">
      {r.free !== false && <span className="tag ok">{t('lrn.free')}</span>}
      {r.kind && <span className="tag">{t.has('lrn.kind.' + r.kind) ? t('lrn.kind.' + r.kind) : t.p(r.kind)}</span>}
      {r.level && <span className="tag">{t('lrn.lv.' + r.level)}</span>}
      {langs.map(l => <span key={l} className="tag">{t.p(l)}</span>)}
      {r.minutes > 0 && <span className="tag"><Icon n="clock" size={12} /> {fmtTime(r.minutes, t)}</span>}
      {r.data_use && <span className={'tag' + (r.data_use === 'high' ? ' warn' : '')}>{t.has('path.data.' + r.data_use) ? t('path.data.' + r.data_use) : `${r.data_use} data`}</span>}
    </span>
  )
}

export default function ResourceCard({ r }) {
  const t = useT()
  return (
    <div className="lr-card">
      <a className="lr-title" href={r.url} target="_blank" rel="noopener noreferrer">{r.title}</a>
      <span className="lr-prov">{r.provider}{r.why ? `. ${r.why}` : ''}</span>
      <Meta r={r} />
      <span className="lr-foot">
        {r.checked && <span className="note">{t('lrn.checked', { d: t.date(r.checked) })}</span>}
        <ReportLink rid={r.resource_id} />
      </span>
    </div>
  )
}
