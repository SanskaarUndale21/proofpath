'use client'
// Build it: wire parts on a React Flow board, set knobs, run the simulator, submit the construction.
// The phone only shows the run. The server rebuilds the graph and re-runs the maths to grade it.
import '@xyflow/react/dist/style.css'
import '@/components/canvas/canvas.css'
import { memo, useMemo, useState } from 'react'
import { ReactFlow, ReactFlowProvider, Background, Handle, Position, ConnectionMode, useNodesState, useEdgesState, addEdge } from '@xyflow/react'
import {
  Activity, ArrowDown, Banknote, Battery, Calculator, Clock, Cpu, Droplet, Fan, FlaskConical, FlaskRound, Gauge, Layers, Lightbulb,
  Magnet, Pause, Percent, Pipette, Play, ShieldAlert, Spline, ToggleLeft, ToggleRight, Waves, Weight,
} from 'lucide-react'
import { PARTS, defaults, summary, fmt } from '@/components/canvas/library'
import { simulate, metricOf } from '@/components/canvas/sim'
import RunView, { Chart } from '@/components/canvas/Viz'

const ICONS = { Activity, ArrowDown, Banknote, Battery, Calculator, Clock, Cpu, Droplet, Fan, FlaskConical, FlaskRound, Gauge, Lightbulb, Magnet, Pause, Percent, Pipette, ShieldAlert, Spline, ToggleLeft, ToggleRight, Waves, Weight }
const POS = { l: Position.Left, r: Position.Right, t: Position.Top, b: Position.Bottom }

const Part = memo(function Part({ data }) {
  const def = PARTS[data.type]
  if (!def) return null
  let icon = def.icon
  if (data.type === 'switch') icon = data.params.closed ? 'ToggleRight' : 'ToggleLeft'
  const Ic = ICONS[icon] || Layers
  return (
    <div className={`cv-node ic-part f-${def.field}${data.lit ? ' t-on' : ''}`}>
      {def.handles.map(h => (
        <Handle key={h.id} id={h.id} type="source" position={POS[h.side]} className="cv-h ic-h" style={h.top ? { top: h.top + '%' } : undefined}>
          {h.mark && <span className={`cv-hm s-${h.side}`}>{h.mark}</span>}
        </Handle>
      ))}
      <span className={'cv-nic' + (data.type === 'led' ? ' led' : '')} style={{ '--lv': (data.lit ? 80 : 0) + '%' }}><Ic size={18} /></span>
      <span className="cv-nt"><b>{data.params.label ? `${def.label} ${data.params.label}` : def.label}</b><small>{summary(data.type, data.params)}</small></span>
      {data.type === 'switch' && data.onToggle && <button type="button" className="ic-mini nodrag" onClick={data.onToggle}>{data.params.closed ? 'on' : 'off'}</button>}
    </div>
  )
})
const nodeTypes = { part: Part }

function toFlow(body) {
  return body.nodes.map(n => ({ id: n.id, type: 'part', position: { x: n.x, y: n.y }, data: { type: n.type, params: { ...defaults(n.type), ...n.params } } }))
}

export default function Build(props) {
  const c = props.task.body.canvas
  if (c === 'plot' || c === 'threshold') return <Knobs {...props} />
  return <ReactFlowProvider><Board {...props} /></ReactFlowProvider>
}

function KnobRow({ k, value, onChange }) {
  return (
    <label className="ic-knob">
      <span>{k.label} <b>{fmt(+value, 3)} {k.unit}</b></span>
      <input type="range" min={k.min} max={k.max} step={k.step} value={value} onChange={e => onChange(+e.target.value)} />
      <input type="number" inputMode="decimal" min={k.min} max={k.max} step={k.step} value={value} onChange={e => onChange(e.target.value === '' ? k.min : +e.target.value)} aria-label={k.label} />
    </label>
  )
}

