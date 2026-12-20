'use client'
// Small visual pieces: level badge, need meter, growth sparkline, readiness ring, skill graph.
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

const COL = { met: 'var(--ok)', gap: 'var(--warn)', unassessed: 'var(--info)', other: 'var(--line2)' }

export function SkillGraph({ graph, showAll, onPick, picked }) {
  if (!graph) return null
  const nodes = graph.nodes.filter(n => showAll || n.status !== 'other')
  const ids = new Set(nodes.map(n => n.id))
  const order = Object.fromEntries(graph.path.map((id, i) => [id, i + 1]))
  const cols = {}
  nodes.forEach(n => (cols[n.depth] ||= []).push(n))
  Object.values(cols).forEach(c => c.sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name)))
  const ncol = Math.max(...Object.keys(cols).map(Number)) + 1
  const maxRows = Math.max(...Object.values(cols).map(c => c.length))
  const colW = 150, W = Math.max(330, ncol * colW), rowH = 64, H = Math.max(160, maxRows * rowH + 30)
  const pos = {}
  Object.entries(cols).forEach(([d, c]) => c.forEach((n, i) => {
    pos[n.id] = [(W / ncol) * d + (W / ncol) / 2, 30 + i * rowH + (maxRows - c.length) * rowH / 2]
  }))
  return (
    <svg className="graph" viewBox={`0 0 ${W} ${H}`} style={{ minWidth: W > 520 ? W * .8 : undefined }}>
      {graph.edges.filter(e => ids.has(e.from) && ids.has(e.to)).map((e, i) => {
        const [x1, y1] = pos[e.from], [x2, y2] = pos[e.to]
        return <path key={i} d={`M${x1 + 14} ${y1} C${(x1 + x2) / 2} ${y1}, ${(x1 + x2) / 2} ${y2}, ${x2 - 14} ${y2}`}
          style={{ stroke: 'var(--line2)' }} strokeWidth="1.5" fill="none" />
      })}
      {nodes.map(n => {
        const [x, y] = pos[n.id]
        return (
          <g key={n.id} transform={`translate(${x},${y})`} style={{ cursor: 'pointer' }} onClick={() => onPick?.(n)}>
            <circle r={picked === n.id ? 19 : 16} style={{ fill: 'var(--s1)', stroke: COL[n.status] }} strokeWidth={n.required ? 3 : 1.5}
              strokeDasharray={n.status === 'unassessed' ? '4 3' : undefined} />
            <text textAnchor="middle" y="4" fontSize="11" fontWeight="700" style={{ fill: COL[n.status] }}>{n.have}</text>
            {order[n.id] && <g transform="translate(12,-14)"><circle r="8" style={{ fill: 'var(--ac)' }} />
              <text textAnchor="middle" y="3.5" fontSize="9" fontWeight="700" style={{ fill: 'var(--onac)' }}>{order[n.id]}</text></g>}
            <text textAnchor="middle" y="32" fontSize="12">{n.name.length > 20 ? n.name.slice(0, 19) + '…' : n.name}</text>
          </g>
        )
      })}
    </svg>
  )
}

export function GraphLegend() {
  const t = useT()
  return (
    <div className="legend">
      <span><i style={{ background: COL.met }} />{t('viz.met')}</span><span><i style={{ background: COL.gap }} />{t('viz.gap')}</span>
      <span><i style={{ background: COL.unassessed }} />{t('viz.notShown')}</span><span><i style={{ background: COL.other }} />{t('viz.notNeeded')}</span>
      <span><i style={{ background: 'var(--ac)' }} />{t('viz.order')}</span>
    </div>
  )
}
