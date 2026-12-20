'use client'
// Builder step 3: proxy filters. Off by default. Turning one on shows what it is a proxy for, how many current
// matches it removes (an estimate over all learners, groups only, never a person) and asks for a written reason,
// which is stored with your name and logged. ImpactPreview shows the whole pool before and after.
import { useT } from '@/lib/i18n'
import { Icon } from '@/components/ui'
import './jobs.css'

const TIERS = ['Tier 1', 'Tier 2', 'Tier 3']

export function proxyValid(p) {
  if (!p?.on) return true
  const v = p.value
  if (p.key === 'min_marks') return Number(v) > 0 && Number(v) <= 100
  if (p.key === 'college_tier') return Array.isArray(v) && v.length > 0
  if (p.key === 'grad_year') return Array.isArray(v) && Number(v[0]) >= 1990 && Number(v[1]) >= Number(v[0]) && Number(v[1]) <= 2035
  if (p.key === 'location') return Number(v) > 0
  return true
}
export const proxyDefault = { min_marks: 60, college_tier: ['Tier 1', 'Tier 2'], grad_year: [2023, 2026], english: true, location: 25 }

function ValueInput({ p, onChange }) {
  const t = useT()
  if (p.key === 'min_marks') return <label className="row" style={{ gap: 6, fontSize: 14 }}>{t('rj.px.v.min_marks')}
    <input type="number" min={1} max={100} value={p.value ?? ''} onChange={e => onChange({ value: e.target.value })} style={{ width: 90 }} /> %</label>
  if (p.key === 'location') return <label className="row" style={{ gap: 6, fontSize: 14 }}>{t('rj.px.v.location')}
    <input type="number" min={1} max={2000} value={p.value ?? ''} onChange={e => onChange({ value: e.target.value })} style={{ width: 90 }} /> km</label>
  if (p.key === 'grad_year') return <span className="row" style={{ gap: 6, fontSize: 14 }}>{t('rj.px.v.grad_year')}
    <input type="number" min={1990} max={2035} value={p.value?.[0] ?? ''} onChange={e => onChange({ value: [e.target.value, p.value?.[1]] })} style={{ width: 90 }} aria-label={t('rj.px.from')} />
    {t('rj.px.to')}
    <input type="number" min={1990} max={2035} value={p.value?.[1] ?? ''} onChange={e => onChange({ value: [p.value?.[0], e.target.value] })} style={{ width: 90 }} aria-label={t('rj.px.to')} /></span>
  if (p.key === 'college_tier') return <span className="row" style={{ gap: 10, fontSize: 14 }}>{t('rj.px.v.college_tier')}
    {TIERS.map(x => <label key={x} className="pj-toggle"><input type="checkbox" checked={(p.value || []).includes(x)}
      onChange={e => onChange({ value: e.target.checked ? [...(p.value || []), x] : (p.value || []).filter(y => y !== x) })} /> {t('rj.tier.' + x.replace(' ', ''))}</label>)}</span>
  return <span className="muted" style={{ fontSize: 14 }}>{t('rj.px.v.english')}</span>
}

export default function ProxyWarning({ p, est, onChange, stored }) {
  const t = useT()
  return (
    <div className={'pj-proxy' + (p.on ? ' on' : '')}>
      <div className="pj-proxy-top">
        <b>{t('rj.px.k.' + p.key)}</b>
        <label className="pj-toggle"><input type="checkbox" checked={!!p.on} onChange={e => onChange({ on: e.target.checked, value: p.value ?? proxyDefault[p.key] })} />
          {p.on ? t('rj.px.on') : t('rj.px.off')}</label>
      </div>
      {p.on && <div className="pj-warn" role="alert">
        <b><Icon n="alert" size={16} /> {t('rj.px.warnTitle')}</b>
        <span>{t('rj.px.why.' + p.key)}</span>
        <ValueInput p={p} onChange={onChange} />
        {!proxyValid(p) && <span className="pj-err">{t('rj.px.badValue')}</span>}
        {est && (est.estimable
          ? <span><b>{t('rj.px.removes', { n: est.removed, m: est.of })}</b>{est.missing ? ' ' + t('rj.px.missing', { n: est.missing }) : ''}</span>
          : <span>{est.of ? t('rj.px.noEst', { n: est.missing, m: est.of }) : t('rj.px.noMatch')}</span>)}
        {stored && !p.dirty && <span className="muted" style={{ fontSize: 13 }}>{t('rj.px.kept', { who: stored.ack_name || '', d: t.date(stored.ack_at) })}</span>}
        <label className="lbl" htmlFor={'pj-pr-' + p.key} style={{ margin: '4px 0 0' }}>{t('rj.px.reason')}</label>
        <textarea id={'pj-pr-' + p.key} style={{ minHeight: 56 }} value={p.reason || ''} maxLength={400} onChange={e => onChange({ reason: e.target.value })} placeholder={t('rj.px.reasonPh')} />
        {(p.reason || '').trim().length < 10 && <span className="pj-err">{t('rj.px.reasonNeed')}</span>}
      </div>}
    </div>
  )
}

export function ImpactPreview({ data, loading }) {
  const t = useT()
  if (!data) return loading ? <p className="muted">{t('r.kit.loading')}</p> : null
  const { pool, shares, groups } = data
  const pct = v => (v == null ? '-' : v + '%')
  const max = Math.max(1, ...groups.tier.map(g => (typeof g.before === 'number' ? g.before : 4)))
  return (
    <div className="pj-impact card" style={{ padding: '12px 14px' }}>
      <div className="kicker">{t('rj.px.impact')}</div>
      <div className="pj-impact-big">
        <span>{t('rj.px.pool')} <b>{pool.before}</b> {t('rj.px.arrow')} <b>{pool.after}</b></span>
        <span>{t('rj.px.tier23')} <b>{pct(shares.tier23.before)}</b> {t('rj.px.arrow')} <b>{pct(shares.tier23.after)}</b></span>
        <span>{t('rj.px.basic')} <b>{pct(shares.basic_phone.before)}</b> {t('rj.px.arrow')} <b>{pct(shares.basic_phone.after)}</b></span>
      </div>
      <div className="pj-groups" aria-label={t('rj.px.byTier')}>
        {groups.tier.map(g => {
          const b = typeof g.before === 'number' ? g.before : 4, a = typeof g.after === 'number' ? g.after : 2
          return <div key={g.g}><span>{g.g === 'Not given' ? t('rj.tier.none') : t('rj.tier.' + g.g.replace(' ', ''))}</span>
            <span className="pj-gbar"><i style={{ width: (100 * b / max) + '%' }} /><i className="after" style={{ width: (100 * a / max) + '%' }} /></span>
            <span>{g.before} {t('rj.px.arrow')} {g.after}</span></div>
        })}
      </div>
      <p className="note" style={{ margin: 0 }}>{t('rj.px.rule', { n: pool.of_all })}</p>
    </div>
  )
}
