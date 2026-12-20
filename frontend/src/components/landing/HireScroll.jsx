'use client'
// "How a hire happens" as a pinned horizontal story. On wide screens the section pins and the five steps
// slide sideways as the page scrolls (scroll speed stays native); a rail at the top fills as you go and each
// step plays a small visual once it is reached. On phones, or with reduced motion, it is a vertical list and
// each visual plays when it scrolls into view (or is shown finished).
import { useEffect, useRef, useState } from 'react'
import { Mark } from './LandingFX'
import './motion.css'

const STEPS = [
  ['Apply with a resume', 'Candidates apply the way they already do. Nothing new to learn, no long forms.', 'Resume'],
  ['Keywords are read, not trusted', 'The resume tells us which skills to test. A keyword never moves anyone up the list on its own.', 'Keywords'],
  ['Skills are proven', 'A 10 minute adaptive challenge in English, Hindi or Kannada, then a short spoken interview that follows up on the answers.', 'Proof'],
  ['Projects and certificates are verified', 'GitHub repos are opened and read, live links are checked, certificates are matched to their issuer. Then the candidate defends the work.', 'Verify'],
  ['The shortlist is ranked by proof', 'Recruiters see proven levels with the evidence behind each one. Names and colleges stay hidden until a candidate agrees.', 'Shortlist'],
]
const clamp = (v, a, b) => Math.min(b, Math.max(a, v))

function VResume() {
  return (
    <div className="v-doc">
      <div className="v-doc-h"><i /><span><i /><i /></span></div>
      {['w90', 'w70 kw', 'w80', 'w60 kw2', 'w75'].map((c, i) => (
        <div key={i} className={'v-line ' + c} style={{ '--d': i }}>
          {c.includes('kw2') ? <em>SQL</em> : c.includes('kw') ? <em>Python</em> : null}
        </div>))}
    </div>
  )
}
function VKeywords() {
  return (
    <div className="v-kw">
      <div className="v-chips">{['Python', 'SQL', 'Excel', 'Team player', 'Leadership', 'Fast learner'].map((k, i) =>
        <span key={k} style={{ '--d': i }}>{k}</span>)}</div>
      <div className="v-stamp">Read, not trusted</div>
      <div className="v-arrow">so we test Python and SQL</div>
    </div>
  )
}
function VProof() {
  const rows = [['Python', 3], ['SQL', 2], ['Debugging', 3]]
  return (
    <div className="v-proof">
      {rows.map(([n, l], r) => (
        <div key={n} className="v-row">
          <span>{n}</span>
          <span className="v-segs">{[0, 1, 2, 3].map(k => <i key={k} className={k < l ? 'f' : ''} style={{ '--d': r * 4 + k }} />)}</span>
          <b style={{ '--d': r * 4 + l }}>{l}</b>
        </div>))}
    </div>
  )
}
function VVerify() {
  const rows = ['Repo owned by the candidate', '214 commits over 38 days', 'Live demo opens', 'Certificate matches the issuer']
  return <ul className="v-checks">{rows.map((r, i) => <li key={r} style={{ '--d': i }}><i aria-hidden="true" />{r}</li>)}</ul>
}
function VRank() {
  // keyword order A B C D, proof order C A D B
  const rows = [['A', 92, 41, 1], ['B', 88, 22, 3], ['C', 61, 87, 0], ['D', 55, 63, 2]]
  return (
    <div className="v-rank">
      <div className="v-rank-h"><span className="k">Keyword order</span><span className="p">Ranked by proof</span></div>
      <div className="v-rank-list">
        {rows.map(([c, kw, pr, to], from) => (
          <div key={c} className={'v-rrow' + (to === 0 ? ' top' : '')} style={{ '--from': from, '--to': to }}>
            <b>Candidate {c}</b><span className="k">{kw}% keywords</span><span className="p">{pr} proof</span>
          </div>))}
      </div>
    </div>
  )
}
const VIS = [VResume, VKeywords, VProof, VVerify, VRank]

