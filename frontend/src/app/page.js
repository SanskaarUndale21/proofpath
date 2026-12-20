'use client'
import { useEffect, useState } from 'react'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import { useT } from '@/lib/i18n'
import { useAuth } from '@/lib/auth'
import CardDeck from '@/components/CardDeck'
import CredSample from '@/components/landing/CredSample'
import Fluid from '@/components/landing/Fluid'
import { Icon } from '@/components/ui'
import { TitrationDemo } from '@/components/landing/Sections'
import JourneyStack from '@/components/landing/JourneyStack'
import LeakStrip from '@/components/landing/LeakStrip'
import LandingFX, { MarkText } from '@/components/landing/LandingFX'
import { Flow, Marquee, Results } from '@/components/landing/Bold'

const VerifyLive = dynamic(() => import('@/components/landing/VerifyLive'), { ssr: false, loading: () => <div className="lp-sec vf-ph" id="verify" /> })
const FieldOrbit = dynamic(() => import('@/components/landing/FieldOrbit'), { ssr: false, loading: () => <div className="orbit-ph" /> })

export default function Landing() {
  const t = useT()
  const { user: who } = useAuth()
  const [ready, setReady] = useState(false)
  useEffect(() => { setReady(true) }, [])
  const user = ready ? who : null   // server render has no login: match it on first paint, then show the user's links
  const learnHref = user?.role === 'learner' ? '/l' : '/login?as=learner'
  const hireHref = user?.role === 'recruiter' ? '/r' : '/login?as=recruiter'
  const home = user ? (user.role === 'recruiter' ? '/r' : '/l') : null

  return (
    <div className="lp">
      <LandingFX />
      <section className="lp-hero">
        <Fluid />
        <div className="lp-hero-l">
          <p className="lp-chip"><i aria-hidden="true" />{t('land.chip')}</p>
          <h1 className="lp-h">
            <span>{t('land.l1')}</span>
            <span className="m">{t('land.l2')}</span>
            <span className="a">{t('land.l3')}</span>
          </h1>
          <div className="lp-rule" aria-hidden="true" />
          <p className="lp-sub">{t('lp2.hero.sub')}</p>
          <div className="lp-cta">
            <Link className="btn lp-go" href={hireHref}>{t('imRecruiter')} <Icon n="arrow" size={16} /></Link>
            <Link className="btn lp-white" href={learnHref}>{t('imLearner')}</Link>
            <Link className="lp-textlink" href={home || '/verify'}>{home ? t('dashboard') : t('verifyCred')}</Link>
          </div>
          <ul className="lp-trust"><li>{t('lp2.hero.t1')}</li><li>{t('lp2.hero.t2')}</li><li>{t('lp2.hero.t3')}</li></ul>
        </div>
        <div className="lp-credwrap"><CredSample /></div>
        <a className="lp-cue" href="#problem"><i aria-hidden="true" />{t('lp2.hero.cue')}</a>
      </section>

      <Marquee />

      <LeakStrip />

      <Flow />

      <JourneyStack />

      <section className="lp-sec lp-deck">
        <div className="lp-head center">
          <p className="lp-eb">{t('land.eb.deck')}</p>
          <h2 className="lp-h2"><MarkText text={t('land.deckHm')} mark={t('land.deckHmk')} /></h2>
          <p className="lp-intro">{t('land.deckP')}</p>
        </div>
        <div className="deckwrap"><CardDeck /></div>
        <p className="lp-decklink"><a href="#verify">{t('lp2.deck.link')} <span aria-hidden="true">{'\u2193'}</span></a></p>
      </section>

      <VerifyLive />

      <section className="lp-sec" id="fields" aria-labelledby="ob-h">
        <div className="lp-head">
          <div>
            <p className="lp-eb">{t('lp2.ob.eb')}</p>
            <h2 className="lp-h2" id="ob-h"><MarkText text={t('lp2.ob.h')} mark={t('lp2.ob.hm')} /></h2>
          </div>
          <p className="lp-intro">{t('land.talentIntro')}</p>
        </div>
        <FieldOrbit user={user} />
      </section>

      <section className="lp-sec lp-bento">
        <article className="lp-box">
          <p className="lp-eb">{t('land.forLearners')}</p>
          <h2 className="lp-h3">{t('land.phoneH')}</h2>
          <p className="lp-boxp">{t('land.phoneP')}</p>
          <Link className="btn" href={learnHref}>{t('imLearner')} <Icon n="arrow" size={16} /></Link>
        </article>
        <article className="lp-box">
          <p className="lp-eb">{t('land.forRecruiters')}</p>
          <h2 className="lp-h3">{t('land.searchH')}</h2>
          <p className="lp-boxp">{t('land.searchP')}</p>
          <Link className="btn lp-white" href={hireHref}>{t('imRecruiter')} <Icon n="arrow" size={16} /></Link>
        </article>
      </section>

      <Results />

      <section className="lp-sec lp-jobs lp-box">
        <div>
          <p className="lp-eb">{t('land.eb.jobs')}</p>
          <h2 className="lp-h2"><MarkText text={t('land.jobsHm')} mark={t('land.jobsHmk')} /></h2>
          <p className="lp-boxp">{t('land.jobsP')}</p>
        </div>
        <Link className="btn lp-go" href="/feed">{t('land.seeJobs')} <Icon n="arrow" size={16} /></Link>
      </section>

      <section className="lp-sec lp-feat flip">
        <div className="lp-feat-t">
          <p className="lp-eb">{t('land.eb.lab')}</p>
          <h2 className="lp-h2"><MarkText text={t('land.labHm')} mark={t('land.labHmk')} /></h2>
          <p className="lp-intro">{t('land.labP')}</p>
          <ul className="lp-chips"><li>{t('land.ch.lab1')}</li><li>{t('land.ch.lab2')}</li><li>{t('land.ch.lab3')}</li></ul>
          <Link className="btn ghost" href="/l/canvas">{t('land.openCanvas')} <Icon n="arrow" size={16} /></Link>
        </div>
        <div className="lp-win"><div className="lp-win-bar" aria-hidden="true"><i /><i /><i /><span>{t('land.win.lab')}</span></div><TitrationDemo /></div>
      </section>

      <section className="lp-sec lp-box lp-fair">
        <p className="lp-eb">{t('land.eb.fair')}</p>
        <h2 className="lp-h2"><MarkText text={t('land.fairHm')} mark={t('land.fairHmk')} /></h2>
        <p>{t('land.fairP')} <Link href="/fairness">{t('land.fairLink')}</Link></p>
      </section>

      <section className="lp-end">
        <p className="lp-chip"><i aria-hidden="true" />{t('land.chip')}</p>
        <h2 className="lp-h lp-h-end"><MarkText text={t('land.endHm')} mark={t('land.endHmk')} /></h2>
        <div className="lp-cta">
          <Link className="btn lp-go" href={hireHref}>{t('imRecruiter')} <Icon n="arrow" size={16} /></Link>
          <Link className="btn lp-white" href={learnHref}>{t('imLearner')}</Link>
          <Link className="lp-textlink" href="/verify">{t('verifyCred')}</Link>
        </div>
      </section>

      <footer className="lp-foot">
        <span>{t('land.foot')}</span>
        <span className="lp-foot-links"><Link href="/how">{t('land.howLink')}</Link><Link href="/fairness">{t('fairness')}</Link><Link href="/verify">{t('verifyCred')}</Link></span>
      </footer>
    </div>
  )
}
