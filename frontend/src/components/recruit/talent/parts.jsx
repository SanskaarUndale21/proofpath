'use client'
// Package E shared parts: the blind talent card, sparkline, status tag, level picker. Strings: rtl.* in lib/i18n/r_talent.js.
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { getMeta } from '@/lib/api'
import { useT } from '@/lib/i18n'
import { Icon, LevelDots } from '@/components/ui'
import '../recruit.css'
import './talent.css'

export function useMeta() {
  const [m, setM] = useState(null)
  useEffect(() => { getMeta().then(setM).catch(() => {}) }, [])
  return m
}

export function Spark({ points = [], w = 54, h = 18 }) {
  if (!points || points.length < 2) return null
  const max = Math.max(...points), min = Math.min(...points)
  const X = i => (i * w) / (points.length - 1), Y = v => h - 2 - ((v - min) / (max - min || 1)) * (h - 4)
  const d = points.map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(' ')
  return <svg className="ptl-spark" viewBox={`0 0 ${w} ${h}`} aria-hidden="true"><polyline points={d} />
    <circle cx={X(points.length - 1)} cy={Y(points[points.length - 1])} r="2.6" /></svg>
}

export function StatusTag({ status }) {
  const t = useT()
  if (!status || status === 'new') return null
  return <span className={'ptl-tag st ' + status}>{t('rtl.status.' + status)}</span>
}

export function Conf({ c, short }) {
  const t = useT()
  if (!c) return <span className="ptl-conf">{t(short ? 'rtl.confS.none' : 'rtl.conf.none')}</span>
  return <span className={'ptl-conf ' + c} title={t('rtl.conf.' + c) + '. ' + t('rtl.conf.help')}>{t((short ? 'rtl.confS.' : 'rtl.conf.') + c)}</span>
}

export function LevelPick({ value, onChange, label }) {
  const t = useT()
  return <span className="ptl-lv" role="radiogroup" aria-label={label || t('rtl.f.minLevel')}>
    {[1, 2, 3, 4].map(l => <button key={l} type="button" role="radio" aria-checked={value === l} className={value === l ? 'on' : ''}
      title={t('rtl.lvl', { n: l })} onClick={() => onChange(l)}>{l}</button>)}
  </span>
}

export const daysAgo = at => at ? Math.max(0, Math.round((Date.now() - new Date(at)) / 864e5)) : null

export function When({ at }) {
  const t = useT()
  const d = daysAgo(at)
  if (d == null) return <span>{t('rtl.card.never')}</span>
  return <span>{d === 0 ? t('rtl.card.today') : t('rtl.card.daysAgo', { n: d })}</span>
}

// The blind card: proof against the need, growth, signed and identity marks, languages, work preferences.
export function TalentCard({ c, selected, onSelect, onInvite, onPool, extra, href, hideActions }) {
  const t = useT()
  const link = href || `/r/talent/profile?id=${c.alias}`
  const rows = c.skills?.length ? c.skills : (c.top || []).map(s => ({ ...s, need: null, met: true }))
  return (
    <article className={'ptl-card' + (selected ? ' sel' : '')}>
      <div className="ptl-top">
        <div style={{ minWidth: 0 }}>
          <Link href={link} className="ptl-name">{t('r.blind.alias', { a: c.alias })} <StatusTag status={c.status} /></Link>
          <div className="ptl-role">{t('rtl.card.wants', { r: t.p(c.target_role) || '-' })}{c.field ? ` · ${t.p(c.field)}` : ''}</div>
        </div>
        {c.match != null
          ? <div className={'ptl-match' + (c.match >= 100 ? ' hi' : '')}><b>{c.match}%</b><small>{t('rtl.card.match')}</small></div>
          : <div className="ptl-match"><b>{c.total_level}</b><small>{t('rtl.card.totalLevel')}</small></div>}
      </div>
      {rows.length > 0 && <div className="ptl-rows">
        {rows.map(s => (
          <div key={s.skill_id} className={'ptl-row' + (s.need && !s.met ? ' miss' : '')}>
            <span title={t.p(s.name)}>{t.p(s.name)}{s.need ? <span className="note"> {t('rtl.card.need', { n: s.need })}</span> : null}</span>
            <LevelDots level={s.level || 0} need={s.need || undefined} />
            <Conf short c={s.level ? s.confidence : null} />
          </div>))}
      </div>}
      <div className="ptl-tags">
        {c.growth > 0 && <span className="ptl-tag up" title={t('rtl.card.growthHelp')}><Icon n="up" size={12} /> {t('rtl.card.growth', { n: c.growth })} <Spark points={c.growth_series} /></span>}
        {c.signed && <span className="ptl-tag ok"><Icon n="shield" size={12} /> {t('rtl.card.signed')}</span>}
        {c.identity_checked && <span className="ptl-tag ok"><Icon n="face" size={12} /> {t('rtl.card.identity')}</span>}
        {c.project?.defended && <span className="ptl-tag">{t('rtl.card.defended')}</span>}
        {(c.languages || []).map(l => <span key={l} className="ptl-tag dim">{t.p(l)}</span>)}
        {(c.pools || []).map(p => <span key={p.id} className="ptl-tag st">{p.name}</span>)}
      </div>
      <div className="ptl-meta">
        <span>{t('rtl.card.lastProved')} <When at={c.last_proved_at} /></span>
        <span>{t('rtl.card.worksIn', { l: [...(c.locations || []), ...(c.remote ? [t('rtl.loc.remote')] : [])].join(', ') })}</span>
        <span>{t('rtl.card.openTo', { k: (c.open_to || []).map(k => t('rtl.kind.' + k)).join(', ') })}</span>
      </div>
      {extra}
      {!hideActions && <div className="ptl-acts">
        <Link className="btn sm ghost" href={link}>{t('rtl.card.open')}</Link>
        {onInvite && <button className="btn sm" onClick={() => onInvite(c)}>{t('rtl.card.invite')}</button>}
        {onPool && <button className="btn sm ghost" onClick={() => onPool(c)}>{t('rtl.card.pool')}</button>}
        {onSelect && <label className="ptl-pick"><input type="checkbox" checked={!!selected} onChange={() => onSelect(c)} aria-label={t('rtl.card.select', { a: c.alias })} />{t('rtl.card.pick')}</label>}
      </div>}
    </article>
  )
}

export function Results({ list }) {
  const t = useT()
  if (!list?.length) return null
  return <div className="ptl-res">{list.map((r, i) => (
    <div key={i} className={r.ok ? 'ok' : 'bad'}><Icon n={r.ok ? 'tick' : 'x'} size={14} /> <b>{r.alias || r.ref || r.name || ''}</b>
      <span>{r.ok ? t('rtl.res.ok') : t.p(r.detail || '')}</span></div>))}</div>
}
