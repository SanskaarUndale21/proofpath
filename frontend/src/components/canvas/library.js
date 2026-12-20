// Parts the learner can drop on the canvas. Pure data, no React.
// Handle sides: l r t b. kind in/out is only a hint for the reader; on the canvas every handle can join any other.
// English labels here are ids and search fallbacks; shown text comes from lab.* keys in lib/i18n/canvas.js.
import { makeT } from '@/lib/i18n'

const EN = makeT('en')
export const fieldLabel = (t, id) => t('lab.field.' + id)
export const fieldShort = (t, id) => t('lab.fieldS.' + id)
export const partLabel = (t, type) => (t.has('lab.part.' + type) ? t('lab.part.' + type) : PARTS[type]?.label || type)
export const paramLabel = (t, type, x) => (t.has(`lab.param.${type}.${x.k}`) ? t(`lab.param.${type}.${x.k}`) : x.label)
export const claimLabel = (t, k) => (CLAIMS[k] ? t('lab.claim.' + k) : k)
export const claimFrom = (t, k) => (CLAIMS[k] ? t('lab.claimFrom.' + k) : '')
export const optLabel = (t, o) => (t.has('lab.opt.' + o) ? t('lab.opt.' + o) : o)
export const colourName = (t, c) => (t.has('lab.col.' + c) ? t('lab.col.' + c) : c)

export const FIELDS = [
  { id: 'electronics', label: 'Electronics and communication', short: 'Electronics', icon: 'Zap' },
  { id: 'electrical', label: 'Electrical', short: 'Electrical', icon: 'PlugZap' },
  { id: 'chemistry', label: 'Chemistry', short: 'Chemistry', icon: 'FlaskConical' },
  { id: 'physics', label: 'Physics', short: 'Physics', icon: 'Orbit' },
  { id: 'coding', label: 'Coding', short: 'Coding', icon: 'Code' },
  { id: 'math', label: 'Mathematics', short: 'Maths', icon: 'Sigma' },
  { id: 'ai', label: 'AI and data', short: 'AI', icon: 'Brain' },
  { id: 'finance', label: 'Finance', short: 'Finance', icon: 'IndianRupee' },
  { id: 'law', label: 'Law', short: 'Law', icon: 'Scale' },
]

const two = [{ id: 'a', side: 'l', kind: 'in' }, { id: 'b', side: 'r', kind: 'out' }]
const flow = [{ id: 'in', side: 'l', kind: 'in' }, { id: 'out', side: 'r', kind: 'out' }]
const src = [{ id: 'out', side: 'r', kind: 'out' }]
const sink = [{ id: 'in', side: 'l', kind: 'in' }]

const num = (k, label, def, min, max, step = 1, unit = '') => ({ k, label, type: 'num', def, min, max, step, unit })
const sel = (k, label, def, options) => ({ k, label, type: 'sel', def, options })
const txt = (k, label, def) => ({ k, label, type: 'txt', def })
const bool = (k, label, def) => ({ k, label, type: 'bool', def })
const date = (k, label, def) => ({ k, label, type: 'date', def })

export const ACIDS = {
  HCl: { name: 'Hydrochloric acid', h: 1, strong: true },
  HNO3: { name: 'Nitric acid', h: 1, strong: true },
  H2SO4: { name: 'Sulfuric acid', h: 2, strong: true },
  CH3COOH: { name: 'Acetic acid', h: 1, strong: false, Ka: 1.8e-5 },
}
export const BASES = {
  NaOH: { name: 'Sodium hydroxide', oh: 1, strong: true },
  KOH: { name: 'Potassium hydroxide', oh: 1, strong: true },
  'Ca(OH)2': { name: 'Calcium hydroxide', oh: 2, strong: true },
  NH3: { name: 'Ammonia solution', oh: 1, strong: false, Kb: 1.8e-5 },
}
export const INDICATORS = ['Phenolphthalein', 'Methyl orange', 'Litmus', 'Universal indicator']

