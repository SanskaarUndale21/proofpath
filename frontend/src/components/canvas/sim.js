// Deterministic simulators. Run in the browser, no network, cheap enough for low end phones.
// simulate(graph, field, t) -> { field, error?, steps: [{ label, focus?, nv?, ev? , ...}], metrics, warnings, notes }
// t is the translator from useT(); every line shown to the learner goes through it (lab.s.* keys). Default English.
// nv: per node view { badge, level 0..1, tone: ok|warn|bad|on|off }; ev: per edge flow speed 0..1
import { ACIDS, BASES, CLAIMS, PARTS, amp, fmt, ohm, rs, partLabel, optLabel, colourName, claimLabel, claimFrom } from './library'
import { makeT } from '@/lib/i18n'

const EN = makeT('en')
let L = EN // current translator, set by simulate() for the duration of one synchronous run

export function fieldsIn(nodes) {
  const c = {}
  for (const n of nodes) { const f = PARTS[n.type]?.field; if (f) c[f] = (c[f] || 0) + 1 }
  return Object.keys(c).sort((a, b) => c[b] - c[a])
}

export function simulate(graph, field, t) {
  L = t || EN
  const nodes = graph.nodes.filter(n => PARTS[n.type]?.field === field)
  const ids = new Set(nodes.map(n => n.id))
  const edges = graph.edges.filter(e => ids.has(e.source) && ids.has(e.target))
  const g = { nodes, edges, byId: Object.fromEntries(nodes.map(n => [n.id, n])) }
  const fn = SIMS[field]
  if (!fn || !nodes.length) return { field, error: L('lab.s.noParts'), steps: [], metrics: {}, warnings: [], notes: [] }
  try {
    const r = fn(g)
    return { field, warnings: [], notes: [], metrics: {}, ...r, steps: r.steps?.length ? r.steps : [{ label: r.error || L('lab.s.nothing') }] }
  } catch (err) {
    return { field, error: L('lab.s.cantRun', { e: err.message }), steps: [{ label: L('lab.s.cantRunShort') }], metrics: {}, warnings: [], notes: [] }
  }
}

// ---------- helpers ----------
const of = (g, type) => g.nodes.filter(n => n.type === type)
const one = (g, type) => of(g, type)[0]
// value source wired into target, else any node of that type
function feed(g, targetId, type) {
  const e = g.edges.find(e => (e.target === targetId && g.byId[e.source]?.type === type) || (e.source === targetId && g.byId[e.target]?.type === type))
  if (e) return g.byId[e.target === targetId ? e.source : e.target]
  return one(g, type)
}
const into = (g, id) => g.edges.filter(e => e.target === id).map(e => e.id)
function flowTo(g, id, speed = 0.6) { const ev = {}; for (const e of into(g, id)) ev[e] = speed; return ev }
const clamp = (x, a, b) => Math.max(a, Math.min(b, x))
function sampleN(n, max) { if (n <= max) return [...Array(n).keys()]; const out = []; for (let i = 0; i < max; i++) out.push(Math.round(i * (n - 1) / (max - 1))); return out }

// ---------- linear solver (Gaussian elimination, partial pivot) ----------
export function solveLinear(A, b) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]])
  for (let c = 0; c < n; c++) {
    let p = c
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r
    if (Math.abs(M[p][c]) < 1e-15) continue
    ;[M[c], M[p]] = [M[p], M[c]]
    for (let r = 0; r < n; r++) {
      if (r === c) continue
      const f = M[r][c] / M[c][c]
      if (f) for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]
    }
  }
  return M.map((r, i) => (Math.abs(r[i]) < 1e-15 ? 0 : r[n] / r[i]))
}

// ---------- electronics: nodal analysis ----------
export const R_INT = 0.05, R_LED = 0.1, R_METER = 0.001, G_MIN = 1e-9
const VF = { red: 2, green: 2.2, yellow: 2.1, blue: 3, white: 3 }

function netlist(g) {
  const parent = {}
  const find = x => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x] } return x }
  const add = x => { if (!(x in parent)) parent[x] = x }
  const union = (a, b) => { add(a); add(b); parent[find(a)] = find(b) }
  const term = (id, h) => `${id}:${h}`
  const wired = new Set()
  for (const n of g.nodes) for (const h of PARTS[n.type].handles) add(term(n.id, h.id))
  for (const e of g.edges) {
    const a = term(e.source, e.sourceHandle), b = term(e.target, e.targetHandle)
    union(a, b); wired.add(a); wired.add(b)
  }
  const bat = one(g, 'battery')
  const notes = []
  if (bat) {
    const neg = term(bat.id, 'n')
    for (const gr of of(g, 'ground')) union(term(gr.id, 'g'), neg)
    // friendly rule: a part whose right side is left open returns to the battery minus side
    let auto = 0
    for (const n of g.nodes) {
      if (['battery', 'ground', 'voltmeter'].includes(n.type)) continue
      const t = term(n.id, 'b')
      if (t in parent && !wired.has(t) && wired.has(term(n.id, 'a'))) { union(t, neg); auto++ }
    }
    if (auto) notes.push(L('lab.s.autoClose'))
  }
  return { find, term, bat, notes }
}

export function solveCircuit(g, opts = {}) {
  const { find, term, bat, notes } = netlist(g)
  if (!bat) return { error: L('lab.s.needBattery') }
  const ref = find(term(bat.id, 'n'))
  const idx = {}
  let N = 0
  for (const n of g.nodes) for (const h of PARTS[n.type].handles) {
    const r = find(term(n.id, h.id))
    if (r !== ref && !(r in idx)) idx[r] = N++
  }
  const at = (id, h) => { const r = find(term(id, h)); return r === ref ? -1 : idx[r] }
  const led = {}
  for (const n of of(g, 'led')) led[n.id] = opts.ledOn?.[n.id] ?? true
  const capV = opts.capV || {}
  let V = []
  for (let iter = 0; iter < 12; iter++) {
    const G = Array.from({ length: N }, () => Array(N).fill(0)), I = Array(N).fill(0)
    for (let i = 0; i < N; i++) G[i][i] += G_MIN
    const cond = (a, b, gg) => { if (a >= 0) G[a][a] += gg; if (b >= 0) G[b][b] += gg; if (a >= 0 && b >= 0) { G[a][b] -= gg; G[b][a] -= gg } }
    const inj = (a, b, s) => { if (a >= 0) I[a] += s; if (b >= 0) I[b] -= s } // pushes s amps into a, out of b
    for (const n of g.nodes) {
      const p = n.params, a = at(n.id, 'a'), b = at(n.id, 'b')
      switch (n.type) {
        case 'battery': { const pp = at(n.id, 'p'), nn = at(n.id, 'n'); cond(pp, nn, 1 / R_INT); inj(pp, nn, (+p.volts || 0) / R_INT); break }
        case 'resistor': cond(a, b, 1 / Math.max(+p.ohms || 1, 1e-3)); break
        case 'ammeter': cond(a, b, 1 / R_METER); break
        case 'switch': if (p.closed) cond(a, b, 1 / R_METER); break
        case 'led': if (led[n.id]) { const gg = 1 / R_LED; cond(a, b, gg); inj(a, b, (+p.vf || VF[p.color] || 2) * gg) } break
        case 'capacitor': if (opts.dt) { const gg = (+p.uF || 1) * 1e-6 / opts.dt; cond(a, b, gg); inj(a, b, gg * (capV[n.id] || 0)) } break
        default: break
      }
    }
    V = solveLinear(G, I)
    const v = (id, h) => { const k = at(id, h); return k < 0 ? 0 : V[k] }
    let changed = false
    for (const n of of(g, 'led')) {
      const d = v(n.id, 'a') - v(n.id, 'b'), vf = +n.params.vf || 2
      const cur = led[n.id] ? (d - vf) / R_LED : 0
      if (led[n.id] && cur < 0) { led[n.id] = false; changed = true }
      else if (!led[n.id] && d > vf + 1e-6) { led[n.id] = true; changed = true }
    }
    if (!changed) break
  }
  const v = (id, h) => { const k = at(id, h); return k < 0 ? 0 : V[k] }
  const parts = {}
  for (const n of g.nodes) {
    const p = n.params
    let dv = v(n.id, 'a') - v(n.id, 'b'), i = 0
    switch (n.type) {
      case 'battery': dv = v(n.id, 'p') - v(n.id, 'n'); i = ((+p.volts || 0) - dv) / R_INT; break
      case 'resistor': i = dv / Math.max(+p.ohms || 1, 1e-3); break
      case 'ammeter': i = dv / R_METER; break
      case 'switch': i = p.closed ? dv / R_METER : 0; break
      case 'led': i = led[n.id] ? (dv - (+p.vf || 2)) / R_LED : 0; break
      case 'capacitor': i = opts.dt ? (+p.uF || 1) * 1e-6 * (dv - (capV[n.id] || 0)) / opts.dt : 0; break
      case 'ground': dv = 0; break
      default: break
    }
    parts[n.id] = { v: dv, i, p: dv * i }
  }
  return { parts, notes, ledOn: led }
}

