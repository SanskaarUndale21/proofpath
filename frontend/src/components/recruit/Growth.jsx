'use client'
// Growth over time: total proven level per snapshot from the signed credential chain, what changed at each step,
// and a per-skill level history. Explains how the total is computed.
import { useState } from 'react'
import { useT } from '@/lib/i18n'
import { tps } from '@/components/feedback/Feedback'
import './recruit.css'

export function LineChart({ points, w = 560, h = 170, label = v => v }) {
  // points: [{x: label, y: number|null}]
  const tr = useT()
  const ys = points.map(p => p.y).filter(v => v != null)
  if (ys.length === 0) return <p className="muted">{tr('rd.gw.noHistory')}</p>
  const max = Math.max(...ys, 1), min = Math.min(0, ...ys)
  const L = 34, R = 12, T = 14, B = 28
  const X = i => L + (points.length === 1 ? (w - L - R) / 2 : i * (w - L - R) / (points.length - 1))
  const Y = v => T + (1 - (v - min) / (max - min || 1)) * (h - T - B)
  const xy = points.map((p, i) => p.y == null ? null : [X(i), Y(p.y)]).filter(Boolean)
  const ticks = [min, Math.round((min + max) / 2), max]
  const every = Math.ceil(points.length / 6)
  return (
    <svg className="rx-chart" viewBox={`0 0 ${w} ${h}`} role="img" aria-label={tr('rd.gw.chartAria')}>
      {ticks.map(t => <g key={t}><line x1={L} x2={w - R} y1={Y(t)} y2={Y(t)} className="grid" /><text x={L - 6} y={Y(t) + 4} textAnchor="end">{t}</text></g>)}
      <polyline points={xy.map(p => p.join(',')).join(' ')} className="ln" />
      {points.map((p, i) => p.y != null && <g key={i}>
        <rect x={X(i) - 5} y={Y(p.y) - 5} width="10" height="10" className={i === points.length - 1 ? 'pt last' : 'pt'}><title>{`${p.x}: ${label(p.y)}`}</title></rect>
        {(i % every === 0 || i === points.length - 1) && <text x={X(i)} y={h - 8} textAnchor="middle">{p.x}</text>}
      </g>)}
    </svg>
  )
}

export default function Growth({ g, title }) {
  const T = useT()
  const [scope, setScope] = useState(g?.job_skills ? 'job' : 'all')
  if (!g) return null
  const d = at => T.date(at, { year: '2-digit' })
  const v = scope === 'job' && g.job_skills ? g.job_skills : g
  const pts = v.points
  return (
    <div className="card" style={{ marginTop: 0 }}>
      <div className="spread" style={{ flexWrap: 'wrap' }}>
        <div><div className="kicker">{title || T('rd.gw.title')}</div>
          <div className="muted" style={{ fontSize: 14 }}>{T('rd.gw.snaps', { n: pts.length })}{pts.length > 1 ? T('rd.gw.totals', { a: pts[0].total, b: pts[pts.length - 1].total, g: `${v.gain >= 0 ? '+' : ''}${v.gain}` }) : ''}</div></div>
        {g.job_skills && <div className="seg" style={{ margin: 0 }}>
          <button className={scope === 'job' ? 'on' : ''} onClick={() => setScope('job')}>{T('rd.gw.job')}</button>
          <button className={scope === 'all' ? 'on' : ''} onClick={() => setScope('all')}>{T('rd.gw.all')}</button></div>}
      </div>
      <LineChart points={pts.map(p => ({ x: d(p.at), y: p.total }))} label={y => T('rd.gw.total', { n: y })} />
      <ul className="rx-tl" style={{ marginTop: 8 }}>{pts.map((p, i) => <li key={i}>
        <time>{d(p.at)}, {T.p(p.source)}</time>
        <b>{T('rd.gw.total', { n: p.total })}</b>
        <div className="muted" style={{ fontSize: 13.5 }}>{p.first ? T('rd.gw.start') : p.changes.length === 0 ? T('rd.gw.noChange') :
          p.changes.map(c => T('rd.gw.change', { s: c.skill, a: c.from ?? T('rd.none'), b: c.to })).join(', ')}</div>
      </li>)}</ul>
      {v.skills.length > 0 && <details style={{ marginTop: 6 }}><summary className="note" style={{ cursor: 'pointer' }}>{T('rd.gw.perSkill')}</summary>
        <div style={{ overflowX: 'auto' }}><table className="rx-hist"><thead><tr><th>{T('rd.gw.skill')}</th>{pts.map((p, i) => <th key={i}>{d(p.at)}</th>)}</tr></thead>
          <tbody>{v.skills.map(s => <tr key={s.skill_id}><td>{s.skill}</td>{s.levels.map((l, i) => <td key={i} className={i && l != null && s.levels[i - 1] != null && l > s.levels[i - 1] ? 'up' : i && l != null && s.levels[i - 1] != null && l < s.levels[i - 1] ? 'down' : ''}>{l ?? ''}</td>)}</tr>)}</tbody></table></div>
      </details>}
      <p className="note" style={{ marginBottom: 0 }}>{tps(T, g.how)}</p>
    </div>
  )
}
