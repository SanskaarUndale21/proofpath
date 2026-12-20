'use client'
// Small visual pieces: level badge, need meter, growth sparkline, readiness ring, skill graph, growth chart.
import { useState } from 'react'
import { useT } from '@/lib/i18n'

export const Lvl = ({ v }) => <span className={'lvl l' + (v ?? 0)}>{v ?? 0}</span>

export function NeedMeter({ have = 0, need }) {
  const t = useT()
  return (
    <div className="meter" title={t('viz.have', { h: have, n: need ?? '-' })}>
      <i style={{ width: `${(have / 4) * 100}%` }} />
      {need != null && <b style={{ left: `calc(${(need / 4) * 100}% - 1px)` }} />}
    </div>
  )
}

export function Ring({ pct = 0, size = 120, label }) {
  const r = 52, c = 2 * Math.PI * r
  return (
    <svg width={size} height={size} viewBox="0 0 120 120">
      <circle cx="60" cy="60" r={r} style={{ stroke: 'var(--line)' }} strokeWidth="10" fill="none" />
      <circle cx="60" cy="60" r={r} style={{ stroke: 'var(--ac)' }} strokeWidth="10" fill="none" strokeLinecap="round"
        strokeDasharray={c} strokeDashoffset={c * (1 - pct / 100)} transform="rotate(-90 60 60)" style={{ transition: 'stroke-dashoffset .6s' }} />
      <text x="60" y="62" textAnchor="middle" fontSize="26" fontWeight="700" style={{ fill: 'var(--tx)', fontFamily: 'var(--serif)' }}>{pct}%</text>
      {label && <text x="60" y="82" textAnchor="middle" fontSize="10" style={{ fill: 'var(--mut)' }}>{label}</text>}
    </svg>
  )
}

export function Spark({ points = [], w = 160, h = 40 }) {
  const t = useT()
  if (points.length < 2) return <span className="muted">{t('viz.oneSnap')}</span>
  const max = Math.max(...points, 1), min = Math.min(...points, 0)
  const xy = points.map((p, i) => [i * (w - 8) / (points.length - 1) + 4, h - 4 - ((p - min) / (max - min || 1)) * (h - 8)])
  return (
    <svg width={w} height={h}>
      <polyline points={xy.map(p => p.join(',')).join(' ')} fill="none" style={{ stroke: 'var(--ac)' }} strokeWidth="2" />
      {xy.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="3" fill={i === xy.length - 1 ? 'var(--ac)' : 'var(--line2)'} />)}
    </svg>
  )
}

// ---------- skill map (Marker cards, prerequisite columns, arrowed connectors) ----------
const STATUS_KEY = { met: 'viz.met', gap: 'viz.gap', unassessed: 'viz.unchecked', other: 'viz.optional' }
const STATUS_RANK = { gap: 0, unassessed: 1, met: 2, other: 3 }
const CW = 188, CH = 76, GX = 70, GY = 16, TOP = 40, PAD = 14

function wrap2(name, max = 21) {
  const words = name.split(' '), lines = ['']
  for (const w of words) {
    const cur = lines[lines.length - 1]
    if ((cur + ' ' + w).trim().length <= max) lines[lines.length - 1] = (cur + ' ' + w).trim()
    else if (lines.length < 2) lines.push(w)
    else { lines[1] = (lines[1] + ' ' + w).slice(0, max - 1) + '…'; break }
  }
  return lines
}

