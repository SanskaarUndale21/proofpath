'use client'
// Non-code workspaces for the technical round.
// LogicPad: worked-answer box plus a final answer. CircuitBench: a small bench (LED + resistor, voltage divider, fuse
// and clamp meter) where the candidate sets values and measures. Readings here use the same formulas as the canvas;
// the server grades with the canvas circuit solver (backend canvas.solve_circuit).
import { useT } from '@/lib/i18n'
import { Icon } from '@/components/ui'

export const ohm = r => (r >= 1000 ? `${+(r / 1000).toFixed(2)} kΩ` : `${r} Ω`)

export function LogicPad({ unit, answer, setAnswer, steps, setSteps, readOnly, onAct, pr }) {
  const t = useT()
  const guard = { onKeyDown: e => { pr?.inputProps.onKeyDown(e); onAct?.() }, onBeforeInput: pr?.inputProps.onBeforeInput }
  return (
    <div className="tx-pad">
      <label className="tx-lbl" htmlFor="tx-steps">{t('tx.logic.work')}</label>
      <p className="tx-small">{t('tx.logic.workSub')}</p>
      <textarea id="tx-steps" className="tx-steps" value={steps} readOnly={readOnly} spellCheck={false} placeholder={t('tx.logic.workPh')}
        {...guard} onChange={e => { setSteps(e.target.value); pr?.inputProps.onInputLen(e.target.value.length) }} />
      <div className="tx-final">
        <label className="tx-lbl" htmlFor="tx-ans">{t('tx.logic.final')}</label>
        <div className="tx-ansrow">
          <input id="tx-ans" inputMode="decimal" value={answer} readOnly={readOnly} {...guard} onChange={e => setAnswer(e.target.value)} placeholder="0" />
          {unit && <span className="tx-unit">{unit}</span>}
        </div>
      </div>
    </div>
  )
}

function Part({ x, y, w = 92, h = 40, label, value, tone }) {
  return (
    <g transform={`translate(${x},${y})`}>
      <rect width={w} height={h} rx="6" className={'tx-part' + (tone ? ' ' + tone : '')} />
      <text x={w / 2} y={16} textAnchor="middle" className="tx-pl">{label}</text>
      <text x={w / 2} y={31} textAnchor="middle" className="tx-pv">{value}</text>
    </g>
  )
}

export function measure(bench, p, v) {
  if (bench === 'led') { const R = +v.R || 0; return R ? { mA: Math.max(0, (p.V - p.vf) / (R + 0.15)) * 1000 } : null }
  if (bench === 'divider') { const a = +v.R1 || 0, b = +v.R2 || 0; return a && b ? { Vout: p.Vin * b / (a + b), mA: p.Vin / (a + b) * 1000 } : null }
  if (bench === 'fuse') return { A: p.P / p.V, ok: +v.A > p.P / p.V }
  return null
}

export function CircuitBench({ task, values, setValues, notes, setNotes, readOnly, reading, onMeasure, onAct, pr }) {
  const t = useT()
  const p = task.params, b = task.bench
  const set = (k, x) => { setValues({ ...values, [k]: x }); onAct?.() }
  const sel = (k, opts, fmt = ohm) => (
    <label className="tx-sel" key={k}><span>{k === 'A' ? t('tx.c.fuse') : k}</span>
      <select value={values[k] || ''} disabled={readOnly} onChange={e => set(k, +e.target.value)}>
        <option value="">{t('tx.c.pick')}</option>
        {opts.map(o => <option key={o} value={o}>{fmt(o)}</option>)}
      </select></label>
  )
  const glow = b === 'led' && reading?.mA ? Math.min(1, reading.mA / 20) : 0
  const over = b === 'led' && reading?.mA > p.max_mA
  return (
    <div className="tx-bench">
      <svg viewBox="0 0 520 220" className="tx-schem" role="img" aria-label={t('tx.c.schem')}>
        <path d="M60 60 H460 V170 H60 Z" className="tx-wire" />
        {b === 'led' && <>
          <Part x={14} y={95} label={t('tx.c.supply')} value={`${p.V} V`} />
          <Part x={170} y={40} label="R" value={values.R ? ohm(values.R) : '?'} tone={values.R ? 'set' : ''} />
          <g transform="translate(330,40)">
            <rect width="92" height="40" rx="6" className={'tx-part' + (over ? ' bad' : '')} />
            <circle cx="20" cy="20" r="9" className="tx-led" style={{ '--g': glow, '--c': { red: '#e0483a', green: '#2fa35b', blue: '#3a6fe0' }[p.colour] }} />
            <text x="58" y="16" textAnchor="middle" className="tx-pl">LED</text>
            <text x="58" y="31" textAnchor="middle" className="tx-pv">{p.vf} V</text>
          </g>
          <Part x={370} y={150} w={110} label={t('tx.c.ammeter')} value={reading ? `${reading.mA.toFixed(1)} mA` : '-- mA'} tone={reading ? (over ? 'bad' : 'meter') : 'meter'} />
        </>}
        {b === 'divider' && <>
          <Part x={14} y={95} label={t('tx.c.supply')} value={`${p.Vin} V`} />
          <Part x={210} y={40} label="R1" value={values.R1 ? ohm(values.R1) : '?'} tone={values.R1 ? 'set' : ''} />
          <Part x={414} y={95} label="R2" value={values.R2 ? ohm(values.R2) : '?'} tone={values.R2 ? 'set' : ''} />
          <Part x={250} y={150} w={120} label={t('tx.c.voltmeter')} value={reading ? `${reading.Vout.toFixed(2)} V` : '-- V'} tone="meter" />
          <Part x={90} y={150} w={120} label={t('tx.c.ammeter')} value={reading ? `${reading.mA.toFixed(3)} mA` : '-- mA'} tone={reading && reading.mA > p.max_mA ? 'bad' : 'meter'} />
        </>}
        {b === 'fuse' && <>
          <Part x={14} y={95} label={t('tx.c.mains')} value={`${p.V} V`} />
          <Part x={190} y={40} label={t('tx.c.fuse')} value={values.A ? `${values.A} A` : '?'} tone={values.A ? 'set' : ''} />
          <Part x={380} y={95} w={110} label={p.appliance} value={`${p.P} W`} />
          <Part x={190} y={150} w={130} label={t('tx.c.clamp')} value={reading ? `${reading.A.toFixed(2)} A` : '-- A'} tone="meter" />
        </>}
      </svg>
      <div className="tx-benchrow">
        {b === 'led' && sel('R', task.options.R)}
        {b === 'divider' && <>{sel('R1', task.options.R)}{sel('R2', task.options.R)}</>}
        {b === 'fuse' && sel('A', task.options.A, a => `${a} A`)}
        <button className="btn ghost sm" disabled={readOnly} onClick={onMeasure}><Icon n="bolt" size={15} /> {t(b === 'fuse' ? 'tx.c.switchOn' : 'tx.c.measure')}</button>
      </div>
      {over && <p className="tx-warn"><Icon n="alert" size={14} /> {t('tx.c.burn', { n: p.max_mA })}</p>}
      <label className="tx-lbl" htmlFor="tx-notes">{t('tx.c.notes')}</label>
      <textarea id="tx-notes" className="tx-steps short" value={notes} readOnly={readOnly} spellCheck={false} placeholder={t('tx.c.notesPh')}
        onKeyDown={e => { pr?.inputProps.onKeyDown(e); onAct?.() }} onBeforeInput={pr?.inputProps.onBeforeInput}
        onChange={e => { setNotes(e.target.value); pr?.inputProps.onInputLen(e.target.value.length) }} />
    </div>
  )
}
