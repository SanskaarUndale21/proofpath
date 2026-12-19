// Landing. Full-bleed, animated, laptop-first. Owner: P4.
import { Suspense, lazy, useContext, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AnimatePresence } from 'framer-motion'
import { useT } from '../i18n'
import { Icon, ThemeCtx, LevelPill } from '../ui'
import { m, Reveal, Stagger, Item, CountUp, Tilt, Magnetic, Words, spot, EASE } from '../motion'
import { api } from '../api'
import { canRender3D } from '../gl'

const HeroScene = lazy(() => import('../HeroScene'))
const FALLBACK = ['Python', 'SQL', 'JavaScript', 'HTML and CSS', 'Git', 'Debugging', 'Software testing', 'Data cleaning', 'Excel', 'Written communication', 'Attention to detail', 'Customer support', 'Networking basics', 'Linux basics']

function DemoCard() {
  const t = useT()
  const rows = [['Python', 3], ['Bug reports', 3], ['Debugging', 2]]
  return (
    <div className="demo-stage">
      <Tilt max={9}>
        <m.div className="demo-card" initial={{ opacity: 0, y: 50, rotate: 3 }} animate={{ opacity: 1, y: 0, rotate: 0 }} transition={{ duration: 1, delay: 0.5, ease: EASE }}>
          <div className="row between"><span className="eyebrow" style={{ color: '#DDA15E' }}>ProofPath · Ed25519</span><Icon n="shield" size={20} /></div>
          <div className="who">Asha</div>
          <div className="small" style={{ opacity: .75 }}>Junior QA Tester · Hubballi</div>
          <div style={{ marginTop: 14 }}>
            {rows.map(([n, l], i) => (
              <div className="demo-skill" key={n}><span>{n}</span><LevelPill level={l} />
                <div className="demo-bar"><m.i initial={{ width: 0 }} animate={{ width: `${(l / 4) * 100}%` }} transition={{ duration: 1.1, delay: 1.1 + i * 0.15, ease: EASE }} /></div></div>))}
          </div>
          <div className="small" style={{ opacity: .7, marginTop: 12 }}>{t('noCollege')}</div>
        </m.div>
      </Tilt>
      <m.span className="float-chip" style={{ top: 6, left: -6 }} initial={{ opacity: 0, scale: .7 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 1.4, duration: .6, ease: EASE }}><Icon n="mic" />{t('chipLang')}</m.span>
      <m.span className="float-chip" style={{ bottom: 70, left: -22, animationDelay: '-2s' }} initial={{ opacity: 0, scale: .7 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 1.7, duration: .6, ease: EASE }}><Icon n="scale" />{t('chipBlind')}</m.span>
      <m.div className="verified-stamp" initial={{ opacity: 0, scale: 2.2, rotate: -20 }} animate={{ opacity: 1, scale: 1, rotate: -6 }} transition={{ delay: 2.2, type: 'spring', stiffness: 260, damping: 14 }}><Icon n="check" size={18} strokeWidth="3" />{t('chipVer')}</m.div>
    </div>
  )
}

function Hero() {
  const t = useT(), { theme } = useContext(ThemeCtx)
  const [gl, setGl] = useState(false)
  useEffect(() => { setGl(canRender3D()) }, [])
  return (
    <section className="hero">
      <div className="hero-bg" /><div className="hero-grid" /><div className="hero-noise" />
      {gl && <Suspense fallback={null}><HeroScene dark={theme === 'dark'} /></Suspense>}
      <div className="wrap hero-in">
        <div>
          <m.span className="eyebrow" initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: .6 }}><span className="live" /> CodeBharat 2026 · {t('demoNote')}</m.span>
          <h1 className="display">
            <span style={{ display: 'block' }}><Words text={t('heroA')} delay={0.1} /></span>
            <em style={{ display: 'block' }}><Words text={t('heroB')} delay={0.35} /></em>
            <span className="strike" style={{ display: 'block', width: 'fit-content' }}><Words text={t('heroC')} delay={0.6} /></span>
          </h1>
          <m.p className="lead" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .8, delay: .9, ease: EASE }}>{t('heroSub')}</m.p>
          <m.div className="hero-actions" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .8, delay: 1.05, ease: EASE }}>
            <Magnetic><Link to="/onboard" className="btn lg">{t('learner')}<Icon n="arrow" /></Link></Magnetic>
            <Magnetic><Link to="/recruiter" className="btn lg ghost"><Icon n="search" />{t('recruiter')}</Link></Magnetic>
            <Magnetic><Link to="/verify" className="btn lg ghost"><Icon n="shield" />{t('verify')}</Link></Magnetic>
          </m.div>
          <m.div className="hero-meta" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.4, duration: .8 }}>
            <span><Icon n="zap" />{t('hm1')}</span><span><Icon n="wifi" />{t('hm2')}</span><span><Icon n="mic" />{t('hm3')}</span>
          </m.div>
        </div>
        <DemoCard />
      </div>
    </section>
  )
}

