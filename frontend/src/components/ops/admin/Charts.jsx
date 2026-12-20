'use client'
// Admin and impact charts in the insights dataviz style: plain SVG or CSS bars, every number also printed as text.
import { useState } from 'react'
import { useT } from '@/lib/i18n'
import { Bar, Card, pctOf } from '@/components/recruit/insights/parts'
import ImpactTable from '@/components/recruit/insights/ImpactTable'
import { HowToRead, countStatus } from '@/components/recruit/insights/Fairness'
import { Icon } from '@/components/ui'

export function FunnelBars({ steps }) {
  const t = useT()
  const top = steps[0]?.n || 0
  return (
    <div className="pi-funnel" role="list" aria-label={t('op.an.funnel')}>
      {steps.map((s, i) => (
        <div key={s.step} className="pi-frow" role="listitem">
          <span className="pi-fname">{t('op.step.' + s.step)}</span>
          <span className="pi-fbar"><Bar value={s.n} max={top} tone={s.step === 'hired' ? 'mk' : 'ink'} h={18}
            label={t('op.an.rowLabel', { s: t('op.step.' + s.step), n: s.n })} /></span>
          <b className="pi-fn">{t.num(s.n)}</b>
          <span className="pi-fconv">{i === 0 || s.conv == null ? t('ri.f.start') : t('ri.f.conv', { p: pctOf(t, s.conv) })}</span>
        </div>))}
    </div>
  )
}

export function Columns({ rows, label, fmt }) {
  const t = useT()
  const max = Math.max(1, ...rows.map(r => r.n))
  return (
    <div className="op-colchart" role="img" aria-label={label}>
      {rows.map(r => (
        <div key={r.k} className="col" title={`${r.label}: ${t.num(r.n)}`}>
          <em>{r.n ? t.num(r.n) : ''}</em>
          <i style={{ height: `${(r.n / max) * 80}%` }} />
          <span>{fmt ? fmt(r) : r.label}</span>
        </div>))}
    </div>
  )
}

const heat = p => ({ background: `color-mix(in srgb, var(--ac) ${Math.round(8 + p * 60)}%, var(--s1))`, color: p > 0.55 ? 'var(--onac)' : 'var(--tx)' })

export function Cohorts({ rows }) {
  const t = useT()
  if (!rows.length) return <p className="pi-sub">{t('op.an.noData')}</p>
  const ks = ['first_proof', 'skill_proven', 'applied', 'hired']
  return (
    <div className="op-scroll"><table className="op-table op-cohort">
      <thead><tr><th>{t('op.an.week')}</th><th className="num">{t('op.an.people')}</th>{ks.map(k => <th key={k} className="c">{t('op.step.' + k)}</th>)}</tr></thead>
      <tbody>{rows.map(r => (
        <tr key={r.week}><td>{t.date(r.week)}</td><td className="num">{t.num(r.n)}</td>
          {ks.map(k => <td key={k} className="c"><span className="op-heat" style={heat(r[k])}>{pctOf(t, r[k])}</span></td>)}</tr>))}</tbody>
    </table></div>
  )
}

export function FairnessSlices({ data, onOrg }) {
  const t = useT()
  const r = data?.result
  const [dim, setDim] = useState('tier')
  if (!r) return <p className="pi-sub">{t('op.an.noData')}</p>
  const d = r.dimensions.find(x => x.key === dim) || r.dimensions[0]
  const c = countStatus(r)
  return (
    <>
      <div className="op-tools">
        <select value={data.org_id || ''} onChange={e => onOrg(e.target.value)} aria-label={t('op.an.org')}>
          {data.orgs.map(o => <option key={o.id} value={o.id}>{t('op.an.orgOpt', { o: o.name, n: o.n })}</option>)}
        </select>
        <span className="pi-st bad"><Icon n="alert" size={14} /> {t('ri.fx.nReview', { n: c.review })}</span>
        <span className="pi-st ok"><Icon n="check" size={14} /> {t('ri.fx.nPass', { n: c.pass })}</span>
        <span className="pi-st na"><Icon n="help" size={14} /> {t('ri.fx.nNone', { n: c.insufficient })}</span>
      </div>
      <div className="pi-grid">
        <Card title={t('ri.fx.howTitle')}><HowToRead guard={r.guard} /></Card>
        <Card title={t('ri.fx.title')} sub={t('op.an.fairSub')}>
          <div className="pi-dims" role="tablist" aria-label={t('ri.fx.dims')}>
            {r.dimensions.map(x => <button key={x.key} role="tab" aria-selected={x.key === d.key} className={'rx-pill' + (x.key === d.key ? ' on' : '')}
              onClick={() => setDim(x.key)}>{t('ri.dim.' + x.key)}</button>)}
          </div>
          <div className="pi-imps">{d.transitions.map(tr => <ImpactTable key={tr.key} dim={d.key} tr={tr} guard={r.guard} />)}</div>
        </Card>
      </div>
    </>
  )
}
