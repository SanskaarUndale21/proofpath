'use client'
// Score dial: an SVG ring with fine ticks, the arc fills when it scrolls into view and the number counts up in the
// display serif. tone: 'ac' (accent, proof), 'ink' (neutral, trust), 'ok' (green, only for verified).
// Props: { value, max = 100, size = 132, label, sub, tone, unit, tip (node after the label) }
import { useId } from 'react'
import { useT } from '@/lib/i18n'
import CountUp from './CountUp'
import { useInView } from './motion'
import './viz.css'

const R = 50, C = 2 * Math.PI * R

export default function Dial({ value, max = 100, size = 132, label, sub, tone = 'ac', unit, tip }) {
  const t = useT()
  const gid = useId().replace(/:/g, '')
  const [ref, seen] = useInView(0.3)
  const has = typeof value === 'number' && isFinite(value)
  const pct = has ? Math.max(0, Math.min(1, value / max)) : 0
  const ticks = Array.from({ length: 48 }, (_, i) => i)
  return (
    <figure ref={ref} className={'vz-dial tone-' + tone} style={{ '--sz': size + 'px' }}
      aria-label={has ? t('vz.dialAria', { label: label || '', v: value, max }) : label}>
      <div className="vz-dial-ring">
        <svg viewBox="0 0 120 120" width={size} height={size} aria-hidden="true">
          <defs>
            <linearGradient id={'g' + gid} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" className="vz-dial-s1" /><stop offset="1" className="vz-dial-s2" />
            </linearGradient>
          </defs>
          <g className="vz-dial-ticks">
            {ticks.map(i => <line key={i} x1="60" y1="2.5" x2="60" y2={i % 6 ? 5 : 7} transform={`rotate(${i * 7.5} 60 60)`} />)}
          </g>
          <circle cx="60" cy="60" r={R} className="vz-dial-track" />
          <circle cx="60" cy="60" r={R} className="vz-dial-arc" stroke={`url(#g${gid})`}
            strokeDasharray={C} strokeDashoffset={seen ? C * (1 - pct) : C} transform="rotate(-90 60 60)" />
        </svg>
        <span className="vz-dial-v">
          {has ? <CountUp value={value} /> : '-'}
          {unit && has && <small>{unit}</small>}
        </span>
      </div>
      {(label || sub) && <figcaption>{label && <b>{label}{tip}</b>}{sub && <small>{sub}</small>}</figcaption>}
    </figure>
  )
}
