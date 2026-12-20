'use client'
// Live run panel: draws what the simulator is doing at the current step. SVG only, theme variables only.
import { Fan, Lightbulb, ShieldAlert, ShieldCheck } from 'lucide-react'
import { NOTICE_PARTS, metricOf } from './sim'
import { amp, fmt, ohm, rs, partLabel, colourName } from './library'
import { useT } from '@/lib/i18n'

const W = 320, H = 170, PAD = { l: 38, r: 10, t: 10, b: 26 }

function ticks(a, b, n = 4) {
  if (!(b > a)) return [a]
  const raw = (b - a) / n, mag = Math.pow(10, Math.floor(Math.log10(raw)))
  const step = [1, 2, 2.5, 5, 10].map(s => s * mag).find(s => s >= raw) || raw
  const out = []
  for (let v = Math.ceil(a / step) * step; v <= b + 1e-9; v += step) out.push(+v.toFixed(10))
  return out
}

export function Chart({ series = [], x: [x0, x1], y: [y0, y1], cursor, xLabel, yLabel, marks = [], bars, h = H, yFmt = v => fmt(v, 2), label }) {
  const sx = v => PAD.l + ((v - x0) / (x1 - x0 || 1)) * (W - PAD.l - PAD.r)
  const sy = v => h - PAD.b - ((v - y0) / (y1 - y0 || 1)) * (h - PAD.t - PAD.b)
  const path = pts => { let d = '', pen = false; for (const [a, b] of pts) { if (!Number.isFinite(b)) { pen = false; continue } d += `${pen ? 'L' : 'M'}${sx(a).toFixed(1)},${sy(Math.max(y0 - (y1 - y0), Math.min(y1 + (y1 - y0), b))).toFixed(1)}`; pen = true } return d }
  return (
    <svg viewBox={`0 0 ${W} ${h}`} className="cv-chart" role="img" aria-label={label || yLabel}>
      <defs><clipPath id={`clip-${h}`}><rect x={PAD.l} y={PAD.t} width={W - PAD.l - PAD.r} height={h - PAD.t - PAD.b} /></clipPath></defs>
      {ticks(y0, y1).map(v => <g key={'y' + v}><line x1={PAD.l} x2={W - PAD.r} y1={sy(v)} y2={sy(v)} className="cv-grid" /><text x={PAD.l - 5} y={sy(v) + 4} textAnchor="end" className="cv-tick">{yFmt(v)}</text></g>)}
      {ticks(x0, x1, 5).map(v => <text key={'x' + v} x={sx(v)} y={h - PAD.b + 15} textAnchor="middle" className="cv-tick">{fmt(v, 2)}</text>)}
      {y0 < 0 && y1 > 0 && <line x1={PAD.l} x2={W - PAD.r} y1={sy(0)} y2={sy(0)} className="cv-axis" />}
      <g clipPath={`url(#clip-${h})`}>
        {bars?.map((b, i) => <rect key={i} x={sx(b.x) - b.w / 2} width={b.w} y={Math.min(sy(b.y1 ?? 0), sy(b.y))} height={Math.abs(sy(b.y) - sy(b.y1 ?? 0))} style={{ fill: b.color, opacity: b.dim ? 0.35 : 1 }} rx="2" />)}
        {marks.map((m, i) => <g key={'m' + i}><line x1={sx(m.x)} x2={sx(m.x)} y1={PAD.t} y2={h - PAD.b} className="cv-mark" /><text x={sx(m.x) + 4} y={PAD.t + 11} className="cv-tick">{m.label}</text></g>)}
        {series.map((s, i) => <path key={i} d={path(s.pts)} fill="none" style={{ stroke: s.color || 'var(--ac)', opacity: s.faint ? 0.3 : 1 }} strokeWidth={s.w || 2} strokeDasharray={s.dash} />)}
        {cursor && Number.isFinite(cursor.y) && <circle cx={sx(cursor.x)} cy={sy(cursor.y)} r="5" className="cv-dot" />}
      </g>
      {xLabel && <text x={W - PAD.r} y={h - 2} textAnchor="end" className="cv-axlabel">{xLabel}</text>}
      {yLabel && <text x={4} y={PAD.t + 2} className="cv-axlabel" dominantBaseline="hanging">{yLabel}</text>}
    </svg>
  )
}

