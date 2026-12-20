'use client'
// Experiment lab. Desktop: library (left, collapsible), React Flow canvas (centre), panel with Inspector / Run / Assistant
// (right). Phone: canvas full width with a bottom sheet holding Library / Inspector / Run / Assistant.
// /l/canvas with no example is a blank experiment (free build); ?example= opens a guided example; ?exp= a saved one.
// Experiment mode ideas (catalogue, multi-select, label editing, labelled wires, undo/redo, import/export JSON, AI hints)
// were ported from the team's reference canvas: github.com/nileshpatil6/hackgenesis, folder canvas/ (App.tsx,
// ComponentLibrary.tsx, CustomNode.tsx, useUndoRedo.ts, jsonGenerator.ts). Our deterministic solvers give every number.
//
// Embedding (technical round, challenges): <Lab mode="assessed" /> or <Lab assist={false} /> turns the assistant off and
// shows "AI help is off during an assessed task". initialGraph and onGraphChange let a host load and read the graph.
import '@xyflow/react/dist/style.css'
import './canvas.css'
import './lab.css'
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import {
  ReactFlow, ReactFlowProvider, Background, Controls, MiniMap, Handle, Position, BaseEdge, EdgeLabelRenderer, getBezierPath,
  useNodesState, useEdgesState, addEdge, useReactFlow, useNodesInitialized, ConnectionMode,
} from '@xyflow/react'
import * as L from 'lucide-react'
import { PARTS, SEL_LABELS, defaults, summary, fieldLabel, fieldShort, partLabel, paramLabel, optLabel } from './library'
import { CATALOG, CAT_BY_ID, CAT_BY_TYPE, CAT_COUNT, LAB_FIELDS, MORE_FIELDS, newParams, pick, presetLabel, searchText, typeName, typeNameEn } from './catalog'
import { EXAMPLES, exampleById, exText } from './examples'
import { LANGS, makeT, useT } from '@/lib/i18n'
import { api, req } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { useUI } from '@/components/ui'
import { fieldsIn, simulate } from './sim'
import RunView from './Viz'
import Assistant from './Assistant'

const Ico = ({ n, size = 16 }) => { const C = L[n] || L.Layers; return <C size={size} aria-hidden="true" /> }
const FIT = { padding: '6%', maxZoom: 1.2 } // xyflow v13 reads a bare number as pixels
const POS = { l: Position.Left, r: Position.Right, t: Position.Top, b: Position.Bottom }
const STARTERS = ['led', 'titration', 'spring']
const REF_CAT = { electronics: 'electronics', chemicals: 'chemistry', physics: 'physics', optics: 'physics', mechanics: 'physics', biology: 'biology',
  coding: 'coding', mathematics: 'math', thermodynamics: 'thermo', quantum: 'quantum' }
// unit pickers for wide ranging values (stored in the base unit the solver expects)
const UNITS = {
  ohm: [['ohm', 1], ['kohm', 1e3], ['Mohm', 1e6]],
  uF: [['pF', 1e-6], ['nF', 1e-3], ['uF', 1], ['mF', 1e3]],
}

const entryOf = d => (d.type === 'item' ? CAT_BY_ID[d.params?.ref] : CAT_BY_TYPE[d.type])
const nodeField = d => PARTS[d.type]?.field || (d.type === 'item' ? (CAT_BY_ID[d.params?.ref]?.field || d.params?.field) : null)
const nameOf = (d, t) => d.label || (d.type === 'item' ? (CAT_BY_ID[d.params?.ref] ? typeName(CAT_BY_ID[d.params.ref], t) : String(d.params?.kind || 'Concept')) : partLabel(t, d.type))
// English name for the assistant: own label, else type and preset
function enName(d) {
  if (d.label) return d.label
  if (d.type !== 'item') return PARTS[d.type]?.label || d.type
  const e = CAT_BY_ID[d.params?.ref]
  if (!e) return String(d.params?.kind || 'Concept part')
  const pre = d.params.preset != null ? presetLabel(e, d.params.preset, 'en') : ''
  return `${typeNameEn(e)}${pre ? ' ' + pre : ''}`
}
function valueOf(d, t) {
  if (d.type !== 'item') return summary(d.type, d.params, t)
  const e = CAT_BY_ID[d.params?.ref]
  return e && d.params.preset != null ? presetLabel(e, d.params.preset, t.lang) : (e ? fieldShort(t, e.field) : '')
}

function useMedia(q) {
  const [m, setM] = useState(false)
  useEffect(() => { const x = window.matchMedia(q); setM(x.matches); const f = () => setM(x.matches); x.addEventListener('change', f); return () => x.removeEventListener('change', f) }, [q])
  return m
}

const PartNode = memo(function PartNode({ id, data, selected }) {
  const t = useT()
  const def = PARTS[data.type]
  if (!def) return null
  const v = data.view || {}
  const e = entryOf(data)
  const field = nodeField(data)
  let icon = e?.icon || 'Layers'
  if (data.type === 'switch') icon = data.params.closed ? 'ToggleRight' : 'ToggleLeft'
  const lv = v.level != null ? Math.round(Math.max(0, Math.min(1, v.level)) * 100) : 0
  const val = valueOf(data, t)
  const flag = data.hint || data.issue
  return (
    <div className={`cv-node lab-node f-${field || 'none'}${data.type === 'item' ? ' lab-concept' : ''}${selected ? ' sel' : ''}${data.focus ? ' focus' : ''}${v.tone ? ' t-' + v.tone : ''}${flag ? ' lab-flagged' : ''}`}>
      {def.handles.map(h => (
        <Handle key={h.id} id={h.id} type="source" position={POS[h.side]} className="cv-h" style={h.top ? { top: h.top + '%' } : undefined}>
          {h.mark && <span className={`cv-hm s-${h.side}`}>{h.mark}</span>}
        </Handle>
      ))}
      <span className={'cv-nic' + (data.type === 'led' ? ' led' : '') + (data.type === 'motor' && v.spin ? ' spin' : '')} style={{ '--lv': lv + '%' }}><Ico n={icon} size={18} /></span>
      <span className="cv-nt"><b>{nameOf(data, t)}</b>{val && <small className="lab-val">{val}</small>}</span>
      {v.badge && <span className="cv-badge">{v.badge}</span>}
      {flag && (
        <button type="button" className="lab-flag nodrag" title={data.hint || t('lab.x.issue')} aria-label={t('lab.x.askWhy')} onClick={ev => { ev.stopPropagation(); data.onAsk?.(id) }}>
          <L.TriangleAlert size={12} />
        </button>
      )}
      {data.hint && <span className="lab-hint">{data.hint}</span>}
    </div>
  )
})

