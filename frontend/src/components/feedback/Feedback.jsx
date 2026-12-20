'use client'
// AI feedback building blocks: citations, next action cards, and the compact Home summary.
// Data: GET /api/learners/{lid}/coach (backend/app/coach.py). Every item carries `cite` so the learner sees what it is based on.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { api } from '@/lib/api'
import { useLang, useT } from '@/lib/i18n'
import { Icon, Skel } from '@/components/ui'
import './feedback.css'

const KIND_ICON = { challenge: 'bolt', learn: 'book', interview: 'mic', defend: 'shield', project: 'shield', certificate: 'check', application: 'brief' }

// Backend text built by fixed rules: translate sentence by sentence through the phrase map (t.p).
export const tps = (t, s) => (typeof s === 'string' && t.lang !== 'en' ? s.split(/(?<=[.!?])\s+(?=[A-Z"'])/).map(x => t.p(x)).join(' ') : s)

export function Cites({ cite }) {
  const t = useT()
  const list = (Array.isArray(cite) ? cite : cite ? [cite] : []).filter(c => c && c.label)
  if (!list.length) return null
  return <small className="fb-cite"><b>{t('fb.basedOn')} </b>{list.slice(0, 4).map((c, i) => <span key={i}>{t.p(c.label)}</span>)}</small>
}

export function ActLink({ a, className, children }) {
  if (a.external) return <a className={className} href={a.link} target="_blank" rel="noopener noreferrer">{children}</a>
  return <Link className={className} href={a.link}>{children}</Link>
}

export function ActionCard({ a, first }) {
  const t = useT()
  return (
    <ActLink a={a} className={'fb-act' + (first ? ' first' : '')}>
      <div className="top"><span className="n">{a.rank}</span><span className="ttl">{tps(t, a.title)}</span></div>
      <div className="why">{tps(t, a.why)}</div>
      <div className="eff"><Icon n="up" size={16} /><span>{tps(t, a.effect)}</span></div>
      <Cites cite={a.cite} />
      <span className="go"><Icon n={KIND_ICON[a.kind] || 'arrow'} size={16} />{a.external ? t('fb.openResource') : t('fb.start')}<Icon n="arrow" size={16} /></span>
    </ActLink>
  )
}

// Headline: the AI rewrite is already in the asked language; the rule headline is rebuilt here from the same facts.
export function headline(t, d) {
  if (t.lang === 'en' || d.ai?.used || d.summary?.ready_pct == null) return d.summary?.headline ?? d.headline
  const s = d.strengths?.[0], a = d.actions?.[0]
  return t('fb.headline', { met: d.met, req: d.required, role: d.role?.title, pct: d.ready_pct })
    + (s ? t('fb.headStrong', { s: tps(t, s.title) }) : '') + (a ? t('fb.headNext', { a: tps(t, a.title) }) : t('fb.headReady'))
}

// Compact export for Home: headline + the top action. Usage: <FeedbackSummary lid={user.learner_id} />
export function FeedbackSummary({ lid }) {
  const { lang } = useLang()
  const t = useT()
  const [d, setD] = useState(null), [err, setErr] = useState(false)
  useEffect(() => {
    if (!lid) return
    let live = true
    api.coach(lid, { lang }).then(r => live && setD(r)).catch(() => live && setErr(true))
    return () => { live = false }
  }, [lid, lang])
  if (err) return null
  if (!d) return <div className="card fb-sum"><Skel h={12} w="30%" /><Skel h={40} /><Skel h={44} /></div>
  const a = d.summary?.top_action
  return (
    <div className="card hot fb-sum">
      <div className="row"><span className="kicker" style={{ margin: 0 }}>{t('fb.your')}</span><Link href="/l/feedback" className="note">{t('c.seeAll')}</Link></div>
      <p className="head">{headline(t, d)}</p>
      {a && <ActLink a={a} className="act"><Icon n={KIND_ICON[a.kind] || 'arrow'} size={18} /><span>{tps(t, a.title)}<small>{tps(t, a.effect)}</small></span><Icon n="arrow" size={16} /></ActLink>}
    </div>
  )
}
