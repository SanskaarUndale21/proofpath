'use client'
// "How a hire happens" as a live funnel. 128 candidates; scroll (or click) through five steps and watch the pile get filtered.
// A keyword never moves anyone. Proof does. Deterministic data, so server and client render the same.
import { useEffect, useMemo, useRef, useState } from 'react'
import './proofshow.css'

const STEPS = [
  ['Apply with a resume', 'Candidates apply the way they already do. Nothing new to learn, no long forms.'],
  ['Keywords are read, not trusted', 'The resume tells us which skills to test. A keyword never moves anyone up the list on its own.'],
  ['Skills are proven', 'A 10 minute adaptive challenge in English, Hindi or Kannada, then a short spoken interview that follows up on the answers.'],
  ['Projects and certificates are verified', 'GitHub repos are opened and read, live links are checked, certificates are matched to their issuer. Then the candidate defends the work.'],
  ['The shortlist is ranked by proof', 'Recruiters see proven levels with the evidence behind each one. Names and colleges stay hidden until a candidate agrees.'],
]
const COLS = 16, N = 128

function rng(seed) { return () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }

function useCandidates() {
  return useMemo(() => {
    const r = rng(42)
    const c = Array.from({ length: N }, (_, i) => {
      const kw = r() < 0.64, proven = r() < 0.37, lv = proven ? 2 + Math.floor(r() * 3) : Math.floor(r() * 2), verified = proven && r() < 0.5
      return { i, kw, proven, lv, verified, score: lv * 10 + (verified ? 5 : 0) + r() }
    })
    const short = c.filter(x => x.verified).sort((a, b) => b.score - a.score)
    short.forEach((x, k) => { x.rank = k + 1 })
    const order5 = [...short, ...c.filter(x => !x.verified)].map(x => x.i)   // where each candidate sits in step 5
    const pos5 = []; order5.forEach((id, p) => { pos5[id] = p })
    return { c, counts: { kw: c.filter(x => x.kw).length, proven: c.filter(x => x.proven).length, verified: short.length }, pos5 }
  }, [])
}

export default function HireFunnel() {
  const { c, counts, pos5 } = useCandidates()
  const [step, setStep] = useState(0)            // 0 = not started
  const refs = useRef([])
  const stageRef = useRef(null)
  const [manual, setManual] = useState(false)

  useEffect(() => {
    const io = new IntersectionObserver(es => {
      es.forEach(e => { if (e.isIntersecting) setStep(Number(e.target.dataset.s) + 1) })
    }, { rootMargin: '-42% 0px -48% 0px', threshold: 0 })
    refs.current.forEach(el => el && io.observe(el))
    return () => io.disconnect()
  }, [])

  const s = step
  const caption = [
    '', `${N} applied`, `${counts.kw} mention the keyword. 0 moved up.`, `${counts.proven} proved the skill`, `${counts.verified} are also verified`, `Top ${Math.min(6, counts.verified)} of ${N}, ranked by proof`,
  ][s]
  const pos = x => (s >= 5 ? pos5[x.i] : x.i)

  return (
    <div className="hf">
      <div className="hf-stagewrap">
        <div className="hf-stage" ref={stageRef} data-step={s} aria-hidden="true">
          <div className="hf-grid">
            {c.map(x => {
              const p = pos(x)
              return (
                <div key={x.i} className="hf-cell" style={{ '--x': p % COLS, '--y': Math.floor(p / COLS), '--d': `${(x.i % 32) * 14}ms` }}
                  data-k={x.kw ? 1 : 0} data-p={x.proven ? 1 : 0} data-v={x.verified ? 1 : 0} data-r={x.rank && x.rank <= 6 && s >= 5 ? x.rank : undefined}>
                  <i />
                </div>
              )
            })}
          </div>
        </div>
        <div className="hf-cap" aria-live="polite"><b key={s}>{caption || 'Scroll to follow a hiring round'}</b><span>{s ? `Step ${s} of 5` : ''}</span></div>
      </div>
      <ol className="hf-steps">
        {STEPS.map(([h, p], i) => (
          <li key={h} ref={el => (refs.current[i] = el)} data-s={i} className={s === i + 1 ? 'on' : s > i + 1 ? 'past' : ''}>
            <button onClick={() => { setStep(i + 1); setManual(true) }} aria-current={s === i + 1 ? 'step' : undefined}>
              <span className="hf-n">{i + 1}</span>
              <span className="hf-t"><b>{h}</b><span>{p}</span></span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  )
}