function circuitSteps(g) {
  const caps = of(g, 'capacitor')
  const warnings = [], notes = []
  const view = (sol) => {
    const nv = {}, ev = {}
    let imax = 0
    for (const [id, s] of Object.entries(sol.parts)) imax = Math.max(imax, Math.abs(s.i))
    for (const n of g.nodes) {
      const s = sol.parts[n.id]; if (!s) continue
      const t = n.type
      if (t === 'led') {
        const mA = s.i * 1000, max = +n.params.maxmA || 20
        nv[n.id] = { badge: `${fmt(mA, 1)} mA`, level: clamp(mA / max, 0, 1), tone: mA > max ? 'bad' : mA >= 1 ? 'on' : 'off' }
      } else if (t === 'voltmeter') nv[n.id] = { badge: `${fmt(s.v)} V` }
      else if (t === 'ammeter') nv[n.id] = { badge: amp(s.i) }
      else if (t === 'battery') nv[n.id] = { badge: amp(s.i) }
      else if (t === 'resistor') nv[n.id] = { badge: `${fmt(s.v)} V` }
      else if (t === 'capacitor') nv[n.id] = { badge: `${fmt(s.v)} V`, level: clamp(s.v / (+one(g, 'battery')?.params.volts || 1), 0, 1) }
      else if (t === 'switch') nv[n.id] = { badge: n.params.closed ? L('lab.on') : L('lab.off'), tone: n.params.closed ? 'on' : 'off' }
    }
    const cur = id => Math.abs(sol.parts[id]?.i || 0)
    for (const e of g.edges) {
      const ends = [e.source, e.target].map(id => g.byId[id]).filter(n => !['ground', 'voltmeter'].includes(n.type))
      const i = Math.max(0, ...ends.map(n => cur(n.id)))
      ev[e.id] = imax > 1e-6 && i > 1e-6 ? clamp(0.15 + 0.85 * i / Math.max(imax, 0.02), 0, 1) : 0
    }
    return { nv, ev }
  }
  if (caps.length) {
    const R = of(g, 'resistor').reduce((s, n) => s + (+n.params.ohms || 0), 0) || 100
    const C = caps.reduce((s, n) => s + (+n.params.uF || 0), 0) * 1e-6
    const tau = R * C, dt = (5 * tau) / 40
    let capV = {}, ledOn
    const steps = []
    const series = []
    for (let k = 0; k <= 40; k++) {
      const sol = k === 0 ? { parts: Object.fromEntries(g.nodes.map(n => [n.id, { v: 0, i: 0, p: 0 }])), notes: [] } : solveCircuit(g, { dt, capV, ledOn })
      if (sol.error) return { error: sol.error }
      if (k > 0) { capV = Object.fromEntries(caps.map(c => [c.id, sol.parts[c.id].v])); ledOn = sol.ledOn; if (sol.notes) notes.push(...sol.notes) }
      const c0 = caps[0], vc = sol.parts[c0.id].v, ic = sol.parts[c0.id].i
      series.push({ t: k * dt, v: vc, i: ic })
      steps.push({ ...view(sol), parts: sol.parts, focus: c0.id, t: k * dt, series: series.slice(), label: k === 0 ? L('lab.s.rcStart') : L('lab.s.rcStep', { t: fmt(k * dt * 1000, 1), v: fmt(vc), i: amp(ic) }) })
    }
    const last = steps[steps.length - 1]
    return { kind: 'rc', steps, notes: [...new Set(notes), L('lab.s.rcNote', { r: ohm(R), c: fmt(C * 1e6), tau: fmt(tau * 1000, 1) })], warnings, metrics: { tau, capV: last.parts[caps[0].id].v } }
  }
  const sol = solveCircuit(g)
  if (sol.error) return { error: sol.error }
  notes.push(...sol.notes)
  const { nv, ev } = view(sol)
  const bat = one(g, 'battery'), I = sol.parts[bat.id].i
  const order = loopOrder(g)
  const steps = [{ label: L('lab.s.dcStart', { v: fmt(+bat.params.volts), i: amp(I) }), focus: bat.id, nv, ev, parts: sol.parts }]
  for (const id of order) {
    const n = g.byId[id], s = sol.parts[id]
    const pl = partLabel(L, n.type)
    let label = L('lab.s.dcPart', { p: pl, v: fmt(s.v), i: amp(s.i) })
    if (n.type === 'resistor') label = L('lab.s.dcRes', { p: pl, r: ohm(+n.params.ohms), v: fmt(s.v), ohms: fmt(+n.params.ohms), i: amp(s.i), mw: fmt(s.p * 1000, 1) })
    if (n.type === 'led') label = s.i > 1e-4 ? L('lab.s.dcLedOn', { vf: fmt(+n.params.vf), i: amp(s.i), pct: String(Math.round(clamp(s.i * 1000 / (+n.params.maxmA || 20), 0, 1) * 100)) }) : L('lab.s.dcLedOff')
    if (n.type === 'switch') label = n.params.closed ? L('lab.s.swOn') : L('lab.s.swOff')
    if (n.type === 'ammeter') label = L('lab.s.amm', { i: amp(s.i) })
    if (n.type === 'voltmeter') label = L('lab.s.volt', { v: fmt(s.v) })
    steps.push({ label, focus: id, nv, ev, parts: sol.parts })
  }
  for (const n of of(g, 'led')) {
    const mA = sol.parts[n.id].i * 1000
    if (mA > (+n.params.maxmA || 20)) warnings.push(L('lab.s.ledHot', { ma: fmt(mA, 1), max: String(n.params.maxmA || 20) }))
  }
  if (Math.abs(I) > 2) warnings.push(L('lab.s.short', { i: amp(I) }))
  steps.push({ label: L('lab.s.dcDone', { i: amp(I), w: fmt(+bat.params.volts * I, 3) }), nv, ev, parts: sol.parts })
  const ledN = one(g, 'led')
  return { kind: 'dc', steps, notes, warnings, metrics: { current: I, ledmA: ledN ? sol.parts[ledN.id].i * 1000 : null } }
}

