'use client'
// The non-build task types: connect the flow, put in order, predict then run, fix it, explain it.
import '@xyflow/react/dist/style.css'
import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { ReactFlow, ReactFlowProvider, Background, Handle, Position, MarkerType } from '@xyflow/react'
import { ArrowDown, ArrowUp, Mic, Square } from 'lucide-react'
import { useListener } from '@/components/voice'
import { simulate } from '@/components/canvas/sim'
import RunView, { Chart } from '@/components/canvas/Viz'
import { fmt } from '@/components/canvas/library'

// ---------------- connect the flow ----------------
const Box = memo(function Box({ id, data }) {
  const d = data.kind === 'decision', end = data.kind === 'end'
  const pick = (e, br) => { e.stopPropagation(); data.onPick(id, br) }
  return (
    <div className={`ic-box k-${data.kind}${data.from === id ? ' from' : ''}${data.armed ? ' armed' : ''}`}>
      {data.kind !== 'start' && <Handle id="in" type="target" position={Position.Top} className="ic-h" />}
      <span>{data.text}</span>
      {!end && !d && <><Handle id="out" type="source" position={Position.Bottom} className="ic-h" />
        <button type="button" className="ic-arrow nodrag" onClick={e => pick(e, '')} aria-label="Link from this box"><ArrowDown size={14} /></button></>}
      {d && <div className="ic-yn">
        <Handle id="yes" type="source" position={Position.Bottom} style={{ left: '25%' }} className="ic-h yes" />
        <Handle id="no" type="source" position={Position.Bottom} style={{ left: '75%' }} className="ic-h no" />
        <button type="button" className="ic-arrow nodrag" onClick={e => pick(e, 'yes')}>{data.w.yes}</button>
        <button type="button" className="ic-arrow nodrag" onClick={e => pick(e, 'no')}>{data.w.no}</button>
      </div>}
    </div>
  )
})
const boxTypes = { box: Box }

export function Flow(props) { return <ReactFlowProvider><FlowInner {...props} /></ReactFlowProvider> }

function FlowInner({ task, w, busy, onSubmit }) {
  const ns = task.body.nodes
  const [links, setLinks] = useState([]), [from, setFrom] = useState(null)
  const narrow = typeof window !== 'undefined' && window.innerWidth < 600
  const pos = useMemo(() => Object.fromEntries(ns.map((n, i) => [n.id, i === 0 ? { x: narrow ? 60 : 170, y: 0 } : { x: ((i - 1) % 2) * (narrow ? 200 : 260), y: 110 + Math.floor((i - 1) / 2) * 120 }])), [ns, narrow])
  const add = (s, t, br) => {
    if (s === t) return
    setLinks(ls => [...ls.filter(l => !(l.source === s && l.branch === br && br)), { id: `${s}-${br}-${t}`, source: s, target: t, branch: br }].filter((l, i, a) => a.findIndex(x => x.id === l.id) === i))
  }
  const onPick = (id, br) => setFrom(f => (f && f.id === id && f.br === br ? null : { id, br }))
  const onNodeClick = (_, n) => { if (from && from.id !== n.id) { add(from.id, n.id, from.br); setFrom(null) } }
  const nodes = ns.map(n => ({ id: n.id, type: 'box', position: pos[n.id], data: { ...n, w, onPick, from: from?.id, armed: from && from.id !== n.id } }))
  const edges = links.map(l => ({ id: l.id, source: l.source, target: l.target, sourceHandle: l.branch || 'out', targetHandle: 'in', label: l.branch ? w[l.branch] : undefined,
    markerEnd: { type: MarkerType.ArrowClosed }, className: 'ic-link' + (l.branch ? ' ' + l.branch : '') }))
  return (
    <div>
      <div className="ic-board tall"><ReactFlow nodes={nodes} edges={edges} nodeTypes={boxTypes} onNodeClick={onNodeClick}
        onConnect={c => add(c.source, c.target, c.sourceHandle === 'out' ? '' : c.sourceHandle)}
        onEdgeClick={(_, e) => setLinks(ls => ls.filter(l => l.id !== e.id))} connectOnClick fitView fitViewOptions={{ padding: 0.15 }} minZoom={0.3}
        nodesDraggable proOptions={{ hideAttribution: true }} deleteKeyCode={null}><Background gap={18} size={1} /></ReactFlow></div>
      <p className="note">{from ? w.linkFrom : w.flowTip}</p>
      <button className="btn block" disabled={busy || !links.length} onClick={() => onSubmit({ edges: links.map(({ source, target, branch }) => ({ source, target, branch })) })}>{w.submit}</button>
    </div>
  )
}

