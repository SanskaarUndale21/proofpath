'use client'
// Small shared pieces for package F: SVG bars, rate with confidence band, status badge, group labels.
// Charts are plain SVG with role="img" and a text label; every number is also printed as text next to the mark.
import { useT } from '@/lib/i18n'
import { Icon } from '@/components/ui'
import './insights.css'

export const pctOf = (t, x) => (x == null ? '-' : t.pct(x * 100))
export const daysOf = (t, d) => (d == null ? '-' : t('ri.days', { n: d }))

const slug = g => String(g ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')

// Group label in the viewer's language: ri.g.<dim>.<slug>, else the backend phrase map, else as is.
export function gLabel(t, dim, g) {
  const k = `ri.g.${dim}.${slug(g)}`
  return t.has?.(k) ? t(k) : t.p(String(g))
}

// Horizontal bar: value of max, drawn in a 100 x 10 box that stretches to the cell width.
export function Bar({ value, max = 1, tone = 'ink', label, h = 12 }) {
  const w = max > 0 ? Math.max(0, Math.min(1, value / max)) * 100 : 0
  return (
    <svg className={'pi-bar ' + tone} viewBox="0 0 100 10" preserveAspectRatio="none" height={h} role="img" aria-label={label}>
      <rect x="0" y="0" width="100" height="10" className="pi-track" />
      {w > 0 && <rect x="0" y="0" width={w} height="10" className="pi-fill" />}
      {label && <title>{label}</title>}
    </svg>
  )
}

// Selection rate with its 95% band (whisker) on a 0 to 100% track. `line` draws the four-fifths line
// (0.8 x the reference rate): a dot left of the line means Review when the group has enough data.
export function RateBand({ rate, lo, hi, line, status, label }) {
  if (rate == null) return <span className="pi-na">-</span>
  const x = v => 2 + v * 96
  return (
    <svg className="pi-rate" viewBox="0 0 100 16" preserveAspectRatio="none" role="img" aria-label={label}>
      <rect x="2" y="7" width="96" height="2" className="pi-axis" />
      {lo != null && hi != null && <rect x={x(lo)} y="4" width={Math.max(0.8, x(hi) - x(lo))} height="8" className="pi-ci" />}
      {line != null && <line x1={x(line)} x2={x(line)} y1="0" y2="16" className="pi-45" />}
      <rect x={x(rate) - 1.3} y="2" width="2.6" height="12" className={'pi-dot ' + (status || '')} />
      {label && <title>{label}</title>}
    </svg>
  )
}

export function Status({ s, reason }) {
  const t = useT()
  if (s === 'pass') return <span className="pi-st ok"><Icon n="check" size={14} /> {t('ri.st.pass')}</span>
  if (s === 'review') return <span className="pi-st bad"><Icon n="alert" size={14} /> {t('ri.st.review')}</span>
  return <span className="pi-st na" title={reason ? t('ri.why.' + reason) : undefined}><Icon n="help" size={14} /> {t('ri.st.insufficient')}</span>
}

export function Card({ title, sub, right, children, id }) {
  return (
    <section className="card pi-card" id={id} aria-label={typeof title === 'string' ? title : undefined}>
      {(title || right) && <div className="pi-card-h"><div style={{ minWidth: 0 }}>{title && <h2>{title}</h2>}{sub && <p className="pi-sub">{sub}</p>}</div>{right}</div>}
      {children}
    </section>
  )
}

export function Loading() {
  const t = useT()
  return <div className="pi-loading" role="status">{t('r.kit.loading')}</div>
}