function Board({ task, w, busy, onSubmit, onRun }) {
  const body = task.body
  const [nodes, setNodes, onNodesChange] = useNodesState(toFlow(body))
  const [edges, setEdges, onEdgesChange] = useEdgesState((body.edges || []).map((e, k) => ({ id: 'g' + k, ...e, deletable: false, className: 'ic-given' })))
  const [sim, setSim] = useState(null), [dirty, setDirty] = useState(false), [runs, setRuns] = useState(0), [step, setStep] = useState(0)
  const [added, setAdded] = useState(0)

  const setParam = (id, k, v) => { setNodes(ns => ns.map(n => n.id === id ? { ...n, data: { ...n.data, params: { ...n.data.params, [k]: v } } } : n)); setDirty(true) }
  const graph = () => ({ nodes: nodes.map(n => ({ id: n.id, type: n.data.type, params: n.data.params })), edges: edges.map(e => ({ id: e.id, source: e.source, target: e.target, sourceHandle: e.sourceHandle, targetHandle: e.targetHandle })) })
  const shown = useMemo(() => nodes.map(n => n.data.type === 'switch' ? { ...n, data: { ...n.data, onToggle: () => setParam(n.id, 'closed', !n.data.params.closed) } } : n), [nodes]) // eslint-disable-line react-hooks/exhaustive-deps

  function run() {
    const g = graph()
    let s = simulate(g, c(body.canvas))
    if (body.hide_eq && s.vEq != null) s = { ...s, vEq: Infinity }
    setSim(s); setDirty(false); setRuns(r => r + 1); onRun()
    // play through the run quickly
    const n = s.steps.length
    if (n > 1) { let k = 0; const id = setInterval(() => { k = Math.min(n - 1, k + Math.max(1, Math.round(n / 30))); setStep(k); if (k >= n - 1) clearInterval(id) }, 60) } else setStep(0)
  }
  function addPart(i) {
    const t = body.tray[i], id = `t${added + 1}`
    setAdded(a => a + 1)
    setNodes(ns => [...ns, { id, type: 'part', position: { x: 160 + 30 * added, y: 260 + 20 * added }, data: { type: t.type, params: { ...defaults(t.type), ...(t.params || {}) }, tray: i } }])
    setDirty(true)
  }
  const knobs = body.knobs || []
  const val = k => nodes.find(n => n.id === k.node)?.data.params[k.param]
  const metric = sim && !sim.error ? readMetric(sim, body.goal) : null

  return (
    <div>
      <div className="ic-board" data-testid="board">
        <ReactFlow nodes={shown} edges={edges} nodeTypes={nodeTypes} onNodesChange={onNodesChange} onEdgesChange={onEdgesChange}
          onConnect={x => { if (!body.wire) return; setEdges(es => addEdge({ ...x, id: 'w' + Date.now().toString(36) }, es)); setDirty(true) }}
          onEdgeClick={(_, e) => { if (e.deletable === false) return; setEdges(es => es.filter(x => x.id !== e.id)); setDirty(true) }}
          connectionMode={ConnectionMode.Loose} connectOnClick fitView fitViewOptions={{ padding: 0.25, maxZoom: 1.1 }} minZoom={0.3}
          nodesConnectable={!!body.wire} proOptions={{ hideAttribution: true }} deleteKeyCode={null}>
          <Background gap={18} size={1} />
        </ReactFlow>
      </div>
      {body.wire && <p className="note">{w.wireTip}</p>}
      {body.tray?.length > 0 && (
        <div className="ic-tray"><span className="note">{w.tray}</span>
          {body.tray.map((t, i) => <button key={i} type="button" className="chip" onClick={() => addPart(i)} disabled={added >= 4}>+ {t.label || PARTS[t.type]?.label}</button>)}
        </div>)}
      {knobs.map(k => <KnobRow key={k.node + k.param} k={k} value={val(k)} onChange={v => setParam(k.node, k.param, Math.min(k.max, Math.max(k.min, v)))} />)}
      <div className="ic-runbar">
        <button type="button" className="btn ghost" onClick={run}><Play size={16} /> {w.run}</button>
        <span className="note">{runs} {w.runs}{dirty && sim ? `. ${w.changed}` : ''}</span>
        {body.goal?.label && <span className="tag">{w.goal}: {body.goal.label}{body.goal.lo != null ? ` ${fmt(body.goal.lo)} to ${fmt(body.goal.hi)} ${body.goal.unit || ''}` : body.goal.hi != null ? ` ${fmt(body.goal.hi)}` : ''}</span>}
      </div>
      <div className={'ic-run' + (dirty && sim ? ' stale' : '')}>
        {!sim ? <p className="muted">{w.runFirst}</p> : sim.error ? <p className="muted">{sim.error}</p> : <>
          {metric && <p className="ic-metric">{metric}</p>}
          <RunView sim={sim} step={step} nodes={graph().nodes} onParam={() => {}} />
        </>}
      </div>
      <button className="btn block" disabled={busy} onClick={() => onSubmit({ nodes: nodes.map(n => ({ id: n.id, type: n.data.type, params: n.data.params, ...(n.data.tray != null ? { tray: n.data.tray } : {}) })), edges: edges.filter(e => e.deletable !== false).map(e => ({ source: e.source, target: e.target, sourceHandle: e.sourceHandle, targetHandle: e.targetHandle })) }, runs)}>{w.submit}</button>
    </div>
  )
}

const c = x => x
function readMetric(sim, goal) {
  const m = sim.metrics || {}
  if (sim.kind === 'dc' && m.ledmA != null) return `LED ${fmt(m.ledmA, 1)} mA`
  if (sim.kind === 'ac') return `${fmt(m.Vs, 1)} V, ${fmt(m.Is, 2)} A${m.blows ? ', fuse blows' : ''}`
  if (sim.kind === 'titration') return `pH ${fmt(m.pH, 2)}`
  if (sim.kind === 'spring' && sim.T) return `${fmt(1 / sim.T, 3)} Hz`
  if (sim.kind === 'finance' && m.emi) return `EMI Rs ${Math.round(m.emi).toLocaleString('en-IN')}`
  return goal ? null : null
}