// walk parts from battery + side, through shared nets, to list them in loop order
function loopOrder(g) {
  const { find, term, bat } = netlist(g)
  const byNet = {}
  for (const n of g.nodes) for (const h of PARTS[n.type].handles) (byNet[find(term(n.id, h.id))] ||= []).push(n.id)
  const seen = new Set([bat.id]), out = []
  let q = [find(term(bat.id, 'p'))]
  const seenNet = new Set(q)
  while (q.length) {
    const net = q.shift()
    for (const id of byNet[net] || []) {
      if (seen.has(id)) continue
      seen.add(id); if (g.byId[id].type !== 'ground') out.push(id)
      for (const h of PARTS[g.byId[id].type].handles) { const nn = find(term(id, h.id)); if (!seenNet.has(nn)) { seenNet.add(nn); q.push(nn) } }
    }
  }
  for (const n of g.nodes) if (!seen.has(n.id) && n.type !== 'ground') out.push(n.id)
  return out
}

// ---------- logic gates ----------
function logicSteps(g) {
  const sw = of(g, 'switch')
  const inputOf = (id, h) => { const e = g.edges.find(e => (e.target === id && e.targetHandle === h) || (e.source === id && e.sourceHandle === h)); return e ? (e.target === id ? e.source : e.target) : null }
  const evalAll = state => {
    const val = {}
    const get = (id, depth = 0) => {
      if (id == null || depth > 30) return 0
      if (id in val) return val[id]
      const n = g.byId[id]
      let r = 0
      if (n.type === 'switch') r = state[id] ? 1 : 0
      else if (n.type === 'battery') r = 1
      else if (n.type === 'and') r = get(inputOf(id, 'i1'), depth + 1) & get(inputOf(id, 'i2'), depth + 1)
      else if (n.type === 'or') r = get(inputOf(id, 'i1'), depth + 1) | get(inputOf(id, 'i2'), depth + 1)
      else if (n.type === 'not') r = get(inputOf(id, 'i1'), depth + 1) ? 0 : 1
      else if (n.type === 'led' || n.type === 'resistor') r = get(inputOf(id, 'a'), depth + 1)
      val[id] = r
      return r
    }
    for (const n of g.nodes) get(n.id)
    return val
  }
  const k = Math.min(sw.length, 4)
  const rows = []
  for (let m = 0; m < 1 << k; m++) {
    const st = {}
    sw.forEach((s, i) => { st[s.id] = i < k ? !!(m >> (k - 1 - i) & 1) : !!s.params.closed })
    rows.push({ st, val: evalAll(st) })
  }
  const leds = of(g, 'led'), gates = g.nodes.filter(n => ['and', 'or', 'not'].includes(n.type))
  const now = sw.map(s => (s.params.closed ? 1 : 0)).join('')
  const steps = rows.map((r, i) => {
    const nv = {}, ev = {}
    for (const n of g.nodes) {
      if (n.type === 'led') nv[n.id] = { badge: r.val[n.id] ? L('lab.on') : L('lab.off'), level: r.val[n.id] ? 0.8 : 0, tone: r.val[n.id] ? 'on' : 'off' }
      else if (['switch', 'and', 'or', 'not'].includes(n.type)) nv[n.id] = { badge: String(r.val[n.id]), tone: r.val[n.id] ? 'on' : 'off' }
    }
    for (const e of g.edges) ev[e.id] = r.val[e.source] ? 0.7 : 0
    const ins = sw.slice(0, k).map(s => `${s.params.label || 'switch'} ${r.st[s.id] ? 1 : 0}`).join(', ')
    return { label: [L('lab.s.row', { n: String(i + 1), ins: sw.slice(0, k).map(s => (r.st[s.id] ? 1 : 0)).join(' ') }), gates.length ? gates.map(gt => L('lab.s.gives', { g: partLabel(L, gt.type), v: String(r.val[gt.id]) })).join('. ') + '.' : '', leds.length ? L('lab.s.ledState', { s: r.val[leds[0].id] ? L('lab.onL') : L('lab.offL') }) : ''].filter(Boolean).join(' '), nv, ev, row: i, ins }
  })
  return {
    kind: 'logic', steps,
    table: { inputs: sw.slice(0, k).map((s, i) => L('lab.s.inN', { x: String.fromCharCode(65 + i) })), outputs: [...gates.map(x => partLabel(L, x.type)), ...leds.map(() => 'LED')], rows: rows.map(r => ({ ins: sw.slice(0, k).map(s => (r.st[s.id] ? 1 : 0)), outs: [...gates.map(x => r.val[x.id]), ...leds.map(l => r.val[l.id])], now: sw.slice(0, k).map(s => (r.st[s.id] ? 1 : 0)).join('') === now.slice(0, k) })) },
    metrics: { ledOn: leds[0] ? evalAll(Object.fromEntries(sw.map(s => [s.id, !!s.params.closed])))[leds[0].id] : null },
    notes: [L('lab.s.logicNote')],
  }
}

function electronics(g) {
  if (g.nodes.some(n => ['and', 'or', 'not'].includes(n.type))) return logicSteps(g)
  return circuitSteps(g)
}

// ---------- electrical: AC chain ----------
function electrical(g) {
  const src = one(g, 'ac')
  if (!src) return { error: L('lab.s.needAc') }
  // order parts by walking wires from the source
  const order = [], seen = new Set([src.id])
  let q = [src.id]
  while (q.length) {
    const id = q.shift()
    for (const e of g.edges) {
      const o = e.source === id ? e.target : e.target === id ? e.source : null
      if (o && !seen.has(o)) { seen.add(o); order.push(o); q.push(o) }
    }
  }
  for (const n of g.nodes) if (!seen.has(n.id)) order.push(n.id)
  const tr = order.map(id => g.byId[id]).find(n => n.type === 'transformer')
  const motor = order.map(id => g.byId[id]).find(n => n.type === 'motor')
  const fuse = order.map(id => g.byId[id]).find(n => n.type === 'fuse')
  const ratio = tr ? (+tr.params.ns || 1) / (+tr.params.np || 1) : 1
  const Vp = +src.params.vrms || 0, Vs = Vp * ratio
  const R = motor ? Math.max(+motor.params.ohms || 1, 0.01) : Infinity
  const Is = motor ? Vs / R : 0, Ip = Is * ratio
  const fuseAfter = fuse && tr ? order.indexOf(fuse.id) > order.indexOf(tr.id) : true
  const If = fuse ? (fuseAfter ? Is : Ip) : 0
  const blows = fuse && If > (+fuse.params.amps || 1)
  const hz = +src.params.hz || 50, T = 1 / hz
  const steps = [], warnings = [], notes = []
  const N = 40
  let blown = false
  for (let k = 0; k <= N; k++) {
    const t = (2 * T * k) / N, s = Math.sin(2 * Math.PI * hz * t)
    if (blows && t >= T / 4) blown = true
    const on = !blown
    const vp = Vp * Math.SQRT2 * s, vs = on ? Vs * Math.SQRT2 * s : 0, i = on ? Is * Math.SQRT2 * s : 0
    const nv = {}, ev = {}
    if (motor) nv[motor.id] = { badge: on ? `${fmt(Is)} A` : L('lab.s.stopped'), level: on ? clamp(Vs / (+motor.params.ratedV || 1), 0, 1.5) : 0, tone: on ? (Vs > 1.1 * (+motor.params.ratedV || 1) ? 'warn' : 'on') : 'off', spin: on ? clamp(Vs / (+motor.params.ratedV || 1), 0, 2) : 0 }
    if (fuse) nv[fuse.id] = { badge: blown ? L('lab.s.blown') : L('lab.s.ok'), tone: blown ? 'bad' : 'ok' }
    if (tr) nv[tr.id] = { badge: L('lab.s.vOut', { v: fmt(Vs, 1) }) }
    nv[src.id] = { badge: L('lab.s.vNow', { v: fmt(vp, 0) }) }
    for (const e of g.edges) ev[e.id] = on && motor ? 0.3 + 0.7 * Math.abs(s) : 0
    steps.push({ t, vp, vs, i, blown, nv, ev, label: blown && k > 0 && steps[k - 1] && !steps[k - 1].blown ? L('lab.s.fuseMelts', { a: fmt(If), r: fmt(+fuse.params.amps) }) : L('lab.s.acStep', { t: fmt(t * 1000, 1), v: fmt(vp, 0), sec: tr ? L('lab.s.secondary', { v: fmt(vs, 1) }) : '', i: fmt(i, 2) }) })
  }
  if (tr) notes.push(L('lab.s.trNote', { vp: fmt(Vp), ns: String(tr.params.ns), np: String(tr.params.np), vs: fmt(Vs) }))
  if (motor) notes.push(L('lab.s.motorNote', { v: fmt(Vs), r: fmt(R), i: fmt(Is), w: fmt(Vs * Is, 1) }))
  if (motor && Vs > 1.1 * (+motor.params.ratedV || 1)) warnings.push(L('lab.s.motorHot', { v: fmt(Vs, 1), r: String(motor.params.ratedV) }))
  if (blows) warnings.push(L('lab.s.fuseBlows', { a: fmt(If), r: fmt(+fuse.params.amps) }))
  if (fuse && !blows && If > 0 && +fuse.params.amps > 3 * If) notes.push(L('lab.s.fuseHigh'))
  return { kind: 'ac', steps, notes, warnings, metrics: { Vs, Is, Ip, fuseA: If, blows, fuseAmps: fuse ? +fuse.params.amps : null } }
}

