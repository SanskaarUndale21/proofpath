'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { api } from '@/lib/api'
import { useT } from '@/lib/i18n'
import { useAuth } from '@/lib/auth'

const STEPS = [
  ['01', 'Prove', 'Adaptive challenges: build code from blocks, find the bug, spot the wrong row. Questions get harder or easier with every answer. Fresh numbers each time, so answers cannot be copied.', 'Rasch adaptive engine picks the most informative next task'],
  ['02', 'Talk', 'Meera, an AI interviewer, asks you questions out loud in English, Hindi or Kannada and follows up on what you said. Answer by voice or typing.', 'Follow-ups follow a visible rule: probe the missing reason, example or trade-off'],
  ['03', 'See why', 'Every skill level shows the exact evidence: which tasks, how hard, and the lines from your answer that earned it.', 'Scored on a public 0 to 4 rubric, cross-checked by two scorers'],
  ['04', 'Grow', 'A skill map shows your gaps against a real job, and a week-by-week plan of free resources in your language, sized to your data plan.', 'Prerequisite graph first, then the shortest path'],
  ['05', 'Get verified', 'A signed credential with a QR. Any employer checks it in seconds. Change one level and it turns red.', 'Ed25519 signature, evidence fingerprints, hash-chained history'],
]

export default function Landing() {
  const t = useT()
  const { user } = useAuth()
  const [s, setS] = useState(null)
  useEffect(() => { api.stats().then(setS).catch(() => {}) }, [])
  const learnHref = user?.role === 'learner' ? '/l' : '/login?as=learner'
  const hireHref = user?.role === 'recruiter' ? '/r' : '/login?as=recruiter'
  return (
    <>
      <section className="hero">
        <span className="pill"><b />CodeBharat 2026 · PS 3 · demo</span>
        <h1 className="display">{t('heroA')}<br /><em>{t('heroB')}</em><br /><span className="ac">{t('heroC')}</span></h1>
        <p className="lede" style={{ margin: '0 auto' }}>{t('heroSub')}</p>
        <div className="cta">
          <Link className="btn" href={learnHref}>{t('imLearner')} →</Link>
          <Link className="btn ghost" href={hireHref}>{t('imRecruiter')}</Link>
        </div>
        <Link href="/verify" className="muted">{t('verifyCred')} ↗</Link>
      </section>

      {s && <div className="grid" style={{ margin: '40px 0' }}>
        {[[s.learners, 'mock learners'], [s.credentials, 'signed credentials'], [s.items, 'adaptive tasks'], [s.skills, 'skills mapped']].map(([v, l]) =>
          <div className="card stat" key={l}><div className="big">{v}</div><div className="muted">{l}</div></div>)}
      </div>}

      <section className="narrow" style={{ margin: '50px auto' }}>
        <div className="kicker">The problem</div>
        <h1>Asha built a working app. Nobody looked, because her college wasn't on the list.</h1>
        <p className="lede">Degrees look identical. Marks reward memory. Claims can't be checked in the six seconds a recruiter has. Talent isn't missing. Trusted evidence is.</p>
      </section>

      <section className="steps">
        <div className="kicker">How it works</div>
        {STEPS.map(([k, h, p, n]) => (
          <div className="step" key={k}>
            <div className="k">STEP {k}</div>
            <div><h2 style={{ marginTop: 0 }}>{h}</h2><p className="muted" style={{ fontSize: 16 }}>{p}</p><div className="note">{n}</div></div>
          </div>
        ))}
      </section>

      <section className="grid2" style={{ marginTop: 40 }}>
        <div className="card hot">
          <div className="kicker">For learners</div>
          <h2>Built for a ₹7,000 phone</h2>
          <p className="muted">Under 100 KB to start. No video. Works on patchy data. Every screen in English, हिन्दी, ಕನ್ನಡ.</p>
          <Link className="btn block" href={learnHref}>{t('imLearner')}</Link>
        </div>
        <div className="card">
          <div className="kicker">For recruiters</div>
          <h2>Search by what people can do</h2>
          <p className="muted">Blind by default: no names, no colleges, no marks. Every level opens to the evidence behind it.</p>
          <Link className="btn ghost block" href={hireHref}>{t('imRecruiter')}</Link>
        </div>
      </section>

      <footer className="footer row muted">
        <span>ProofPath · fictional data only</span>
        <Link href="/fairness">{t('fairness')}</Link><Link href="/verify">{t('verifyCred')}</Link>
      </footer>
    </>
  )
}
