'use client'
// Experiment canvas: parts on the left, wiring in the middle, live run on the right (stacked on phones).
import '@xyflow/react/dist/style.css'
import './canvas.css'
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import {
  ReactFlow, ReactFlowProvider, Background, Controls, Handle, Position, BaseEdge, getBezierPath,
  useNodesState, useEdgesState, addEdge, useReactFlow, useNodesInitialized, ConnectionMode,
} from '@xyflow/react'
import {
  Activity, ArrowDown, Banknote, Battery, Brain, Calculator, CalendarClock, ChartLine, CircleAlert, CircleCheck, Clock, Code, Coins, Cpu,
  Database, Droplet, Droplets, Fan, FileText, FlaskConical, FlaskRound, Flame, Gauge, Gavel, GitBranch, IndianRupee, Info, Landmark,
  Layers, Lightbulb, Magnet, Mail, Orbit, Pause, Percent, Pipette, Play, PlugZap, Plus, Printer, Repeat, RotateCcw, Scale, Search, Sigma,
  SlidersHorizontal, Sparkles, Spline, Split, SquareFunction, StepBack, StepForward, Target, ToggleLeft, ToggleRight, Trash2, TrendingUp,
  Trophy, Variable, Waves, Weight, X, Zap, ShieldAlert,
} from 'lucide-react'
import { FIELDS, PARTS, SEL_LABELS, defaults, summary } from './library'
import { api } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { useUI } from '@/components/ui'
import { EXAMPLES, exampleById, firstOfField } from './examples'
import { fieldsIn, simulate } from './sim'
import RunView from './Viz'

const ICONS = {
  Activity, ArrowDown, Banknote, Battery, Brain, Calculator, CalendarClock, ChartLine, Code, Coins, Cpu, Database, Droplet, Droplets, Fan,
  FileText, FlaskConical, FlaskRound, Flame, Gauge, Gavel, GitBranch, IndianRupee, Landmark, Lightbulb, Magnet, Mail, Orbit, Pause, Percent,
  Pipette, PlugZap, Plus, Printer, Repeat, Scale, Sigma, SlidersHorizontal, Spline, Split, SquareFunction, Target, ToggleLeft, ToggleRight,
  TrendingUp, Variable, Waves, Weight, Zap, ShieldAlert,
}
const FIT = { padding: 36, maxZoom: 1.25 }
const POS = { l: Position.Left, r: Position.Right, t: Position.Top, b: Position.Bottom }

const PartNode = memo(function PartNode({ data, selected }) {
  const def = PARTS[data.type]
  if (!def) return null
  const v = data.view || {}
  let icon = def.icon
  if (data.type === 'switch') icon = data.params.closed ? 'ToggleRight' : 'ToggleLeft'
  const Ic = ICONS[icon] || Layers
  const lv = v.level != null ? Math.round(Math.max(0, Math.min(1, v.level)) * 100) : 0
  return (
    <div className={`cv-node f-${def.field}${selected ? ' sel' : ''}${data.focus ? ' focus' : ''}${v.tone ? ' t-' + v.tone : ''}`}>
      {def.handles.map(h => (
        <Handle key={h.id} id={h.id} type="source" position={POS[h.side]} className="cv-h" style={h.top ? { top: h.top + '%' } : undefined}>
          {h.mark && <span className={`cv-hm s-${h.side}`}>{h.mark}</span>}
        </Handle>
      ))}
      <span className={'cv-nic' + (data.type === 'led' ? ' led' : '') + (data.type === 'motor' && v.spin ? ' spin' : '')} style={{ '--lv': lv + '%' }}><Ic size={18} /></span>
      <span className="cv-nt"><b>{def.label}</b><small>{summary(data.type, data.params)}</small></span>
      {v.badge && <span className="cv-badge">{v.badge}</span>}
    </div>
  )
})

function FlowEdge({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data, selected }) {
  const [path] = getBezierPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition })
  const sp = data?.speed || 0
  return (
    <>
      <BaseEdge id={id} path={path} className={'cv-wire' + (selected ? ' sel' : '') + (sp > 0 ? ' live' : '')} />
      {sp > 0 && <path d={path} className="cv-current" style={{ animationDuration: `${(1.7 - 1.4 * sp).toFixed(2)}s` }} />}
    </>
  )
}

const nodeTypes = { part: PartNode }
const edgeTypes = { flow: FlowEdge }