// ---------- chemistry: titration ----------
const KW = 1e-14
export function phAt(acid, base, vAdd, extraMl = 0) {
  const A = ACIDS[acid.kind] || ACIDS.HCl, B = BASES[base.kind] || BASES.NaOH
  const nA = (+acid.molar) * (+acid.ml) / 1000 * A.h
  const nB = (+base.molar) * vAdd / 1000 * B.oh
  const Vt = ((+acid.ml) + vAdd + extraMl) / 1000
  const d = nA - nB, eq = Math.abs(d) < 1e-12
  const fromH = h => -Math.log10(h)
  const strongMix = () => { const c = d / Vt; return fromH((c + Math.sqrt(c * c + 4 * KW)) / 2) }
  if (A.strong && B.strong) return strongMix()
  if (!A.strong && B.strong) {
    const Ka = A.Ka
    if (nB <= 1e-12) { const C = nA / Vt; return fromH((-Ka + Math.sqrt(Ka * Ka + 4 * Ka * C)) / 2) }
    if (eq) { const C = nA / Vt, oh = Math.sqrt((KW / Ka) * C); return 14 + Math.log10(oh) }
    if (d > 0) return -Math.log10(Ka) + Math.log10(nB / d)
    return strongMix()
  }
  if (A.strong && !B.strong) {
    const Kb = B.Kb
    if (eq) { const C = nA / Vt; return fromH(Math.sqrt((KW / Kb) * C)) }
    if (d > 0) return strongMix()
    return 14 - (-Math.log10(Kb) + Math.log10(nA / -d))
  }
  const pKa = -Math.log10(A.Ka), pKb = -Math.log10(B.Kb)
  if (nB <= 1e-12) { const C = nA / Vt; return fromH(Math.sqrt(A.Ka * C)) }
  if (eq) return 7 + (pKa - pKb) / 2
  if (d > 0) return pKa + Math.log10(nB / d)
  return 14 - (pKb + Math.log10(nA / -d))
}

export function indicatorColor(kind, pH) {
  // only theme colours: bad = red or pink, warn = orange or yellow, info = blue, ac = purple, ok = green
  if (kind === 'Phenolphthalein') return pH < 8.2 ? { c: 'none', name: 'colourless' } : pH < 10 ? { c: 'var(--bad)', a: 0.35, name: 'light pink' } : { c: 'var(--bad)', a: 0.7, name: 'pink' }
  if (kind === 'Methyl orange') return pH < 3.1 ? { c: 'var(--bad)', a: 0.7, name: 'red' } : pH < 4.4 ? { c: 'var(--warn)', a: 0.7, name: 'orange' } : { c: 'var(--warn)', a: 0.35, name: 'yellow' }
  if (kind === 'Litmus') return pH < 4.5 ? { c: 'var(--bad)', a: 0.6, name: 'red' } : pH <= 8.3 ? { c: 'var(--ac)', a: 0.5, name: 'purple' } : { c: 'var(--info)', a: 0.6, name: 'blue' }
  return pH < 3 ? { c: 'var(--bad)', a: 0.7, name: 'red' } : pH < 6 ? { c: 'var(--warn)', a: 0.6, name: 'orange to yellow' } : pH < 8 ? { c: 'var(--ok)', a: 0.55, name: 'green' } : pH < 11 ? { c: 'var(--info)', a: 0.55, name: 'blue' } : { c: 'var(--ac)', a: 0.65, name: 'violet' }
}