export function SkillGraph({ graph, showAll, onPick, picked }) {
  const t = useT()
  const [hover, setHover] = useState(null)
  if (!graph) return null
  const nodes = graph.nodes.filter(n => showAll || n.status !== 'other')
  if (!nodes.length) return <p className="muted">{t('viz.noSkills')}</p>
  const STATUS_LABEL = Object.fromEntries(Object.entries(STATUS_KEY).map(([k, v]) => [k, t(v)]))
  const ids = new Set(nodes.map(n => n.id))
  const order = Object.fromEntries(graph.path.map((id, i) => [id, i + 1]))
  const R = showAll ? 6 : 5 // rows per column before a depth wraps into another column
  const byDepth = {}
  nodes.forEach(n => (byDepth[n.depth] ||= []).push(n))
  const depths = Object.keys(byDepth).map(Number).sort((a, b) => a - b)
  const cols = [] // [{depth, first, nodes}]
  depths.forEach(d => {
    const list = byDepth[d].sort((a, b) => (order[a.id] || 99) - (order[b.id] || 99) || STATUS_RANK[a.status] - STATUS_RANK[b.status] || a.name.localeCompare(b.name))
    for (let k = 0; k < list.length; k += R) cols.push({ depth: d, first: k === 0, nodes: list.slice(k, k + R) })
  })
  const rows = Math.max(...cols.map(c => c.nodes.length))
  const W = PAD * 2 + cols.length * CW + (cols.length - 1) * GX, H = TOP + rows * CH + (rows - 1) * GY + PAD + 6
  const pos = {}
  cols.forEach((c, ci) => {
    const off = (rows - c.nodes.length) * (CH + GY) / 2
    c.nodes.forEach((n, i) => { pos[n.id] = [PAD + ci * (CW + GX), TOP + off + i * (CH + GY)] })
  })
  const edges = graph.edges.filter(e => ids.has(e.from) && ids.has(e.to))
  const near = hover ? new Set([hover, ...edges.filter(e => e.from === hover || e.to === hover).flatMap(e => [e.from, e.to])]) : null
  const head = d => t(d === 0 ? 'viz.found' : d === 1 ? 'viz.builds' : 'viz.adv')

  return (
    <svg className="graph skmap" viewBox={`0 0 ${W} ${H}`} style={{ minWidth: Math.min(W, 1100) }} role="img" aria-label={t('viz.mapAria')}>
      <defs>
        <marker id="skarrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0 0L10 5L0 10z" style={{ fill: 'var(--tx)' }} />
        </marker>
      </defs>
      {cols.map((c, ci) => c.first && <text key={'h' + ci} x={PAD + ci * (CW + GX)} y={22} className="skhead">{head(c.depth)}</text>)}
      {edges.map((e, i) => {
        const [x1, y1] = pos[e.from], [x2, y2] = pos[e.to]
        const sx = x1 + CW, sy = y1 + CH / 2, tx = x2 - 4, ty = y2 + CH / 2, mx = sx + GX / 2
        const on = near && (e.from === hover || e.to === hover)
        return <path key={i} d={`M${sx} ${sy} H${mx} V${ty} H${tx}`} markerEnd="url(#skarrow)" fill="none"
          className={'skedge' + (on ? ' on' : '') + (near && !on ? ' dim' : '')} />
      })}
      {nodes.map(n => {
        const [x, y] = pos[n.id]
        const lines = wrap2(n.name)
        const lime = n.status === 'met'
        const ink = lime ? 'var(--onmk)' : n.status === 'other' ? 'var(--dim)' : 'var(--tx)'
        const segW = 16, segG = 4
        return (
          <g key={n.id} transform={`translate(${x},${y})`} className={'sknode ' + n.status + (picked === n.id ? ' picked' : '') + (near && !near.has(n.id) ? ' dim' : '')}
            role="button" tabIndex={0} aria-label={`${n.name}: ${t('viz.lvl', { n: n.have })}${n.need ? `, ${t('viz.needs', { n: n.need })}` : ''}, ${STATUS_LABEL[n.status]}${order[n.id] ? `, ${t('viz.learnN', { n: order[n.id] })}` : ''}`}
            onClick={() => onPick?.(n)} onKeyDown={ev => (ev.key === 'Enter' || ev.key === ' ') && onPick?.(n)}
            onMouseEnter={() => setHover(n.id)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(n.id)} onBlur={() => setHover(null)}>
            <title>{`${n.name}\n${t('viz.lvl', { n: n.have })}${n.need ? ` / ${t('viz.needs', { n: n.need })}` : ''} (${STATUS_LABEL[n.status]})`}</title>
            <rect className="skcard" width={CW} height={CH} rx="4" />
            {n.status === 'gap' && <rect x="1" y={CH - 6} width={CW - 2} height="5" style={{ fill: 'var(--warn)' }} />}
            {lines.map((l, k) => <text key={k} x="14" y={23 + k * 16} className="skname" style={{ fill: ink }}>{l}</text>)}
            {[1, 2, 3, 4].map(k => (
              <rect key={k} x={14 + (k - 1) * (segW + segG)} y={CH - 22} width={segW} height="7" rx="1"
                style={{ fill: k <= n.have ? ink : 'transparent', stroke: n.need === k ? 'var(--bad)' : ink, strokeWidth: n.need === k ? 2 : 1, opacity: k <= n.have || n.need === k ? 1 : .45 }} />
            ))}
            <text x={CW - 12} y={CH - 15} textAnchor="end" className="skstat" style={{ fill: ink }}>{n.need ? `${n.have}/${n.need}` : n.have} {STATUS_LABEL[n.status]}</text>
            {order[n.id] && <g transform="translate(-9,-9)">
              <rect width="24" height="24" rx="3" style={{ fill: 'var(--tx)' }} />
              <text x="12" y="16.5" textAnchor="middle" className="skorder">{order[n.id]}</text></g>}
          </g>
        )
      })}
    </svg>
  )
}

