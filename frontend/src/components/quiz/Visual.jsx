'use client'
// Moving visuals for spoken questions. The question is heard, not read: what is on screen is the scenario drawn live
// (bars that grow, a chart that draws itself, a log that streams, code typed out, a circuit with meters), never the
// full question text. Kinds come from the item's `visual` spec (backend paramitems.py) or are derived from the item.
// With onPick the visual is also the answer surface (tap a point, a log line or a part).
import { useEffect, useMemo, useRef, useState } from 'react'

const reduced = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

// A counter that runs from 0 to n over ms, one step per animation frame. Used by every kind to reveal over time.
function useReveal(n, ms, key) {
  const [k, setK] = useState(reduced() ? n : 0)
  useEffect(() => {
    if (reduced()) { setK(n); return }
    setK(0)
    let raf, t0
    const step = t => { t0 ??= t; const p = Math.min(1, (t - t0) / ms); setK(Math.round(p * n)); if (p < 1) raf = requestAnimationFrame(step) }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [n, ms, key])
  return k
}

const num = v => (typeof v === 'number' ? v : parseFloat(v) || 0)
const short = v => { const n = num(v); return Math.abs(n) >= 1000 ? (n / 1000).toFixed(n % 1000 ? 1 : 0) + 'k' : String(+n.toFixed(2)) }

export function Typewriter({ text, cps = 28, k: key }) {
  const n = useReveal(text.length, Math.max(600, (text.length / cps) * 1000), key)
  return <pre className="qg-type" aria-hidden="true">{text.slice(0, n)}<span className="qg-caret" /></pre>
}

function Bars({ values = [], labels, line, k }) {
  const p = useReveal(100, 1600, k)
  const vs = values.map(num), max = Math.max(...vs, num(line) || 0, 1) * 1.12
  const W = 320, H = 150, bw = Math.min(54, (W - 20) / Math.max(vs.length, 1) - 10)
  return (
    <svg className="qg-vis" viewBox={`0 0 ${W} ${H + 24}`} role="img" aria-hidden="true">
      {vs.map((v, i) => {
        const h = (v / max) * H * (p / 100), x = 14 + i * ((W - 20) / vs.length)
        return <g key={i} style={{ opacity: p > i * 12 ? 1 : 0 }}>
          <rect x={x} y={H - h} width={bw} height={h} rx="3" className="qg-bar" />
          <text x={x + bw / 2} y={H - h - 5} textAnchor="middle" className="qg-vt">{short(v * Math.min(1, p / 80))}</text>
          {labels?.[i] && <text x={x + bw / 2} y={H + 16} textAnchor="middle" className="qg-vl">{String(labels[i]).slice(0, 10)}</text>}
        </g>
      })}
      {line != null && <line x1="6" x2={W - 6} y1={H - (num(line) / max) * H} y2={H - (num(line) / max) * H} className="qg-th" style={{ opacity: p / 100 }} />}
    </svg>
  )
}

function Line({ values = [], labels, line, k, onPick, pick }) {
  const vs = values.map(num), n = useReveal(vs.length, 7000, k)
  const max = Math.max(...vs, num(line) || 0, 1) * 1.1, W = 340, H = 150
  const X = i => 16 + i * ((W - 32) / Math.max(vs.length - 1, 1)), Y = v => H - (v / max) * (H - 10)
  const pts = vs.slice(0, n).map((v, i) => `${X(i)},${Y(v)}`).join(' ')
  return (
    <svg className="qg-vis" viewBox={`0 0 ${W} ${H + 24}`} role={onPick ? 'group' : 'img'} aria-hidden={onPick ? undefined : 'true'}>
      {line != null && <line x1="6" x2={W - 6} y1={Y(num(line))} y2={Y(num(line))} className="qg-th" />}
      <polyline points={pts} className="qg-pl" />
      {vs.slice(0, n).map((v, i) => (
        <g key={i} className={onPick ? 'qg-pt tap' : 'qg-pt'} onClick={onPick ? () => onPick(i) : undefined}
          role={onPick ? 'button' : undefined} tabIndex={onPick ? 0 : undefined} aria-label={onPick ? `${labels?.[i] || i + 1}` : undefined}
          onKeyDown={onPick ? e => (e.key === 'Enter' || e.key === ' ') && onPick(i) : undefined}>
          <circle cx={X(i)} cy={Y(v)} r={pick === i ? 8 : 5} className={pick === i ? 'on' : ''} />
          {onPick && <rect x={X(i) - 12} y="0" width="24" height={H + 20} fill="transparent" />}
          {labels?.[i] && i % 2 === 0 && <text x={X(i)} y={H + 18} textAnchor="middle" className="qg-vl">{String(labels[i]).slice(-2)}</text>}
        </g>))}
    </svg>
  )
}

function Table({ cols = [], rows = [], k }) {
  const n = useReveal(rows.length, 2200, k)
  return (
    <div className="qg-tbl" aria-hidden="true"><table>
      <thead><tr>{cols.map(c => <th key={c}>{c}</th>)}</tr></thead>
      <tbody>{rows.slice(0, n).map((r, i) => <tr key={i} className="qg-in">{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody>
    </table></div>
  )
}

function Log({ lines = [], k, onPick, pick }) {
  const n = useReveal(lines.length, lines.length * 650, k)
  const box = useRef(null)
  useEffect(() => { if (box.current && !onPick) box.current.scrollTop = box.current.scrollHeight }, [n, onPick])
  return (
    <div className="qg-log" ref={box} role={onPick ? 'listbox' : undefined} aria-hidden={onPick ? undefined : 'true'}>
      {lines.slice(0, n).map((l, i) => (
        <div key={i} className={'qg-ll qg-in' + (onPick ? ' tap' : '') + (pick === i ? ' pick' : '') + (/FAIL/.test(l) ? ' bad' : '')}
          onClick={onPick ? () => onPick(i) : undefined} role={onPick ? 'option' : undefined} aria-selected={onPick ? pick === i : undefined}
          tabIndex={onPick ? 0 : undefined} onKeyDown={onPick ? e => (e.key === 'Enter' || e.key === ' ') && onPick(i) : undefined}>{l}</div>))}
      {n < lines.length && <div className="qg-ll qg-caret" />}
    </div>
  )
}

function Bits({ rows = [], k }) {
  const p = useReveal(100, 1500, k)
  return <div className="qg-bits" aria-hidden="true">{rows.map(([name, b], i) => (
    <div key={i}><b>{name}</b>{String(b).split('').map((c, j) => <span key={j} className={'qg-bit' + (c === '1' ? ' one' : '')} style={{ opacity: p > (i * 4 + j) * 6 ? 1 : .1 }}>{p > (i * 4 + j) * 6 ? c : '?'}</span>)}</div>))}</div>
}

function Wave({ cycles = 3, k }) {
  const [t, setT] = useState(0)
  useEffect(() => { if (reduced()) return; let raf; const go = x => { setT(x / 1000); raf = requestAnimationFrame(go) }; raf = requestAnimationFrame(go); return () => cancelAnimationFrame(raf) }, [k])
  const W = 320, H = 110, c = Math.min(num(cycles), 30)
  const d = Array.from({ length: 161 }, (_, i) => { const x = i / 160; return `${i ? 'L' : 'M'}${8 + x * (W - 16)},${H / 2 - Math.sin(2 * Math.PI * (x * c) - t * 3) * 38}` }).join(' ')
  return <svg className="qg-vis" viewBox={`0 0 ${W} ${H}`} aria-hidden="true"><path d={d} className="qg-pl" /></svg>
}

function Circuit({ V, R = [], drops = [], k, onPick, pick }) {
  const p = useReveal(100, 2400, k)
  const W = 340, H = 170, xs = R.map((_, i) => 40 + i * 75)
  return (
    <svg className="qg-vis" viewBox={`0 0 ${W} ${H}`} role={onPick ? 'group' : 'img'} aria-hidden={onPick ? undefined : 'true'}>
      <path d={`M20 60 H${W - 20} V140 H20 Z`} className="qg-wire" />
      <g><rect x="8" y="88" width="24" height="26" className="qg-batt" /><text x="20" y="128" textAnchor="middle" className="qg-vl">{V} V</text></g>
      {R.map((r, i) => (
        <g key={i} className={onPick ? 'tap' : ''} onClick={onPick ? () => onPick(i) : undefined} role={onPick ? 'button' : undefined}
          tabIndex={onPick ? 0 : undefined} aria-label={onPick ? `R${i + 1}` : undefined}
          onKeyDown={onPick ? e => (e.key === 'Enter' || e.key === ' ') && onPick(i) : undefined}>
          <rect x={xs[i]} y="48" width="52" height="24" rx="4" className={'qg-res' + (pick === i ? ' on' : '')} />
          <text x={xs[i] + 26} y="64" textAnchor="middle" className="qg-vt">R{i + 1}</text>
          <text x={xs[i] + 26} y="40" textAnchor="middle" className="qg-vl">{r} Ω</text>
          <g style={{ opacity: p > 20 + i * 18 ? 1 : 0 }}>
            <rect x={xs[i] + 4} y="84" width="44" height="22" rx="3" className="qg-meter" />
            <text x={xs[i] + 26} y="99" textAnchor="middle" className="qg-mt">{(num(drops[i]) * Math.min(1, p / 90)).toFixed(1)} V</text>
          </g>
        </g>))}
    </svg>
  )
}

// While the question is spoken and there is nothing to draw: a voice level strip, so the screen is alive but empty.
export function Pulse({ level = 0 }) {
  const bars = 24
  return <div className="qg-pulse" aria-hidden="true">{Array.from({ length: bars }, (_, i) => (
    <i key={i} style={{ transform: `scaleY(${0.12 + Math.max(0, level) * (0.5 + 0.5 * Math.abs(Math.sin(i * 1.7 + level * 9)))})` }} />))}</div>
}

export default function Visual({ spec, item, level = 0, k, onPick, pick }) {
  const s = useMemo(() => {
    if (spec) return spec
    if (item?.code) return { kind: 'code', code: item.code }
    return null
  }, [spec, item])
  if (!s) return <Pulse level={level} />
  switch (s.kind) {
    case 'code': return <Typewriter text={String(s.code || '')} k={k} />
    case 'bars': return <Bars {...s} k={k} />
    case 'line': return <Line {...s} k={k} onPick={onPick} pick={pick} />
    case 'table': return <Table {...s} k={k} />
    case 'log': return <Log {...s} k={k} onPick={onPick} pick={pick} />
    case 'bits': return <Bits {...s} k={k} />
    case 'wave': return <Wave {...s} k={k} />
    case 'circuit': return <Circuit {...s} k={k} onPick={onPick} pick={pick} />
    default: return <Pulse level={level} />
  }
}
