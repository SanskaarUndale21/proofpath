'use client'
// "For the talent a degree does not show": eight fields, each with the real task playing as a tiny animated scene.
import { useEffect, useRef, useState } from 'react'
import { FIELDS } from './fields'
import './proofshow.css'

const Amp = () => (
  <svg viewBox="0 0 320 190" className="fs-svg" aria-hidden="true">
    {[0, 1, 2, 3].map(i => (
      <g key={i} className={'amp amp' + i}>
        <rect x={14 + i * 76} y="70" width="58" height="52" rx="4" />
        <text x={43 + i * 76} y="102" textAnchor="middle">S{i + 1}</text>
        {i < 3 && <path d={`M${72 + i * 76} 96h18`} className="arr" />}
      </g>
    ))}
    <path className="sig good" d="M14 40 q10-18 20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0" />
    <path className="sig bad" d="M166 40 h14 q6-6 12 0 t12 0 h8 q4-2 8 0 t8 0 t8 0 t8 0 t8 0 t8 0 t8 0" />
    <circle className="ping" cx="195" cy="96" r="38" />
    <text x="195" y="158" textAnchor="middle" className="cap">Signal flattens after S3</text>
  </svg>
)
const Cable = () => (
  <div className="fs-cable">
    <div className="run"><i /><span>40 m</span></div>
    <div className="chips">{['1.5', '2.5', '4', '6'].map((x, i) => <b key={x} className={'chip c' + i}>{x} mm²</b>)}</div>
    <div className="drop"><span>Voltage drop</span><div className="meter"><i /></div><em>limit 3%</em></div>
  </div>
)
const Titr = () => (
  <svg viewBox="0 0 320 190" className="fs-svg" aria-hidden="true">
    <rect x="150" y="6" width="20" height="62" className="bur" /><rect x="156" y="68" width="8" height="10" className="tap" />
    <circle className="drip" cx="160" cy="84" r="4" />
    <path d="M140 100h40v24l44 56H96l44-56z" className="flask" />
    <path d="M104 164h112l8 16H96z" className="liq" />
    <text x="142" y="40" textAnchor="end" className="cap onink">NaOH</text>
    <text x="312" y="40" textAnchor="end" className="cap">colour change = done</text>
  </svg>
)
const Proof = () => (
  <div className="fs-proof">
    {[['1', 'x = y', 'ok'], ['2', 'x² = xy', 'ok'], ['3', '(x−y)(x+y) = y(x−y)', 'ok'], ['4', 'x + y = y, dividing by (x−y)', 'bad'], ['5', '2y = y, so 2 = 1', 'x']].map(([n, t, k]) => (
      <p key={n} className={k}><b>{n}</b><span>{t}</span>{k === 'bad' && <em>divides by 0</em>}</p>
    ))}
  </div>
)
const Over = () => (
  <svg viewBox="0 0 320 190" className="fs-svg" aria-hidden="true">
    <path d="M24 160H300M24 160V20" className="axis" />
    <path className="train" d="M24 40 C80 90 150 130 296 148" pathLength="1" />
    <path className="val" d="M24 44 C80 92 130 118 180 120 S260 80 296 40" pathLength="1" />
    <line x1="180" y1="20" x2="180" y2="160" className="mark" />
    <text x="174" y="34" textAnchor="end" className="cap">overfits here</text>
    <text x="296" y="140" textAnchor="end" className="cap">train</text><text x="296" y="30" textAnchor="end" className="cap">validation</text>
  </svg>
)
const Loan = () => (
  <div className="fs-loan">
    <div className="row"><span>Borrowed</span><div className="bar"><i style={{ width: '72%' }} /></div><b>₹5,00,000</b></div>
    <div className="row"><span>Interest</span><div className="bar"><i className="int" style={{ width: '27%' }} /></div><b>₹1,31,000</b></div>
    <p>You repay <b>₹6,31,000</b> over 5 years. Real cost: <mark>26% more</mark>.</p>
  </div>
)
const Law = () => (
  <div className="fs-law">
    <p>7.1 The Supplier shall deliver within 30 days.</p>
    <p className="void">7.2 The Supplier may waive all liability for gross negligence.<em>void in law</em></p>
    <p>7.3 Payment is due within 15 days of invoice.</p>
    <i className="beam" />
  </div>
)
const Code = () => (
  <div className="fs-code">
    <pre><span>def area(r):</span>{'\n'}<span className="fix"><s>    return r * r * 3</s><u>    return 3.14159 * r * r</u></span>{'\n'}{'\n'}<span>assert area(2) == 12.57</span></pre>
    <div className="res"><b className="f">FAIL</b><b className="p">PASS</b></div>
  </div>
)
const SCENES = { ece: Amp, ee: Cable, chem: Titr, math: Proof, ai: Over, fin: Loan, law: Law, sw: Code }

export default function FieldStage() {
  const [a, setA] = useState(0), [hold, setHold] = useState(false), [vis, setVis] = useState(false)
  const root = useRef(null)
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setVis(e.isIntersecting), { threshold: .3 })
    io.observe(root.current); return () => io.disconnect()
  }, [])
  useEffect(() => {
    if (hold || !vis || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const id = setTimeout(() => setA(x => (x + 1) % FIELDS.length), 5600)
    return () => clearTimeout(id)
  }, [a, hold, vis])
  const F = FIELDS[a], Scene = SCENES[F.id]
  return (
    <div className="fs" ref={root} onPointerEnter={() => setHold(true)} onPointerLeave={() => setHold(false)} onFocus={() => setHold(true)} onBlur={() => setHold(false)}>
      <ul className="fs-list" role="tablist" aria-label="Fields">
        {FIELDS.map(({ id, name, Icon }, i) => (
          <li key={id} className={i === a ? 'on' : ''}>
            <button role="tab" aria-selected={i === a} onClick={() => setA(i)}><Icon size={18} strokeWidth={2} aria-hidden="true" /><span>{name}</span></button>
          </li>
        ))}
      </ul>
      <div className="fs-stage" role="tabpanel">
        <div className="fs-head"><b key={F.id}>{F.task}</b><span>Real task · {F.short}</span></div>
        <div className="fs-scene" key={F.id}><Scene /></div>
        <i className="fs-bar" key={a + '-' + hold} style={{ animationPlayState: hold ? 'paused' : 'running' }} />
      </div>
    </div>
  )
}
