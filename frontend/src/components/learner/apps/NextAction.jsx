'use client'
// One thing to do now for an application: take the AI interview, pick a time, answer the offer, prove a skill,
// read the feedback, apply again. Props: { action, app?, compact?, onDo? } (onDo for in-page actions like re-apply).
import Link from 'next/link'
import { useT } from '@/lib/i18n'
import { Icon } from '@/components/ui'
import './apps.css'

const ICON = { start_technical: 'code', start_interview: 'mic', pick_slot: 'people', answer_offer: 'star', prove: 'bolt', open_path: 'path', reapply: 'again' }

export function actionHref(a, appId) {
  if (!a) return null
  if (a.href) return a.href
  if (a.type === 'start_interview') return `/l/interview?app=${appId}`
  if (a.type === 'start_technical') return `/l/technical?app=${appId}`
  return `/l/applications?id=${appId}`
}

export default function NextAction({ action, appId, compact, onDo, waiting }) {
  const t = useT()
  if (!action) {
    if (compact || !waiting) return null
    return <div className="pcl-next wait"><Icon n="flame" size={20} /><div><b>{t('ma.next.none')}</b><p className="muted">{t('ma.next.wait.' + waiting)}</p></div></div>
  }
  const label = t('ma.act.' + action.type, { skill: action.skill || '' })
  const inPage = action.type === 'reapply' && onDo
  const href = actionHref(action, appId)
  const btn = inPage ? <button className={'btn' + (compact ? ' sm' : '')} onClick={onDo}><Icon n={ICON[action.type]} size={17} /> {label}</button>
    : <Link className={'btn' + (compact ? ' sm' : '')} href={href} onClick={e => {
      // same-page anchors: scroll instead of navigating
      if (href.startsWith('/l/applications?id=' + appId + '#')) { const el = document.getElementById(href.split('#')[1]); if (el) { e.preventDefault(); el.scrollIntoView({ behavior: 'smooth', block: 'start' }) } }
    }}><Icon n={ICON[action.type] || 'arrow'} size={17} /> {label}</Link>
  if (compact) return btn
  return (
    <div className="pcl-next nexthero">
      <div className="kicker">{t('ma.next.kicker')}</div>
      <b className="pcl-next-t">{t('ma.next.' + action.type, { skill: action.skill || '' })}</b>
      <p className="muted">{t('ma.nextWhy.' + action.type, { skill: action.skill || '' })}</p>
      {btn}
    </div>
  )
}