export const CLAIMS = {
  money_lent: { label: 'Money lent (Limitation Act, Article 19)', years: 3, from: 'the date the loan is made' },
  contract: { label: 'Breach of contract (Article 55)', years: 3, from: 'the date the contract is broken' },
  property: { label: 'Possession of property on title (Article 65)', years: 12, from: 'the date possession becomes adverse' },
  general: { label: 'Other suits with no fixed period (Article 113)', years: 3, from: 'the date the right to sue accrues' },
  cheque: { label: 'Cheque dishonour notice (NI Act, section 138)', days: 30, from: 'the date you receive the bank return memo' },
}

export const PARTS = {
  // electronics and communication
  battery: { field: 'electronics', label: 'Battery', icon: 'Battery', handles: [{ id: 'n', side: 'l', kind: 'in', mark: '-' }, { id: 'p', side: 'r', kind: 'out', mark: '+' }], params: [num('volts', 'Voltage', 9, 0, 48, 0.5, 'V')] },
  resistor: { field: 'electronics', label: 'Resistor', icon: 'Spline', handles: two, params: [num('ohms', 'Resistance', 330, 1, 1000000, 1, 'ohm')] },
  led: { field: 'electronics', label: 'LED', icon: 'Lightbulb', handles: [{ id: 'a', side: 'l', kind: 'in', mark: '+' }, { id: 'b', side: 'r', kind: 'out', mark: '-' }], params: [sel('color', 'Colour', 'red', ['red', 'green', 'yellow', 'blue', 'white']), num('vf', 'Forward voltage', 2, 1.5, 3.6, 0.1, 'V'), num('maxmA', 'Safe current', 20, 5, 40, 1, 'mA')] },
  capacitor: { field: 'electronics', label: 'Capacitor', icon: 'Pause', handles: two, params: [num('uF', 'Capacitance', 1000, 0.0001, 10000, 0.0001, 'uF')] },
  switch: { field: 'electronics', label: 'Switch', icon: 'ToggleRight', handles: two, params: [bool('closed', 'Closed (on)', true)] },
  ammeter: { field: 'electronics', label: 'Ammeter', icon: 'Gauge', handles: two, params: [] },
  voltmeter: { field: 'electronics', label: 'Voltmeter', icon: 'Activity', handles: two, params: [] },
  ground: { field: 'electronics', label: 'Ground', icon: 'ArrowDown', handles: [{ id: 'g', side: 't', kind: 'in' }], params: [] },
  and: { field: 'electronics', label: 'AND gate', icon: 'Cpu', handles: [{ id: 'i1', side: 'l', kind: 'in', top: 30 }, { id: 'i2', side: 'l', kind: 'in', top: 70 }, { id: 'out', side: 'r', kind: 'out' }], params: [] },
  or: { field: 'electronics', label: 'OR gate', icon: 'Cpu', handles: [{ id: 'i1', side: 'l', kind: 'in', top: 30 }, { id: 'i2', side: 'l', kind: 'in', top: 70 }, { id: 'out', side: 'r', kind: 'out' }], params: [] },
  not: { field: 'electronics', label: 'NOT gate', icon: 'Cpu', handles: [{ id: 'i1', side: 'l', kind: 'in' }, { id: 'out', side: 'r', kind: 'out' }], params: [] },

  // electrical
  ac: { field: 'electrical', label: 'AC source', icon: 'Waves', handles: [{ id: 'n', side: 'l', kind: 'in' }, { id: 'p', side: 'r', kind: 'out' }], params: [num('vrms', 'Voltage (RMS)', 230, 1, 440, 1, 'V'), num('hz', 'Frequency', 50, 1, 400, 1, 'Hz')] },
  transformer: { field: 'electrical', label: 'Transformer', icon: 'Magnet', handles: two, params: [num('np', 'Primary turns', 1000, 1, 100000, 1), num('ns', 'Secondary turns', 52, 1, 100000, 1)] },
  motor: { field: 'electrical', label: 'Motor', icon: 'Fan', handles: two, params: [num('ohms', 'Winding resistance', 6, 0.1, 10000, 0.1, 'ohm'), num('ratedV', 'Rated voltage', 12, 1, 440, 1, 'V')] },
  fuse: { field: 'electrical', label: 'Fuse', icon: 'ShieldAlert', handles: two, params: [num('amps', 'Rating', 3, 0.05, 63, 0.05, 'A')] },

  // chemistry
  acid: { field: 'chemistry', label: 'Acid', icon: 'FlaskConical', handles: src, params: [sel('kind', 'Acid', 'HCl', Object.keys(ACIDS)), num('molar', 'Concentration', 0.1, 0.001, 18, 0.01, 'M'), num('ml', 'Volume', 25, 1, 1000, 1, 'mL')] },
  base: { field: 'chemistry', label: 'Base', icon: 'FlaskRound', handles: src, params: [sel('kind', 'Base', 'NaOH', Object.keys(BASES)), num('molar', 'Concentration', 0.1, 0.001, 18, 0.01, 'M'), num('ml', 'Volume to add', 50, 1, 1000, 1, 'mL')] },
  water: { field: 'chemistry', label: 'Water', icon: 'Droplets', handles: src, params: [num('ml', 'Volume', 0, 0, 1000, 5, 'mL')] },
  beaker: { field: 'chemistry', label: 'Beaker', icon: 'Pipette', handles: sink, params: [] },
  indicator: { field: 'chemistry', label: 'Indicator', icon: 'Droplet', handles: src, params: [sel('kind', 'Indicator', 'Phenolphthalein', INDICATORS)] },
  heat: { field: 'chemistry', label: 'Heat and thermometer', icon: 'Flame', handles: src, params: [num('startC', 'Start temperature', 25, 0, 100, 1, 'C')] },

  // physics
  mass: { field: 'physics', label: 'Mass', icon: 'Weight', handles: [{ id: 'in', side: 't', kind: 'in' }], params: [num('kg', 'Mass', 0.5, 0.01, 100, 0.01, 'kg'), num('pullCm', 'Pull down by', 5, 0, 50, 0.5, 'cm')] },
  spring: { field: 'physics', label: 'Spring', icon: 'Spline', handles: [{ id: 'in', side: 't', kind: 'in' }, { id: 'out', side: 'b', kind: 'out' }], params: [num('k', 'Stiffness', 20, 0.1, 10000, 0.1, 'N/m'), num('damp', 'Damping', 3, 0, 60, 1, '%')] },
  gravity: { field: 'physics', label: 'Gravity', icon: 'ArrowDown', handles: [{ id: 'out', side: 'b', kind: 'out' }], params: [num('g', 'g', 9.81, 0, 30, 0.01, 'm/s2')] },

  // coding
  var: { field: 'coding', label: 'Variable', icon: 'Variable', handles: flow, params: [txt('name', 'Name', 'total'), txt('value', 'Start value', '0')] },
  loop: { field: 'coding', label: 'Loop', icon: 'Repeat', handles: [{ id: 'in', side: 'l', kind: 'in' }, { id: 'body', side: 'b', kind: 'out', mark: 'do' }, { id: 'out', side: 'r', kind: 'out' }], params: [txt('name', 'Counter', 'i'), num('from', 'From', 1, -1000, 1000, 1), num('to', 'To', 5, -1000, 1000, 1)] },
  if: { field: 'coding', label: 'If', icon: 'GitBranch', handles: [{ id: 'in', side: 'l', kind: 'in' }, { id: 'then', side: 'b', kind: 'out', mark: 'yes' }, { id: 'out', side: 'r', kind: 'out' }], params: [txt('cond', 'Condition', 'i % 2 == 0')] },
  add: { field: 'coding', label: 'Add to', icon: 'Plus', handles: flow, params: [txt('name', 'Variable', 'total'), txt('expr', 'Add this', 'i')] },
  print: { field: 'coding', label: 'Print', icon: 'Printer', handles: flow, params: [txt('expr', 'Show', 'total')] },

  // mathematics
  slider: { field: 'math', label: 'Number slider', icon: 'SlidersHorizontal', handles: src, params: [txt('name', 'Name', 'a'), num('value', 'Value', 1, -100, 100, 0.1), num('min', 'Min', -5, -1000, 1000, 1), num('max', 'Max', 5, -1000, 1000, 1)] },
  fx: { field: 'math', label: 'Function f(x)', icon: 'SquareFunction', handles: flow, params: [txt('expr', 'f(x) =', 'a * sin(x)')] },
  plot: { field: 'math', label: 'Plot', icon: 'ChartLine', handles: sink, params: [num('xmin', 'x from', -6.28, -1000, 1000, 0.1), num('xmax', 'x to', 6.28, -1000, 1000, 0.1)] },

  // AI
  dataset: { field: 'ai', label: 'Dataset', icon: 'Database', handles: src, params: [txt('name', 'About', 'Card payments'), num('rows', 'Rows', 200, 20, 2000, 10), num('posPct', 'Positive cases', 15, 1, 60, 1, '%')] },
  split: { field: 'ai', label: 'Train and test split', icon: 'Split', handles: flow, params: [num('testPct', 'Test share', 25, 10, 50, 5, '%')] },
  model: { field: 'ai', label: 'Model', icon: 'Brain', handles: flow, params: [sel('kind', 'Model', 'Logistic regression', ['Logistic regression', 'Decision tree']), num('signal', 'Signal in features', 2, 0, 5, 0.1), num('threshold', 'Threshold', 0.5, 0.05, 0.95, 0.05)] },
  metric: { field: 'ai', label: 'Metric', icon: 'Target', handles: sink, params: [sel('focus', 'Watch', 'recall', ['accuracy', 'precision', 'recall'])] },

  // finance
  principal: { field: 'finance', label: 'Principal', icon: 'Banknote', handles: src, params: [num('amount', 'Amount', 500000, 1000, 100000000, 1000, 'Rs')] },
  rate: { field: 'finance', label: 'Interest rate', icon: 'Percent', handles: src, params: [num('pct', 'Rate per year', 10, 0, 40, 0.1, '%')] },
  time: { field: 'finance', label: 'Time', icon: 'Clock', handles: src, params: [num('years', 'Years', 5, 1, 40, 1, 'yr')] },
  emi: { field: 'finance', label: 'EMI', icon: 'Calculator', handles: sink, params: [] },
  compound: { field: 'finance', label: 'Compound interest', icon: 'TrendingUp', handles: sink, params: [sel('perYear', 'Compounded', '1', ['1', '2', '4', '12'])] },
  cashflow: { field: 'finance', label: 'Cash flows', icon: 'Coins', handles: src, params: [txt('flows', 'Per year, first is today', '-100000, 30000, 40000, 50000, 20000')] },
  npv: { field: 'finance', label: 'NPV', icon: 'Landmark', handles: sink, params: [num('pct', 'Discount rate', 10, 0, 40, 0.5, '%')] },

  // law
  facts: { field: 'law', label: 'Facts', icon: 'FileText', handles: src, params: [date('on', 'Date', '2023-04-10'), txt('what', 'What happened', 'Loan of Rs 2,00,000 given')] },
  clause: { field: 'law', label: 'Claim type', icon: 'Gavel', handles: flow, params: [sel('claim', 'Claim', 'money_lent', Object.keys(CLAIMS))] },
  deadline: { field: 'law', label: 'Limitation deadline', icon: 'CalendarClock', handles: flow, params: [date('start', 'Time starts on', '2023-04-10'), date('fileOn', 'You plan to file on', '2026-03-01')] },
  notice: { field: 'law', label: 'Legal notice', icon: 'Mail', handles: sink, params: [date('sentOn', 'Sent on', '2026-01-15'), bool('parties', 'Names and addresses of both sides', true), bool('facts', 'Facts with dates', true), bool('basis', 'Legal basis of the claim', false), bool('demand', 'Clear demand (amount or action)', true), bool('time', 'Time given to comply', false), bool('signed', 'Date and signature', true)] },

  // concept part from the experiment catalogue (catalog.js): placed, labelled, wired and explained, not simulated
  item: { field: null, label: 'Concept part', icon: 'Layers', handles: [{ id: 'l', side: 'l' }, { id: 'r', side: 'r' }, { id: 't', side: 't' }, { id: 'b', side: 'b' }], params: [] },
}