function chemistry(g) {
  const acidN = one(g, 'acid'), baseN = one(g, 'base')
  if (!acidN || !baseN) return { error: L('lab.s.needAcidBase') }
  const acid = acidN.params, base = baseN.params
  const water = of(g, 'water').reduce((s, n) => s + (+n.params.ml || 0), 0)
  const ind = one(g, 'indicator')?.params.kind || null
  const heatN = one(g, 'heat'), T0 = heatN ? +heatN.params.startC : 25
  const A = ACIDS[acid.kind] || ACIDS.HCl, B = BASES[base.kind] || BASES.NaOH
  const nA = acid.molar * acid.ml / 1000 * A.h
  const perMl = base.molar / 1000 * B.oh
  const vEq = perMl > 0 ? nA / perMl : Infinity
  const vMax = +base.ml
  const dH = A.strong && B.strong ? 57.1 : 55.2
  const N = 30
  const curve = []
  for (let k = 0; k <= 120; k++) { const v = (vMax * k) / 120; curve.push([v, phAt(acid, base, v, water)]) }
  const beaker = one(g, 'beaker')
  const steps = []
  let lastColor = null
  const vols = [...Array(N + 1).keys()].map(k => (vMax * k) / N)
  if (vEq > 0 && vEq < vMax && !vols.some(v => Math.abs(v - vEq) < 1e-9)) { vols.push(vEq); vols.sort((a, b) => a - b) }
  for (const v of vols) {
    const pH = phAt(acid, base, v, water)
    const nB = perMl * v
    const reacted = Math.min(nA, nB)
    const totalMl = +acid.ml + v + water
    const q = reacted * dH * 1000 // J
    const T = T0 + q / (totalMl * 4.18)
    const col = ind ? indicatorColor(ind, pH) : null
    let label = L('lab.s.titAdded', { v: fmt(v, 1), b: base.kind, ph: fmt(pH, 2) })
    if (v === 0) label = L('lab.s.titStart', { ml: fmt(acid.ml), m: fmt(acid.molar), a: acid.kind, mmol: fmt(nA * 1000, 3), ph: fmt(pH, 2) })
    else if (Math.abs(v - vEq) < 1e-9) label = L('lab.s.titEq', { v: fmt(v, 2), ph: fmt(pH, 2) })
    else if (nB < nA) label += ' ' + L('lab.s.titLeft', { mmol: fmt((nA - nB) * 1000, 3) })
    else label += ' ' + L('lab.s.titExtra', { mmol: fmt((nB - nA) * 1000, 3) })
    if (col && lastColor && col.name !== lastColor) label += ' ' + L('lab.s.titTurns', { ind: L.lang === 'en' ? ind.toLowerCase() : optLabel(L, ind), c: colourName(L, col.name) })
    lastColor = col?.name
    const nv = { [acidN.id]: { badge: nB < nA ? L('lab.s.mmolLeft', { v: fmt((nA - nB) * 1000, 2) }) : L('lab.s.usedUp') }, [baseN.id]: { badge: L('lab.s.mlIn', { v: fmt(v, 1) }) } }
    if (beaker) nv[beaker.id] = { badge: `pH ${fmt(pH, 1)}`, tone: pH < 6.5 ? 'warn' : pH > 7.5 ? 'on' : 'ok' }
    if (heatN) nv[heatN.id] = { badge: `${fmt(T, 1)} C` }
    const ev = {}
    for (const e of g.edges) ev[e.id] = e.source === baseN.id && v > 0 ? 0.6 : 0
    steps.push({ v, pH, T, totalMl, nB, reacted, color: col, label, nv, ev, focus: beaker?.id || baseN.id })
  }
  const last = steps[steps.length - 1]
  const notes = [
    L('lab.s.reaction', { e: eqn(acid.kind, base.kind) }),
    L('lab.s.molesNote', { m: fmt(acid.molar), l: fmt(acid.ml / 1000, 4), h: A.h > 1 ? ` x ${A.h}` : '', mmol: fmt(nA * 1000, 3), v: Number.isFinite(vEq) ? fmt(vEq, 2) : '-' }),
    L('lab.s.heatNote', { dh: String(dH) }),
  ]
  if (!A.strong || !B.strong) notes.push(L('lab.s.weakNote'))
  const warnings = []
  if (vEq > vMax) warnings.push(L('lab.s.notEnoughBase', { need: fmt(vEq, 1), have: fmt(vMax) }))
  return { kind: 'titration', dH, steps, curve, vEq, vMax, ind, notes, warnings, metrics: { pH: last.pH, vEq, nA, T: last.T, dT: last.T - T0 } }
}
function eqn(a, b) {
  const salt = { HCl: 'Cl', HNO3: 'NO3', H2SO4: 'SO4', CH3COOH: 'CH3COO' }[a] || 'X'
  const cat = { NaOH: 'Na', KOH: 'K', 'Ca(OH)2': 'Ca', NH3: 'NH4' }[b] || 'M'
  if (b === 'NH3') return L('lab.s.eqnNh3', { a, s: `NH4${salt === 'SO4' ? ')2SO4' : salt}` })
  return L('lab.s.eqn', { a, b, s: `${cat}${salt === 'CH3COO' ? '(CH3COO)' : salt}` })
}

// ---------- physics: spring and mass ----------
function physics(g) {
  const m = one(g, 'mass'), sp = one(g, 'spring')
  if (!m) return { error: L('lab.s.needMass') }
  const gN = one(g, 'gravity'), gv = gN ? +gN.params.g : 9.81
  if (!sp) {
    const h = 2, tFall = Math.sqrt((2 * h) / Math.max(gv, 0.01))
    const steps = []
    for (let k = 0; k <= 30; k++) { const t = (tFall * k) / 30, y = 0.5 * gv * t * t; steps.push({ t, x: y, v: gv * t, label: L('lab.s.fallStep', { t: fmt(t, 2), y: fmt(y, 2), v: fmt(gv * t, 2) }), focus: m.id }) }
    return { kind: 'fall', steps, notes: [L('lab.s.fallNote1'), L('lab.s.fallNote2')], metrics: { tFall } }
  }
  const M = Math.max(+m.params.kg, 0.001), k = Math.max(+sp.params.k, 0.001)
  const w = Math.sqrt(k / M), T = (2 * Math.PI) / w
  const z = clamp((+sp.params.damp || 0) / 100, 0, 0.99), wd = w * Math.sqrt(1 - z * z)
  const A = (+m.params.pullCm || 0) / 100
  const stretch = (M * gv) / k
  const steps = [], N = 60
  for (let i = 0; i <= N; i++) {
    const t = (2 * T * i) / N
    const env = Math.exp(-z * w * t)
    const x = A * env * Math.cos(wd * t)
    const v = -A * env * (z * w * Math.cos(wd * t) + wd * Math.sin(wd * t))
    const KE = 0.5 * M * v * v, PE = 0.5 * k * x * x
    steps.push({ t, x, v, KE, PE, label: L(x >= 0 ? 'lab.s.springBelow' : 'lab.s.springAbove', { t: fmt(t, 2), d: fmt(Math.abs(x * 100), 1), v: fmt(Math.abs(v), 2) }), focus: m.id, nv: { [m.id]: { badge: `${x >= 0 ? '+' : ''}${fmt(x * 100, 1)} cm` }, [sp.id]: { badge: `${fmt(k * (stretch + x), 2)} N` } }, ev: Object.fromEntries(g.edges.map(e => [e.id, Math.abs(v) / Math.max(A * w, 1e-6) * 0.8])) })
  }
  return {
    kind: 'spring', steps, A, stretch, T,
    notes: [L('lab.s.periodNote', { m: fmt(M), k: fmt(k), t: fmt(T, 3) }), L('lab.s.gravNote', { cm: fmt(stretch * 100, 1) })],
    metrics: { T, f: 1 / T, stretch },
  }
}

