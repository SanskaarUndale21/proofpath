'use client'
// The one journey, shown the same way on Home and Path: Learn > Prove > Interview > Apply > Hired,
// each stage's status and %, and the single next action as one button with a deep link.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useT } from '@/lib/i18n'
import { Icon } from '@/components/ui'
import { rankApi } from '@/components/rank/rankApi'
import './journey.css'

const ICON = { learn: 'book', prove: 'bolt', interview: 'mic', apply: 'brief', hired: 'award' }
const NEXT_ICON = { lesson: 'book', check: 'bolt', sandbox: 'sandbox', ai_interview: 'mic', technical: 'code', interview_invite: 'mic',
  technical_invite: 'code', apply_invite: 'brief', apply_ready: 'brief', jobs: 'brief', track_apps: 'list', offer: 'award', rank: 'trophy' }

export function nextLabel(t, n) {
  const p = { skill: t.p(n.skill || ''), job: n.job || '' }
  return t.has('jr.next.' + n.kind) ? t('jr.next.' + n.kind, p) : t('jr.next.rank')
}

export default function JourneyStepper({ compact }) {
  const t = useT()
  const [j, setJ] = useState(null), [err, setErr] = useState(false)
  useEffect(() => { rankApi.journey().then(setJ).catch(() => setErr(true)) }, [])
  if (err) return null
  if (!j) return <section className="jr jr-skel" aria-busy="true"><div className="jr-steps">{[0, 1, 2, 3, 4].map(i => <span key={i} className="jr-step" />)}</div></section>
  const n = j.next
  const cur = j.stages.find(s => s.id === j.current)
  return (
    <section className={'jr' + (compact ? ' compact' : '')} aria-label={t('jr.aria')}>
      <div className="jr-head">
        <span className="kicker">{t('jr.kicker')}</span>
        {cur && <span className="jr-where">{t('jr.youAre', { stage: t('jr.s.' + cur.id) })}</span>}
      </div>
      <ol className="jr-steps">
        {j.stages.map((s, i) => (
          <li key={s.id} className={'jr-step ' + s.status} aria-current={s.status === 'current' ? 'step' : undefined}>
            <span className="jr-dot">{s.status === 'done' ? <Icon n="tick" size={16} /> : s.status === 'locked' ? <Icon n="lock" size={14} /> : <Icon n={ICON[s.id]} size={16} />}</span>
            <span className="jr-txt">
              <b><span className="jr-num">{i + 1}. </span>{t('jr.s.' + s.id)}</b>
              <small>{s.status === 'locked' ? t('jr.locked.' + s.id, { n: s.detail?.checkpoint ?? 40 }) : t('jr.pct', { n: s.pct })}</small>
            </span>
            <span className="jr-bar" aria-hidden="true"><i style={{ width: `${s.pct}%` }} /></span>
          </li>
        ))}
      </ol>
      <div className="jr-next">
        <span className="jr-why">{t('jr.why.' + n.kind, { skill: t.p(n.skill || ''), job: n.job || '', n: j.ready_jobs?.length || 0 })}</span>
        <Link className="btn" href={n.href}><Icon n={NEXT_ICON[n.kind] || 'arrow'} size={18} /> {nextLabel(t, n)}</Link>
      </div>
      {!compact && j.ready_jobs?.length > 0 && (
        <div className="jr-jobs">
          <span className="note">{t('jr.readyJobs')}</span>
          {j.ready_jobs.slice(0, 3).map(x => <Link key={x.id} className="chip" href={`/l/jobs?job=${x.id}`}><Icon n="check" size={14} /> {x.title}</Link>)}
        </div>
      )}
      {!compact && !j.ready_jobs?.length && j.matched_jobs?.length > 0 && (
        <div className="jr-jobs">
          <span className="note">{t('jr.closeJobs')}</span>
          {j.matched_jobs.slice(0, 3).map(x => <Link key={x.id} className="chip" href={`/l/jobs?job=${x.id}`}>{x.title} <small>{t('jr.missing', { n: x.missing_n })}</small></Link>)}
        </div>
      )}
    </section>
  )
}
