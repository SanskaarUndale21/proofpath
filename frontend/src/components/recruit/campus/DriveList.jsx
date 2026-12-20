'use client'
// Campus drives as cards: title, jobs, cells, timeline and a small funnel. Employers can create one.
// Used by Talent > Drives (employer) and /r/campus/drives (placement cell).
import { useState } from 'react'
import Link from 'next/link'
import { useT } from '@/lib/i18n'
import { Empty, Icon, SkelCard } from '@/components/ui'
import { ErrorState, useLoad } from '@/components/recruit/kit'
import { campus } from '@/lib/api_talent'
import DriveForm from './DriveForm'
import '../talent/talent.css'

export function DriveStatus({ s }) {
  const t = useT()
  return <span className={'ptl-tag st' + (s === 'offered' ? ' up' : '')}>{t('rtl.ds.' + s)}</span>
}

export default function DriveList({ title }) {
  const t = useT()
  const l = useLoad(() => campus.drives(), [])
  const [mk, setMk] = useState(false)
  return (
    <>
      <div className="ptl-sec"><h2>{title || t('rtl.drv.title')}</h2>
        {l.data?.can_create && <button className="btn sm" onClick={() => setMk(true)}><Icon n="list" size={16} /> {t('rtl.drv.new')}</button>}</div>
      <p className="muted" style={{ marginTop: -4 }}>{l.data?.can_create ? t('rtl.drv.subEmp') : t('rtl.drv.subCell')}</p>
      {l.err && <ErrorState err={l.err} onRetry={l.reload} />}
      {l.loading && !l.data && <div className="ptl-list"><SkelCard /><SkelCard /></div>}
      {l.data && l.data.items.length === 0 && <Empty title={t('rtl.drv.none')} body={l.data.can_create ? t('rtl.drv.noneEmp') : t('rtl.drv.noneCell')}
        action={l.data.can_create && <button className="btn" onClick={() => setMk(true)}>{t('rtl.drv.new')}</button>} />}
      {l.data && l.data.items.length > 0 && <div className="ptl-list">
        {l.data.items.map(d => (
          <Link key={d.id} href={`/r/campus/drives?id=${d.id}`} className="ptl-item">
            <div className="ptl-row2"><h3>{d.title}</h3><span className="ptl-num">{d.total}</span></div>
            <div className="ptl-sum">{d.role === 'institution' ? t('rtl.drv.byOrg', { o: d.org }) : d.institutions.map(i => i.name).join(', ')}</div>
            <div className="ptl-tags">{d.jobs.map(j => <span key={j.id} className="ptl-tag">{j.title}</span>)}</div>
            <div className="ptl-meta">
              {d.timeline.register_by && <span>{t('rtl.tl.register')} {t.date(d.timeline.register_by)}</span>}
              {d.timeline.interview_days?.length > 0 && <span>{t('rtl.tl.days')} {d.timeline.interview_days.map(x => t.date(x, { year: undefined })).join(', ')}</span>}
            </div>
            <div className="ptl-tags">{['nominated', 'invited', 'proved', 'offered'].map(s => <span key={s} className="ptl-tag dim">{t('rtl.ds.' + s)} {d.counts[s] || 0}</span>)}</div>
          </Link>))}
      </div>}
      <DriveForm open={mk} onClose={() => setMk(false)} institutions={l.data?.institutions || []} onMade={() => l.reload()} />
    </>
  )
}