const Stat = ({ k, v, tone }) => <div className={'cv-stat' + (tone ? ' ' + tone : '')}><span>{k}</span><b>{v}</b></div>

export default function RunView({ sim, step, nodes, onParam }) {
  const s = sim.steps[step] || sim.steps[0]
  if (sim.error) return <p className="muted">{sim.error}</p>
  switch (sim.kind) {
    case 'dc': return <DC sim={sim} s={s} nodes={nodes} />
    case 'rc': return <RC sim={sim} s={s} step={step} />
    case 'logic': return <Logic sim={sim} s={s} />
    case 'ac': return <AC sim={sim} s={s} step={step} nodes={nodes} />
    case 'titration': return <Titration sim={sim} s={s} />
    case 'spring': return <Spring sim={sim} s={s} step={step} />
    case 'fall': return <Fall sim={sim} s={s} step={step} />
    case 'code': return <Code sim={sim} s={s} step={step} />
    case 'plot': return <Plot sim={sim} s={s} nodes={nodes} onParam={onParam} />
    case 'cm': return <CM sim={sim} s={s} />
    case 'finance': return <Finance sim={sim} s={s} />
    case 'law': return <Law sim={sim} s={s} step={step} />
    default: return null
  }
}

function DC({ sim, s, nodes }) {
  const t = useT()
  const rows = nodes.filter(n => s.parts?.[n.id] && !['ground'].includes(n.type))
  const led = nodes.find(n => n.type === 'led')
  const mA = led ? s.parts[led.id].i * 1000 : null, max = led ? +led.params.maxmA || 20 : 20
  return (
    <>
      {led && (
        <div className="cv-ledrow">
          <span className="cv-bulb" style={{ '--lv': Math.round(Math.max(0, Math.min(1, mA / max)) * 100) + '%' }}><Lightbulb size={26} /></span>
          <div style={{ flex: 1 }}>
            <div className="cv-meter"><i style={{ width: `${Math.min(100, (mA / (max * 1.5)) * 100)}%` }} className={mA > max ? 'bad' : ''} /><em style={{ left: `${100 / 1.5}%` }} /></div>
            <p className="note">{t('lab.v.ledCur', { v: fmt(mA, 1), max: String(max) })}</p>
          </div>
        </div>
      )}
      <table className="cv-table">
        <thead><tr><th>{t('lab.v.part')}</th><th>V</th><th>I</th><th>P</th></tr></thead>
        <tbody>{rows.map(n => { const p = s.parts[n.id]; return (
          <tr key={n.id} className={s.focus === n.id ? 'on' : ''}><td>{partLabel(t, n.type)}{n.type === 'resistor' ? ` ${ohm(+n.params.ohms)}` : ''}</td><td>{fmt(Math.abs(p.v))} V</td><td>{amp(Math.abs(p.i))}</td><td>{fmt(Math.abs(p.p) * 1000, 1)} mW</td></tr>) })}</tbody>
      </table>
    </>
  )
}

