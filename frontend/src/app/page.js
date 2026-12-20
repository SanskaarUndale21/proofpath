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
import { Marquee, Results } from '@/components/landing/Bold'
import ClaimSplit from '@/components/landing/ClaimSplit'

const VerifyLive = dynamic(() => import('@/components/landing/VerifyLive'), { ssr: false, loading: () => <div className="lp-sec vf-ph" id="verify" /> })
const ReRank = dynamic(() => import('@/components/landing/ReRank'), { ssr: false, loading: () => <div className="lp-sec rr-ph" id="recruiters" /> })
const LangProof = dynamic(() => import('@/components/landing/LangProof'), { ssr: false, loading: () => <div className="lp-sec lg-ph" id="learners" /> })
const IntegrityLine = dynamic(() => import('@/components/landing/IntegrityLine'), { ssr: false, loading: () => <div className="lp-sec il-ph" id="fair" /> })
const Personas = dynamic(() => import('@/components/landing/Personas'), { ssr: false, loading: () => <div className="lp-sec pe-ph" /> })
const Faq = dynamic(() => import('@/components/landing/Faq'), { ssr: false, loading: () => <div className="lp-sec fq-ph" /> })
const JobChips = dynamic(() => import('@/components/landing/Faq').then(m => m.JobChips), { ssr: false })
const FieldOrbit = dynamic(() => import('@/components/landing/FieldOrbit'), { ssr: false, loading: () => <div className="orbit-ph" /> })

// the closing seal as a single outline: a 16 lobe rosette
const SEAL = (() => {
  const p = []
  for (let i = 0; i < 32; i++) { const a = Math.PI * i / 16 - Math.PI / 2, r = i % 2 ? 128 : 150; p.push(`${(210 + r * Math.cos(a)).toFixed(1)},${(210 + r * Math.sin(a)).toFixed(1)}`) }
  return 'M' + p.join('L') + 'Z'
})()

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

      <ClaimSplit />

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

      <ReRank />

      <Results />

      <LangProof />

      <IntegrityLine />

      <Personas />

      <section className="lp-sec lp-jobs lp-box">
        <div>
          <p className="lp-eb">{t('land.eb.jobs')}</p>
          <h2 className="lp-h2"><MarkText text={t('land.jobsHm')} mark={t('land.jobsHmk')} /></h2>
          <p className="lp-boxp">{t('land.jobsP')}</p>
        </div>
        <div className="lp-jobs-r">
          <JobChips />
          <Link className="btn lp-go" href="/feed">{t('land.seeJobs')} <Icon n="arrow" size={16} /></Link>
        </div>
      </section>

      <Faq />

      <section className="lp-end">
        <p className="lp-chip"><i aria-hidden="true" />{t('land.chip')}</p>
        <svg className="lp-end-seal" viewBox="0 0 420 420" aria-hidden="true"><circle cx="210" cy="210" r="206" /><circle cx="210" cy="210" r="190" /><path d={SEAL} /><path d="M160 214 l34 34 l70 -76" /></svg>
        <h2 className="lp-h lp-h-end"><MarkText text={t('land.endHm')} mark={t('land.endHmk')} /></h2>
        <p className="lp-end-line">{t('lp2.end.line')}</p>
        <div className="lp-cta">
          <Link className="btn lp-go" href={hireHref}>{t('imRecruiter')} <Icon n="arrow" size={16} /></Link>
          <Link className="btn lp-white" href={learnHref}>{t('imLearner')}</Link>
          <Link className="lp-textlink" href="/verify">{t('verifyCred')}</Link>
        </div>
      </section>

      <footer className="lp-foot">
        <span>{t('land.foot')}<br /><small>{t('lp2.foot.team')}</small></span>
        <span className="lp-foot-links"><Link href="/how">{t('land.howLink')}</Link><Link href="/fairness">{t('fairness')}</Link><Link href="/verify">{t('verifyCred')}</Link><a href="https://github.com/SanskaarUndale21/proofpath/blob/main/docs/RESULTS.md" target="_blank" rel="noopener noreferrer">{t('lp2.foot.res')}</a></span>
      </footer>
    </div>
  )
}
