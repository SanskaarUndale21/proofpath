'use client'
// Where my application is: each step with its date, the current one marked. Not selected and Withdrawn end the path.
import { useT } from '@/lib/i18n'
import { Icon } from '@/components/ui'
import './apps.css'

export function stageLabel(t, a) {
  if (!a) return ''
  if (a.stage === 'interview' && a.interview?.done) return t('ma.stage.interview_done')
  if (a.stage === 'offer' && a.offer?.status === 'accepted') return t('ma.stage.offer_accepted')
  return t('ma.stage.' + a.stage)
}

export default function StatusTracker({ steps, compact }) {
  const t = useT()
  if (!steps?.length) return null
  if (compact) return (
    <div className="pcl-dots" aria-hidden="true">{steps.map(s => <i key={s.key} className={s.state + (s.key === 'not_now' || s.key === 'withdrawn' ? ' end-' + s.key : '')} />)}</div>
  )
  return (
    <ol className="pcl-track" aria-label={t('ma.track')}>
      {steps.map(s => (
        <li key={s.key} className={'pcl-step ' + s.state + ' k-' + s.key} aria-current={s.state === 'now' ? 'step' : undefined}>
          <span className="pcl-node">{s.state === 'done' ? <Icon n="tick" size={14} /> : s.state === 'end' ? <Icon n={s.key === 'withdrawn' ? 'back' : 'x'} size={14} /> : null}</span>
          <div className="pcl-step-b">
            <b>{t('ma.step.' + s.key)}</b>
            {s.at && <small>{t.date(s.at)}</small>}
            {s.state === 'now' && <span className="tag ac">{t('ma.now')}</span>}
          </div>
        </li>))}
    </ol>
  )
}
