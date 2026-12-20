// Built-in experiments. Each has a "Try" goal checked against the simulator output.
// title, blurb and goal text are English ids; shown text comes from lab.ex.<id>.t/.b/.g keys (exText below).
import { fmt, rs } from './library'
import { makeT } from '@/lib/i18n'

const EN = makeT('en')
export const exText = (t, ex, part) => t(`lab.ex.${ex.id}.${part}`)

const N = (id, type, x, y, params = {}) => ({ id, type, x, y, params })
const E = (s, sh, t, th) => ({ source: s, sourceHandle: sh, target: t, targetHandle: th })

export const EXAMPLES = [
  {
    id: 'led', field: 'electronics', title: 'LED with a resistor',
    blurb: 'A 9 V battery, a 330 ohm resistor and a red LED. Both ground symbols are the same return wire to the battery minus side.',
    nodes: [N('bat', 'battery', 0, 120, { volts: 9 }), N('r1', 'resistor', 230, 0, { ohms: 330 }), N('led1', 'led', 460, 120), N('g1', 'ground', 30, 250), N('g2', 'ground', 660, 250)],
    edges: [E('bat', 'p', 'r1', 'a'), E('r1', 'b', 'led1', 'a'), E('led1', 'b', 'g2', 'g'), E('bat', 'n', 'g1', 'g')],
    goal: { text: 'Make the LED glow safely: current between 5 and 20 mA.', check: (s, t = EN) => { const v = s.metrics.ledmA; return { ok: v >= 5 && v <= 20, now: v == null ? '-' : `${fmt(v, 1)} mA` } } },
  },
  {
    id: 'gate', field: 'electronics', title: 'AND gate truth table',
    blurb: 'Two switches feed an AND gate that drives an LED.',
    nodes: [N('s1', 'switch', 0, 0, { closed: true }), N('s2', 'switch', 0, 160, { closed: false }), N('g1', 'and', 240, 70), N('led1', 'led', 460, 70)],
    edges: [E('s1', 'b', 'g1', 'i1'), E('s2', 'b', 'g1', 'i2'), E('g1', 'out', 'led1', 'a')],
    goal: { text: 'Turn the LED on by setting the switches.', check: (s, t = EN) => ({ ok: s.metrics.ledOn === 1, now: s.metrics.ledOn ? t('lab.on') : t('lab.off') }) },
  },
  {
    id: 'rc', field: 'electronics', title: 'Charging a capacitor',
    blurb: 'Watch current fall as a capacitor fills through a resistor.',
    nodes: [N('bat', 'battery', 0, 140, { volts: 9 }), N('sw', 'switch', 200, 0), N('r1', 'resistor', 420, 0, { ohms: 1000 }), N('c1', 'capacitor', 640, 140, { uF: 1000 }), N('g1', 'ground', 30, 270), N('g2', 'ground', 840, 270)],
    edges: [E('bat', 'p', 'sw', 'a'), E('sw', 'b', 'r1', 'a'), E('r1', 'b', 'c1', 'a'), E('c1', 'b', 'g2', 'g'), E('bat', 'n', 'g1', 'g')],
    goal: { text: 'Make it charge faster: time constant under 0.5 s.', check: (s, t = EN) => ({ ok: s.metrics.tau < 0.5, now: s.metrics.tau == null ? '-' : `${fmt(s.metrics.tau, 3)} s` }) },
  },
  {
    id: 'motor', field: 'electrical', title: 'Mains to a 12 V motor',
    blurb: '230 V AC stepped down by a transformer, protected by a fuse.',
    nodes: [N('ac', 'ac', 0, 100), N('t1', 'transformer', 220, 100), N('f1', 'fuse', 440, 0, { amps: 1 }), N('m1', 'motor', 660, 100)],
    edges: [E('ac', 'p', 't1', 'a'), E('t1', 'b', 'f1', 'a'), E('f1', 'b', 'm1', 'a')],
    goal: { text: 'Pick a fuse that holds at normal current but is no more than 1.5 times it.', check: (s, t = EN) => ({ ok: !s.metrics.blows && s.metrics.fuseAmps <= 1.5 * s.metrics.fuseA, now: s.metrics.fuseA ? t('lab.ex.fuseNow', { a: fmt(s.metrics.fuseA), b: fmt(s.metrics.fuseAmps) }) : '-' }) },
  },
  {
    id: 'titration', field: 'chemistry', title: 'HCl and NaOH titration',
    blurb: 'Add NaOH to HCl step by step. Watch pH, colour and heat.',
    nodes: [N('a1', 'acid', 0, 0, { kind: 'HCl', molar: 0.1, ml: 25 }), N('b1', 'base', 0, 150, { kind: 'NaOH', molar: 0.1, ml: 50 }), N('i1', 'indicator', 0, 300), N('h1', 'heat', 250, 300), N('bk', 'beaker', 300, 100)],
    edges: [E('a1', 'out', 'bk', 'in'), E('b1', 'out', 'bk', 'in'), E('i1', 'out', 'bk', 'in'), E('h1', 'out', 'bk', 'in')],
    goal: { text: 'Stop at neutral: set how much base you add so the final pH is between 6 and 8.', check: (s, t = EN) => ({ ok: s.metrics.pH >= 6 && s.metrics.pH <= 8, now: `pH ${fmt(s.metrics.pH, 2)}` }) },
  },
  {
    id: 'emi', field: 'finance', title: 'Loan EMI',
    blurb: 'Rs 5 lakh at 10% a year for 5 years.',
    nodes: [N('p', 'principal', 0, 0, { amount: 500000 }), N('r', 'rate', 0, 130, { pct: 10 }), N('t', 'time', 0, 260, { years: 5 }), N('e', 'emi', 300, 130)],
    edges: [E('p', 'out', 'e', 'in'), E('r', 'out', 'e', 'in'), E('t', 'out', 'e', 'in')],
    goal: { text: 'Bring the EMI under Rs 9,000 by changing the time or the rate.', check: (s, t = EN) => ({ ok: s.metrics.emi < 9000, now: s.metrics.emi ? rs(s.metrics.emi) : '-' }) },
  },
  {
    id: 'npv', field: 'finance', title: 'Is the project worth it (NPV)',
    blurb: 'Spend Rs 1 lakh today, get cash back over 4 years.',
    nodes: [N('c', 'cashflow', 0, 60), N('n', 'npv', 320, 60, { pct: 10 })],
    edges: [E('c', 'out', 'n', 'in')],
    goal: { text: 'Find the break-even rate: move the discount rate until NPV is within Rs 2,000 of zero.', check: (s, t = EN) => ({ ok: Math.abs(s.metrics.npv) <= 2000, now: s.metrics.npv != null ? rs(s.metrics.npv) : '-' }) },
  },
  {
    id: 'loop', field: 'coding', title: 'Sum 1 to 5 with a loop',
    blurb: 'A for loop adds each number to a running total.',
    nodes: [N('v', 'var', 0, 0, { name: 'total', value: '0' }), N('l', 'loop', 230, 0, { name: 'i', from: 1, to: 5 }), N('a', 'add', 230, 170, { name: 'total', expr: 'i' }), N('p', 'print', 470, 0, { expr: 'total' })],
    edges: [E('v', 'out', 'l', 'in'), E('l', 'body', 'a', 'in'), E('l', 'out', 'p', 'in')],
    goal: { text: 'Change the loop so the program prints 55.', check: (s, t = EN) => { const o = s.metrics.out || []; return { ok: o[o.length - 1] === '55', now: o.length ? t('lab.ex.prints', { v: o[o.length - 1] }) : t('lab.ex.printsNothing') } } },
  },
  {
    id: 'spring', field: 'physics', title: 'Spring and mass',
    blurb: 'A 0.5 kg mass bouncing on a 20 N/m spring.',
    nodes: [N('g', 'gravity', 120, 0), N('s', 'spring', 120, 130), N('m', 'mass', 120, 280)],
    edges: [E('g', 'out', 's', 'in'), E('s', 'out', 'm', 'in')],
    goal: { text: 'Make one full bounce take 2 seconds (1.95 to 2.05 s).', check: (s, t = EN) => ({ ok: s.metrics.T >= 1.95 && s.metrics.T <= 2.05, now: s.metrics.T ? `${fmt(s.metrics.T, 3)} s` : '-' }) },
  },
  {
    id: 'sine', field: 'math', title: 'Sine wave',
    blurb: 'Plot f(x) = a sin(b x) and drag the sliders.',
    nodes: [N('a', 'slider', 0, 0, { name: 'a', value: 1, min: -5, max: 5 }), N('b', 'slider', 0, 150, { name: 'b', value: 1, min: 0, max: 5 }), N('f', 'fx', 260, 70, { expr: 'a * sin(b * x)' }), N('p', 'plot', 500, 70)],
    edges: [E('a', 'out', 'f', 'in'), E('b', 'out', 'f', 'in'), E('f', 'out', 'p', 'in')],
    goal: { text: 'Make the wave peak at exactly 3.', check: (s, t = EN) => ({ ok: s.metrics.ymax >= 2.95 && s.metrics.ymax <= 3.05, now: s.metrics.ymax != null ? t('lab.ex.peak', { v: fmt(s.metrics.ymax, 2) }) : '-' }) },
  },
  {
    id: 'fraud', field: 'ai', title: 'Fraud detector',
    blurb: 'Train on card payments, test on held out rows, read the confusion matrix.',
    nodes: [N('d', 'dataset', 0, 0, { name: 'Card payments', rows: 800, posPct: 10 }), N('s', 'split', 250, 0), N('m', 'model', 0, 150, { signal: 1.5, threshold: 0.5 }), N('k', 'metric', 250, 150, { focus: 'recall' })],
    edges: [E('d', 'out', 's', 'in'), E('s', 'out', 'm', 'in'), E('m', 'out', 'k', 'in')],
    goal: { text: 'Catch at least 80% of fraud (recall 0.8) while precision stays at 0.5 or more.', check: (s, t = EN) => ({ ok: s.metrics.recall >= 0.8 && s.metrics.precision >= 0.5, now: t('lab.ex.fraudNow', { r: fmt(s.metrics.recall, 2), p: fmt(s.metrics.precision, 2) }) }) },
  },
  {
    id: 'notice', field: 'law', title: 'Money recovery: time limit and notice',
    blurb: 'A friendly loan is not repaid. Is there still time to sue, and is the notice complete?',
    nodes: [N('f1', 'facts', 0, 0, { on: '2023-04-10', what: 'Loan of Rs 2,00,000 given' }), N('f2', 'facts', 0, 150, { on: '2023-10-10', what: 'Repayment date passes, no payment' }), N('c', 'clause', 260, 70), N('d', 'deadline', 500, 0, { start: '2023-04-10', fileOn: '2026-06-01' }), N('n', 'notice', 500, 190)],
    edges: [E('f1', 'out', 'c', 'in'), E('f2', 'out', 'c', 'in'), E('c', 'out', 'd', 'in'), E('c', 'out', 'n', 'in')],
    goal: { text: 'Fix it: file within the limitation period and complete the notice.', check: (s, t = EN) => ({ ok: s.metrics.inTime === true && s.metrics.missing === 0, now: t('lab.ex.noticeNow', { s: s.metrics.inTime ? t('lab.ex.inTime') : t('lab.ex.late'), n: String(s.metrics.missing ?? '-') }) }) },
  },
]

export const exampleById = id => EXAMPLES.find(e => e.id === id)
export const firstOfField = f => EXAMPLES.find(e => e.field === f)
