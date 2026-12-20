'use client'
// Applicant header: back to the job, prev / next applicant, alias or name, stage, recommendation, the three numbers
// (proof, trust, keywords in grey), ranks, print. Blind banner with the logged reveal (reason dialog).
import { useState } from 'react'
import Link from 'next/link'
import { useT } from '@/lib/i18n'
import { Icon, useUI } from '@/components/ui'
import { ReasonDialog, StageBadge } from '@/components/recruit/kit'
import { hire, REVEAL_REASONS } from '@/lib/api_hire'

export function Header({ d, tab }) {
  const t = useT()
  const a = d.app, p = d.proof, tr = a.trust || {}, nav = d.nav
  const href = id => `/r/applicant?id=${id}${tab ? `&tab=${tab}` : ''}`
  return (
    <>
      <div className="pd-crumbs">
        <Link href={`/r/job?id=${d.job.id}`} className="rx-back"><Icon n="back" size={16} />{d.job.title}</Link>
        <span className="pd-nav" aria-label={t('rd.h.navAria')}>
          {nav.prev ? <Link href={href(nav.prev)} aria-label={t('rd.h.prev')} title={t('rd.h.prev')}><Icon n="back" size={16} /></Link> : <span className="off"><Icon n="back" size={16} /></span>}
          <span className="pos">{t('rd.h.pos', { n: nav.pos, of: nav.of })}</span>
          {nav.next ? <Link href={href(nav.next)} aria-label={t('rd.h.next')} title={t('rd.h.next')}><Icon n="arrow" size={16} /></Link> : <span className="off"><Icon n="arrow" size={16} /></span>}
        </span>
      </div>
      <header className="pd-head">
        <div style={{ minWidth: 0 }}>
          <h1>{d.blind ? t('r.blind.alias', { a: a.alias }) : d.name}
            {d.blind ? <span className="rk-blind" title={t('r.blind.body')}><Icon n="lock" size={12} /> {t('r.blind.badge')}</span> : <span className="pd-alias">{a.alias}</span>}
          </h1>
          <div className="pd-meta">
            <StageBadge stage={a.stage} />
            {p.recommendation && <span className={'pd-rec ' + p.recommendation} title={t('rd.h.recTip')}>{t('rd.rec.' + p.recommendation)}</span>}
            <span>{t('rd.h.applied', { d: t.date(a.applied_at) })}</span>
            {a.cycle > 1 && <span className="pd-tag warn">{t('rd.h.cycle', { n: a.cycle })}</span>}
            {a.source && a.source !== 'feed' && <span className="pd-tag">{t('rd.src.from.' + (a.source.split(':')[0]))}</span>}
            {d.app.days_in_stage != null && <span>{t('rd.h.days', { n: d.app.days_in_stage })}</span>}
          </div>
        </div>
        <div className="pd-scores">
          <div className="pd-score hot">
            <b>{p.score ?? '-'}<small>/100</small>{p.original != null && <s>{p.original}</s>}</b>
            <span>{t('rd.h.proof')}</span><em>{p.original != null ? t('rd.h.adjusted') : t('rd.h.rank', { n: d.rank.proof, of: d.rank.of })}</em>
          </div>
          <div className="pd-score">
            <b>{tr.score ?? '-'}<small>/100</small></b>
            <span>{t('rd.h.trust')}</span><em>{t('rd.h.checks', { n: tr.coverage ?? 0, of: tr.of ?? 5 })}</em>
          </div>
          <div className="pd-score grey" title={t('rd.h.kwTip')}>
            <b>{t.pct(d.ats.score)}</b>
            <span>{t('rd.h.kw')}</span><em>{t('rd.h.kwNot')}</em>
          </div>
        </div>
      </header>
      <div className="pd-rankline">
        <span>{t('rd.h.ranks', { p: d.rank.proof, k: d.rank.keyword, of: d.rank.of })}</span>
        <Link className="btn ghost sm" href={`/report/application?id=${a.id}`}><Icon n="download" size={15} />{t('rd.h.print')}</Link>
      </div>
    </>
  )
}

export function BlindBanner({ d, onRevealed }) {
  const t = useT(), { toast } = useUI()
  const [open, setOpen] = useState(false)
  if (!d.blind) return (
    <div className="pd-blind open" role="status"><Icon n="eye" size={18} />
      <div><b>{t('rd.b.revealed')}</b><small>{t('rd.b.revealedSub')}</small></div></div>
  )
  const why = d.can.reveal ? null : d.can.judge ? t('r.blind.notYet') : t('rd.b.noRole')
  return (
    <>
      <div className="pd-blind" role="note">
        <Icon n="lock" size={18} />
        <div><b>{t('rd.b.title')}</b> {t('rd.b.hidden')}<small>{why || t('rd.b.sub')}</small></div>
        <button className="btn sm" disabled={!d.can.reveal} onClick={() => setOpen(true)} title={why || ''}><Icon n="eye" size={15} />{t('rd.b.reveal')}</button>
      </div>
      <ReasonDialog open={open} onClose={() => setOpen(false)} title={t('r.blind.revealTitle')} body={t('r.blind.revealBody')}
        reasons={REVEAL_REASONS} confirmLabel={t('rd.b.reveal')}
        onConfirm={async b => {
          if (b.reason_code === 'other' && b.note.trim().length < 5) throw new Error(t('rd.b.otherNote'))
          await hire.reveal(d.app.id, b); toast(t('rd.b.done')); onRevealed?.()
        }} />
    </>
  )
}

export function ReadOnly({ d }) {
  const t = useT()
  if (!d.app.read_only) return null
  const why = d.job.status !== 'open' ? t('rd.ro.closed') : t('rd.ro.' + d.app.stage, {})
  return <div className="pd-ro" role="status"><Icon n="lock" size={15} /> {why}</div>
}

// Right column on desktop: what matters before deciding, at a glance.
export function Glance({ d, go }) {
  const t = useT()
  const a = d.app, p = d.proof, fl = d.trust.flags || []
  const open = fl.filter(f => !['cleared', 'confirmed'].includes(f.status)).length
  return (
    <div className="pd-glance">
      <h3>{t('rd.g.title')}</h3>
      <div className="row2"><span>{t('rd.g.skills')}</span><b>{t('rd.of', { a: a.skills_met, b: a.skills_total })}</b></div>
      {a.must_total > 0 && <div className="row2"><span>{t('rd.g.must')}</span><b>{t('rd.of', { a: a.must_met, b: a.must_total })}</b></div>}
      <div className="row2"><span>{t('rd.g.claims')}</span><b>{t('rd.of', { a: d.resume.summary.proven, b: d.resume.summary.total })}</b></div>
      <div className="row2"><span>{t('rd.g.iv')}</span><b>{a.interview.done ? `${a.interview.score}/100` : a.interview.invited ? t('rd.g.waiting') : t('rd.g.notInvited')}</b></div>
      <div className="row2"><span>{t('rd.g.flags')}</span>{open ? <button className="lnk" onClick={() => go('trust')}>{t('rd.g.flagsOpen', { n: open })}</button> : <b>{t('rd.g.none')}</b>}</div>
      <div className="row2"><span>{t('rd.g.cards')}</span><button className="lnk" onClick={() => go('team')}>{t('rd.of', { a: a.scorecards.submitted, b: a.scorecards.assigned })}</button></div>
      {p.adjusted?.length > 0 && <div className="row2"><span>{t('rd.g.adjusted')}</span><button className="lnk" onClick={() => go('proof')}>{p.adjusted.length}</button></div>}
    </div>
  )
}