function FlowEdge({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data, selected, label }) {
  const [path, lx, ly] = getBezierPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition })
  const sp = data?.speed || 0
  return (
    <>
      <BaseEdge id={id} path={path} className={'cv-wire' + (selected ? ' sel' : '') + (sp > 0 ? ' live' : '') + (data?.concept ? ' lab-cwire' : '')} />
      {sp > 0 && <path d={path} className="cv-current" style={{ animationDuration: `${(1.7 - 1.4 * sp).toFixed(2)}s` }} />}
      {label && (
        <EdgeLabelRenderer>
          <div className={'lab-elabel' + (selected ? ' sel' : '')} style={{ transform: `translate(-50%, -50%) translate(${lx}px, ${ly}px)` }}>{label}</div>
        </EdgeLabelRenderer>
      )}
    </>
  )
}

const nodeTypes = { part: PartNode }
const edgeTypes = { flow: FlowEdge }

// built-in example text values (not code or names) follow the learner's language; text the learner typed is left alone
const DEF_KEYS = ['lab.def.loan', 'lab.def.repay', 'lab.def.cards']
const localParams = (p, t) => {
  if (!t) return p
  let o = p
  for (const k of ['what', 'name']) {
    const key = typeof p[k] === 'string' && DEF_KEYS.find(dk => LANGS.some(l => makeT(l)(dk) === p[k]))
    if (key && t(key) !== p[k]) o = { ...o, [k]: t(key) }
  }
  return o
}
const toFlow = (ex, t) => ({
  nodes: ex.nodes.map(n => ({ id: n.id, type: 'part', position: { x: n.x, y: n.y }, data: { type: n.type, params: localParams({ ...defaults(n.type), ...n.params }, t) } })),
  edges: ex.edges.map((e, k) => ({ id: `e${k}`, ...e })),
})
// saved or imported graph -> React Flow; unknown part types are dropped
function fromGraph(g) {
  const nodes = [], ids = new Set()
  ;(g?.nodes || []).forEach((n, k) => {
    if (!n || !n.id || ids.has(String(n.id))) return
    let type = n.type, params = n.params || {}, label = n.label
    const comp = n.data?.component
    if (comp) { // file from the reference canvas: match a component type by its id prefix, else keep it as a concept part
      const base = String(comp.id || '').replace(/_\d+$/, '')
      const map = { resistor: 'resistor', capacitor: 'capacitor', power: 'battery', acid: 'acid', base: 'base' }
      const hit = CAT_BY_TYPE[map[base]] || CAT_BY_ID[base]
      if (hit) { type = hit.type; params = newParams(hit) } else { type = 'item'; params = { field: REF_CAT[comp.category] || 'physics', group: 'ref', kind: String(comp.label || '').slice(0, 60) } }
      label = n.data.customText || n.data.label
    }
    if (!PARTS[type]) return
    ids.add(String(n.id))
    const pos = n.position || { x: (k % 4) * 220, y: Math.floor(k / 4) * 140 }
    nodes.push({ id: String(n.id), type: 'part', position: { x: +pos.x || 0, y: +pos.y || 0 }, data: { type, params: type === 'item' ? params : { ...defaults(type), ...params }, ...(label ? { label: String(label).slice(0, 60) } : {}) } })
  })
  const edges = (g?.edges || []).filter(e => e && ids.has(String(e.source)) && ids.has(String(e.target))).map((e, k) => ({
    id: String(e.id || `w${k}`), source: String(e.source), target: String(e.target), sourceHandle: e.sourceHandle || null, targetHandle: e.targetHandle || null,
    ...(e.label ? { label: String(e.label).slice(0, 40) } : {}),
  }))
  return { nodes, edges }
}

export default function Lab(props) {
  return <ReactFlowProvider><LabInner {...props} /></ReactFlowProvider>
}

