'use client'
// "Your skills vs what the job needs": a small radar. Grid rings at levels 1 to 4, the job's need as a dashed line,
// your levels as a filled shape that grows from the centre when it scrolls into view. Under 3 skills: segmented bars.
// Props: { items: [{ id, name, have, need }], max = 4, size = 280 }
import { useT } from '@/lib/i18n'
import SkillBars from './SkillBars'
import { useInView } from './motion'
import './viz.css'

function short(s, n = 16) {
  if (s.length <= n) return [s]
  const w = s.split(' '), a = []
  let cur = ''
  for (const x of w) { if ((cur + ' ' + x).trim().length > n && cur) { a.push(cur); cur = x } else cur = (cur + ' ' + x).trim() }
  a.push(cur)
  return a.length > 2 ? [a[0], a.slice(1).join(' ').slice(0, n - 1) + '…'] : a
}

export default function Radar({ items = [], max = 4, size = 380 }) {
  const t = useT()
  const [ref, seen] = useInView(0.25)
  if (items.length < 3) return <SkillBars items={items.map(s => ({ id: s.id, name: s.name, level: s.have, need: s.need, verified: s.need && s.have >= s.need }))} />
  const W = 340, H = 270, cx = W / 2, cy = H / 2 + 4, R = 90, n = items.length
  const ang = i => -Math.PI / 2 + (2 * Math.PI * i) / n
  const pt = (i, v) => [cx + R * (v / max) * Math.cos(ang(i)), cy + R * (v / max) * Math.sin(ang(i))]
  const poly = vals => vals.map((v, i) => pt(i, v).map(x => x.toFixed(1)).join(',')).join(' ')
  const have = items.map(s => Math.min(max, s.have || 0)), need = items.map(s => Math.min(max, s.need || 0))
  return (
    <figure ref={ref} className={'vz-radar' + (seen ? ' on' : '')} style={{ maxWidth: size }}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t('vz.radarAria', { n })}>
        {[1, 2, 3, 4].map(l => <polygon key={l} points={poly(items.map(() => l))} className={'vz-r-grid' + (l === max ? ' out' : '')} />)}
        {items.map((_, i) => { const [x, y] = pt(i, max); return <line key={i} x1={cx} y1={cy} x2={x} y2={y} className="vz-r-axis" /> })}
        <polygon points={poly(need)} className="vz-r-need" />
        <g className="vz-r-have" style={{ transformOrigin: `${cx}px ${cy}px` }}>
          <polygon points={poly(have)} />
          {have.map((v, i) => { const [x, y] = pt(i, v); return <circle key={i} cx={x} cy={y} r="3" /> })}
        </g>
        {items.map((s, i) => {
          const [x, y] = pt(i, max + 0.55), a = Math.cos(ang(i))
          const lines = short(t.p(s.name))
          return (
            <text key={s.id || i} x={x} y={y - (lines.length - 1) * 6} className="vz-r-lbl" textAnchor={Math.abs(a) < 0.2 ? 'middle' : a > 0 ? 'start' : 'end'} dominantBaseline="middle">
              {lines.map((l, k) => <tspan key={k} x={x} dy={k ? 12 : 0}>{l}</tspan>)}
            </text>
          )
        })}
      </svg>
      <figcaption className="vz-legend"><span><i className="have" />{t('vz.you')}</span><span><i className="need" />{t('vz.job')}</span></figcaption>
    </figure>
  )
}