function RC({ sim, s }) {
  const t = useT()
  const ser = s.series || [], all = sim.steps[sim.steps.length - 1].series
  const T = all[all.length - 1].t, Vmax = Math.max(...all.map(p => p.v), 0.1), Imax = Math.max(...all.map(p => Math.abs(p.i)), 1e-6)
  return (
    <>
      <div className="cv-stats"><Stat k={t('lab.v.capacitor')} v={`${fmt(ser.at(-1)?.v || 0)} V`} /><Stat k={t('lab.v.current')} v={amp(ser.at(-1)?.i || 0)} /><Stat k={t('lab.v.time')} v={`${fmt((s.t || 0) * 1000, 0)} ms`} /></div>
      <Chart label={t('lab.v.capOverTime')} x={[0, T]} y={[0, Vmax * 1.1]} xLabel={t('lab.v.timeS')} yLabel={t('lab.v.vAcross')} series={[{ pts: all.map(p => [p.t, p.v]), faint: true }, { pts: ser.map(p => [p.t, p.v]) }]} cursor={{ x: s.t || 0, y: ser.at(-1)?.v || 0 }} />
      <Chart label={t('lab.v.curOverTime')} h={130} x={[0, T]} y={[0, Imax * 1100]} xLabel={t('lab.v.timeS')} yLabel="mA" series={[{ pts: all.map(p => [p.t, Math.abs(p.i) * 1000]), faint: true, color: 'var(--info)' }, { pts: ser.map(p => [p.t, Math.abs(p.i) * 1000]), color: 'var(--info)' }]} cursor={{ x: s.t || 0, y: Math.abs(ser.at(-1)?.i || 0) * 1000 }} />
    </>
  )
}

