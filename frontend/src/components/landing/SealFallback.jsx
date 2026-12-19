// Static picture of the proof seal. Shown first, while the 3D chunk loads, and kept when WebGL is not available.
import { FIELDS } from './fields'

const CX = 300, CY = 175, RX = 205, RY = 78, SEAL = 86

export default function SealFallback({ hidden }) {
  const nodes = FIELDS.map((f, i) => {
    const a = (i / FIELDS.length) * Math.PI * 2 + 0.3
    const x = CX + Math.cos(a) * RX, y = CY - Math.sin(a) * RY
    const k = 1.72 / 2.7
    return { ...f, x, y, ix: CX + Math.cos(a) * RX * k, iy: CY - Math.sin(a) * RY * k }
  })
  return (
    <svg className={'lp-fallback' + (hidden ? ' gone' : '')} viewBox="0 0 600 350" aria-hidden="true">
      <ellipse cx={CX} cy={CY} rx={RX} ry={RY} fill="none" stroke="var(--line2)" strokeDasharray="3 5" />
      {nodes.map(n => <line key={n.id} x1={n.x} y1={n.y} x2={n.ix} y2={n.iy} stroke="var(--tx)" strokeWidth="1.5" />)}
      <circle cx={CX} cy={CY} r={SEAL} fill="var(--ac)" />
      <circle cx={CX} cy={CY} r={SEAL * 0.84} fill="var(--mk)" />
      <circle cx={CX} cy={CY} r={SEAL * 0.86} fill="none" stroke="var(--ac)" strokeWidth="8" />
      <circle cx={CX} cy={CY} r={SEAL * 0.66} fill="none" stroke="var(--onmk)" strokeWidth="4" strokeDasharray="5 5" />
      <path transform={`translate(${CX} ${CY}) scale(${SEAL / 15}) translate(-16 -16)`} d="M8.5 19.5l4-3.5 3 2.5 7-8" fill="none" stroke="var(--onmk)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      {nodes.map(n => (
        <g key={n.id + 'n'}>
          <rect x={n.x - 6} y={n.y - 6} width="12" height="12" fill="var(--mk)" stroke="var(--tx)" strokeWidth="1.5" />
          <text x={n.x + (n.x - CX) * 0.09} y={n.y + (n.y > CY ? 26 : -14)} textAnchor="middle" fontSize="13" fill="var(--mut)" fontFamily="var(--sans)">{n.short}</text>
        </g>
      ))}
    </svg>
  )
}