export default function HireScroll({ note }) {
  const sec = useRef(null), stage = useRef(null), track = useRef(null)
  const [flat, setFlat] = useState(false)
  const [at, setAt] = useState(-1)
  const [seen, setSeen] = useState(() => new Set())

  useEffect(() => {
    const mq = matchMedia('(max-width: 899px), (prefers-reduced-motion: reduce)')
    const upd = () => setFlat(mq.matches)
    upd(); mq.addEventListener('change', upd)
    return () => mq.removeEventListener('change', upd)
  }, [])

  useEffect(() => {
    if (flat) {
      track.current && (track.current.style.transform = '')
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) { setSeen(new Set(STEPS.map((_, i) => i))); return }
      const io = new IntersectionObserver(es => es.forEach(e => {
        if (e.isIntersecting) setSeen(s => new Set(s).add(+e.target.dataset.i))
      }), { rootMargin: '0px 0px -25% 0px' })
      sec.current.querySelectorAll('.hs-card').forEach(c => io.observe(c))
      return () => io.disconnect()
    }
    let raf = 0
    const tick = () => {
      raf = 0
      const s = sec.current, st = stage.current, tr = track.current
      if (!s || !st || !tr) return
      const span = s.offsetHeight - st.offsetHeight
      const p = span > 0 ? clamp(-s.getBoundingClientRect().top / span, 0, 1) : 0
      const shift = Math.max(0, tr.scrollWidth - tr.parentElement.clientWidth)
      tr.style.transform = `translateX(${-p * shift}px)`
      st.style.setProperty('--hp', p.toFixed(4))
      const s0 = s.getBoundingClientRect().top < innerHeight * 0.4
      const a = s0 ? Math.round(p * (STEPS.length - 1)) : -1
      setAt(a)
      if (a >= 0) setSeen(prev => (prev.has(a) ? prev : new Set([...prev, ...STEPS.map((_, i) => i).filter(i => i <= a)])))
    }
    const on = () => { if (!raf) raf = requestAnimationFrame(tick) }
    addEventListener('scroll', on, { passive: true }); addEventListener('resize', on)
    tick()
    return () => { removeEventListener('scroll', on); removeEventListener('resize', on); cancelAnimationFrame(raf) }
  }, [flat])

  const jump = i => {
    const s = sec.current, span = s.offsetHeight - stage.current.offsetHeight
    scrollTo({ top: scrollY + s.getBoundingClientRect().top + (i / (STEPS.length - 1)) * span + 2, behavior: 'smooth' })
  }

  return (
    <section ref={sec} className={'hs' + (flat ? ' flat' : '')} style={{ '--n': STEPS.length }}>
      <div ref={stage} className="hs-stage">
        <div className="hs-head">
          <h2 className="lp-h2">How a <Mark>hire</Mark> happens</h2>
          <div>
            <p className="lp-intro">A keyword match tells you someone wrote a word. ProofPath checks whether they can do the work.</p>
            {note && <p className="lp-note">{note}</p>}
          </div>
        </div>

        {!flat && (
          <ol className="hs-rail" aria-label="Steps">
            <span className="hs-rail-fill" aria-hidden="true" />
            {STEPS.map(([h, , short], i) => (
              <li key={h} className={(i <= at ? 'done' : '') + (i === at ? ' cur' : '')}>
                <button type="button" onClick={() => jump(i)} aria-label={`Step ${i + 1}: ${h}`}>
                  <span className="n">{String(i + 1).padStart(2, '0')}</span><span className="t">{short}</span>
                </button>
              </li>))}
          </ol>
        )}

        <div className="hs-view">
          <ol ref={track} className="hs-track">
            {STEPS.map(([h, p], i) => {
              const V = VIS[i]
              return (
                <li key={h} data-i={i} className={'hs-card' + (seen.has(i) ? ' seen' : '') + (i === at ? ' cur' : '') + (i === STEPS.length - 1 ? ' last' : '')}>
                  <div className="hs-top"><span className="hs-n">{String(i + 1).padStart(2, '0')}</span><h3>{h}</h3></div>
                  <p>{p}</p>
                  <div className="hs-vis" aria-hidden="true"><V /></div>
                </li>)
            })}
          </ol>
        </div>
      </div>
    </section>
  )
}
