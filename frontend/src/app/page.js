'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { api } from '@/lib/api'
import { useT } from '@/lib/i18n'
import { useAuth } from '@/lib/auth'
import { Lvl, NeedMeter } from '@/components/Viz'

const STEPS = [
  ['Prove', 'Adaptive challenges: build code from blocks, find the bug, spot the wrong row. Questions get harder or easier with every answer. Fresh numbers each time, so answers cannot be copied.', 'Rasch adaptive engine picks the most informative next task'],
  ['Talk', 'Meera, an AI interviewer, asks you questions out loud in English, Hindi or Kannada and follows up on what you said. Answer by voice or typing.', 'Follow-ups follow a visible rule: probe the missing reason, example or trade-off'],
  ['See why', 'Every skill level shows the exact evidence: which tasks, how hard, and the lines from your answer that earned it.', 'Scored on a public 0 to 4 rubric, cross-checked by two scorers'],
  ['Grow', 'A skill map shows your gaps against a real job, and a week-by-week plan of free resources in your language, sized to your data plan.', 'Prerequisite graph first, then the shortest path'],
  ['Get verified', 'A signed credential with a QR. Any employer checks it in seconds. Change one level and it turns red.', 'Ed25519 signature, evidence fingerprints, hash-chained history'],
]
const SPECIMEN = [['Python', 3], ['Bug reports', 3], ['Debugging', 2]]

export default function Landing() {
  const t = useT()
  const { user } = useAuth()
  const [s, setS] = useState(null)
  useEffect(() => { api.stats().then(setS).catch(() => {}) }, [])
  const learnHref = user?.role === 'learner' ? '/l' : '/login?as=learner'
  const hireHref = user?.role === 'recruiter' ? '/r' : '/login?as=recruiter'
  const figures = s ? [[s.learners, 'mock learners'], [s.credentials, 'signed credentials'], [s.items, 'adaptive tasks'], [s.skills, 'skills mapped']] : []
  return (
    <>
      <section className="h-hero">
        <div className="wrap">
          <div className="hero">
            <span className="pill rv"><b />CodeBharat 2026 · PS 3 · demo, fictional learners</span>
            <h1 className="display rv" style={{ '--d': '.05s' }}>{t('heroA')}<br />{t('heroB')}<br /><em>{t('heroC')}</em></h1>
            <p className="lede rv" style={{ '--d': '.12s' }}>{t('heroSub')}</p>
            <div className="cta rv" style={{ '--d': '.18s' }}>
              <Link className="btn" href={learnHref}>{t('imLearner')} →</Link>
              <Link className="btn ghost" href={hireHref}>{t('imRecruiter')}</Link>
            </div>
            <Link href="/verify" className="muted rv" style={{ '--d': '.24s' }}>{t('verifyCred')} ↗</Link>
          </div>

          <aside className="paper rv" style={{ '--d': '.15s' }} aria-label="Example credential">
            <div className="muted" style={{ fontWeight: 700 }}>ProofPath credential · Ed25519 signed</div>
            <div className="who" style={{ margin: '8px 0 2px' }}>Asha</div>
            <div className="muted">Junior QA Tester · Hubballi</div>
            <div style={{ marginTop: 14 }}>
              {SPECIMEN.map(([n, v]) => (
                <div className="srow" key={n}><span>{n}</span><NeedMeter have={v} /><Lvl v={v} /></div>
              ))}
            </div>
            <div className="seal">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2l8 3v6c0 5-3.4 9-8 11-4.6-2-8-6-8-11V5z" /><path d="M8.5 12l2.5 2.5 5-5" /></svg>
              No college. No marks. Only what she proved.
            </div>
          </aside>
        </div>
      </section>

      {s && (
        <section className="band" aria-label="Numbers">
          <div className="wrap">
            {figures.map(([v, l], i) => <div key={l} className="rv" style={{ '--d': `${i * .07}s` }}><div className="big">{v}</div><div className="lab">{l}</div></div>)}
          </div>
        </section>
      )}

      <section className="h-sec">
        <div className="wrap two">
          <h1 className="rv">Asha built a working app. Nobody looked, because her college wasn't on the list.</h1>
          <div className="rv" style={{ '--d': '.1s' }}>
            <p className="lede" style={{ marginTop: 6 }}>Degrees look identical. Marks reward memory. Claims can't be checked in the six seconds a recruiter has.</p>
            <p className="lede">Talent isn't missing. Trusted evidence is.</p>
          </div>
        </div>
      </section>

      <section className="h-sec sand">
        <div className="wrap two">
          <div className="sticky rv">
            <h1>How it works</h1>
            <p className="lede">Five steps from "I think I can" to a credential an employer can check on their own phone.</p>
          </div>
          <ol className="steps">
            {STEPS.map(([h, p, n]) => (
              <li key={h} className="rv"><h2>{h}</h2><p>{p}</p><div className="note">{n}</div></li>
            ))}
          </ol>
        </div>
      </section>

      <section className="aud">
        <div className="l">
          <h2 className="rv">Built for a ₹7,000 phone</h2>
          <p className="muted rv" style={{ '--d': '.08s' }}>Under 100 KB to start. No video. Works on patchy data. Every screen in English, हिन्दी, ಕನ್ನಡ.</p>
          <Link className="btn rv" style={{ '--d': '.14s' }} href={learnHref}>{t('imLearner')} →</Link>
        </div>
        <div className="r">
          <h2 className="rv">Search by what people can do</h2>
          <p className="muted rv" style={{ '--d': '.08s' }}>Blind by default: no names, no colleges, no marks. Every level opens to the evidence behind it.</p>
          <Link className="btn rv" style={{ '--d': '.14s' }} href={hireHref}>{t('imRecruiter')} →</Link>
        </div>
      </section>

      <footer className="bigfoot">
        <div className="wrap">
          <p className="name" aria-hidden="true">ProofPath</p>
          <div className="row">
            <span>ProofPath · fictional data only</span>
            <Link href="/fairness">{t('fairness')}</Link><Link href="/verify">{t('verifyCred')}</Link>
          </div>
        </div>
      </footer>
    </>
  )
}
