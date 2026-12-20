'use client'
// The one primary action on Home (and end screens). Driven by the server's next-step rules.
import Link from 'next/link'
import { useT } from '@/lib/i18n'
import { Icon } from './ui'

export function stepHref(n) {
  switch (n.kind) {
    case 'challenge': return '/l/challenge'
    case 'lesson': return `/l/lesson?ref=${n.ref || 'practice'}&skill=${n.skill_id}`
    case 'reprove': return `/l/challenge?skill=${n.skill_id}`
    case 'checkpoint': return `/l/challenge?skill=${(n.skills || [n.skill_id]).join(',')}`
    case 'credential': return '/l/proof?issue=1'
    case 'interview': return '/l/interview'
    case 'share': return '/l/proof?share=1'
    default: return '/l'
  }
}

export default function NextStep({ n, compact, alt }) {
  const t = useT()
  if (!n) return null
  const p = { skill: n.skill, org: n.org, week: n.week }
  const kicker = n.kind === 'lesson' && n.reason === 'recruiter_ask' ? t('ns_lesson_kr', p)
    : n.kind === 'credential' && n.reason === 'stale' ? t('ns_credential_ks') : t(`ns_${n.kind}_k`, p)
  const icon = { challenge: 'bolt', lesson: 'book', reprove: 'bolt', checkpoint: 'check', credential: 'shield', interview: 'mic', share: 'share' }[n.kind]
  return (
    <section className="nexthero levelup">
      <div className="kicker">{kicker}</div>
      <h2>{t(`ns_${n.kind}_t`, p)}</h2>
      {n.kind === 'lesson' && n.title && <div className="muted">{n.title}</div>}
      <div className="note" style={{ marginTop: 6 }}>{n.minutes ? t('c.minutes', { n: n.minutes }) : ''}</div>
      <Link className="btn block" href={stepHref(n)}><Icon n={icon} size={20} /> {t(`ns_${n.kind}_b`, p)}</Link>
      {!compact && alt}
    </section>
  )
}