// ---------------- put in order ----------------
export function Order({ task, w, busy, onSubmit }) {
  const [list, setList] = useState(task.body.steps), [pick, setPick] = useState(null)
  const move = (from, to) => setList(l => { const a = [...l]; const [x] = a.splice(from, 1); a.splice(to, 0, x); return a })
  const tap = i => { if (pick == null) setPick(i); else { if (pick !== i) move(pick, i); setPick(null) } }
  return (
    <div>
      <ol className="ic-order">
        {list.map((s, i) => (
          <li key={s.id} className={pick === i ? 'picked' : pick != null ? 'target' : ''}>
            <button type="button" className="ic-step" onClick={() => tap(i)}><b>{i + 1}</b><span>{s.text}</span>{pick != null && pick !== i && <em>{w.moveHere}</em>}</button>
            <span className="ic-ud">
              <button type="button" aria-label={w.moveUp} disabled={i === 0} onClick={() => move(i, i - 1)}><ArrowUp size={16} /></button>
              <button type="button" aria-label={w.moveDown} disabled={i === list.length - 1} onClick={() => move(i, i + 1)}><ArrowDown size={16} /></button>
            </span>
          </li>))}
      </ol>
      <p className="note">{w.orderTip}</p>
      <button className="btn block" disabled={busy} onClick={() => onSubmit({ order: list.map(s => s.id) })}>{w.submit}</button>
    </div>
  )
}

// ---------------- predict, then run ----------------
export function Predict({ task, w, busy, onSubmit }) {
  const b = task.body, inp = b.input || {}
  const [v, setV] = useState(inp.kind === 'date' ? '' : inp.min != null ? String(inp.min) : '')
  const [touched, setTouched] = useState(false)
  return (
    <div>
      {b.code && <pre className="ic-code">{b.code}</pre>}
      {b.given && <table className="cv-table"><tbody>{b.given.map(([k, x]) => <tr key={k}><td>{k}</td><td>{x}</td></tr>)}</tbody></table>}
      {b.matrix && <div className="ic-matrix">{b.matrix.map((r, i) => <div key={i}>{r.map((x, j) => <span key={j}>{x}</span>)}</div>)}</div>}
      <p className="kicker" style={{ marginTop: 10 }}>{w.yourGuess}</p>
      {inp.kind === 'date' ? <input type="date" value={v} onChange={e => { setV(e.target.value); setTouched(true) }} /> : <>
        {inp.min != null && <input type="range" min={inp.min} max={inp.max} step={inp.step} value={v || inp.min} onChange={e => { setV(e.target.value); setTouched(true) }} aria-label={w.yourGuess} />}
        <div className="ic-numrow"><input inputMode="decimal" value={v} onChange={e => { setV(e.target.value); setTouched(true) }} placeholder="0" aria-label={w.yourGuess} /><span>{inp.unit}</span></div>
      </>}
      <button className="btn block" disabled={busy || !v || !touched} onClick={() => onSubmit({ value: v })}>{w.submit}</button>
    </div>
  )
}

// count from the prediction to the real value, then show the run
export function PredictReveal({ rev, w }) {
  const [n, setN] = useState(rev.you)
  useEffect(() => {
    if (typeof rev.answer !== 'number' || typeof rev.you !== 'number') return
    const t0 = performance.now(), a = rev.you, b = rev.answer
    let raf
    const f = t => { const k = Math.min(1, (t - t0) / 900); setN(a + (b - a) * (1 - Math.pow(1 - k, 3))); if (k < 1) raf = requestAnimationFrame(f) }
    raf = requestAnimationFrame(f)
    return () => cancelAnimationFrame(raf)
  }, [rev])
  const sim = useMemo(() => (rev.viz?.kind === 'graph' ? simulate({ nodes: rev.viz.graph.nodes, edges: rev.viz.graph.edges.map((e, i) => ({ id: 'e' + i, ...e })) }, rev.viz.graph.field) : null), [rev])
  if (typeof rev.answer !== 'number') return <div className="ic-reveal"><span>{w.yourGuess}: <b>{rev.you || '-'}</b></span><span>{w.answer}: <b>{rev.answer}</b></span></div>
  const lo = Math.min(rev.you, rev.answer, 0), hi = Math.max(rev.you, rev.answer) * 1.15 || 1
  const pct = x => `${Math.max(0, Math.min(100, ((x - lo) / (hi - lo || 1)) * 100))}%`
  return (
    <div>
      <div className="ic-gauge"><i style={{ left: pct(rev.you) }} className="you" /><b style={{ width: pct(n) }} /></div>
      <div className="ic-reveal"><span>{w.yourGuess}: <b>{fmt(rev.you, 3)} {rev.unit}</b></span><span>{w.reveal}: <b>{fmt(n, 3)} {rev.unit}</b></span></div>
      {sim && !sim.error && <RunView sim={sim} step={sim.steps.length - 1} nodes={rev.viz.graph.nodes} onParam={() => {}} />}
      {rev.viz?.kind === 'tangent' && <Tangent {...rev.viz} label={w.curveTangent} />}
    </div>
  )
}