function Mock({ step }) {
  const t = useT()
  const views = [
    <div key="1"><div className="eyebrow">{t('question')} 3</div><p className="display" style={{ fontSize: 26, margin: '14px 0' }}>print(sum(range(4, 12)))</p>
      {['60', '68', '72'].map((o, i) => <div key={o} className="opt" style={{ marginTop: 8, borderColor: i === 1 ? 'var(--brand)' : undefined, background: i === 1 ? 'var(--brand-soft)' : undefined }}><kbd>{'ABC'[i]}</kbd>{o}</div>)}</div>,
    <div key="2"><div className="row between"><b>Written communication</b><LevelPill level={3} /></div><div className="bar" style={{ marginTop: 14 }}><i style={{ width: '75%' }} /></div>
      <div className="quote">“Steps: open form, leave name empty, tap Save. Expected an error, but it closes.”</div><p className="small muted" style={{ marginTop: 10 }}>{t('quotesHead')}</p></div>,
    <div key="3"><div className="row between"><b>{t('week')} 1</b><span className="badge">155 {t('min')}</span></div>
      {['Software testing: common mistakes', 'Test case design: guided project'].map((x, i) => <div className="res" key={x}><div className="t">{x}</div><div className="meta"><span className="badge ok">Kannada</span><span className="badge ok">{t('lowData')}</span></div></div>)}
      <div className="checkpoint"><Icon n="flag" />{t('checkpoint')}: Retake bug report</div></div>,
    <div key="4" style={{ textAlign: 'center' }}><div className="stamp ok" style={{ padding: 24 }}><div className="big" style={{ width: 64, height: 64 }}><Icon n="check" strokeWidth="3" style={{ width: 36, height: 36 }} /></div><h2 style={{ fontSize: 34 }}>{t('valid')}</h2></div>
      <p className="small muted" style={{ marginTop: 12 }}>{t('how4d')}</p></div>,
  ]
  return <div className="mock" style={{ minHeight: 360 }}><AnimatePresence mode="wait"><m.div key={step} initial={{ opacity: 0, y: 20, scale: .98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -14 }} transition={{ duration: .35, ease: EASE }}>{views[step]}</m.div></AnimatePresence></div>
}

export default function Home() {
  const t = useT()
  const [skills, setSkills] = useState(FALLBACK), [step, setStep] = useState(0)
  useEffect(() => { api.meta().then(x => setSkills(x.skills.map(s => s.name))).catch(() => {}) }, [])
  const strip = [...skills, ...skills]
  const feats = [
    ['f1', 'layers', 'b4'], ['f2', 'eye', 'b2'], ['f3', 'mic', 'b2'], ['f4', 'book', 'b4'], ['f5', 'shield', 'b4'], ['f6', 'scale', 'b2'],
  ]
  return (
    <div>
      <Hero />
      <div className="marquee" aria-hidden="true"><div className="marquee-track">{strip.map((s, i) => <span className="chip" key={i}>{s}</span>)}</div></div>

      <section className="sec"><div className="wrap">
        <Reveal className="stats-wrap"><div className="stats">
          {[[120, '', 'st1'], [8, '', 'st2'], [3, '', 'st3'], [0, '', 'st4']].map(([n, s, k]) => <div key={k}><b><CountUp to={n} suffix={s} /></b><span>{t(k)}</span></div>)}
        </div></Reveal>
      </div></section>

      <section className="sec" style={{ paddingTop: 0 }}><div className="wrap">
        <Reveal className="sec-head"><span className="eyebrow">{t('sameDegree')}</span><h2>{t('sameDegree')}</h2><p>{t('sameDegreeSub')}</p></Reveal>
        <div className="contrast">
          <Reveal><div className="paper"><div className="t">Certificate</div><div className="nm">Asha</div><div className="ln">B.Sc. · Tier 3 college</div><div className="seal"><Icon n="award" size={26} /></div></div></Reveal>
          <Reveal delay={.15}><div className="vs">vs</div></Reveal>
          <Reveal delay={.3}><div className="paper proof"><div className="t">ProofPath</div><div className="nm">Asha</div><div className="ln">Python 3 · Bug reports 3 · Debugging 2</div><div className="seal"><Icon n="check" size={26} strokeWidth="3" /></div></div></Reveal>
        </div>
      </div></section>

      <section className="sec" style={{ background: 'var(--bg2)', borderBlock: '1px solid var(--line)' }}><div className="wrap steps-sticky">
        <div className="stick"><span className="eyebrow">{t('stepsEy')}</span><h2 style={{ margin: '14px 0 28px' }}>{t('howTitle')}</h2><Mock step={step} /></div>
        <div>{[1, 2, 3, 4].map((i, idx) => (
          <m.div className="step-i" key={i} onViewportEnter={() => setStep(idx)} viewport={{ margin: '-45% 0px -45% 0px' }} animate={{ opacity: step === idx ? 1 : .45 }} transition={{ duration: .4 }} style={{ minHeight: 200 }}>
            <div className="step-n">0{i}</div><div><h3>{t('how' + i)}</h3><p>{t('how' + i + 'd')}</p></div></m.div>))}</div>
      </div></section>

      <section className="sec"><div className="wrap">
        <Reveal className="sec-head"><span className="eyebrow">{t('featEy')}</span><h2>{t('featTitle')}</h2></Reveal>
        <Stagger className="bento" gap={.07}>{feats.map(([k, ic, w]) => (
          <Item className={w} key={k}>
            <div className="card spot" onPointerMove={spot}><span className="ic"><Icon n={ic} /></span><h3>{t(k)}</h3><p>{t(k + 'd')}</p></div></Item>))}</Stagger>
      </div></section>

      <section className="sec" style={{ paddingTop: 0 }}><div className="wrap">
        <Reveal><div className="cta-band"><h2>{t('ctaTitle')}</h2><p>{t('ctaSub')}</p>
          <Magnetic strength={.3}><Link className="btn lg light" to="/onboard">{t('start')}<Icon n="arrow" /></Link></Magnetic></div></Reveal>
      </div></section>
    </div>
  )
}
