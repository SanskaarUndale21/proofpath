'use client'
// Applicants of one job as a plain list: group chips (New, Shortlisted, Interview, Offer, Hired, Not selected) with
// counts, best proof first, a one click "Move to" on every row and a checkbox for bulk actions. Rows become cards on a
// phone. Props: { jobId, bucket, setBucket(k), selected:Set, onSelect(app,on), onSelectMany(apps,on), mover, stamp, readOnly }
import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useT } from '@/lib/i18n'
import { Icon } from '@/components/ui'
import { ErrorState, useLoad } from '@/components/recruit/kit'
import { jobsApi } from '@/lib/api_jobs'
import { BUCKETS, PlainStage, RecBadge, Tip, bucketOf } from './plain'
import CountUp from '@/components/viz/CountUp'
import { MiniSkills } from '@/components/viz/SkillBars'
import EmptyArt from '@/components/viz/Empty'
import { SkelRows } from '@/components/viz/Skeleton'
import './simple.css'

export function oneLine(t, a) {
  const bits = [t('rs.l.skills', { a: a.skills_met, b: a.skills_total })]
  if (a.interview?.done) bits.push(t('rs.l.iv', { n: a.interview.score }))
  else if (a.interview?.invited) bits.push(t('rs.l.ivWait'))
  if (a.project_band === 'verified') bits.push(t('rs.l.project'))
  if (a.flags_open) bits.push(t('rs.l.flags', { n: a.flags_open }))
  return bits.join(' · ')
}

export const whoOf = (t, a) => (a.revealed && a.name ? a.name : t('r.blind.alias', { a: a.alias }))

export default function ApplicantList({ jobId, bucket, setBucket, selected, onSelect, onSelectMany, mover, stamp, readOnly }) {
  const t = useT(), router = useRouter()
  const [q, setQ] = useState('')
  const { data, err, loading, reload } = useLoad(() => jobsApi.apps(jobId, { size: 500 }), [jobId, stamp])
  const all = data?.items || []
  const counts = useMemo(() => Object.fromEntries(BUCKETS.map(([k]) => [k, all.filter(a => bucketOf(a.stage) === k).length])), [all])
  const b = bucket || 'new'
  const items = useMemo(() => {
    const s = q.trim().toLowerCase()
    return all.filter(a => bucketOf(a.stage) === b && (!s || (a.alias || '').toLowerCase().includes(s) || (a.name || '').toLowerCase().includes(s)))
  }, [all, b, q])
  const allSel = items.length > 0 && items.every(a => selected.has(a.id))

  return (
    <div className="rs-list">
      <div className="rs-chips" role="tablist" aria-label={t('rs.l.groups')}>
        {BUCKETS.map(([k]) => <button key={k} role="tab" aria-selected={b === k} className={'rs-chip' + (b === k ? ' on' : '')} onClick={() => setBucket(k)}>
          {t('rs.b.' + k)} <small>{t.num(counts[k] || 0)}</small></button>)}
      </div>
      <div className="rs-listbar">
        {items.length > 0 && !readOnly && <label className="rs-selall"><input type="checkbox" checked={allSel} onChange={e => onSelectMany(items, e.target.checked)} /> {t('rs.l.selectAll', { n: items.length })}</label>}
        <span className="rs-sorted">{t('rs.l.sorted')} <Tip k="proof" /></span>
        {all.length > 8 && <input type="search" className="rs-q" value={q} onChange={e => setQ(e.target.value)} placeholder={t('rs.l.search')} aria-label={t('rs.l.search')} />}
      </div>
      {loading && !data && <SkelRows n={5} />}
      {err && <ErrorState err={err} onRetry={reload} />}
      {data && !items.length && <EmptyArt kind="applicants" title={q ? t('rs.l.noMatch') : t('rs.l.emptyT.' + b)} body={q ? '' : t('rs.l.emptyB.' + b)} />}
      {items.length > 0 && <ul className="rs-rows">
        {items.map(a => (
          <li key={a.id} className={'rs-row' + (selected.has(a.id) ? ' sel' : '')}>
            {!readOnly && <input type="checkbox" className="rs-cb" checked={selected.has(a.id)} onChange={e => onSelect(a, e.target.checked)} aria-label={t('rj.card.select', { who: a.alias })} />}
            <button type="button" className="rs-rowmain" onClick={() => router.push(`/r/applicant?id=${a.id}`)}>
              <span className="rs-who"><b>{whoOf(t, a)}</b>{!a.revealed && <Icon n="lock" size={12} />}</span>
              <span className="rs-sub"><PlainStage stage={a.stage} /> <RecBadge rec={a.recommendation} /></span>
              <span className="rs-line">{oneLine(t, a)}</span>
              <MiniSkills label={t('vz.topSkills')} items={(a.top_skills || []).map(s => ({ id: s.skill_id, name: s.name, level: s.level, need: s.need }))} />
            </button>
            <span className="rs-score" title={t('rs.def.proof')}><b><CountUp value={a.proof ?? '-'} /></b><small>{t('rs.l.proof')}</small></span>
            {!readOnly && !a.read_only && <button type="button" className="btn ghost sm rs-move" onClick={() => mover.menu(a)}>{t('rs.l.move')} <Icon n="arrow" size={14} /></button>}
          </li>))}
      </ul>}
    </div>
  )
}