function LabInner({ mode: modeProp, assist = true, initialGraph, onGraphChange, examples: showExamples, saving: showSaving }) {
  const t = useT()
  const q = useSearchParams()
  const auth = useAuth(), ui = useUI()
  const phone = useMedia('(max-width: 699px)')
  const lid = auth?.user?.role === 'learner' ? auth?.user?.learner_id : null
  const exParam = !initialGraph && exampleById(q.get('example'))
  const mode = modeProp || (q.get('mode') === 'assessed' ? 'assessed' : exParam ? 'practice' : 'experiment')
  const assessed = mode === 'assessed'
  const allowEx = showExamples ?? !assessed
  const allowSave = showSaving ?? !assessed
  const qField = q.get('field')
  const startField = exParam?.field || ([...LAB_FIELDS.map(f => f.id), ...MORE_FIELDS].includes(qField) ? qField : 'all')
  const init = useMemo(() => (exParam ? toFlow(exParam, t) : initialGraph ? fromGraph(initialGraph) : { nodes: [], edges: [] }), []) // eslint-disable-line react-hooks/exhaustive-deps
  const [nodes, setNodes, onNodesChange] = useNodesState(init.nodes)
  const [edges, setEdges, onEdgesChange] = useEdgesState(init.edges)
  const [exId, setExId] = useState(exParam?.id || null)
  const [fieldSel, setFieldSel] = useState(exParam?.field || null)
  const [palField, setPalField] = useState(startField)
  const [i, setI] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [tryOn, setTryOn] = useState(false)
  const [explain, setExplain] = useState(null)
  const [tab, setTab] = useState(exParam || initialGraph ? 'run' : 'ai')
  const [sheet, setSheet] = useState(false)
  const [libOpen, setLibOpen] = useState(true)
  const [title, setTitle] = useState('')
  const [expId, setExpId] = useState(null)
  const [menu, setMenu] = useState(false)
  const [saved, setSaved] = useState(null)
  const [hints, setHints] = useState({})
  const [askReq, setAskReq] = useState(null)
  const [edgeEdit, setEdgeEdit] = useState(null)
  const [labelFocus, setLabelFocus] = useState(0)
  const [, setHv] = useState(0)
  const rf = useReactFlow()
  const wrap = useRef(null)
  const fileIn = useRef(null)
  const count = useRef(100)
  const reduced = useMedia('(prefers-reduced-motion: reduce)')

  // ---------- undo / redo (snapshots of parts, params, labels and wires; idea ported from useUndoRedo.ts) ----------
  const live = useRef({ nodes, edges })
  live.current = { nodes, edges }
  const hist = useRef({ past: [], future: [], at: 0, key: '' })
  const snap = () => ({
    nodes: live.current.nodes.map(({ id, type, position, data }) => ({ id, type, position, data: { type: data.type, params: data.params, ...(data.label ? { label: data.label } : {}) } })),
    edges: live.current.edges.map(({ id, source, sourceHandle, target, targetHandle, label }) => ({ id, source, sourceHandle, target, targetHandle, ...(label ? { label } : {}) })),
  })
  const record = useCallback((key = '') => {
    const h = hist.current, now = Date.now()
    if (now - h.at < 80 || (key && key === h.key && now - h.at < 1200)) { h.at = now; return }
    h.past.push(snap()); if (h.past.length > 80) h.past.shift()
    h.future = []; h.at = now; h.key = key; setHv(v => v + 1)
  }, [])
  const travel = useCallback(dir => {
    const h = hist.current, from = dir < 0 ? h.past : h.future, to = dir < 0 ? h.future : h.past
    if (!from.length) return
    to.push(snap())
    const s = from.pop()
    setNodes(s.nodes); setEdges(s.edges); h.at = 0; h.key = ''; setHv(v => v + 1)
  }, [setNodes, setEdges])
  useEffect(() => {
    const onKey = e => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return
      const tag = e.target?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) return
      const k = e.key.toLowerCase()
      if (k === 'z') { e.preventDefault(); travel(e.shiftKey ? 1 : -1) } else if (k === 'y') { e.preventDefault(); travel(1) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [travel])

  // simulation depends on parts, params and wires, not positions; labels matter to the assistant
  const sig = JSON.stringify([nodes.map(n => [n.id, n.data.type, n.data.params, n.data.label || '']), edges.map(e => [e.id, e.source, e.sourceHandle, e.target, e.targetHandle, e.label || ''])])
  const graph = useMemo(() => {
    const [ns, es] = JSON.parse(sig)
    return { nodes: ns.map(([id, type, params, label]) => ({ id, type, params, label })), edges: es.map(([id, source, sourceHandle, target, targetHandle, label]) => ({ id, source, sourceHandle, target, targetHandle, label })) }
  }, [sig])
  const fields = useMemo(() => fieldsIn(graph.nodes), [graph])
  useEffect(() => { setExplain(e => (e && !e.loading ? null : e)); setHints({}) }, [sig])
  const field = fields.includes(fieldSel) ? fieldSel : fields[0]
  const sim = useMemo(() => (field ? simulate(graph, field, t) : null), [graph, field, t])
  const total = sim?.steps.length || 0
  const step = Math.min(i, Math.max(0, total - 1))
  const cur = sim?.steps[step]

  useEffect(() => {
    if (!playing) return
    const timer = setInterval(() => setI(x => { if (x >= total - 1) { setPlaying(false); return x } return x + 1 }), 700 / speed)
    return () => clearInterval(timer)
  }, [playing, total, speed])

  const aiGraph = useMemo(() => ({
    nodes: graph.nodes.map(n => ({ id: n.id, type: n.type, params: n.params, label: enName(n) })),
    edges: graph.edges.map(e => ({ source: e.source, target: e.target, sourceHandle: e.sourceHandle, targetHandle: e.targetHandle, ...(e.label ? { label: e.label } : {}) })),
  }), [graph])
  const exportGraph = useCallback(() => ({
    nodes: live.current.nodes.map(n => ({ id: n.id, type: n.data.type, params: n.data.params, ...(n.data.label ? { label: n.data.label } : {}), position: { x: Math.round(n.position.x), y: Math.round(n.position.y) } })),
    edges: live.current.edges.map(e => ({ id: e.id, source: e.source, sourceHandle: e.sourceHandle || null, target: e.target, targetHandle: e.targetHandle || null, ...(e.label ? { label: e.label } : {}) })),
  }), [])
  useEffect(() => { onGraphChange?.(exportGraph()) }, [sig]) // eslint-disable-line react-hooks/exhaustive-deps

  // parts with a visible problem: unwired once wiring has started, or shown in red by the simulator
  const issues = useMemo(() => {
    const o = {}
    if (graph.edges.length && graph.nodes.length > 1) {
      const w = new Set(graph.edges.flatMap(e => [e.source, e.target]))
      for (const n of graph.nodes) if (!w.has(n.id)) o[n.id] = true
    }
    for (const [id, v] of Object.entries(cur?.nv || {})) if (v?.tone === 'bad') o[id] = true
    return o
  }, [graph, cur])
  const names = useRef({})
  names.current = Object.fromEntries(nodes.map(n => [n.id, nameOf(n.data, t)]))
  const openTab = useCallback(k => { setTab(k); setSheet(true) }, [])
  const onAsk = useCallback(id => {
    openTab('ai')
    setAskReq({ text: t('lab.ai.whyPart', { x: names.current[id] || id }), intent: 'debug', focus: id, nonce: Date.now() })
  }, [t, openTab])

  const shownNodes = useMemo(() => nodes.map(n => {
    const view = cur?.nv?.[n.id], focus = cur?.focus === n.id, hint = hints[n.id], issue = issues[n.id]
    return view || focus || hint || issue ? { ...n, data: { ...n.data, view, focus, hint, issue, onAsk } } : n
  }), [nodes, cur, hints, issues, onAsk])
  const conceptIds = useMemo(() => new Set(nodes.filter(n => n.data.type === 'item').map(n => n.id)), [nodes])
  const shownEdges = useMemo(() => edges.map(e => ({ ...e, type: 'flow', data: { speed: cur?.ev?.[e.id] || 0, concept: conceptIds.has(e.source) || conceptIds.has(e.target) } })), [edges, cur, conceptIds])

  const fit = useCallback(() => setTimeout(() => rf.fitView({ ...FIT, duration: reduced ? 0 : 250 }), 60), [rf, reduced])
  const resetRun = () => { setI(0); setExplain(null); setHints({}) }
  const load = useCallback(ex => {
    record()
    const f = toFlow(ex, t)
    setNodes(f.nodes); setEdges(f.edges); setExId(ex.id); setFieldSel(ex.field); setPalField(ex.field)
    setExpId(null); setTitle(''); resetRun(); setPlaying(!reduced); setTab('run'); setMenu(false); fit()
  }, [reduced, setNodes, setEdges, t, record, fit])
  const loadGraph = useCallback((g, meta = {}) => {
    const f = fromGraph(g)
    if (!f.nodes.length && (g?.nodes || []).length) { ui.toast(t('lab.x.importErr')); return false }
    record()
    setNodes(f.nodes); setEdges(f.edges); setExId(null); setExpId(meta.id || null); setTitle(meta.title || '')
    setFieldSel(fieldsIn(f.nodes.map(n => n.data))[0] || null)
    if (meta.field) setPalField(meta.field)
    resetRun(); setPlaying(false); fit()
    return true
  }, [record, setNodes, setEdges, fit, t, ui])

  useEffect(() => {
    if (exParam && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) setPlaying(true)
    const eid = q.get('exp')
    if (eid && lid) req('GET', `/canvas/experiments/${encodeURIComponent(eid)}`).then(r => loadGraph(r.graph, r)).catch(() => {})
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setNodes(ns => { let ch = false; const out = ns.map(n => { const p = localParams(n.data.params, t); if (p === n.data.params) return n; ch = true; return { ...n, data: { ...n.data, params: p } } }); return ch ? out : ns }) }, [t, setNodes])
  const inited = useNodesInitialized()
  useEffect(() => { if (inited) { rf.fitView(FIT); const tm = setTimeout(() => rf.fitView({ ...FIT, duration: reduced ? 0 : 200 }), 350); return () => clearTimeout(tm) } }, [inited]) // eslint-disable-line react-hooks/exhaustive-deps
  // refit when the canvas area changes size (library or panel toggled, window resized)
  useEffect(() => {
    const el = wrap.current
    if (!el || typeof ResizeObserver === 'undefined') return
    let w = 0, h = 0, tm
    const ro = new ResizeObserver(([e]) => { const nw = Math.round(e.contentRect.width), nh = Math.round(e.contentRect.height); if (w && (Math.abs(nw - w) > 40 || Math.abs(nh - h) > 60) && live.current.nodes.length) { clearTimeout(tm); tm = setTimeout(() => rf.fitView(FIT), 120) } w = nw; h = nh })
    ro.observe(el)
    return () => { ro.disconnect(); clearTimeout(tm) }
  }, [rf])

  // ---------- library actions ----------
  const [recent, setRecent] = useState([])
  useEffect(() => { try { setRecent(JSON.parse(localStorage.getItem('pp_lab_recent') || '[]').filter(id => CAT_BY_ID[id]).slice(0, 6)) } catch { /* none */ } }, [])
  const addEntry = useCallback((entry, pos) => {
    if (!entry || !PARTS[entry.type]) return
    record()
    const id = `${entry.type === 'item' ? entry.id : entry.type}-${count.current++}`
    if (!pos) {
      const r = wrap.current?.getBoundingClientRect()
      pos = r ? rf.screenToFlowPosition({ x: r.left + r.width / 2, y: r.top + r.height / 2 }) : { x: 0, y: 0 }
      pos = { x: pos.x - 80 + (count.current % 5) * 16, y: pos.y - 26 + (count.current % 5) * 16 }
    }
    const params = entry.type === 'item' ? newParams(entry) : localParams({ ...defaults(entry.type), ...newParams(entry) }, t)
    setNodes(ns => [...ns.map(n => (n.selected ? { ...n, selected: false } : n)), { id, type: 'part', position: pos, selected: true, data: { type: entry.type, params } }])
    if (PARTS[entry.type].field) setFieldSel(PARTS[entry.type].field)
    setTab('inspect'); if (phone) setSheet(false)
    setRecent(r => { const n = [entry.id, ...r.filter(x => x !== entry.id)].slice(0, 6); try { localStorage.setItem('pp_lab_recent', JSON.stringify(n)) } catch { /* private mode */ } return n })
  }, [rf, setNodes, t, record, phone])

  const onDrop = e => {
    e.preventDefault()
    const entry = CAT_BY_ID[e.dataTransfer.getData('application/x-cv-cat')]
    if (entry) addEntry(entry, rf.screenToFlowPosition({ x: e.clientX, y: e.clientY }))
  }
  const onConnect = useCallback(c => { record(); setEdges(es => addEdge({ ...c, id: `w${Date.now().toString(36)}` }, es)) }, [setEdges, record])
  // v13 hands a Changeset (iterable), older versions an array: for..of covers both
  const hasRemove = ch => { for (const c of ch) if (c?.type === 'remove') return true; return false }
  const onNodesChangeH = useCallback(ch => { if (hasRemove(ch)) record(); onNodesChange(ch) }, [onNodesChange, record])
  const onEdgesChangeH = useCallback(ch => { if (hasRemove(ch)) record(); onEdgesChange(ch) }, [onEdgesChange, record])

  const setParam = useCallback((id, k, v) => { record(`${id}:${k}`); setNodes(ns => ns.map(n => (n.id === id ? { ...n, data: { ...n.data, params: { ...n.data.params, [k]: v } } } : n))) }, [setNodes, record])
  const setParams = useCallback((id, p) => { record(); setNodes(ns => ns.map(n => (n.id === id ? { ...n, data: { ...n.data, params: { ...n.data.params, ...p } } } : n))) }, [setNodes, record])
  const setLabel = useCallback((id, v) => { record(`${id}:label`); setNodes(ns => ns.map(n => (n.id === id ? { ...n, data: { ...n.data, label: v.slice(0, 60) || undefined } } : n))) }, [setNodes, record])
  const removeIds = ids => { const s = new Set(ids); record(); setNodes(ns => ns.filter(n => !s.has(n.id))); setEdges(es => es.filter(e => !s.has(e.source) && !s.has(e.target))) }
  const clear = () => { record(); setNodes([]); setEdges([]); setExId(null); resetRun(); setPlaying(false); setMenu(false) }
  const fresh = () => { clear(); setExpId(null); setTitle(''); setTryOn(false); setTab('ai') }
  const selected = nodes.filter(n => n.selected)
  const sel1 = selected.length === 1 ? selected[0] : null

  const ex = exampleById(exId)
  const goal = tryOn && ex && ex.field === field && sim && !sim.error ? ex.goal.check(sim, t) : null
  // P3: meeting a goal is Sandbox practice. XP once a day per experiment (server dedupes); ticks the pathway step.
  const paid = useRef({})
  const goalOk = !!goal?.ok
  useEffect(() => {
    if (!goalOk || !lid || !ex || paid.current[ex.id]) return
    paid.current[ex.id] = true
    api.progress(lid, { kind: 'sandbox', ref: 'canvas:' + ex.id, skill_id: q.get('skill') || null, minutes: 5 })
      .then(r => ui.toast(r.xp ? t('trk.goalMetXp', { n: r.xp }) : t('trk.goalMet'))).catch(() => {})
  }, [goalOk, ex?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  // integrity: no assistant in an assessed task, and none while a scored goal (XP) is still open
  const goalLock = !!(tryOn && ex && lid && !goalOk)
  const aiOff = assessed || assist === false || goalLock
  const aiReason = assessed || assist === false ? 'assessed' : goalLock ? 'goal' : null
  const client = useMemo(() => {
    if (!sim) return null
    const metrics = Object.fromEntries(Object.entries(sim.metrics || {}).filter(([, v]) => ['number', 'boolean', 'string'].includes(typeof v)).slice(0, 20))
    return { field, metrics, warnings: (sim.warnings || []).slice(0, 5).map(String), now: cur?.label || '' }
  }, [sim, field, cur])

  const run = () => { openTab('run'); setI(0); setPlaying(!!sim) }
  async function runExplain() {
    if (!sim) return
    setExplain({ loading: true })
    const payload = { field, nodes: graph.nodes.filter(n => PARTS[n.type]?.field === field).map(({ id, type, params }) => ({ id, type, params })), edges: graph.edges }
    try { setExplain({ data: await req('POST', '/canvas/run', payload) }) } catch (err) { setExplain({ error: typeof err.message === 'string' ? err.message : t('lab.noServer') }) }
  }

  // ---------- save, open, export, import ----------
  async function refreshSaved() {
    if (!lid) { setSaved([]); return }
    try { setSaved((await req('GET', '/canvas/experiments')).items) } catch { setSaved([]) }
  }
  async function save() {
    setMenu(false)
    if (!lid) { ui.toast(t('lab.x.loginToSave')); return }
    const body = { title: title.trim() || t('lab.x.untitled'), field: palField !== 'all' ? palField : (fields[0] || null), graph: exportGraph() }
    try {
      const r = expId ? await req('PUT', `/canvas/experiments/${expId}`, body) : await req('POST', '/canvas/experiments', body)
      setExpId(r.id); setTitle(r.title); ui.toast(t('lab.x.savedOk')); setSaved(null)
    } catch (e) { ui.toast(t('lab.x.saveErr', { e: e.message || '' })) }
  }
  async function openSaved(id) {
    try { const r = await req('GET', `/canvas/experiments/${id}`); if (loadGraph(r.graph, r)) setMenu(false) } catch (e) { ui.toast(t('lab.x.saveErr', { e: e.message || '' })) }
  }
  async function delSaved(id) {
    try { await req('DELETE', `/canvas/experiments/${id}`); if (id === expId) setExpId(null); ui.toast(t('lab.x.deleted')); refreshSaved() } catch (e) { ui.toast(t('lab.x.saveErr', { e: e.message || '' })) }
  }
  function doExport() {
    const name = (title.trim() || t('lab.x.untitled')).replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').toLowerCase() || 'experiment'
    const doc = { kind: 'proofpath-lab', version: 1, title: title.trim(), field: palField, created: new Date().toISOString(), ...exportGraph() }
    const url = URL.createObjectURL(new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' }))
    const a = document.createElement('a'); a.href = url; a.download = name + '.json'; a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000); setMenu(false)
  }
  function doImport(file) {
    if (!file) return
    const r = new FileReader()
    r.onload = () => {
      try {
        const d = JSON.parse(String(r.result))
        if (!Array.isArray(d?.nodes)) throw new Error('bad')
        if (loadGraph(d, { title: d.title || d.metadata?.title || '', field: d.field })) ui.toast(t('lab.x.imported'))
      } catch { ui.toast(t('lab.x.importErr')) }
    }
    r.readAsText(file.slice(0, 2_000_000)); setMenu(false)
  }

  const hv = hist.current
  const tabs = [...(phone ? [['lib', 'lab.x.libTab', 'Library']] : []), ['inspect', 'lab.x.inspector', 'SlidersHorizontal'], ['run', 'lab.x.run', 'Activity'], ['ai', 'lab.x.assistant', 'Bot']]
  const curTab = !phone && tab === 'lib' ? 'inspect' : tab
  const library = <LibraryPanel palField={palField} setPalField={setPalField} recent={recent} onAdd={addEntry} />

  const panel = (
    <>
      {curTab === 'lib' && library}
      {curTab === 'inspect' && (
        <div className="lab-pane">
          {sel1 && PARTS[sel1.data.type] && <Inspector node={sel1} onParam={setParam} onParams={setParams} onLabel={setLabel} onRemove={id => removeIds([id])} focusKey={labelFocus} />}
          {selected.length > 1 && (
            <div className="lab-empty-pane"><b>{t('lab.x.multi', { n: selected.length })}</b>
              <button className="btn ghost sm" onClick={() => removeIds(selected.map(n => n.id))}><L.Trash2 size={15} /> {t('lab.x.deleteSel')}</button></div>
          )}
          {!selected.length && <div className="lab-empty-pane"><L.MousePointerClick size={22} /><p>{t('lab.x.selectHint')}</p><p className="note">{t('lab.x.keys')}</p></div>}
        </div>
      )}
      {curTab === 'run' && (
        <div className="lab-pane">
          {ex && allowEx && (
            <div className={'cv-goal' + (goal?.ok ? ' ok' : '')}>
              {goal?.ok ? <L.CircleCheck size={20} /> : <L.Target size={20} />}
              <div style={{ flex: 1 }}><b>{goal?.ok ? t('lab.goalMet') : t('lab.tryThis')}</b><p>{exText(t, ex, 'g')}</p>{goal && <p className="note">{t('lab.now', { v: goal.now })}</p>}</div>
              <button className={'btn ghost sm' + (tryOn ? ' cv-on' : '')} onClick={() => setTryOn(v => !v)} aria-pressed={tryOn}><L.Trophy size={15} /> {t('lab.try')}</button>
            </div>
          )}
          {fields.length > 1 && <div className="lab-seg sm" role="group">{fields.map(f => <button key={f} className={f === field ? 'on' : ''} onClick={() => { setFieldSel(f); setI(0) }}>{fieldShort(t, f)}</button>)}</div>}
          {sim && (
            <>
              <div className="cv-player">
                <button className="btn ghost sm" onClick={() => { setI(0); setPlaying(false) }} aria-label={t('lab.reset')}><L.RotateCcw size={16} /></button>
                <button className="btn ghost sm" onClick={() => { setPlaying(false); setI(Math.max(0, step - 1)) }} aria-label={t('lab.stepBack')} disabled={step === 0}><L.StepBack size={16} /></button>
                <button className="btn sm" onClick={() => { if (step >= total - 1) setI(0); setPlaying(p => !p) }} aria-label={playing ? t('lab.pause') : t('lab.play')}>{playing ? <L.Pause size={16} /> : <L.Play size={16} />}{playing ? t('lab.pause') : t('lab.run')}</button>
                <button className="btn ghost sm" onClick={() => { setPlaying(false); setI(Math.min(total - 1, step + 1)) }} aria-label={t('lab.stepFwd')} disabled={step >= total - 1}><L.StepForward size={16} /></button>
                <select className="cv-select sm" value={speed} onChange={e => setSpeed(+e.target.value)} aria-label={t('lab.speed')}><option value={0.5}>{t('lab.slow')}</option><option value={1}>{t('lab.normal')}</option><option value={2.5}>{t('lab.fast')}</option></select>
              </div>
              <div className="cv-scrub">
                <input type="range" min={0} max={Math.max(0, total - 1)} value={step} onChange={e => { setPlaying(false); setI(+e.target.value) }} aria-label={t('lab.step')} />
                <span className="note">{t('lab.stepOf', { a: step + 1, b: total })}</span>
              </div>
              <p className="cv-now" aria-live="polite">{cur?.label}</p>
              <RunView sim={sim} step={step} nodes={graph.nodes.filter(n => PARTS[n.type]?.field === field)} onParam={setParam} />
              {sim.warnings?.map((w, k) => <p key={k} className="cv-warn"><L.CircleAlert size={16} /> {w}</p>)}
              {sim.notes?.map((w, k) => <p key={k} className="note cv-noteline"><L.Info size={14} /> {w}</p>)}
              <button className="btn ghost sm" onClick={runExplain} disabled={sim.error || explain?.loading} style={{ marginTop: 6 }}><L.Sparkles size={15} /> {t('lab.explain')}</button>
            </>
          )}
          {!sim && <div className="lab-empty-pane"><L.Activity size={22} /><p>{nodes.length ? t('lab.x.noSim') : t('lab.addToRun')}</p></div>}
          {explain && (
            <div className="card cv-explain">
              {explain.loading && <p className="muted">{t('lab.working')}</p>}
              {explain.error && <p className="muted">{t('lab.explainErr', { e: explain.error })}</p>}
              {explain.data && <Explanation d={explain.data} />}
            </div>
          )}
        </div>
      )}
      {curTab === 'ai' && <Assistant graph={aiGraph} client={client} mode={mode} off={aiOff} offReason={aiReason} request={askReq} onHints={h => setHints(h || {})} />}
    </>
  )

  return (
    <div className={'cv-root lab-root' + (assessed ? ' lab-assessed' : '') + (libOpen ? '' : ' lab-libclosed') + (phone ? ' lab-phone' : '') + (sheet ? ' lab-sheet-open' : '')}>
      <header className="lab-bar">
        {!phone && <button className="lab-iconbtn" onClick={() => setLibOpen(o => !o)} aria-label={libOpen ? t('lab.x.hideLib') : t('lab.x.showLib')} title={libOpen ? t('lab.x.hideLib') : t('lab.x.showLib')}>{libOpen ? <L.PanelLeftClose size={17} /> : <L.PanelLeftOpen size={17} />}</button>}
        <span className="lab-crumb">{t('lab.title')}</span>
        <span className="lab-slash" aria-hidden="true">/</span>
        <input className="lab-title" value={title} onChange={e => setTitle(e.target.value.slice(0, 80))} placeholder={ex ? exText(t, ex, 't') : t('lab.x.untitled')} aria-label={t('lab.x.titlePh')} />
        {!phone && (
          <label className="lab-fieldsel"><span>{t('lab.x.field')}</span>
            <select value={palField} onChange={e => setPalField(e.target.value)}>
              <option value="all">{t('lab.all')}</option>
              {LAB_FIELDS.map(f => <option key={f.id} value={f.id}>{fieldShort(t, f.id)}</option>)}
              <optgroup label={t('lab.x.more')}>{MORE_FIELDS.map(f => <option key={f} value={f}>{fieldShort(t, f)}</option>)}</optgroup>
            </select>
          </label>
        )}
        <span className="lab-grow" />
        <button className="lab-iconbtn" onClick={() => travel(-1)} disabled={!hv.past.length} aria-label={t('lab.x.undo')} title={t('lab.x.undo') + ' (Ctrl+Z)'}><L.Undo2 size={17} /></button>
        <button className="lab-iconbtn" onClick={() => travel(1)} disabled={!hv.future.length} aria-label={t('lab.x.redo')} title={t('lab.x.redo') + ' (Ctrl+Y)'}><L.Redo2 size={17} /></button>
        {allowSave && !phone && <button className="btn ghost sm" onClick={save} disabled={!nodes.length}><L.Save size={15} /> {t('lab.x.save')}</button>}
        <button className="btn sm lab-runbtn" onClick={run} disabled={!nodes.length} aria-label={t('lab.x.run')}><L.Play size={15} />{!phone && ' ' + t('lab.x.run')}</button>
        <div className="lab-menuwrap">
          <button className="lab-iconbtn" onClick={() => { setMenu(m => !m); if (!menu && allowSave && saved === null) refreshSaved() }} aria-expanded={menu} aria-haspopup="menu" aria-label={t('lab.x.more2')}><L.Ellipsis size={18} /></button>
          {menu && (
            <div className="lab-menu" role="menu">
              {phone && allowSave && <button role="menuitem" onClick={save} disabled={!nodes.length}><L.Save size={15} /> {t('lab.x.save')}</button>}
              <button role="menuitem" onClick={fresh}><L.FilePlus2 size={15} /> {t('lab.x.new')}</button>
              <button role="menuitem" onClick={doExport} disabled={!nodes.length}><L.Download size={15} /> {t('lab.x.export')}</button>
              <button role="menuitem" onClick={() => fileIn.current?.click()}><L.Upload size={15} /> {t('lab.x.import')}</button>
              <button role="menuitem" onClick={clear} disabled={!nodes.length}><L.Trash2 size={15} /> {t('lab.clear')}</button>
              {allowEx && <>
                <p className="lab-menuh">{t('lab.x.examples')}</p>
                {EXAMPLES.map(x => <button key={x.id} role="menuitem" className={x.id === exId ? 'on' : ''} onClick={() => load(x)}><Ico n={LAB_FIELDS.find(f => f.id === x.field)?.icon || 'FlaskConical'} size={15} /> {exText(t, x, 't')}</button>)}
              </>}
              {allowSave && <>
                <p className="lab-menuh">{t('lab.x.saved')}</p>
                {!lid && <p className="note lab-menunote">{t('lab.x.loginToSave')}</p>}
                {lid && saved === null && <p className="note lab-menunote">{t('lab.ai.thinking')}</p>}
                {lid && saved?.length === 0 && <p className="note lab-menunote">{t('lab.x.none')}</p>}
                {saved?.map(s => (
                  <div key={s.id} className={'lab-saved' + (s.id === expId ? ' on' : '')}>
                    <button className="lab-savedopen" onClick={() => openSaved(s.id)}><b>{s.title}</b><small>{t('lab.x.parts', { n: s.parts })}, {t.date(s.updated_at)}</small></button>
                    <button className="lab-iconbtn" onClick={() => delSaved(s.id)} aria-label={t('lab.x.delete') + ': ' + s.title}><L.Trash2 size={14} /></button>
                  </div>
                ))}
              </>}
            </div>
          )}
        </div>
        <input ref={fileIn} type="file" accept="application/json,.json" hidden onChange={e => { doImport(e.target.files?.[0]); e.target.value = '' }} />
      </header>
      {menu && <div className="lab-scrim" onClick={() => setMenu(false)} aria-hidden="true" />}

      <div className="lab-main">
        {!phone && libOpen && <aside className="lab-lib" aria-label={t('lab.x.library')}>{library}</aside>}

        <div className="lab-canvas" ref={wrap} onDrop={onDrop} onDragOver={e => { e.preventDefault(); e.dataTransfer.dropEffect = 'move' }}>
          <ReactFlow
            nodes={shownNodes} edges={shownEdges} onNodesChange={onNodesChangeH} onEdgesChange={onEdgesChangeH} onConnect={onConnect}
            onNodeDragStart={() => record()} onNodeClick={() => { if (!phone) setTab('inspect') }}
            onNodeDoubleClick={(e, n) => { setNodes(ns => ns.map(x => ({ ...x, selected: x.id === n.id }))); openTab('inspect'); setLabelFocus(Date.now()) }}
            onEdgeDoubleClick={(e, ed) => setEdgeEdit({ id: ed.id, value: ed.label || '' })}
            nodeTypes={nodeTypes} edgeTypes={edgeTypes} connectionMode={ConnectionMode.Loose} fitView fitViewOptions={FIT}
            minZoom={0.2} maxZoom={2.5} deleteKeyCode={['Backspace', 'Delete']} multiSelectionKeyCode={['Meta', 'Control', 'Shift']} selectionKeyCode="Shift"
            proOptions={{ hideAttribution: true }}
          >
            <Background gap={22} size={1.2} />
            <Controls showInteractive={false} position="bottom-left" />
            {nodes.length > 0 && !phone && <MiniMap position="bottom-right" style={{ width: 160, height: 108 }} pannable zoomable ariaLabel={t('lab.x.minimap')} nodeBorderRadius={6} />}
          </ReactFlow>
          {!nodes.length && (
            <div className="lab-start">
              <div className="lab-startcard">
                <b>{t('lab.x.startT')}</b>
                <p>{t('lab.x.startB')}</p>
                {allowEx && <div className="lab-starters">
                  {STARTERS.map(id => { const x = exampleById(id); return x && (
                    <button key={id} onClick={() => load(x)}><Ico n={LAB_FIELDS.find(f => f.id === x.field)?.icon} size={18} /><span><b>{exText(t, x, 't')}</b><small>{fieldShort(t, x.field)}</small></span></button>) })}
                </div>}
                {phone && <button className="btn ghost sm" onClick={() => openTab('lib')}><L.Plus size={15} /> {t('lab.addPart')}</button>}
              </div>
            </div>
          )}
          {edgeEdit && (
            <form className="lab-edit" onSubmit={e => { e.preventDefault(); record(); setEdges(es => es.map(x => (x.id === edgeEdit.id ? { ...x, label: edgeEdit.value.trim().slice(0, 40) || undefined } : x))); setEdgeEdit(null) }}>
              <label><span>{t('lab.x.wireLabel')}</span>
                <input autoFocus value={edgeEdit.value} maxLength={40} placeholder={t('lab.x.wirePh')} onChange={e => setEdgeEdit(s => ({ ...s, value: e.target.value }))} onKeyDown={e => { if (e.key === 'Escape') setEdgeEdit(null) }} />
              </label>
              <button className="btn sm">{t('lab.x.save')}</button>
              <button type="button" className="lab-iconbtn" onClick={() => setEdgeEdit(null)} aria-label={t('lab.x.close')}><L.X size={16} /></button>
            </form>
          )}
        </div>

        <section className={'lab-panel' + (phone ? ' lab-sheet' : '')} aria-label={t('lab.liveRun')}>
          {phone && <button className="lab-grab" onClick={() => setSheet(s => !s)} aria-label={t('lab.x.sheet')} aria-expanded={sheet}><i /></button>}
          <div className="lab-tabs" role="tablist">
            {tabs.map(([k, key, icon]) => (
              <button key={k} role="tab" aria-selected={curTab === k && (!phone || sheet)} className={curTab === k && (!phone || sheet) ? 'on' : ''} onClick={() => { if (phone && sheet && curTab === k) setSheet(false); else openTab(k) }}>
                <Ico n={icon} size={15} /><span>{t(key)}</span>{k === 'ai' && aiOff && <i className="lab-offdot" aria-hidden="true" />}
              </button>
            ))}
          </div>
          {(!phone || sheet) && <div className="lab-panelbody" role="tabpanel">{panel}</div>}
        </section>
      </div>
    </div>
  )
}

function LibraryPanel({ palField, setPalField, recent, onAdd }) {
  const t = useT()
  const [search, setSearch] = useState('')
  const [shut, setShut] = useState({})
  const term = search.trim().toLowerCase()
  const items = useMemo(() => CATALOG.filter(e => (term ? searchText(e, t).includes(term) : palField === 'all' || e.field === palField)), [term, palField, t])
  const groups = useMemo(() => {
    if (term || palField !== 'all') return [{ id: term ? 'hits' : palField, items }]
    return [...LAB_FIELDS.map(f => f.id), ...MORE_FIELDS].map(f => ({ id: f, items: items.filter(e => e.field === f) })).filter(g => g.items.length)
  }, [items, term, palField])
  const row = e => (
    <button key={e.id} className={`lab-item f-${e.field}`} draggable onDragStart={ev => { ev.dataTransfer.setData('application/x-cv-cat', e.id); ev.dataTransfer.effectAllowed = 'move' }}
      onClick={() => onAdd(e)} title={t('lab.addX', { x: typeName(e, t) })}>
      <span className="lab-itemic"><Ico n={e.icon} size={17} /></span>
      <span className="lab-itemtx"><b>{typeName(e, t)}</b><small>{pick(e.desc, t.lang)}</small></span>
      {e.type === 'item' && <span className="lab-tag" title={t('lab.x.conceptTip')}>{t('lab.x.concept')}</span>}
    </button>
  )
  return (
    <div className="lab-libin">
      <label className="lab-search"><L.Search size={15} /><input value={search} onChange={e => setSearch(e.target.value)} placeholder={t('lab.searchParts')} aria-label={t('lab.searchParts')} />
        {search && <button onClick={() => setSearch('')} aria-label={t('lab.x.close')}><L.X size={14} /></button>}</label>
      <div className="lab-chips" role="group" aria-label={t('lab.x.field')}>
        {[{ id: 'all' }, ...LAB_FIELDS, ...MORE_FIELDS.map(id => ({ id }))].map(f => (
          <button key={f.id} className={'lab-chip f-' + f.id + (palField === f.id ? ' on' : '')} aria-pressed={palField === f.id} onClick={() => { setPalField(f.id); setSearch('') }}>
            {f.icon && <Ico n={f.icon} size={13} />}{f.id === 'all' ? t('lab.all') : fieldShort(t, f.id)}
          </button>
        ))}
      </div>
      <div className="lab-scroll">
        {!term && recent.length > 0 && (
          <div className="lab-group"><p className="lab-ghead static">{t('lab.x.recent')}</p>{recent.map(id => CAT_BY_ID[id] && row(CAT_BY_ID[id]))}</div>
        )}
        {groups.map(g => {
          const head = !term && palField === 'all'
          const closed = head && shut[g.id]
          return (
            <div key={g.id} className="lab-group">
              {head && <button className="lab-ghead" onClick={() => setShut(s => ({ ...s, [g.id]: !s[g.id] }))} aria-expanded={!closed}>
                {closed ? <L.ChevronRight size={14} /> : <L.ChevronDown size={14} />}<span>{fieldLabel(t, g.id)}</span><em>{g.items.length}</em></button>}
              {!closed && g.items.map(row)}
            </div>
          )
        })}
        {!items.length && <p className="note lab-pad">{t('lab.noMatch')}</p>}
        <p className="note lab-pad">{t('lab.x.count', { n: CAT_COUNT })}. {t('lab.x.conceptTip')}: <span className="lab-tag">{t('lab.x.concept')}</span></p>
      </div>
    </div>
  )
}

function Explanation({ d }) {
  const t = useT()
  return (
    <>
      <p className="kicker" style={{ marginTop: 0 }}>{t('lab.explanation')}</p>
      {t.lang !== 'en' && <p className="note">{t('lab.explainEn')}</p>}
      {d.summary && <p>{d.summary}</p>}
      {d.numbers && Object.keys(d.numbers).length > 0 && (
        <table className="cv-table"><tbody>{Object.entries(d.numbers).map(([k, v]) => <tr key={k}><td>{k}</td><td className="lab-mono"><b>{String(v)}</b></td></tr>)}</tbody></table>
      )}
      {d.steps?.length > 0 && <ol className="cv-steps">{d.steps.map((s, k) => <li key={k}>{s}</li>)}</ol>}
      {d.what_if?.length > 0 && (<><p className="kicker">{t('lab.whatIf')}</p><ul className="cv-steps">{d.what_if.map((s, k) => <li key={k}>{s}</li>)}</ul></>)}
      {d.warnings?.length > 0 && d.warnings.map((w, k) => <p key={k} className="cv-warn"><L.CircleAlert size={16} /> {w}</p>)}
      <p className="note">{d.source === 'llm' ? t('lab.srcLlm') : t('lab.srcSim')}</p>
    </>
  )
}

// number with a unit picker (ohm, kohm, Mohm ...); the stored value stays in the solver's base unit
function NumUnit({ value, units, onChange, min, step, label }) {
  const v = Number(value) || 0
  const best = [...units].reverse().find(([, s]) => Math.abs(v) >= s) || units[0]
  const [u, setU] = useState(best[0])
  const scale = (units.find(x => x[0] === u) || best)[1]
  return (
    <span className="lab-numunit">
      <input type="number" value={+(v / scale).toPrecision(6)} min={min != null ? min / scale : undefined} step={step ? Math.max(step / scale, 0.001) : 'any'} aria-label={label}
        onChange={e => onChange(e.target.value === '' ? '' : +e.target.value * scale)} />
      <select value={u} onChange={e => setU(e.target.value)} aria-label={label}>{units.map(([n]) => <option key={n} value={n}>{n}</option>)}</select>
    </span>
  )
}

const SKIP = new Set(['ref', 'field', 'group', 'preset'])

function Inspector({ node, onParam, onParams, onLabel, onRemove, focusKey }) {
  const t = useT()
  const def = PARTS[node.data.type], p = node.data.params
  const e = entryOf(node.data)
  const concept = node.data.type === 'item'
  const lab = useRef(null)
  useEffect(() => { if (focusKey && lab.current) { lab.current.focus(); lab.current.select() } }, [focusKey])
  const props = concept ? Object.entries(p).filter(([k]) => !SKIP.has(k)) : []
  // which preset matches the current values (solver parts) or was chosen (concept parts)
  const activePreset = e?.presets.findIndex(([, pp]) => (concept ? p.preset != null && e.presets[p.preset] && e.presets[p.preset][1] === pp : Object.entries(pp).every(([k, v]) => p[k] === v)))
  return (
    <div className="lab-insp">
      <div className="lab-insphead">
        <span className={`lab-itemic f-${nodeField(node.data)}`}><Ico n={e?.icon || 'Layers'} size={18} /></span>
        <span className="lab-itemtx"><b>{e ? typeName(e, t) : partLabel(t, node.data.type)}</b>{e && <small>{pick(e.desc, t.lang)}</small>}</span>
        <button className="lab-iconbtn" onClick={() => onRemove(node.id)} aria-label={t('lab.remove')} title={t('lab.remove')}><L.Trash2 size={16} /></button>
      </div>
      <label className="lab-fieldrow"><span>{t('lab.x.label')}</span><input ref={lab} value={node.data.label || ''} maxLength={60} placeholder={t('lab.x.labelPh')} onChange={ev => onLabel(node.id, ev.target.value)} aria-label={t('lab.x.renameAria')} /></label>
      {e?.presets.length > 0 && (
        <div className="lab-fieldrow"><span>{t('lab.x.presets')}</span>
          <div className="lab-presets">{e.presets.map(([l, pp], k) => (
            <button key={k} className={k === activePreset ? 'on' : ''} onClick={() => onParams(node.id, concept ? { ...pp, preset: k } : pp)}>{pick(l, t.lang)}</button>
          ))}</div>
        </div>
      )}
      {concept && (
        <>
          {props.length > 0 && <div className="lab-fieldrow"><span>{t('lab.x.props2')}</span>
            <div className="lab-propgrid">{props.map(([k, v]) => (
              <label key={k}><small>{k}</small>
                {typeof v === 'number' ? <input type="number" value={v} step="any" onChange={ev => onParam(node.id, k, ev.target.value === '' ? 0 : +ev.target.value)} />
                  : typeof v === 'boolean' ? <input type="checkbox" checked={v} onChange={ev => onParam(node.id, k, ev.target.checked)} />
                    : <input value={String(v)} maxLength={60} onChange={ev => onParam(node.id, k, ev.target.value)} />}
              </label>))}</div></div>}
          <p className="lab-cnote"><L.Info size={14} /> {t('lab.x.conceptNote')}</p>
        </>
      )}
      {!concept && def.params.length > 0 && (
        <div className="lab-fieldrow"><span>{t('lab.x.props2')}</span>
          <div className="cv-form">
            {def.params.map(x => (
              <label key={x.k} className={x.type === 'bool' ? 'cv-bool' : ''}>
                {x.type === 'bool' ? (
                  <><input type="checkbox" checked={!!p[x.k]} onChange={ev => onParam(node.id, x.k, ev.target.checked)} /> <span>{paramLabel(t, node.data.type, x)}</span></>
                ) : (
                  <>
                    <span>{paramLabel(t, node.data.type, x)}{x.unit && !UNITS[x.unit] ? ` (${x.unit})` : ''}</span>
                    {x.type === 'num' && UNITS[x.unit] && <NumUnit key={node.id + x.k} value={p[x.k]} units={UNITS[x.unit]} min={x.min} step={x.step} label={paramLabel(t, node.data.type, x)} onChange={v => onParam(node.id, x.k, v)} />}
                    {x.type === 'num' && !UNITS[x.unit] && (
                      <span className="cv-numrow">
                        {x.max - x.min <= 1000 && <input type="range" min={x.min} max={x.max} step={x.step} value={p[x.k]} onChange={ev => onParam(node.id, x.k, +ev.target.value)} aria-label={paramLabel(t, node.data.type, x)} />}
                        <input type="number" min={x.min} max={x.max} step={x.step} value={p[x.k]} onChange={ev => onParam(node.id, x.k, ev.target.value === '' ? '' : +ev.target.value)} />
                      </span>
                    )}
                    {x.type === 'sel' && <select value={p[x.k]} onChange={ev => onParam(node.id, x.k, ev.target.value)}>{x.options.map(o => <option key={o} value={o}>{SEL_LABELS[x.k] ? SEL_LABELS[x.k](o, t) : optLabel(t, o)}</option>)}</select>}
                    {x.type === 'txt' && <input value={p[x.k]} onChange={ev => onParam(node.id, x.k, ev.target.value)} spellCheck={false} />}
                    {x.type === 'date' && <input type="date" value={p[x.k]} onChange={ev => onParam(node.id, x.k, ev.target.value)} />}
                  </>
                )}
              </label>
            ))}
          </div>
        </div>
      )}
      {!concept && !def.params.length && <p className="note">{t('lab.noSettings')}</p>}
    </div>
  )
}