// knob-only builds: fit a curve, or set a threshold on real scores
function Knobs({ task, w, busy, onSubmit, onRun }) {
  const body = task.body
  const init = Object.fromEntries(body.knobs.map(k => [k.param, body.nodes[0].params[k.param]]))
  const [v, setV] = useState(init), [shownV, setShown] = useState(null), [runs, setRuns] = useState(0)
  const dirty = shownV && JSON.stringify(shownV) !== JSON.stringify(v)
  const run = () => { setShown(v); setRuns(r => r + 1); onRun() }
  return (
    <div>
      {body.knobs.map(k => <KnobRow key={k.param} k={k} value={v[k.param]} onChange={x => setV(o => ({ ...o, [k.param]: Math.min(k.max, Math.max(k.min, x)) }))} />)}
      <div className="ic-runbar">
        <button type="button" className="btn ghost" onClick={run}><Play size={16} /> {w.run}</button>
        <span className="note">{runs} {w.runs}{dirty ? `. ${w.changed}` : ''}</span>
      </div>
      <div className={'ic-run' + (dirty ? ' stale' : '')}>
        {!shownV ? <p className="muted">{w.runFirst}</p> : body.canvas === 'plot' ? <Curve body={body} p={shownV} /> : <Threshold body={body} t={shownV.threshold} />}
      </div>
      <button className="btn block" disabled={busy} onClick={() => onSubmit({ nodes: [{ id: body.nodes[0].id, params: { ...body.nodes[0].params, ...v } }] }, runs)}>{w.submit}</button>
    </div>
  )
}

function Curve({ body, p }) {
  const c0 = body.nodes[0].params.c
  const f = x => p.a * x * x + p.b * x + c0
  const pts = []
  for (let k = 0; k <= 80; k++) { const x = -4 + (8 * k) / 80; pts.push([x, f(x)]) }
  const ys = [...pts.map(q => q[1]), ...body.points.map(q => q[1])]
  const lo = Math.max(-40, Math.min(...ys)), hi = Math.min(40, Math.max(...ys)), pad = (hi - lo) * 0.1 || 1
  const marks = body.points.map((q, i) => ({ x: q[0], label: `${i ? 'Q' : 'P'} (${q[0]}, ${q[1]})` }))
  const targets = body.points.map(q => ({ pts: [[q[0] - 0.12, q[1]], [q[0] + 0.12, q[1]]], w: 7, color: 'var(--bad)' }))
  return (
    <>
      <Chart label="Your curve and the two target points" h={210} x={[-4, 4]} y={[lo - pad, hi + pad]} xLabel="x" yLabel="f(x)" series={[{ pts }, ...targets]} marks={marks} />
      <p className="note">{body.points.map((q, i) => `f(${q[0]}) = ${fmt(f(q[0]), 2)}, target ${q[1]}${i ? '' : '. '}`).join('')}</p>
    </>
  )
}

function Threshold({ body, t }) {
  const rows = body.rows
  const cm = { tp: 0, fp: 0, tn: 0, fn: 0 }
  for (const [s, y] of rows) { const p = s >= t; if (p && y) cm.tp++; else if (p) cm.fp++; else if (y) cm.fn++; else cm.tn++ }
  const cell = (k, label, tone) => <div className={'cv-cell ' + tone}><b>{cm[k]}</b><span>{label}</span></div>
  return (
    <>
      <svg viewBox="0 0 320 58" className="cv-chart" aria-label="Scores of payments">
        <line x1="10" x2="310" y1="44" y2="44" className="cv-axis" />
        <line x1={10 + t * 300} x2={10 + t * 300} y1="2" y2="54" className="cv-mark" />
        {rows.map(([s, y], i) => <circle key={i} cx={10 + s * 300} cy={y ? 14 + (i % 5) * 2 : 28 + (i % 6) * 2} r="2.4" style={{ fill: y ? 'var(--bad)' : 'var(--ok)', opacity: 0.6 }} />)}
      </svg>
      <p className="note" style={{ marginTop: 0 }}>Upper dots: real positives. Lower dots: real negatives. Everything right of the line is flagged.</p>
      <div className="cv-cm"><span /><em>Flagged</em><em>Not flagged</em>
        <em>Really positive</em>{cell('tp', 'caught', 'ok')}{cell('fn', 'missed', 'bad')}
        <em>Really negative</em>{cell('fp', 'false alarm', 'warn')}{cell('tn', 'left alone', 'ok')}</div>
      <p className="ic-metric">Precision {fmt(metricOf(cm, 'precision'), 2)}, recall {fmt(metricOf(cm, 'recall'), 2)}</p>
    </>
  )
}