export function GraphLegend() {
  const t = useT()
  return (
    <div className="legend sklegend">
      <span><i className="lg-met" />{t('viz.met')}</span>
      <span><i className="lg-gap" />{t('viz.gap')}</span>
      <span><i className="lg-un" />{t('viz.unchecked')}</span>
      <span><i className="lg-other" />{t('viz.optional')}</span>
      <span><i className="lg-need" />{t('viz.lvlNeeded')}</span>
      <span><i className="lg-order">1</i>{t('viz.learnOrder')}</span>
    </div>
  )
}

// ---------- growth: stat tile + before/after dumbbell per skill (first credential vs latest) ----------
// Colors: earlier = --dim (hollow), latest = --tx (solid); both validated against the Marker surfaces.
// Lime marks only an earned gain. Every figure is printed, so identity never rests on color alone.
export function GrowthChart({ creds, onPick, their = false }) {
  const t = useT()
  const [all, setAll] = useState(false)
  if (!creds || creds.length < 2) return null
  const first = creds[0], last = creds[creds.length - 1]
  const lv = c => Object.fromEntries(c.credentialSubject.skills.map(s => [s.skill_id, s]))
  const a = lv(first), b = lv(last)
  const total = c => c.credentialSubject.skills.reduce((a, s) => a + s.level, 0)
  const rows = [...new Set([...Object.keys(a), ...Object.keys(b)])].map(id => {
    const from = a[id]?.level ?? 0, to = b[id]?.level ?? 0
    return { id, name: (b[id] || a[id]).skill, from, to, d: to - from }
  }).sort((x, y) => y.d - x.d || y.to - x.to || x.name.localeCompare(y.name))
  const up = rows.filter(r => r.d > 0).length, t0 = total(first), t1 = total(last)
  const shown = all ? rows : rows.slice(0, 8)
  const d0 = first.validFrom.slice(0, 10), d1 = last.validFrom.slice(0, 10)
  const pct = v => `${(v / 4) * 100}%`
  return (
    <div className="card growth">
      <div className="gstat">
        <div><div className="cap">{t('viz.g.total')}</div>
          <div className="gbig">{t1}<span className={t1 - t0 >= 0 ? 'gdelta up' : 'gdelta'}>{t1 - t0 >= 0 ? '+' : ''}{t1 - t0}</span></div>
          <div className="note">{t('viz.g.from', { a: t0, d: t.date(d0), n: creds.length })}</div></div>
        <div><div className="cap">{t('viz.g.improved')}</div><div className="gbig">{up}<span className="gof">{t('viz.g.of', { n: rows.length })}</span></div>
          <div className="note">{t(their ? 'viz.g.sinceTheir' : 'viz.g.sinceYour')}</div></div>
      </div>
      <div className="glegend" aria-hidden="true"><span><i className="g0" />{t.date(d0)}</span><span><i className="g1" />{t('viz.g.latest', { d: t.date(d1) })}</span><span><i className="gup" />{t('viz.g.gain')}</span></div>
      <div className="gaxis" aria-hidden="true"><span /><span className="ticks">{[0, 1, 2, 3, 4].map(k => <i key={k} style={{ left: pct(k) }}>{k}</i>)}</span><span /></div>
      <ul className="gbars" aria-label={t('viz.g.aria', { a: t.date(d0), b: t.date(d1) })}>
        {shown.map(r => {
          const lo = Math.min(r.from, r.to), hi = Math.max(r.from, r.to)
          return (
            <li key={r.id}>
              <button className="gname" onClick={() => onPick?.(r.id)} title={t('viz.g.row', { s: r.name, a: r.from, d: t.date(d0), b: r.to, e: t.date(d1) })}>{r.name}</button>
              <span className="gtrack" role="img" aria-label={t('viz.g.fromTo', { s: r.name, a: r.from, b: r.to })}>
                {[1, 2, 3].map(k => <b key={k} className="ggrid" style={{ left: pct(k) }} />)}
                {hi > lo && <span className={'gseg' + (r.d > 0 ? ' up' : ' down')} style={{ left: pct(lo), width: pct(hi - lo) }} />}
                <span className="gdot g0" style={{ left: pct(r.from) }} />
                <span className="gdot g1" style={{ left: pct(r.to) }} />
              </span>
              <span className="gfig">{r.from === r.to ? r.to : `${r.from} → ${r.to}`}{r.d !== 0 && <b className={r.d > 0 ? 'up' : 'down'}>{r.d > 0 ? '+' : ''}{r.d}</b>}</span>
            </li>
          )
        })}
      </ul>
      {rows.length > 8 && <button className="chip" style={{ marginTop: 8 }} onClick={() => setAll(!all)}>{all ? t('viz.g.top8') : t('viz.g.all', { n: rows.length })}</button>}
    </div>
  )
}
