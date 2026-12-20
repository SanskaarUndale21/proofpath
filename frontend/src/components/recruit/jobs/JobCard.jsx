'use client'
// One job in the Jobs list: title, kind, status, where, last date, days open, owner, "N new", and a chip per stage
// that opens the job board at that stage. The dots open the job menu (edit, duplicate, close, reopen, copy link).
import Link from 'next/link'
import { useT } from '@/lib/i18n'
import { Icon } from '@/components/ui'
import { ORDER } from '@/lib/api_jobs'
import '../pipeline/pipeline.css'
import './jobs.css'

export function JobStatus({ status }) {
  const t = useT()
  return <span className={'pj-status ' + status}>{t('rj.status.' + status)}</span>
}

// "Hubballi, hybrid" with work mode hybrid shows once, not twice
export function placeText(t, job) {
  const loc = (job.location || '').trim()
  const mode = job.work_mode ? t('rj.mode.' + job.work_mode) : ''
  if (!loc) return mode || t('rj.anyLocation')
  const l = loc.toLowerCase()
  if (!mode || l.includes(job.work_mode) || l.includes(mode.toLowerCase())) return loc
  return loc + ', ' + mode
}

export function shareLink(job) {
  if (typeof window === 'undefined') return ''
  return `${window.location.origin}/l/jobs?job=${job.id}`
}

export default function JobCard({ job, onMenu }) {
  const t = useT()
  const href = job.status === 'draft' ? `/r/jobs/edit?id=${job.id}` : `/r/job?id=${job.id}`
  const c = job.counts || {}
  return (
    <div className="pj-job">
      <div style={{ minWidth: 0, paddingRight: 28 }}>
        <h3><Link href={href} style={{ color: 'inherit' }}>{job.title}</Link> <span className="pj-kind">{t('rj.kind.' + (job.kind || 'job'))}</span> <JobStatus status={job.status} /></h3>
        <div className="pj-job-meta">
          <span>{placeText(t, job)}</span>
          {job.deadline && <span className={job.deadline_passed && job.status === 'open' ? 'warn' : ''}>{t(job.deadline_passed ? 'rj.job.deadlinePast' : 'rj.job.deadline', { d: t.date(job.deadline) })}</span>}
          <span>{t(job.status === 'closed' ? 'rj.job.wasOpen' : 'rj.job.open', { n: job.days_open })}</span>
          {job.owner?.name && <span><Icon n="user" size={13} /> {job.owner.name}</span>}
          {job.status === 'closed' && job.close_reason && <span>{t('rj.close.r.' + job.close_reason)}</span>}
        </div>
      </div>
      <div className="pj-job-side">
        {job.new > 0 && job.status === 'open' && <Link className="pj-new" href={`/r/job?id=${job.id}&stage=applied`}><b>{job.new}</b> {t('rj.job.new')}</Link>}
        <div className="pj-total"><b>{job.applicants}</b><small>{t('rj.job.applicants', { n: job.applicants })}</small></div>
      </div>
      {job.applicants > 0 && <div className="pj-stages">
        {ORDER.filter(s => c[s] || !['not_now', 'withdrawn'].includes(s)).map(s =>
          <Link key={s} href={`/r/job?id=${job.id}&stage=${s}`} className={c[s] ? '' : 'zero'}><b>{c[s] || 0}</b>{t('r.stage.' + s)}</Link>)}
      </div>}
      {job.status === 'draft' && <p className="muted" style={{ gridColumn: '1 / -1', margin: 0, fontSize: 13.5 }}>{t('rj.job.draftNote')}</p>}
      {onMenu && <button className="pj-kebab pj-menu" onClick={() => onMenu(job)} aria-label={t('rj.job.menu', { t: job.title })} title={t('rj.job.menuShort')}>...</button>}
    </div>
  )
}