const toFlow = ex => ({
  nodes: ex.nodes.map(n => ({ id: n.id, type: 'part', position: { x: n.x, y: n.y }, data: { type: n.type, params: { ...defaults(n.type), ...n.params } } })),
  edges: ex.edges.map((e, k) => ({ id: `e${k}`, ...e })),
})

export default function Lab() {
  return <ReactFlowProvider><LabInner /></ReactFlowProvider>
}

function useReducedMotion() {
  const [r, setR] = useState(false)
  useEffect(() => {
    const m = window.matchMedia('(prefers-reduced-motion: reduce)')
    setR(m.matches)
    const f = () => setR(m.matches)
    m.addEventListener('change', f)
    return () => m.removeEventListener('change', f)
  }, [])
  return r
}

function LabInner() {
  const q = useSearchParams()
  const startEx = exampleById(q.get('example')) || firstOfField(q.get('field')) || EXAMPLES[0]
  const init = useMemo(() => toFlow(startEx), []) // eslint-disable-line react-hooks/exhaustive-deps
  const [nodes, setNodes, onNodesChange] = useNodesState(init.nodes)
  const [edges, setEdges, onEdgesChange] = useEdgesState(init.edges)
  const [exId, setExId] = useState(startEx.id)
  const [fieldSel, setFieldSel] = useState(startEx.field)
  const [palField, setPalField] = useState(q.get('field') && FIELDS.some(f => f.id === q.get('field')) ? q.get('field') : startEx.field)
  const [search, setSearch] = useState('')
  const [palOpen, setPalOpen] = useState(false)
  const [i, setI] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [tryOn, setTryOn] = useState(false)
  const [explain, setExplain] = useState(null)
  const reduced = useReducedMotion()
  const rf = useReactFlow()
  const wrap = useRef(null)
  const count = useRef(100)

  // simulation only depends on parts, params and wires, not on positions
  const sig = JSON.stringify([nodes.map(n => [n.id, n.data.type, n.data.params]), edges.map(e => [e.id, e.source, e.sourceHandle, e.target, e.targetHandle])])
  const graph = useMemo(() => {
    const [ns, es] = JSON.parse(sig)
    return { nodes: ns.map(([id, type, params]) => ({ id, type, params })), edges: es.map(([id, source, sourceHandle, target, targetHandle]) => ({ id, source, sourceHandle, target, targetHandle })) }
  }, [sig])
  const fields = useMemo(() => fieldsIn(graph.nodes), [graph])
  useEffect(() => { setExplain(e => (e && !e.loading ? null : e)) }, [sig])
  const field = fields.includes(fieldSel) ? fieldSel : fields[0]
  const sim = useMemo(() => (field ? simulate(graph, field) : null), [graph, field])
  const total = sim?.steps.length || 0
  const step = Math.min(i, Math.max(0, total - 1))
  const cur = sim?.steps[step]

  useEffect(() => {
    if (!playing) return
    const t = setInterval(() => setI(x => { if (x >= total - 1) { setPlaying(false); return x } return x + 1 }), 700 / speed)
    return () => clearInterval(t)
  }, [playing, total, speed])

  const shownNodes = useMemo(() => nodes.map(n => {
    const view = cur?.nv?.[n.id], focus = cur?.focus === n.id
    return view || focus ? { ...n, data: { ...n.data, view, focus } } : n
  }), [nodes, cur])
  const shownEdges = useMemo(() => edges.map(e => ({ ...e, type: 'flow', data: { speed: cur?.ev?.[e.id] || 0 } })), [edges, cur])

  const load = useCallback(ex => {
    const f = toFlow(ex)
    setNodes(f.nodes); setEdges(f.edges); setExId(ex.id); setFieldSel(ex.field); setPalField(ex.field)
    setI(0); setExplain(null); setPlaying(!reduced)
  }, [rf, reduced, setNodes, setEdges])

  useEffect(() => {
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) setPlaying(true)
    const el = wrap.current
    let last = 0
    const ro = new ResizeObserver(() => { const w = el.clientWidth; if (Math.abs(w - last) > 40) { last = w; rf.fitView(FIT) } })
    if (el) ro.observe(el)
    return () => ro.disconnect()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const inited = useNodesInitialized()
  useEffect(() => { if (inited) rf.fitView({ ...FIT, duration: reduced ? 0 : 250 }) }, [inited]) // eslint-disable-line react-hooks/exhaustive-deps

  const addPart = useCallback((type, pos) => {
    const id = `${type}-${count.current++}`
    if (!pos) {
      const r = wrap.current?.getBoundingClientRect()
      pos = r ? rf.screenToFlowPosition({ x: r.left + r.width / 2, y: r.top + r.height / 2 }) : { x: 0, y: 0 }
      pos = { x: pos.x - 70 + (count.current % 5) * 14, y: pos.y - 24 + (count.current % 5) * 14 }
    }
    setNodes(ns => [...ns.map(n => (n.selected ? { ...n, selected: false } : n)), { id, type: 'part', position: pos, selected: true, data: { type, params: defaults(type) } }])
    setFieldSel(PARTS[type].field)
    setPalOpen(false)
  }, [rf, setNodes])

  const onDrop = e => {
    e.preventDefault()
    const type = e.dataTransfer.getData('application/x-cv-part')
    if (!PARTS[type]) return
    addPart(type, rf.screenToFlowPosition({ x: e.clientX, y: e.clientY }))
  }
  const onConnect = useCallback(c => setEdges(es => addEdge({ ...c, id: `w${Date.now().toString(36)}` }, es)), [setEdges])

  const setParam = useCallback((id, k, v) => setNodes(ns => ns.map(n => (n.id === id ? { ...n, data: { ...n.data, params: { ...n.data.params, [k]: v } } } : n))), [setNodes])
  const remove = id => { setNodes(ns => ns.filter(n => n.id !== id)); setEdges(es => es.filter(e => e.source !== id && e.target !== id)) }
  const clear = () => { setNodes([]); setEdges([]); setExId(null); setExplain(null); setI(0); setPlaying(false) }
  const selected = nodes.find(n => n.selected)

  const ex = exampleById(exId)
  const goal = tryOn && ex && ex.field === field && sim && !sim.error ? ex.goal.check(sim) : null
  // P3: meeting a goal is Sandbox practice. XP once a day per experiment (server dedupes); ticks the pathway step.
  const auth = useAuth(), ui = useUI(), paid = useRef({})
  const goalOk = !!goal?.ok
  useEffect(() => {
    const lid = auth?.user?.learner_id
    if (!goalOk || !lid || !ex || paid.current[ex.id]) return
    paid.current[ex.id] = true
    api.progress(lid, { kind: 'sandbox', ref: 'canvas:' + ex.id, skill_id: q.get('skill') || null, minutes: 5 })
      .then(r => ui.toast(r.xp ? `Goal met, +${r.xp} XP` : 'Goal met')).catch(() => {})
  }, [goalOk, ex?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  async function runExplain() {
    if (!sim) return
    setExplain({ loading: true })
    const payload = { field, nodes: graph.nodes.filter(n => PARTS[n.type].field === field), edges: graph.edges }
    try {
      const tok = JSON.parse(localStorage.getItem('pp_token') || 'null')
      const r = await fetch('/api/canvas/run', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(tok ? { Authorization: 'Bearer ' + tok } : {}) }, body: JSON.stringify(payload) })
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).detail || r.statusText)
      setExplain({ data: await r.json() })
    } catch (err) {
      setExplain({ error: typeof err.message === 'string' ? err.message : 'Could not reach the server.' })
    }
  }

  const term = search.trim().toLowerCase()
  const palette = FIELDS.map(f => ({ ...f, parts: Object.entries(PARTS).filter(([k, p]) => p.field === f.id && (!term || p.label.toLowerCase().includes(term) || f.label.toLowerCase().includes(term) || k.includes(term))) }))
    .filter(f => f.parts.length && (term || palField === 'all' || f.id === palField))

  return (
    <div className="cv-root">
      <div className="cv-bar">
        <h1 className="cv-title">Lab</h1>
        <select className="cv-select" value={exId || ''} onChange={e => { const x = exampleById(e.target.value); if (x) load(x) }} aria-label="Load an example">
          {!exId && <option value="">Your own setup</option>}
          {FIELDS.map(f => { const xs = EXAMPLES.filter(x => x.field === f.id); return xs.length ? <optgroup key={f.id} label={f.short}>{xs.map(x => <option key={x.id} value={x.id}>{x.title}</option>)}</optgroup> : null })}
        </select>
        <button className="btn ghost sm cv-addbtn" onClick={() => setPalOpen(o => !o)} aria-expanded={palOpen}><Plus size={16} /> Add part</button>
        <button className={'btn ghost sm' + (tryOn ? ' cv-on' : '')} onClick={() => setTryOn(t => !t)} aria-pressed={tryOn} disabled={!ex}><Trophy size={16} /> Try</button>
        <button className="btn sm" onClick={runExplain} disabled={!sim || sim.error || explain?.loading}><Sparkles size={16} /> Explain</button>
        <button className="btn ghost sm" onClick={clear} aria-label="Clear the canvas"><Trash2 size={16} /><span className="cv-hide-sm"> Clear</span></button>
      </div>

      <div className="cv-main">
        <aside className={'cv-pal' + (palOpen ? ' open' : '')} aria-label="Parts">
          <div className="cv-palhead">
            <label className="cv-search"><Search size={16} /><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search parts" aria-label="Search parts" /></label>
            <button className="cv-x" onClick={() => setPalOpen(false)} aria-label="Close parts"><X size={18} /></button>
          </div>
          <div className="cv-fields">
            <button className={'chip' + (palField === 'all' ? ' on' : '')} onClick={() => setPalField('all')}>All</button>
            {FIELDS.map(f => <button key={f.id} className={'chip' + (palField === f.id ? ' on' : '')} onClick={() => setPalField(f.id)}>{f.short}</button>)}
          </div>
          {palette.map(f => (
            <div key={f.id} className="cv-group">
              <p className="cv-glabel">{f.label}</p>
              <div className="cv-parts">
                {f.parts.map(([k, p]) => { const Ic = ICONS[p.icon] || Layers; return (
                  <button key={k} className="cv-part" draggable onDragStart={e => { e.dataTransfer.setData('application/x-cv-part', k); e.dataTransfer.effectAllowed = 'move' }} onClick={() => addPart(k)} title={`Add ${p.label}`}>
                    <Ic size={16} /><span>{p.label}</span>
                  </button>) })}
              </div>
            </div>
          ))}
          {!palette.length && <p className="note">No part matches.</p>}
          <p className="note cv-tip">Drag a part onto the canvas or tap it. Join dots to wire parts together. Select a wire or part and press Delete to remove it.</p>
        </aside>

        <div className="cv-canvas" ref={wrap} onDrop={onDrop} onDragOver={e => { e.preventDefault(); e.dataTransfer.dropEffect = 'move' }}>
          <ReactFlow
            nodes={shownNodes} edges={shownEdges} onNodesChange={onNodesChange} onEdgesChange={onEdgesChange} onConnect={onConnect}
            nodeTypes={nodeTypes} edgeTypes={edgeTypes} connectionMode={ConnectionMode.Loose} fitView fitViewOptions={FIT}
            minZoom={0.2} maxZoom={2.5} deleteKeyCode={['Backspace', 'Delete']} proOptions={{ hideAttribution: true }}
          >
            <Background gap={20} size={1} />
            <Controls showInteractive={false} position="bottom-left" />
          </ReactFlow>
          {!nodes.length && <div className="cv-empty"><b>Empty canvas</b><span className="muted">Add parts from the list, or pick an example above.</span></div>}
        </div>

        <section className="cv-run" aria-label="Live run">
          {fields.length > 1 && (
            <div className="cv-fields">{fields.map(f => <button key={f} className={'chip' + (f === field ? ' on' : '')} onClick={() => { setFieldSel(f); setI(0) }}>{FIELDS.find(x => x.id === f)?.short}</button>)}</div>
          )}

          {tryOn && ex && (
            <div className={'cv-goal' + (goal?.ok ? ' ok' : '')}>
              {goal?.ok ? <CircleCheck size={20} /> : <Target size={20} />}
              <div><b>{goal?.ok ? 'Goal met' : 'Try this'}</b><p>{ex.goal.text}</p>{goal && <p className="note">Now: {goal.now}</p>}</div>
            </div>
          )}

          {selected && PARTS[selected.data.type] && <Inspector node={selected} onParam={setParam} onRemove={remove} />}

          {sim && (
            <>
              <div className="cv-player">
                <button className="btn ghost sm" onClick={() => { setI(0); setPlaying(false) }} aria-label="Reset"><RotateCcw size={16} /></button>
                <button className="btn ghost sm" onClick={() => { setPlaying(false); setI(Math.max(0, step - 1)) }} aria-label="Step back" disabled={step === 0}><StepBack size={16} /></button>
                <button className="btn sm" onClick={() => { if (step >= total - 1) setI(0); setPlaying(p => !p) }} aria-label={playing ? 'Pause' : 'Play'}>{playing ? <Pause size={16} /> : <Play size={16} />}{playing ? 'Pause' : 'Run'}</button>
                <button className="btn ghost sm" onClick={() => { setPlaying(false); setI(Math.min(total - 1, step + 1)) }} aria-label="Step forward" disabled={step >= total - 1}><StepForward size={16} /></button>
                <select className="cv-select sm" value={speed} onChange={e => setSpeed(+e.target.value)} aria-label="Speed"><option value={0.5}>Slow</option><option value={1}>Normal</option><option value={2.5}>Fast</option></select>
              </div>
              <div className="cv-scrub">
                <input type="range" min={0} max={Math.max(0, total - 1)} value={step} onChange={e => { setPlaying(false); setI(+e.target.value) }} aria-label="Step" />
                <span className="note">Step {step + 1} of {total}</span>
              </div>
              <p className="cv-now" aria-live="polite">{cur?.label}</p>
              <RunView sim={sim} step={step} nodes={graph.nodes.filter(n => PARTS[n.type].field === field)} onParam={setParam} />
              {sim.warnings?.map((w, k) => <p key={k} className="cv-warn"><CircleAlert size={16} /> {w}</p>)}
              {sim.notes?.map((w, k) => <p key={k} className="note cv-noteline"><Info size={14} /> {w}</p>)}
            </>
          )}
          {!sim && <p className="muted">Add parts to see them run here.</p>}

          {explain && (
            <div className="card cv-explain">
              {explain.loading && <p className="muted">Working it out...</p>}
              {explain.error && <p className="muted">Could not get an explanation: {explain.error}. The live run above still works offline.</p>}
              {explain.data && <Explanation d={explain.data} />}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}

function Explanation({ d }) {
  return (
    <>
      <p className="kicker" style={{ marginTop: 0 }}>Explanation</p>
      {d.summary && <p>{d.summary}</p>}
      {d.numbers && Object.keys(d.numbers).length > 0 && (
        <table className="cv-table"><tbody>{Object.entries(d.numbers).map(([k, v]) => <tr key={k}><td>{k}</td><td><b>{String(v)}</b></td></tr>)}</tbody></table>
      )}
      {d.steps?.length > 0 && <ol className="cv-steps">{d.steps.map((s, k) => <li key={k}>{s}</li>)}</ol>}
      {d.what_if?.length > 0 && (<><p className="kicker">What if</p><ul className="cv-steps">{d.what_if.map((s, k) => <li key={k}>{s}</li>)}</ul></>)}
      {d.warnings?.length > 0 && d.warnings.map((w, k) => <p key={k} className="cv-warn"><CircleAlert size={16} /> {w}</p>)}
      <p className="note">{d.source === 'llm' ? 'Numbers come from the simulator. The wording was written by the language model from those numbers.' : 'Numbers and wording come from the built-in simulator.'}</p>
    </>
  )
}

function Inspector({ node, onParam, onRemove }) {
  const def = PARTS[node.data.type], p = node.data.params
  return (
    <div className="cv-insp">
      <div className="cv-insphead"><b>{def.label}</b><button className="btn ghost sm" onClick={() => onRemove(node.id)}><Trash2 size={15} /> Remove</button></div>
      {!def.params.length && <p className="note">No settings for this part.</p>}
      <div className="cv-form">
        {def.params.map(x => (
          <label key={x.k} className={x.type === 'bool' ? 'cv-bool' : ''}>
            {x.type === 'bool' ? (
              <><input type="checkbox" checked={!!p[x.k]} onChange={e => onParam(node.id, x.k, e.target.checked)} /> <span>{x.label}</span></>
            ) : (
              <>
                <span>{x.label}{x.unit ? ` (${x.unit})` : ''}</span>
                {x.type === 'num' && (
                  <span className="cv-numrow">
                    {x.max - x.min <= 1000 && <input type="range" min={x.min} max={x.max} step={x.step} value={p[x.k]} onChange={e => onParam(node.id, x.k, +e.target.value)} aria-label={x.label} />}
                    <input type="number" min={x.min} max={x.max} step={x.step} value={p[x.k]} onChange={e => onParam(node.id, x.k, e.target.value === '' ? '' : +e.target.value)} />
                  </span>
                )}
                {x.type === 'sel' && <select value={p[x.k]} onChange={e => onParam(node.id, x.k, e.target.value)}>{x.options.map(o => <option key={o} value={o}>{SEL_LABELS[x.k] ? SEL_LABELS[x.k](o) : o}</option>)}</select>}
                {x.type === 'txt' && <input value={p[x.k]} onChange={e => onParam(node.id, x.k, e.target.value)} spellCheck={false} />}
                {x.type === 'date' && <input type="date" value={p[x.k]} onChange={e => onParam(node.id, x.k, e.target.value)} />}
              </>
            )}
          </label>
        ))}
      </div>
    </div>
  )
}