function Logic({ sim, s }) {
  const tr = useT()
  const t = sim.table
  return (
    <table className="cv-table">
      <thead><tr>{t.inputs.map(h => <th key={h}>{h}</th>)}{t.outputs.map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
      <tbody>{t.rows.map((r, i) => (
        <tr key={i} className={s.row === i ? 'on' : ''}>{r.ins.map((v, j) => <td key={j}>{v}</td>)}{r.outs.map((v, j) => <td key={'o' + j}><span className={'cv-bit' + (v ? ' on' : '')}>{v}</span></td>)}{r.now && <td className="note">{tr('lab.v.now')}</td>}</tr>))}</tbody>
    </table>
  )
}

function AC({ sim, s }) {
  const t = useT()
  const all = sim.steps, T = all.at(-1).t, Vp = Math.max(...all.map(x => Math.abs(x.vp)), 1)
  const Vs = Math.max(...all.map(x => Math.abs(x.vs)), 0.01)
  const m = sim.metrics
  return (
    <>
      <div className="cv-stats"><Stat k={t('lab.v.secondary')} v={`${fmt(m.Vs, 1)} V`} /><Stat k={t('lab.v.motorCur')} v={`${fmt(m.Is)} A`} /><Stat k={t('lab.v.fuse')} v={s.blown ? t('lab.s.blown') : t('lab.s.ok')} tone={s.blown ? 'bad' : 'ok'} /></div>
      <div className="cv-ledrow">
        <span className={'cv-spin' + (s.blown ? '' : ' go')} style={{ '--spd': `${Math.max(0.2, 1.6 - (s.nv && Object.values(s.nv).find(v => v.spin != null)?.spin || 0))}s` }}><Fan size={30} /></span>
        <p className="note" style={{ margin: 0 }}>{s.blown ? t('lab.v.motorStopped') : t('lab.v.motorRunning', { v: fmt(m.Vs, 1) })}</p>
        <span className="cv-ic">{s.blown ? <ShieldAlert size={22} /> : <ShieldCheck size={22} />}</span>
      </div>
      <Chart label={t('lab.v.supplyV')} h={120} x={[0, T]} y={[-Vp * 1.1, Vp * 1.1]} xLabel={t('lab.v.timeS')} yLabel={t('lab.v.supplyAx')} series={[{ pts: all.map(x => [x.t, x.vp]), faint: true }, { pts: all.slice(0, all.indexOf(s) + 1).map(x => [x.t, x.vp]) }]} cursor={{ x: s.t, y: s.vp }} yFmt={v => fmt(v, 0)} />
      <Chart label={t('lab.v.secV')} h={120} x={[0, T]} y={[-Vs * 1.1, Vs * 1.1]} xLabel={t('lab.v.timeS')} yLabel={t('lab.v.motorAx')} series={[{ pts: all.slice(0, all.indexOf(s) + 1).map(x => [x.t, x.vs]), color: 'var(--info)' }]} cursor={{ x: s.t, y: s.vs }} />
    </>
  )
}

function Titration({ sim, s }) {
  const t = useT()
  const fill = Math.min(1, s.totalMl / Math.max(sim.steps.at(-1).totalMl * 1.15, 1))
  const col = s.color
  return (
    <>
      <div className="cv-beakerrow">
        <svg viewBox="0 0 90 110" className="cv-beaker" aria-label={t('lab.v.beaker', { c: col ? colourName(t, col.name) : t('lab.v.clear') })}>
          <rect x="15" y={100 - 85 * fill} width="60" height={85 * fill} style={{ fill: col && col.c !== 'none' ? col.c : 'var(--s2)', opacity: col && col.c !== 'none' ? col.a : 1 }} />
          <path d="M10 8 V100 H80 V8" className="cv-glass" />
          {[0.25, 0.5, 0.75].map(f => <line key={f} x1="70" x2="80" y1={100 - 85 * f} y2={100 - 85 * f} className="cv-glass" />)}
        </svg>
        <div className="cv-stats col">
          <Stat k="pH" v={fmt(s.pH, 2)} tone={s.pH < 6.5 ? 'warn' : s.pH > 7.5 ? 'info' : 'ok'} />
          <Stat k={t('lab.v.baseAdded')} v={`${fmt(s.v, 1)} mL`} />
          <Stat k={t('lab.v.temp')} v={`${fmt(s.T, 2)} C`} />
          {col && <Stat k={t('lab.v.colour')} v={colourName(t, col.name)} />}
        </div>
      </div>
      <Chart label={t('lab.v.phVol')} x={[0, sim.vMax]} y={[0, 14]} xLabel={t('lab.v.baseAx')} yLabel="pH" series={[{ pts: sim.curve, faint: true }, { pts: sim.curve.filter(p => p[0] <= s.v + 1e-9) }]} cursor={{ x: s.v, y: s.pH }} marks={sim.vEq <= sim.vMax ? [{ x: sim.vEq, label: t('lab.v.equiv') }] : []} yFmt={v => fmt(v, 0)} />
      <p className="note">{t('lab.v.moles', { m: fmt(s.reacted * 1000, 3), j: fmt(s.reacted * sim.dH * 1000, 1) })}</p>
    </>
  )
}

function Spring({ sim, s, step }) {
  const t = useT()
  const x = s.x, scale = 300 // px per metre for the drawing
  const top = 8, rest = 70, y = rest + Math.max(-50, Math.min(60, x * scale))
  const coils = 10, pts = []
  for (let k = 0; k <= coils * 2; k++) pts.push(`${50 + (k === 0 || k === coils * 2 ? 0 : k % 2 ? 14 : -14)},${top + 6 + ((y - top - 6) * k) / (coils * 2)}`)
  const all = sim.steps, A = Math.max(sim.A, 0.001)
  return (
    <>
      <div className="cv-beakerrow">
        <svg viewBox="0 0 100 160" className="cv-beaker" aria-label={t('lab.v.springMass')}>
          <line x1="20" x2="80" y1={top} y2={top} className="cv-axis" strokeWidth="3" />
          <polyline points={pts.join(' ')} fill="none" className="cv-springline" />
          <rect x="32" y={y} width="36" height="30" rx="4" className="cv-massbox" />
          <line x1="10" x2="90" y1={rest + 15} y2={rest + 15} className="cv-mark" />
        </svg>
        <div className="cv-stats col">
          <Stat k={t('lab.v.period')} v={`${fmt(sim.T, 3)} s`} />
          <Stat k={t('lab.v.position')} v={`${fmt(x * 100, 1)} cm`} />
          <Stat k={t('lab.v.speed')} v={`${fmt(Math.abs(s.v), 2)} m/s`} />
          <div className="cv-energy"><span>{t('lab.v.energy')}</span><i style={{ flex: s.KE + 1e-9 }} className="ke" /><i style={{ flex: s.PE + 1e-9 }} className="pe" /></div>
          <p className="note" style={{ margin: 0 }}>{t('lab.v.energyNote')}</p>
        </div>
      </div>
      <Chart label={t('lab.v.posTime')} x={[0, all.at(-1).t]} y={[-A * 120, A * 120]} xLabel={t('lab.v.timeS')} yLabel={t('lab.v.cmRest')} series={[{ pts: all.map(p => [p.t, p.x * 100]), faint: true }, { pts: all.slice(0, step + 1).map(p => [p.t, p.x * 100]) }]} cursor={{ x: s.t, y: x * 100 }} marks={[{ x: sim.T, label: t('lab.v.onePeriod') }]} />
    </>
  )
}

function Fall({ sim, s, step }) {
  const t = useT()
  const all = sim.steps
  return <Chart label={t('lab.v.dist')} x={[0, all.at(-1).t]} y={[0, all.at(-1).x * 1.1]} xLabel={t('lab.v.timeS')} yLabel={t('lab.v.mFallen')} series={[{ pts: all.map(p => [p.t, p.x]), faint: true }, { pts: all.slice(0, step + 1).map(p => [p.t, p.x]) }]} cursor={{ x: s.t, y: s.x }} />
}

function Code({ sim, s }) {
  const t = useT()
  const vars = Object.entries(s.vars || {})
  return (
    <>
      <pre className="cv-code">{sim.lines.map((l, i) => <div key={i} className={s.line === i ? 'on' : ''}>{l || ' '}</div>)}</pre>
      <div className="cv-two">
        <div>
          <p className="kicker" style={{ margin: '6px 0' }}>{t('lab.v.variables')}</p>
          <table className="cv-table"><tbody>{vars.length ? vars.map(([k, v]) => <tr key={k} className={s.changed === k ? 'on' : ''}><td>{k}</td><td><code>{typeof v === 'number' ? fmt(v, 4) : JSON.stringify(v)}</code></td></tr>) : <tr><td className="note">{t('lab.v.noneYet')}</td></tr>}</tbody></table>
        </div>
        <div>
          <p className="kicker" style={{ margin: '6px 0' }}>{t('lab.v.output')}</p>
          <pre className="cv-code out">{(s.out || []).join('\n') || ' '}</pre>
        </div>
      </div>
    </>
  )
}

function Plot({ sim, s, nodes, onParam }) {
  const t = useT()
  const ys = sim.pts.map(p => p[1]).filter(Number.isFinite)
  const lo = Math.min(...ys, 0), hi = Math.max(...ys, 0), padY = (hi - lo) * 0.1 || 1
  const sliders = nodes.filter(n => n.type === 'slider')
  return (
    <>
      <Chart label={t('lab.v.plotFx')} h={200} x={[sim.pts[0][0], sim.pts.at(-1)[0]]} y={[lo - padY, hi + padY]} xLabel="x" yLabel="f(x)" series={[{ pts: sim.pts, faint: true }, { pts: sim.pts.slice(0, s.upto + 1) }]} cursor={{ x: s.x, y: s.y }} />
      {sliders.map(n => (
        <label key={n.id} className="cv-slide">
          <span>{n.params.name} = <b>{fmt(+n.params.value, 2)}</b></span>
          <input type="range" min={n.params.min} max={n.params.max} step={0.1} value={n.params.value} onChange={e => onParam(n.id, 'value', +e.target.value)} />
        </label>
      ))}
    </>
  )
}

function CM({ sim, s }) {
  const t = useT()
  const c = s.cm, m = k => metricOf(c, k)
  const cell = (k, label, tone) => <div className={'cv-cell ' + tone}><b>{c[k]}</b><span>{label}</span></div>
  return (
    <>
      <svg viewBox="0 0 320 54" className="cv-chart" aria-label={t('lab.v.scores')}>
        <line x1="10" x2="310" y1="40" y2="40" className="cv-axis" />
        <line x1={10 + sim.thr * 300} x2={10 + sim.thr * 300} y1="4" y2="48" className="cv-mark" />
        <text x={14 + sim.thr * 300} y="12" className="cv-tick">{t('lab.v.threshold', { v: fmt(sim.thr) })}</text>
        {sim.test.slice(0, s.seen).map((t, i) => <circle key={i} cx={10 + t.s * 300} cy={t.y ? 22 : 32} r={t === s.cur ? 5 : 3} style={{ fill: t.y ? 'var(--bad)' : 'var(--ok)', opacity: t === s.cur ? 1 : 0.55 }} />)}
      </svg>
      <p className="note" style={{ marginTop: 0 }}>{t('lab.v.dotNote')}</p>
      <div className="cv-cm">
        <span />
        <em>{t('lab.v.saysPos')}</em><em>{t('lab.v.saysNeg')}</em>
        <em>{t('lab.v.reallyPos')}</em>{cell('tp', t('lab.v.tp'), 'ok')}{cell('fn', t('lab.v.missed'), 'bad')}
        <em>{t('lab.v.reallyNeg')}</em>{cell('fp', t('lab.v.fa'), 'warn')}{cell('tn', t('lab.v.tn'), 'ok')}
      </div>
      <div className="cv-stats">
        <Stat k={t('lab.v.accuracy')} v={fmt(m('accuracy'), 2)} />
        <Stat k={t('lab.v.precision')} v={fmt(m('precision'), 2)} />
        <Stat k={t('lab.v.recall')} v={fmt(m('recall'), 2)} />
      </div>
      <p className="note">{t('lab.v.cmFormula', { tp: String(c.tp), fp: String(c.fp), fn: String(c.fn), tn: String(c.tn), all: String(c.tp + c.fp + c.tn + c.fn) })}</p>
    </>
  )
}

function Finance({ sim, s }) {
  const t = useT()
  const y = s.year
  return (
    <>
      {sim.emi && (() => {
        const e = sim.emi, sc = e.sched
        const f = Math.pow(1 + e.r, e.n)
        const ymax = Math.max(...sc.slice(1).map(r => r.interest + r.principal), 1)
        return (
          <div className="cv-block">
            <p className="kicker">EMI</p>
            <p className="cv-formula">{t('lab.v.emiLine', { p: rs(e.P), r: fmt(e.r, 5), f: fmt(f, 4), e: rs(e.emi) })}</p>
            <div className="cv-stats"><Stat k={t('lab.v.balanceNow')} v={rs(sc[Math.min(y, sc.length - 1)].bal)} /><Stat k={t('lab.v.totalInterest')} v={rs(e.total - e.P)} /><Stat k={t('lab.v.totalPaid')} v={rs(e.total)} /></div>
            <Chart label={t('lab.v.loanBal')} x={[0, sc.length - 1]} y={[0, e.P * 1.05]} xLabel={t('lab.v.year')} yLabel={t('lab.v.balance')} yFmt={v => fmt(v / 1000, 0) + 'k'} series={[{ pts: sc.map(r => [r.year, r.bal]), faint: true }, { pts: sc.slice(0, y + 1).map(r => [r.year, r.bal]) }]} cursor={{ x: Math.min(y, sc.length - 1), y: sc[Math.min(y, sc.length - 1)].bal }} />
            <Chart label={t('lab.v.paidYear')} h={120} x={[0.4, sc.length - 0.4]} y={[0, ymax * 1.1]} xLabel={t('lab.v.year')} yLabel={t('lab.v.paidAx')} yFmt={v => fmt(v / 1000, 0) + 'k'} bars={sc.slice(1).flatMap(r => [{ x: r.year, y: r.interest, w: 16, color: 'var(--warn)', dim: r.year > y }, { x: r.year, y1: r.interest, y: r.interest + r.principal, w: 16, color: 'var(--ac)', dim: r.year > y }])} />
            <p className="note">{t('lab.v.emiNote')}</p>
          </div>
        )
      })()}
      {sim.cmp && (() => {
        const c = sim.cmp, top = c.series.at(-1).amt
        return (
          <div className="cv-block">
            <p className="kicker">{t('lab.v.compound')}</p>
            <p className="cv-formula">A = {rs(c.P)} x (1 + {fmt(c.R / 100, 4)} / {c.m})^({c.m} x t)</p>
            <Chart label={t('lab.v.amtYear')} x={[-0.6, c.series.length - 0.4]} y={[0, top * 1.1]} xLabel={t('lab.v.year')} yLabel={t('lab.v.amount')} yFmt={v => fmt(v / 1000, 0) + 'k'} bars={c.series.map(r => ({ x: r.year, y: r.amt, w: Math.max(4, 200 / c.series.length), color: 'var(--ok)', dim: r.year > y }))} />
            <div className="cv-stats"><Stat k={t('lab.v.afterY', { n: Math.min(y, c.series.length - 1) })} v={rs(c.series[Math.min(y, c.series.length - 1)].amt)} /><Stat k={t('lab.v.intEarned')} v={rs(c.series[Math.min(y, c.series.length - 1)].amt - c.P)} /></div>
          </div>
        )
      })()}
      {sim.npv && (() => {
        const r = sim.npv.rows
        if (!r.length) return <p className="muted">{t('lab.v.enterCf')}</p>
        const lo = Math.min(0, ...r.map(x => Math.min(x.pv, x.run))), hi = Math.max(0, ...r.map(x => Math.max(x.pv, x.run)))
        return (
          <div className="cv-block">
            <p className="kicker">{t('lab.v.npvT')}</p>
            <Chart label={t('lab.v.pvEach')} x={[-0.6, r.length - 0.4]} y={[lo * 1.1, hi * 1.1 || 1]} xLabel={t('lab.v.year')} yLabel={t('lab.v.valueToday')} yFmt={v => fmt(v / 1000, 0) + 'k'} bars={r.map(x => ({ x: x.t, y: x.pv, w: 22, color: x.pv >= 0 ? 'var(--ok)' : 'var(--bad)', dim: x.t > y }))} series={[{ pts: r.filter(x => x.t <= y).map(x => [x.t, x.run]), color: 'var(--ac)' }]} cursor={r[Math.min(y, r.length - 1)] && { x: Math.min(y, r.length - 1), y: r[Math.min(y, r.length - 1)].run }} />
            <table className="cv-table"><thead><tr><th>{t('lab.v.yearH')}</th><th>{t('lab.v.cashFlow')}</th><th>{t('lab.v.worthToday')}</th></tr></thead><tbody>{r.map(x => <tr key={x.t} className={x.t === y ? 'on' : ''}><td>{x.t}</td><td>{rs(x.c)}</td><td>{rs(x.pv)}</td></tr>)}</tbody></table>
            <div className="cv-stats"><Stat k="NPV" v={rs(sim.npv.npv)} tone={sim.npv.npv >= 0 ? 'ok' : 'bad'} /></div>
          </div>
        )
      })()}
    </>
  )
}

function Law({ sim, s, step }) {
  const t = useT()
  const ev = sim.events
  return (
    <>
      <ol className="cv-timeline">
        {ev.map((e, i) => (
          <li key={i} className={(i <= step ? 'past ' : '') + (i === step ? 'on ' : '') + e.kind + (e.d > sim.deadline && e.kind !== 'deadline' && e.kind !== 'info' ? ' late' : '')}>
            <b>{t.date(new Date(e.d + 'T00:00:00Z'), { timeZone: 'UTC' })}</b>
            <span>{e.label}</span>
          </li>
        ))}
      </ol>
      {sim.notice && (
        <div className="cv-block">
          <p className="kicker">{t('lab.v.notice')}</p>
          <ul className="cv-check">
            {NOTICE_PARTS.map(([k]) => <li key={k} className={sim.notice[k] ? 'ok' : 'bad'}>{sim.notice[k] ? t('lab.v.has') : t('lab.v.missing')}: {t('lab.param.notice.' + k)}</li>)}
          </ul>
        </div>
      )}
    </>
  )
}
