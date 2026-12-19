'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { api } from '@/lib/api'
import { useT } from '@/lib/i18n'
import { useAuth } from '@/lib/auth'
import HeroSeal from '@/components/landing/HeroSeal'
import CardDeck from '@/components/CardDeck'
import HowItWorks from '@/components/HowItWorks'
import { HireSequence, FieldList, InterviewDemo, TitrationDemo } from '@/components/landing/Sections'

export default function Landing() {
  const t = useT()
  const { user } = useAuth()
  const [s, setS] = useState(null)
  useEffect(() => { api.stats().then(setS).catch(() => {}) }, [])
  const learnHref = user?.role === 'learner' ? '/l' : '/login?as=learner'
  const hireHref = user?.role === 'recruiter' ? '/r' : '/login?as=recruiter'
  const home = user ? (user.role === 'recruiter' ? '/r' : '/l') : null

  return (
    <div className="lp">
      <section className="lp-hero">
        <h1 className="lp-h">
          <span>Stop reading</span>
          <span className="m">keywords.</span>
          <span className="a">Read proof.</span>
        </h1>
        <div className="lp-rule" aria-hidden="true" />
        <p className="lp-sub">
          ProofPath replaces keyword screening. Every application is checked for proven skills, verified GitHub and project work,
          and genuine certificates. The shortlist is ranked by proof.
        </p>
        <div className="lp-cta">
          <Link className="lp-pill fill" href={hireHref}>{t('imRecruiter')}</Link>
          <Link className="lp-pill" href={learnHref}>{t('imLearner')}</Link>
        </div>
        <p className="lp-links">
          {home ? <Link href={home}>{t('dashboard')}</Link> : <Link href="/login?as=recruiter">{t('tryDemo')}</Link>}
          <Link href="/verify">{t('verifyCred')}</Link>
        </p>
      </section>

      <HeroSeal />

      <section className="deckwrap"><CardDeck /></section>

      <section className="lp-sec">
        <h2 className="lp-h2">How a hire happens</h2>
        <p className="lp-intro">A keyword match tells you someone wrote a word. ProofPath checks whether they can do the work.</p>
        <HireSequence />
        {s && <p className="lp-note">The demo holds {s.learners} candidates, {s.credentials} signed credentials and {s.items} adaptive tasks.</p>}
      </section>

      <section className="lp-sec">
        <h2 className="lp-h2">For the talent a degree does not show</h2>
        <p className="lp-intro">
          Prove one skill in 10 minutes, in English, Hindi or Kannada, on a basic phone. You get a gap map, a week by week path,
          and a signed credential any employer can check offline with a QR code. Not only software:
        </p>
        <FieldList />
        <div className="lp-cta left"><Link className="lp-pill fill" href={learnHref}>Prove a skill</Link></div>
      </section>

      <section className="lp-sec">
        <h2 className="lp-h2">How proving works</h2>
        <p className="lp-intro">What a learner does, step by step, and what decides each result.</p>
        <HowItWorks />
      </section>

      <section className="grid2 lp-sec">
        <div className="card hot">
          <div className="kicker">For learners</div>
          <h2>Built for a ₹7,000 phone</h2>
          <p className="muted">Under 100 KB to start. Works on patchy data. Every screen in English, हिन्दी, ಕನ್ನಡ.</p>
          <Link className="btn block" href={learnHref}>{t('imLearner')}</Link>
        </div>
        <div className="card">
          <div className="kicker">For recruiters</div>
          <h2>Search by what people can do</h2>
          <p className="muted">Blind by default: no names, no colleges, no marks. Every level opens to the evidence behind it.</p>
          <Link className="btn ghost block" href={hireHref}>{t('imRecruiter')}</Link>
        </div>
      </section>

      <section className="lp-sec lp-two">
        <div>
          <h2 className="lp-h2 sm">An interviewer that listens</h2>
          <p className="lp-intro">Meera talks with you face to face, reads your resume and asks about the work you claim. Each follow-up comes from what you just said.</p>
          <InterviewDemo />
          <p style={{ marginTop: 14 }}><Link className="btn ghost" href="/feed">See open jobs and internships</Link></p>
        </div>
        <div>
          <h2 className="lp-h2 sm">Do the experiment, not the quiz</h2>
          <p className="lp-intro">Circuits, titrations, loans and code run on a live canvas. You see it happen, and every step you take becomes evidence. Try it.</p>
          <TitrationDemo />
          <p style={{ marginTop: 14 }}><Link className="btn ghost" href="/l/canvas">Open the full canvas</Link></p>
        </div>
      </section>

      <section className="lp-sec lp-fair">
        <p>
          Fresh numbers on every attempt, so answers cannot be shared. Names, colleges and marks stay hidden from recruiters.
          Proctoring flags, a person decides. <Link href="/fairness">How we keep it fair</Link>
        </p>
      </section>

      <section className="lp-end">
        <h2 className="lp-h lp-h-end"><span>Rank by proof.</span></h2>
        <div className="lp-cta">
          <Link className="lp-pill fill" href={hireHref}>{t('imRecruiter')}</Link>
          <Link className="lp-pill" href={learnHref}>{t('imLearner')}</Link>
        </div>
      </section>

      <footer className="lp-foot">
        <span>ProofPath, fictional data only</span>
        <span className="lp-foot-links"><Link href="/fairness">{t('fairness')}</Link><Link href="/verify">{t('verifyCred')}</Link></span>
      </footer>
    </div>
  )
}
