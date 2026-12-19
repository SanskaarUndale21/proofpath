'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { api } from '@/lib/api'
import { useT } from '@/lib/i18n'
import { useAuth } from '@/lib/auth'
import CardDeck from '@/components/CardDeck'
import HowItWorks from '@/components/HowItWorks'

export default function Landing() {
  const t = useT()
  const { user } = useAuth()
  const [s, setS] = useState(null)
  useEffect(() => { api.stats().then(setS).catch(() => {}) }, [])
  const learnHref = user?.role === 'learner' ? '/l' : '/login?as=learner'
  const hireHref = user?.role === 'recruiter' ? '/r' : '/login?as=recruiter'
  return (
    <>
      <section className="hero herocenter">
        <h1 className="display"><span className="ln">{t('heroA')}</span><span className="ln">{t('heroB')}</span><span className="ln"><span className="ac">{t('heroC')}</span></span></h1>
        <p className="lede">{t('heroSub')}</p>
        <div className="cta">
          <Link className="btn" href={learnHref}>{t('imLearner')}</Link>
          <Link className="btn ghost" href={hireHref}>{t('imRecruiter')}</Link>
        </div>
        <Link href="/verify" className="muted">{t('verifyCred')}</Link>
      </section>

      <section className="deckwrap"><CardDeck /></section>

      {s && <p className="muted statline">{s.learners} learners · {s.credentials} signed credentials · {s.items} adaptive tasks · {s.skills} mapped skills</p>}

      <HowItWorks />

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
        <span>ProofPath, fictional data only</span>
        <Link href="/fairness">{t('fairness')}</Link><Link href="/verify">{t('verifyCred')}</Link>
      </footer>
    </>
  )
}