export const SEL_LABELS = { claim: (k, t = EN) => claimLabel(t, k), perYear: (k, t = EN) => (t.has('lab.per.' + k) ? t('lab.per.' + k) : k) }

export function defaults(type) {
  const p = {}
  for (const x of PARTS[type]?.params || []) p[x.k] = x.def
  return p
}

// one line summary shown on the node
export function summary(type, p = {}, t = EN) {
  const f = n => fmt(n)
  switch (type) {
    case 'battery': return `${f(p.volts)} V`
    case 'resistor': return `${ohm(p.ohms)}`
    case 'led': return `${optLabel(t, p.color)}, ${f(p.vf)} V`
    case 'capacitor': return `${f(p.uF)} uF`
    case 'switch': return p.closed ? t('lab.on') : t('lab.off')
    case 'ac': return `${f(p.vrms)} V, ${f(p.hz)} Hz`
    case 'transformer': return `${p.np} : ${p.ns}`
    case 'motor': return t('lab.sum.ratedV', { v: f(p.ratedV) })
    case 'fuse': return `${f(p.amps)} A`
    case 'acid': case 'base': return `${p.kind}, ${f(p.molar)} M, ${f(p.ml)} mL`
    case 'water': return `${f(p.ml)} mL`
    case 'indicator': return optLabel(t, p.kind)
    case 'heat': return t('lab.sum.heat', { v: f(p.startC) })
    case 'mass': return `${f(p.kg)} kg`
    case 'spring': return `k = ${f(p.k)} N/m`
    case 'gravity': return `g = ${f(p.g)}`
    case 'var': return `${p.name} = ${p.value}`
    case 'loop': return t('lab.sum.loop', { n: p.name, a: String(p.from), b: String(p.to) })
    case 'if': return p.cond
    case 'add': return `${p.name} += ${p.expr}`
    case 'print': return `print(${p.expr})`
    case 'slider': return `${p.name} = ${f(p.value)}`
    case 'fx': return p.expr
    case 'plot': return t('lab.sum.plot', { a: f(p.xmin), b: f(p.xmax) })
    case 'dataset': return t('lab.sum.dataset', { r: String(p.rows), p: String(p.posPct) })
    case 'split': return t('lab.sum.split', { p: String(p.testPct) })
    case 'model': return t('lab.sum.model', { k: optLabel(t, p.kind), v: f(p.threshold) })
    case 'metric': return t('lab.sum.metric', { f: optLabel(t, p.focus) })
    case 'principal': return rs(p.amount)
    case 'rate': return t('lab.sum.rate', { v: f(p.pct) })
    case 'time': return t('lab.sum.time', { n: String(p.years) })
    case 'compound': return SEL_LABELS.perYear(p.perYear, t)
    case 'cashflow': return p.flows
    case 'npv': return t('lab.sum.npv', { v: f(p.pct) })
    case 'facts': return `${t.date(p.on)}: ${p.what}`
    case 'clause': return CLAIMS[p.claim] ? claimLabel(t, p.claim) : ''
    case 'deadline': return t('lab.sum.deadline', { d: t.date(p.fileOn) })
    case 'notice': return t('lab.sum.notice', { d: t.date(p.sentOn) })
    default: return ''
  }
}

export function fmt(n, d = 2) {
  if (n == null || Number.isNaN(n)) return '-'
  if (!Number.isFinite(n)) return n > 0 ? 'very large' : 'very small'
  const a = Math.abs(n)
  if (a < 1e-9) return '0'
  if (a !== 0 && (a < 0.001 || a >= 1e7)) return n.toExponential(2)
  return String(+n.toFixed(d))
}
export const ohm = r => r >= 1e6 ? `${fmt(r / 1e6)} Mohm` : r >= 1000 ? `${fmt(r / 1000)} kohm` : `${fmt(r)} ohm`
export const rs = n => 'Rs ' + Math.round(n).toLocaleString('en-IN')
export const amp = i => Math.abs(i) >= 1 ? `${fmt(i)} A` : `${fmt(i * 1000, 1)} mA`
