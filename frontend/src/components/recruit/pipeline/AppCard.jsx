'use client'
// One applicant on the board, in a stage list, on Home matches and in Talent "already applied" marks.
// Contract props: { app, selectable?, selected?, onSelect?, compact? }   app = lite applicant shape (hire core).
// Extra optional props (board use): href, kw (show keyword rank), onMenu(app), draggable, onDragStart, onDragEnd, showJob, readOnly.
// Tap opens the applicant; long press (touch) or the checkbox selects; the dots open "Move to".
import { useRef } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useT } from '@/lib/i18n'
import { Icon } from '@/components/ui'
import './pipeline.css'

export function ProofMeter({ v }) {
  const n = Math.max(0, Math.min(100, v || 0))
  return <span className={'pj-meter' + (n >= 65 ? ' hi' : '')} aria-hidden="true"><i style={{ width: n + '%' }} /></span>
}

export function TrustPill({ trust }) {
  const t = useT()
  const s = trust?.score
  if (s == null) return <span className="pj-trust none" title={t('rj.card.trustNone')}>{t('rj.card.trust')} -</span>
  return <span className={'pj-trust ' + (trust.band || '')} title={t('rj.card.trustTip', { c: trust.coverage ?? 0, o: trust.of ?? 5 })}>
    {t('rj.card.trust')} <b>{s}</b></span>
}

export function DaysChip({ d, stage }) {
  const t = useT()
  if (d == null || !['applied', 'review', 'interview', 'shortlisted', 'panel', 'offer'].includes(stage)) return null
  const cls = d > 10 ? 'bad' : d > 5 ? 'warn' : ''
  return <span className={'pj-days ' + cls} title={t('rj.card.daysTip', { n: d })}>{t('rj.card.days', { n: d })}</span>
}

export function WhoName({ app, href }) {
  const t = useT()
  const shown = app.revealed && app.name
  const label = shown ? app.name : (app.alias || '')
  const inner = <>{label}{!shown && <span className="pj-blind" title={t('r.blind.body')}><Icon n="lock" size={12} /></span>}</>
  return href ? <Link className="pj-name" href={href} onClick={e => e.stopPropagation()}>{inner}</Link> : <span className="pj-name">{inner}</span>
}

export default function AppCard({ app, selectable, selected, onSelect, compact, href, kw, onMenu, draggable, onDragStart, onDragEnd, showJob, readOnly, dragging }) {
  const t = useT(), router = useRouter()
  const press = useRef({ timer: null, fired: false })
  if (!app) return null
  const link = href || `/r/applicant?id=${app.id}`
  const iv = app.interview || {}
  const sc = app.scorecards || {}
  const top = (app.top_skills || []).slice(0, compact ? 3 : 2)

  function open(e) {
    if (press.current.fired) { press.current.fired = false; return }
    if (e.target.closest('button, input, a, label')) return
    router.push(link)
  }
  const touchStart = () => {
    if (!selectable || !onSelect) return
    press.current.fired = false
    clearTimeout(press.current.timer)
    press.current.timer = setTimeout(() => { press.current.fired = true; onSelect(app, !selected); navigator.vibrate?.(15) }, 520)
  }
  const touchEnd = () => clearTimeout(press.current.timer)

  return (
    <div className={'pj-card' + (selected ? ' sel' : '') + (compact ? ' compact' : '') + (readOnly ? ' ro' : '') + (dragging ? ' drag' : '')}
      onClick={open} onKeyDown={e => e.key === 'Enter' && e.target === e.currentTarget && router.push(link)} tabIndex={0} role="link"
      aria-label={t('rj.card.open', { who: app.revealed && app.name ? app.name : app.alias })}
      draggable={!!draggable && !readOnly} onDragStart={draggable ? e => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', app.id); onDragStart?.(app) } : undefined}
      onDragEnd={draggable ? () => onDragEnd?.() : undefined}
      onTouchStart={touchStart} onTouchEnd={touchEnd} onTouchMove={touchEnd} onContextMenu={e => selectable && e.preventDefault()}>
      <div className="pj-card-top">
        {selectable && <input type="checkbox" className="pj-check" checked={!!selected} onChange={e => onSelect?.(app, e.target.checked)}
          aria-label={t('rj.card.select', { who: app.alias })} onClick={e => e.stopPropagation()} />}
        <WhoName app={app} href={link} />
        {app.cycle > 1 && <span className="pj-kw" title={t('rj.card.cycleTip')}>{t('rj.card.cycle', { n: app.cycle })}</span>}
        {onMenu && !readOnly && <button className="pj-kebab" onClick={e => { e.stopPropagation(); onMenu(app) }} aria-label={t('rj.card.menu')} title={t('rj.card.menu')}>...</button>}
      </div>
      {showJob && app.job_title && <div className="pj-job">{app.job_title}</div>}
      <div className="pj-score">
        <b>{app.proof ?? '-'}<small>{t('rj.card.proof')}</small></b>
        <ProofMeter v={app.proof} />
        <TrustPill trust={app.trust} />
      </div>
      <div className="pj-skills">
        <b>{t('rj.card.skills', { m: app.skills_met ?? 0, n: app.skills_total ?? 0 })}</b>
        {app.must_total > 0 && <span className={'pj-must' + (app.must_met === app.must_total ? ' ok' : '')}>{t('rj.card.must', { m: app.must_met, n: app.must_total })}</span>}
        {top.map(s => <span key={s.skill_id} className="pj-sk" title={t('rj.card.skillTip', { s: s.name, l: s.level, n: s.need })}>{s.name} {s.level}</span>)}
      </div>
      {!compact && <div className="pj-foot">
        {iv.done ? <span className={iv.risk === 'high' ? 'bad' : iv.risk === 'review' ? 'warn' : 'ok'} title={t('rj.card.ivDone')}><Icon n="mic" size={13} />{iv.score}</span>
          : iv.invited ? <span title={t('rj.card.ivWait')}><Icon n="mic" size={13} />{t('rj.card.ivWaitShort')}</span> : null}
        {app.flags_open > 0 && <span className="warn" title={t('rj.card.flagTip')}><Icon n="alert" size={13} />{app.flags_open}</span>}
        {app.unread > 0 && <span title={t('rj.card.unreadTip')}><Icon n="send" size={13} />{app.unread}</span>}
        {sc.assigned > 0 && <span title={t('rj.card.scTip')}><Icon n="list" size={13} />{sc.submitted}/{sc.assigned}</span>}
        {app.adjusted && <span title={t('rj.card.adjTip')}>{t('rj.card.adj')}</span>}
        {kw && app.keyword_rank && <span className="pj-kw" title={t('rj.card.kwTip')}>{t('rj.card.kw', { n: app.keyword_rank })}</span>}
        <DaysChip d={app.days_in_stage} stage={app.stage} />
      </div>}
    </div>
  )
}
