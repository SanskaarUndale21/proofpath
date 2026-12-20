'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { api } from '@/lib/api'
import { useT } from '@/lib/i18n'
import { useAuth } from '@/lib/auth'
import CardDeck from '@/components/CardDeck'
import HowItWorks from '@/components/HowItWorks'
import { InterviewDemo, TitrationDemo } from '@/components/landing/Sections'
import HireScroll from '@/components/landing/HireScroll'
import FieldOrbit from '@/components/landing/FieldOrbit'
import LandingFX, { MarkText, Tape } from '@/components/landing/LandingFX'

export default function Landing() {
  const t = useT()
  const { user: who } = useAuth()
  const [s, setS] = useState(null), [ready, setReady] = useState(false)
  useEffect(() => { setReady(true); api.stats().then(setS).catch(() => {}) }, [])
  const user = ready ? who : null   // server render has no login: match it on first paint, then show the user's links
  const learnHref = user?.role === 'learner' ? '/l' : '/login?as=learner'
  const hireHref = user?.role === 'recruiter' ? '/r' : '/login?as=recruiter'
  const home = user ? (user.role === 'recruiter' ? '/r' : '/l') : null

  return (
    <div className="lp">
      <LandingFX />
      <section className="lp-hero">
        <h1 className="lp-h">
          <span>{t('land.h1a')}</span>
          <span className="m">{t('land.h1b')}</span>
          <span className="a">{t('land.h1c')}</span>
        </h1>
        <div className="lp-rule" aria-hidden="true" />
        <p className="lp-sub">{t('land.sub')}</p>
        <div className="lp-cta">
          <Link className="lp-pill fill" href={hireHref}>{t('imRecruiter')}</Link>
          <Link className="lp-pill" href={learnHref}>{t('imLearner')}</Link>
        </div>
        <p className="lp-links">
          {home ? <Link href={home}>{t('dashboard')}</Link> : <Link href="/login?as=recruiter">{t('tryDemo')}</Link>}
          <Link href="/verify">{t('verifyCred')}</Link>
        </p>
      </section>

      <section className="deckwrap"><CardDeck /></section>

      <Tape />

      <div className="lp-sec">
        <HireScroll note={s && t('land.demoNote', { a: s.learners, b: s.credentials, c: s.items })} />
      </div>

      <section className="lp-sec">
        <div className="lp-head">
        <h2 className="lp-h2"><MarkText text={t('land.talentHm')} mark={t('land.talentHmk')} /></h2>
        <p className="lp-intro">{t('land.talentIntro')}</p>
        </div>
        <FieldOrbit user={user} />
        <div className="lp-cta left"><Link className="lp-pill fill" href={learnHref}>{t('land.proveSkill')}</Link></div>
      </section>

      <section className="lp-sec">
        <HowItWorks />
      </section>

      <section className="grid2 lp-sec">
        <div className="card hot" data-tilt>
          <div className="kicker">{t('land.forLearners')}</div>
          <h2>{t('land.phoneH')}</h2>
          <p className="muted">{t('land.phoneP')}</p>
          <Link className="btn block" href={learnHref}>{t('imLearner')}</Link>
        </div>
        <div className="card" data-tilt>
          <div className="kicker">{t('land.forRecruiters')}</div>
          <h2>{t('land.searchH')}</h2>
          <p className="muted">{t('land.searchP')}</p>
          <Link className="btn ghost block" href={hireHref}>{t('imRecruiter')}</Link>
        </div>
      </section>

      <section className="lp-sec lp-two">
        <div>
          <h2 className="lp-h2 sm"><MarkText text={t('land.ivHm')} mark={t('land.ivHmk')} /></h2>
          <p className="lp-intro">{t('land.ivP')}</p>
          <InterviewDemo />
          <p style={{ marginTop: 14 }}><Link className="btn ghost" href="/feed">{t('land.seeJobs')}</Link></p>
        </div>
        <div>
          <h2 className="lp-h2 sm"><MarkText text={t('land.labHm')} mark={t('land.labHmk')} /></h2>
          <p className="lp-intro">{t('land.labP')}</p>
          <TitrationDemo />
          <p style={{ marginTop: 14 }}><Link className="btn ghost" href="/l/canvas">{t('land.openCanvas')}</Link></p>
        </div>
      </section>

      <section className="lp-sec lp-fair lp-head">
        <h2 className="lp-h2 sm"><MarkText text={t('land.fairHm')} mark={t('land.fairHmk')} /></h2>
        <p>
          {t('land.fairP')} <Link href="/fairness">{t('land.fairLink')}</Link>
        </p>
      </section>

      <section className="lp-end">
        <h2 className="lp-h lp-h-end"><span><MarkText text={t('land.endHm')} mark={t('land.endHmk')} /></span></h2>
        <div className="lp-cta">
          <Link className="lp-pill fill" href={hireHref}>{t('imRecruiter')}</Link>
          <Link className="lp-pill" href={learnHref}>{t('imLearner')}</Link>
        </div>
      </section>

      <footer className="lp-foot">
        <span>{t('land.foot')}</span>
        <span className="lp-foot-links"><Link href="/how">{t('land.howLink')}</Link><Link href="/fairness">{t('fairness')}</Link><Link href="/verify">{t('verifyCred')}</Link></span>
      </footer>
    </div>
  )
}