function Tangent({ a, b, x0, label }) {
  const f = x => a * x * x + b * x, m = 2 * a * x0 + b
  const pts = [], tan = []
  for (let k = 0; k <= 60; k++) { const x = -4 + (8 * k) / 60; pts.push([x, f(x)]); tan.push([x, f(x0) + m * (x - x0)]) }
  const ys = pts.map(p => p[1])
  return <Chart label={label} h={180} x={[-4, 4]} y={[Math.min(...ys) - 2, Math.max(...ys) + 2]} xLabel="x" yLabel="f(x)" series={[{ pts }, { pts: tan, color: 'var(--info)', dash: '4 3' }]} cursor={{ x: x0, y: f(x0) }} />
}

// ---------------- fix it ----------------
export function Fix({ task, w, busy, onSubmit, onPaste }) {
  const b = task.body
  const [line, setLine] = useState(null), [fix, setFix] = useState('')
  const pick = i => { setLine(i); setFix(b.fix.prefill ? (b.lines?.[i] || '').trim() : '') }
  return (
    <div>
      <p className="kicker">{w.tapLine}</p>
      {b.style === 'table' ? (
        <div className="ic-tablewrap"><table className="cv-table ic-pick"><thead><tr>{b.cols.map((c, i) => <th key={i}>{c}</th>)}</tr></thead>
          <tbody>{b.rows.map((r, i) => <tr key={i} className={line === i ? 'on' : ''} onClick={() => pick(i)} tabIndex={0} onKeyDown={e => e.key === 'Enter' && pick(i)}>{r.map((x, j) => <td key={j}>{x}</td>)}</tr>)}</tbody></table></div>
      ) : (
        <div className={'ic-lines' + (b.style === 'code' ? ' code' : '')}>
          {b.lines.map((l, i) => <button type="button" key={i} className={'ic-line' + (line === i ? ' on' : '')} onClick={() => pick(i)} disabled={!l.trim()}><em>{i + 1}</em><span>{l || ' '}</span></button>)}
        </div>
      )}
      {line != null && <>
        <p className="kicker" style={{ marginTop: 10 }}>{b.fix.label}</p>
        {b.fix.kind === 'number'
          ? <div className="ic-numrow"><input inputMode="decimal" value={fix} onChange={e => setFix(e.target.value)} onPaste={onPaste} aria-label={w.fixLabel} /><span>{b.fix.unit}</span></div>
          : <textarea rows={b.style === 'code' ? 2 : 3} className={b.style === 'code' ? 'ic-mono' : ''} value={fix} onChange={e => setFix(e.target.value)} onPaste={onPaste} aria-label={w.fixLabel} spellCheck={false} />}
      </>}
      <button className="btn block" disabled={busy || line == null || !fix.trim()} onClick={() => onSubmit({ line, fix })}>{w.submit}</button>
    </div>
  )
}

// ---------------- explain it (voice or text) ----------------
export function Explain({ task, w, busy, lang, onSubmit, onPaste }) {
  const mic = useListener(lang)
  const typed = useRef(false)
  useEffect(() => () => mic.stop(), []) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div>
      {task.body.code && <pre className="ic-code">{task.body.code}</pre>}
      {mic.supported && <button type="button" className={'btn block ic-mic' + (mic.on ? ' on' : '')} onClick={mic.on ? mic.stop : mic.start}>
        {mic.on ? <><Square size={16} /> {w.stopSpeak}</> : <><Mic size={18} /> {w.speak}</>}</button>}
      {mic.on && <div className="ic-level"><i style={{ width: Math.min(100, (mic.level || 0) * 100) + '%' }} /></div>}
      <textarea rows={5} value={mic.text} onChange={e => { typed.current = true; mic.setText(e.target.value) }}
        onPaste={e => { e.preventDefault(); onPaste() }} placeholder={w.typeHere} aria-label={task.title} />
      <p className="note">{w.voiceNote}</p>
      <button className="btn block" disabled={busy || mic.text.trim().length < 3} onClick={() => { mic.stop(); onSubmit({ text: mic.text, mode: mic.firstAt ? 'voice' : 'text' }) }}>{w.submit}</button>
    </div>
  )
}