// ---------- tiny expression language (no eval) ----------
const FUNCS = { sin: Math.sin, cos: Math.cos, tan: Math.tan, sqrt: Math.sqrt, abs: Math.abs, log: Math.log10, ln: Math.log, exp: Math.exp, floor: Math.floor, ceil: Math.ceil, round: Math.round, min: Math.min, max: Math.max, pow: Math.pow }
export function parseExpr(src) {
  const toks = []
  const re = /\s*(\d+\.?\d*|\.\d+|[A-Za-z_]\w*|==|!=|<=|>=|\*\*|"[^"]*"|'[^']*'|[-+*/%^()<>,!])/y
  let m, pos = 0
  src = String(src ?? '')
  while (pos < src.length) {
    re.lastIndex = pos
    m = re.exec(src)
    if (!m) { if (/^\s*$/.test(src.slice(pos))) break; throw new Error(L('lab.s.cannotRead', { s: src.slice(pos).trim() })) }
    toks.push(m[1]); pos = re.lastIndex
  }
  let i = 0
  const peek = () => toks[i], next = () => toks[i++]
  const expect = t => { if (next() !== t) throw new Error(L('lab.s.expected', { t })) }
  const or = () => { let l = and(); while (peek() === 'or') { next(); const r = and(), Lf = l; l = s => (Lf(s) || r(s)) ? 1 : 0 } return l }
  const and = () => { let l = not(); while (peek() === 'and') { next(); const r = not(), Lf = l; l = s => (Lf(s) && r(s)) ? 1 : 0 } return l }
  const not = () => { if (peek() === 'not' || peek() === '!') { next(); const e = not(); return s => (e(s) ? 0 : 1) } return cmp() }
  const cmp = () => {
    let l = sum()
    while (['==', '!=', '<', '>', '<=', '>='].includes(peek())) {
      const op = next(), r = sum(), Lf = l
      l = s => { const a = Lf(s), b = r(s); return +({ '==': a === b, '!=': a !== b, '<': a < b, '>': a > b, '<=': a <= b, '>=': a >= b })[op] }
    }
    return l
  }
  const sum = () => { let l = prod(); while (peek() === '+' || peek() === '-') { const op = next(), r = prod(), Lf = l; l = op === '+' ? s => Lf(s) + r(s) : s => Lf(s) - r(s) } return l }
  const prod = () => {
    let l = unary()
    while (['*', '/', '%'].includes(peek())) {
      const op = next(), r = unary(), Lf = l
      l = op === '*' ? s => Lf(s) * r(s) : op === '/' ? s => Lf(s) / r(s) : s => { const a = Lf(s), b = r(s); return ((a % b) + b) % b }
    }
    return l
  }
  const unary = () => { if (peek() === '-') { next(); const e = unary(); return s => -e(s) } if (peek() === '+') { next(); return unary() } return power() }
  const power = () => { const b = atom(); if (peek() === '^' || peek() === '**') { next(); const e = unary(); return s => Math.pow(b(s), e(s)) } return b }
  const atom = () => {
    const t = next()
    if (t == null) throw new Error(L('lab.s.endsSoon'))
    if (t === '(') { const e = or(); expect(')'); return e }
    if (/^[\d.]/.test(t)) { const v = parseFloat(t); return () => v }
    if (/^["']/.test(t)) { const v = t.slice(1, -1); return () => v }
    if (/^[A-Za-z_]/.test(t)) {
      if (peek() === '(') {
        next(); const args = []
        if (peek() !== ')') { args.push(or()); while (peek() === ',') { next(); args.push(or()) } }
        expect(')')
        const f = FUNCS[t]; if (!f) throw new Error(L('lab.s.unknownFn', { f: t }))
        return s => f(...args.map(a => a(s)))
      }
      if (t === 'pi') return () => Math.PI
      if (t === 'e' ) return s => ('e' in s ? s.e : Math.E)
      if (t === 'True' || t === 'true') return () => 1
      if (t === 'False' || t === 'false') return () => 0
      return s => { if (!(t in s)) throw new Error(L('lab.s.notSet', { v: t })); return s[t] }
    }
    throw new Error(L('lab.s.unexpected', { t }))
  }
  const fn = or()
  if (i < toks.length) throw new Error(L('lab.s.unexpected', { t: toks[i] }))
  return fn
}
export function evalExpr(src, scope) { return parseExpr(src)(scope) }

// ---------- coding: run blocks ----------
function coding(g) {
  const nextOf = (id, h) => { const e = g.edges.find(e => e.source === id && e.sourceHandle === h); return e ? e.target : null }
  const hasIn = new Set(g.edges.filter(e => e.targetHandle === 'in' || !e.targetHandle).map(e => e.target))
  const starts = g.nodes.filter(n => !hasIn.has(n.id))
  const start = starts.find(n => n.type === 'var') || starts[0] || g.nodes[0]
  // code listing
  const lines = [], lineOf = {}
  const list = (id, ind, guard = new Set()) => {
    while (id && !guard.has(id)) {
      guard.add(id)
      const n = g.byId[id], p = n.params, pad = '    '.repeat(ind)
      lineOf[id] = lines.length
      if (n.type === 'var') lines.push(`${pad}${p.name} = ${p.value}`)
      else if (n.type === 'add') lines.push(`${pad}${p.name} = ${p.name} + ${p.expr}`)
      else if (n.type === 'print') lines.push(`${pad}print(${p.expr})`)
      else if (n.type === 'loop') { lines.push(`${pad}for ${p.name} in range(${p.from}, ${+p.to + 1}):`); const b = nextOf(id, 'body'); if (b) list(b, ind + 1, guard); else lines.push(`${pad}    pass`) }
      else if (n.type === 'if') { lines.push(`${pad}if ${p.cond}:`); const b = nextOf(id, 'then'); if (b) list(b, ind + 1, guard); else lines.push(`${pad}    pass`) }
      id = nextOf(id, 'out')
    }
  }
  list(start.id, 0)
  const steps = [], vars = {}, out = []
  let budget = 400, error = null
  const snap = (id, label, changed) => {
    const nv = {}
    for (const [k, v] of Object.entries(vars)) { const n = g.nodes.find(n => (n.type === 'var' || n.type === 'add') && n.params.name === k); if (n) nv[n.id] = { badge: `${k} = ${show(v)}` } }
    nv[id] = { ...(nv[id] || {}), tone: 'on' }
    steps.push({ focus: id, line: lineOf[id], vars: { ...vars }, out: out.slice(), changed, label, nv, ev: flowTo(g, id) })
  }
  const run = (id, guard = 0) => {
    while (id) {
      if (--budget < 0) throw new Error(L('lab.s.budget'))
      const n = g.byId[id], p = n.params
      if (n.type === 'var') { vars[p.name] = evalExpr(p.value, vars); snap(id, L('lab.s.setVar', { n: p.name, v: show(vars[p.name]) }), p.name) }
      else if (n.type === 'add') { const add = evalExpr(p.expr, vars); const before = vars[p.name] ?? 0; vars[p.name] = before + add; snap(id, `${p.name} = ${show(before)} + ${show(add)} = ${show(vars[p.name])}.`, p.name) }
      else if (n.type === 'print') { const v = evalExpr(p.expr, vars); out.push(show(v)); snap(id, L('lab.s.printStep', { e: p.expr, v: show(v) })) }
      else if (n.type === 'loop') {
        const a = Math.round(evalExpr(String(p.from), vars)), b = Math.round(evalExpr(String(p.to), vars))
        const body = nextOf(id, 'body')
        if (b - a > 200) throw new Error(L('lab.s.loopLong'))
        for (let k = a; k <= b; k++) { vars[p.name] = k; snap(id, L('lab.s.loopRound', { n: p.name, k: String(k) }), p.name); if (body) run(body, guard + 1) }
        snap(id, L('lab.s.loopEnds', { n: p.name, b: String(b) }))
      } else if (n.type === 'if') {
        const c = evalExpr(p.cond, vars)
        snap(id, L(c ? 'lab.s.checkTrue' : 'lab.s.checkFalse', { c: p.cond }))
        const t = nextOf(id, 'then')
        if (c && t) run(t, guard + 1)
      }
      id = nextOf(id, 'out')
    }
  }
  try { run(start.id) } catch (err) { error = err.message }
  if (error) steps.push({ label: L('lab.s.err', { e: error }), vars: { ...vars }, out: out.slice(), error: true })
  else steps.push({ label: out.length ? L('lab.s.finished', { n: out.length }) : L('lab.s.finishedNone'), vars: { ...vars }, out: out.slice() })
  return { kind: 'code', steps, lines, warnings: error ? [error] : [], notes: [L('lab.s.codeNote')], metrics: { vars: { ...vars }, out } }
}
const show = v => (typeof v === 'number' ? fmt(v, 4) : JSON.stringify(v))

// ---------- maths: plot ----------
function maths(g) {
  const fx = one(g, 'fx')
  if (!fx) return { error: L('lab.s.needFx') }
  const plot = one(g, 'plot')
  const xmin = plot ? +plot.params.xmin : -6.28, xmax0 = plot ? +plot.params.xmax : 6.28
  const xmax = xmax0 > xmin ? xmax0 : xmin + 1
  const scope = {}
  for (const s of of(g, 'slider')) scope[s.params.name] = +s.params.value
  let f
  try { f = parseExpr(fx.params.expr) } catch (err) { return { error: L('lab.s.fxProblem', { e: err.message }) } }
  const pts = []
  for (let k = 0; k <= 200; k++) {
    const x = xmin + ((xmax - xmin) * k) / 200
    let y = NaN
    try { y = f({ ...scope, x }) } catch (err) { return { error: err.message } }
    pts.push([x, Number.isFinite(y) ? y : NaN])
  }
  const ys = pts.map(p => p[1]).filter(Number.isFinite)
  const ymax = Math.max(...ys), ymin = Math.min(...ys)
  let roots = 0
  for (let k = 1; k < pts.length; k++) if (Number.isFinite(pts[k][1]) && Number.isFinite(pts[k - 1][1]) && Math.sign(pts[k][1]) !== Math.sign(pts[k - 1][1])) roots++
  const steps = sampleN(201, 41).map(k => ({ upto: k, x: pts[k][0], y: pts[k][1], label: L('lab.s.plotStep', { x: fmt(pts[k][0], 2), y: fmt(pts[k][1], 3) }), focus: fx.id, nv: { [fx.id]: { badge: `f = ${fmt(pts[k][1], 2)}` } }, ev: Object.fromEntries(g.edges.map(e => [e.id, 0.5])) }))
  return { kind: 'plot', steps, pts, scope, notes: [Object.keys(scope).length ? L('lab.s.fxNoteWith', { e: fx.params.expr, v: Object.entries(scope).map(([k, v]) => `${k} = ${fmt(v)}`).join(', ') }) : L('lab.s.fxNote', { e: fx.params.expr }), L('lab.s.fxStats', { hi: fmt(ymax, 3), lo: fmt(ymin, 3), n: roots })], metrics: { ymax, ymin, roots } }
}

// ---------- AI: toy classifier ----------
function rng(seed) { return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }
function gauss(r) { return Math.sqrt(-2 * Math.log(r() || 1e-9)) * Math.cos(2 * Math.PI * r()) }
function ai(g) {
  const ds = one(g, 'dataset')
  if (!ds) return { error: L('lab.s.needData') }
  const sp = one(g, 'split'), md = one(g, 'model'), mt = one(g, 'metric')
  const rows = clamp(Math.round(+ds.params.rows || 200), 20, 2000), pos = clamp(+ds.params.posPct || 10, 1, 90) / 100
  const testPct = sp ? +sp.params.testPct : 25
  const signal = md ? +md.params.signal : 1, thr = md ? +md.params.threshold : 0.5
  const tree = md?.params.kind === 'Decision tree'
  const r = rng(42)
  const data = []
  for (let k = 0; k < rows; k++) {
    const y = r() < pos ? 1 : 0
    let z = (y ? 1 : -1) * signal + gauss(r) * 1.2 - 0.8
    let s = 1 / (1 + Math.exp(-z))
    if (tree) s = Math.round(s * 5) / 5
    data.push({ y, s })
  }
  const nTest = Math.max(4, Math.round((rows * testPct) / 100))
  const test = data.slice(rows - nTest)
  const cm = { tp: 0, fp: 0, tn: 0, fn: 0 }
  const steps = []
  const idx = sampleN(test.length, 40)
  let done = 0
  const label = ds.params.name || L('lab.s.rowsWord')
  steps.push({ cm: { ...cm }, seen: 0, label: L('lab.s.aiStart', { rows: String(rows), name: label.toLowerCase(), train: String(rows - nTest), test: String(nTest) }), nv: md ? { [md.id]: { badge: L('lab.s.learning') } } : {}, ev: Object.fromEntries(g.edges.map(e => [e.id, 0.5])) })
  for (const k of idx) {
    while (done <= k) {
      const t = test[done], p = t.s >= thr ? 1 : 0
      if (p && t.y) cm.tp++; else if (p && !t.y) cm.fp++; else if (!p && t.y) cm.fn++; else cm.tn++
      done++
    }
    const t = test[k], p = t.s >= thr ? 1 : 0
    const kind = L(p && t.y ? 'lab.s.kTp' : p ? 'lab.s.kFp' : t.y ? 'lab.s.kFn' : 'lab.s.kTn')
    const nv = {}
    if (mt) nv[mt.id] = { badge: `${fmt(metricOf(cm, mt.params.focus), 2)} ${optLabel(L, mt.params.focus)}` }
    if (md) nv[md.id] = { badge: L('lab.s.score', { v: fmt(t.s, 2) }) }
    steps.push({ cm: { ...cm }, seen: done, cur: t, label: L(p ? 'lab.s.rowAbove' : 'lab.s.rowBelow', { n: String(done), s: fmt(t.s, 2), thr: fmt(thr), truth: L(t.y ? 'lab.s.positive' : 'lab.s.negative'), kind }), nv, ev: flowTo(g, mt?.id || md?.id || ds.id) })
  }
  const acc = metricOf(cm, 'accuracy'), prec = metricOf(cm, 'precision'), rec = metricOf(cm, 'recall')
  const notes = [L('lab.s.aiNote1'), L('lab.s.aiNote2')]
  const warnings = []
  if (pos < 0.2 && acc > 0.8 && rec < 0.5) warnings.push(L('lab.s.accWarn', { a: fmt(acc * 100, 0), r: fmt(rec * 100, 0) }))
  return { kind: 'cm', steps, test, thr, notes, warnings, metrics: { accuracy: acc, precision: prec, recall: rec, ...cm } }
}
export function metricOf(cm, k) {
  const { tp, fp, tn, fn } = cm
  if (k === 'precision') return tp + fp ? tp / (tp + fp) : 0
  if (k === 'recall') return tp + fn ? tp / (tp + fn) : 0
  const n = tp + fp + tn + fn
  return n ? (tp + tn) / n : 0
}

// ---------- finance ----------
export function emiOf(P, annualPct, months) {
  const r = annualPct / 12 / 100
  if (months <= 0) return 0
  if (r === 0) return P / months
  const f = Math.pow(1 + r, months)
  return (P * r * f) / (f - 1)
}
function finance(g) {
  const emiN = one(g, 'emi'), cmpN = one(g, 'compound'), npvN = one(g, 'npv')
  if (!emiN && !cmpN && !npvN) return { error: L('lab.s.needFin') }
  const tgt = emiN || cmpN
  const P = +(feed(g, tgt?.id, 'principal')?.params.amount ?? 100000)
  const R = +(feed(g, tgt?.id, 'rate')?.params.pct ?? 10)
  const Y = Math.round(+(feed(g, tgt?.id, 'time')?.params.years ?? 5))
  const out = { kind: 'finance', notes: [], warnings: [], metrics: {} }
  let years = 0
  if (emiN) {
    const n = Y * 12, r = R / 12 / 100, emi = emiOf(P, R, n)
    let bal = P
    const sched = [{ year: 0, bal: P, interest: 0, principal: 0 }]
    for (let y = 1; y <= Y; y++) {
      let iy = 0, py = 0
      for (let mth = 0; mth < 12; mth++) { const i = bal * r, p = emi - i; iy += i; py += p; bal = Math.max(0, bal - p) }
      sched.push({ year: y, bal, interest: iy, principal: py })
    }
    out.emi = { P, R, n, r, emi, sched, total: emi * n }
    out.metrics.emi = emi; out.metrics.totalInterest = emi * n - P
    out.notes.push(L('lab.s.emiNote', { R: fmt(R), r: fmt(r, 5), n: String(n) }))
    years = Math.max(years, Y)
  }
  if (cmpN) {
    const m = +cmpN.params.perYear || 1
    const series = [...Array(Y + 1).keys()].map(y => ({ year: y, amt: P * Math.pow(1 + R / 100 / m, m * y) }))
    out.cmp = { P, R, m, series }
    out.metrics.amount = series[Y].amt
    out.notes.push(L('lab.s.cmpNote', { p: rs(P), r: fmt(R / 100, 4), m: String(m), y: String(Y), a: rs(series[Y].amt) }))
    years = Math.max(years, Y)
  }
  if (npvN) {
    const cf = String(feed(g, npvN.id, 'cashflow')?.params.flows || '').split(/[,\s]+/).filter(Boolean).map(Number).filter(Number.isFinite)
    const d = (+npvN.params.pct || 0) / 100
    let run = 0
    const rows = cf.map((c, t) => { const pv = c / Math.pow(1 + d, t); run += pv; return { t, c, pv, run } })
    out.npv = { d, rows, npv: run }
    out.metrics.npv = run
    out.notes.push(L('lab.s.npvNote', { d: fmt(d, 3), v: rs(run) }) + ' ' + L(run >= 0 ? 'lab.s.npvPos' : 'lab.s.npvNeg'))
    years = Math.max(years, cf.length - 1)
  }
  out.steps = [...Array(years + 1).keys()].map(y => {
    const parts = []
    const nv = {}
    if (out.emi) { const s = out.emi.sched[Math.min(y, out.emi.sched.length - 1)]; parts.push(y === 0 ? L('lab.s.loanStart', { p: rs(P), e: rs(out.emi.emi) }) : L('lab.s.yearPaid', { y: String(y), i: rs(s.interest), p: rs(s.principal), b: rs(s.bal) })); nv[emiN.id] = { badge: L('lab.s.left', { v: rs(s.bal) }) } }
    if (out.cmp) { const s = out.cmp.series[Math.min(y, out.cmp.series.length - 1)]; parts.push(L('lab.s.savings', { v: rs(s.amt) })); nv[cmpN.id] = { badge: rs(s.amt) } }
    if (out.npv && out.npv.rows[y]) { const s = out.npv.rows[y]; parts.push(L('lab.s.cfStep', { c: rs(s.c), pv: rs(s.pv), r: rs(s.run) })); nv[npvN.id] = { badge: rs(s.run) } }
    return { year: y, label: parts.join(' '), nv, ev: Object.fromEntries(g.edges.map(e => [e.id, 0.5])), focus: (emiN || cmpN || npvN).id }
  })
  return out
}

// ---------- law: limitation and notice ----------
const D = s => { const d = new Date(s + 'T00:00:00Z'); return Number.isNaN(+d) ? null : d }
const iso = d => d.toISOString().slice(0, 10)
function addTime(d, { years = 0, months = 0, days = 0 }) { const x = new Date(d); x.setUTCFullYear(x.getUTCFullYear() + years); x.setUTCMonth(x.getUTCMonth() + months); x.setUTCDate(x.getUTCDate() + days); return x }
const human = d => L.date(d, { timeZone: 'UTC' })
export const NOTICE_PARTS = [['parties', 'Names and addresses of both sides'], ['facts', 'Facts with dates'], ['basis', 'Legal basis of the claim'], ['demand', 'Clear demand (amount or action)'], ['time', 'Time given to comply'], ['signed', 'Date and signature']]
function law(g) {
  const cl = one(g, 'clause'), dl = one(g, 'deadline'), nt = one(g, 'notice')
  const claimKey = CLAIMS[cl?.params.claim] ? cl.params.claim : 'money_lent'
  const claim = CLAIMS[claimKey]
  const facts = of(g, 'facts').map(f => ({ id: f.id, d: D(f.params.on), what: f.params.what })).filter(f => f.d)
  const start = D(dl?.params.start) || facts[0]?.d
  if (!start) return { error: L('lab.s.needStart') }
  const events = facts.map(f => ({ d: f.d, label: f.what, id: f.id, kind: 'fact' }))
  const warnings = [], notes = []
  const metrics = {}
  let deadline
  if (claim.days) {
    deadline = addTime(start, { days: claim.days })
    events.push({ d: start, label: L('lab.s.chqStart'), id: dl?.id, kind: 'start' })
    events.push({ d: deadline, label: L('lab.s.chqLast'), id: dl?.id, kind: 'deadline' })
    notes.push(L('lab.s.chqNote'))
    if (nt) {
      const sent = D(nt.params.sentOn)
      if (sent) {
        const pay = addTime(sent, { days: 15 }), file = addTime(pay, { months: 1 })
        events.push({ d: sent, label: L('lab.s.noticeSent'), id: nt.id, kind: 'notice' })
        events.push({ d: pay, label: L('lab.s.pay15'), kind: 'info' })
        events.push({ d: file, label: L('lab.s.fileLast'), kind: 'info' })
        metrics.inTime = sent <= deadline
      }
    }
  } else {
    deadline = addTime(start, { years: claim.years })
    events.push({ d: start, label: L('lab.s.timeStarts', { f: claimFrom(L, claimKey) }), id: dl?.id, kind: 'start' })
    events.push({ d: deadline, label: L('lab.s.limEnds', { n: String(claim.years) }), id: dl?.id, kind: 'deadline' })
    notes.push(L('lab.s.claimNote', { c: claimLabel(L, claimKey), n: String(claim.years), f: claimFrom(L, claimKey) }))
    notes.push(L('lab.s.ackNote'))
    if (nt) { const sent = D(nt.params.sentOn); if (sent) events.push({ d: sent, label: L('lab.s.legalSent'), id: nt.id, kind: 'notice' }) }
  }
  const fileOn = D(dl?.params.fileOn)
  if (fileOn && !claim.days) { events.push({ d: fileOn, label: L('lab.s.planFile'), id: dl?.id, kind: 'file' }); metrics.inTime = fileOn <= deadline }
  events.sort((a, b) => a.d - b.d)
  const missing = nt ? NOTICE_PARTS.filter(([k]) => !nt.params[k]).map(([k]) => L('lab.param.notice.' + k)) : []
  if (nt && missing.length) warnings.push(L('lab.s.missingWarn', { m: missing.join(', ') }))
  if (metrics.inTime === false) warnings.push(claim.days ? L('lab.s.lateChq') : L('lab.s.lateFile', { a: human(fileOn), b: human(deadline) }))
  const steps = events.map((ev, k) => {
    const past = events.slice(0, k + 1)
    const nv = {}
    if (dl) nv[dl.id] = { badge: ev.d <= deadline ? L('lab.s.daysLeft', { n: Math.round((deadline - ev.d) / 864e5) }) : L('lab.s.timeOver'), tone: ev.d <= deadline ? 'ok' : 'bad' }
    if (nt) nv[nt.id] = { badge: missing.length ? L('lab.s.nMissing', { n: missing.length }) : L('lab.s.complete'), tone: missing.length ? 'warn' : 'ok' }
    return { at: ev.d, label: `${human(ev.d)}: ${ev.label}`, focus: ev.id, idx: k, nv, ev: ev.id ? flowTo(g, ev.id) : {}, past: past.length }
  })
  notes.push(L('lab.s.notAdvice'))
  metrics.missing = missing.length
  metrics.hasNotice = !!nt
  return { kind: 'law', steps, events: events.map(e => ({ ...e, d: iso(e.d) })), deadline: iso(deadline), start: iso(start), missing, notice: nt?.params, claim, notes, warnings, metrics }
}

const SIMS = { electronics, electrical, chemistry, physics, coding, math: maths, ai, finance, law }
