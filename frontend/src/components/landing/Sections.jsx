'use client'
// Landing sections below the hero: the hire sequence, the fields, and two small live demos.
import { useEffect, useState } from 'react'
import { FIELDS } from './fields'
import './landing.css'

const HIRE = [
  ['Apply with a resume', 'Candidates apply the way they already do. Nothing new to learn, no long forms.'],
  ['Keywords are read, not trusted', 'The resume tells us which skills to test. A keyword never moves anyone up the list on its own.'],
  ['Skills are proven', 'A 10 minute adaptive challenge in English, Hindi or Kannada, then a short spoken interview that follows up on the answers.'],
  ['Projects and certificates are verified', 'GitHub repos are opened and read, live links are checked, certificates are matched to their issuer. Then the candidate defends the work.'],
  ['The shortlist is ranked by proof', 'Recruiters see proven levels with the evidence behind each one. Names and colleges stay hidden until a candidate agrees.'],
]

export function HireSequence() {
  return (
    <ol className="lp-seq">
      {HIRE.map(([h, p], i) => (
        <li key={h}>
          <span className="lp-seq-n">{String(i + 1).padStart(2, '0')}</span>
          <h3>{h}</h3>
          <p>{p}</p>
        </li>
      ))}
    </ol>
  )
}

export function FieldList() {
  return (
    <ul className="lp-fields">
      {FIELDS.map(({ id, name, task, Icon }) => (
        <li key={id}>
          <Icon size={20} strokeWidth={1.75} aria-hidden="true" />
          <div><b>{name}</b><span>{task}</span></div>
        </li>
      ))}
    </ul>
  )
}

const TALK = [
  ['Meera', 'Your resume says you sized the wiring for a workshop. How long was the cable run?'],
  ['You', 'About 40 metres, single phase, for a 3 kW motor.'],
  ['Meera', 'Then what happens to the voltage drop, and what did you do about it?'],
  ['You', 'It grows with length, so I went one size up, to 4 square millimetres.'],
  ['Meera', 'Good. Why not two sizes up?'],
]

export function InterviewDemo() {
  const [i, setI] = useState(0)
  useEffect(() => {
    const id = setInterval(() => setI(x => (x + 1) % TALK.length), 3200)
    return () => clearInterval(id)
  }, [])
  const shown = TALK.slice(Math.max(0, i - 2), i + 1)
  return (
    <div className="lp-demo lp-talk" aria-label="Sample interview transcript">
      <div className="lp-talk-head">
        <span className="lp-face" aria-hidden="true">
          <svg viewBox="0 0 40 40"><circle cx="20" cy="15" r="7" fill="var(--line2)" /><path d="M6 38c1.5-8 7-12 14-12s12.5 4 14 12" fill="var(--line2)" /></svg>
        </span>
        <div><b>Meera</b><span className="lp-live">Speaking, follows up on your answer</span></div>
        <span className="lp-bars" aria-hidden="true"><i /><i /><i /><i /><i /></span>
      </div>
      <div className="lp-lines" aria-live="off">
        {shown.map(([who, line], k) => (
          <p key={i - shown.length + k + 1} className={who === 'You' ? 'me' : ''}><b>{who}</b>{line}</p>
        ))}
      </div>
    </div>
  )
}

// 25 mL of 0.1 M HCl titrated with 0.1 M NaOH, phenolphthalein indicator.
function phOf(v) {
  const na = 2.5, nb = 0.1 * v, vol = (25 + v) / 1000
  if (Math.abs(na - nb) < 1e-9) return 7
  if (nb < na) return -Math.log10((na - nb) / 1000 / vol)
  return 14 + Math.log10((nb - na) / 1000 / vol)
}
const CURVE = Array.from({ length: 101 }, (_, k) => { const v = k * 0.5; return [v, phOf(v)] })

export function TitrationDemo() {
  const [v, setV] = useState(10)
  const ph = phOf(v)
  const tint = Math.max(0, Math.min(1, (ph - 8.2) / 1.8))
  const x = vv => 10 + (vv / 50) * 200, y = p => 110 - (p / 14) * 100
  const msg = v >= 24.6 && v <= 25.4 ? ['ok', `Equivalence point at ${v.toFixed(1)} mL. The canvas logs every drop as evidence.`]
    : v > 25.4 ? ['warn', 'Past it. Overshooting is recorded too, and the interviewer will ask why.']
    : ['', 'Add base until the indicator just changes colour.']
  return (
    <div className="lp-demo lp-titr">
      <div className="lp-titr-row">
        <svg viewBox="0 0 120 130" className="lp-flask" aria-hidden="true">
          <rect x="54" y="0" width="12" height="34" fill="var(--s1)" stroke="var(--line2)" />
          <path d="M50 34h20v18l30 58a8 8 0 0 1-7 12H27a8 8 0 0 1-7-12l30-58z" fill="var(--s1)" stroke="var(--mut)" strokeWidth="1.5" />
          <path d="M33 86h54l13 24a8 8 0 0 1-7 12H27a8 8 0 0 1-7-12z" style={{ fill: `color-mix(in srgb, var(--ac) ${Math.round(tint * 70)}%, var(--s2))` }} />
        </svg>
        <svg viewBox="0 0 220 120" className="lp-curve" role="img" aria-label={`pH curve, now at ${v.toFixed(1)} mL`}>
          <line x1="10" y1="110" x2="210" y2="110" stroke="var(--line2)" />
          <line x1="10" y1="10" x2="10" y2="110" stroke="var(--line2)" />
          <line x1={x(25)} y1="10" x2={x(25)} y2="110" stroke="var(--line)" strokeDasharray="3 3" />
          <polyline fill="none" stroke="var(--mut)" strokeWidth="1.5" points={CURVE.map(([a, b]) => `${x(a).toFixed(1)},${y(b).toFixed(1)}`).join(' ')} />
          <circle cx={x(v)} cy={y(ph)} r="4.5" fill="var(--ac)" />
          <text x="14" y="20" fontSize="10" fill="var(--dim)">pH</text>
          <text x="208" y="104" fontSize="10" fill="var(--dim)" textAnchor="end">mL base</text>
        </svg>
      </div>
      <label className="lp-range">
        <span>Base added <b>{v.toFixed(1)} mL</b>, pH <b>{ph.toFixed(2)}</b></span>
        <input type="range" min="0" max="40" step="0.1" value={v} onChange={e => setV(+e.target.value)} />
      </label>
      <p className={'lp-msg ' + msg[0]} aria-live="polite">{msg[1]}</p>
    </div>
  )
}
