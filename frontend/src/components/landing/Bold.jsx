'use client'
// Bold landing sections: a full bleed terracotta marquee of fields, the "claim > evidence > credential > job" flow drawn
// with SVG strokes, and the deep ember results band with counters and a rank race (numbers from docs/RESULTS.md,
// backend/scripts/eval_report.py, offline, fixed seeds; update them when the report is regenerated).
// Every animation starts when its section scrolls into view, runs once, and is off under prefers-reduced-motion.
import Link from 'next/link'
import { FileText, FlaskConical, ShieldCheck, BriefcaseBusiness } from 'lucide-react'
import { useT } from '@/lib/i18n'
import CountUp from '@/components/viz/CountUp'
import { useInView } from '@/components/viz/motion'
import { ORBIT } from './fields'
import { Words } from './LandingFX'
import './bold.css'

export function Marquee() {
  const t = useT()
  const row = ORBIT.map(f => (
    <span key={f.id} className="bx-mq-i"><f.Icon size={18} aria-hidden="true" />{t('land.ob.' + f.id + '.name')}<i aria-hidden="true" /></span>
  ))
  return (
    <section className="bx-mq" aria-label={t('vz.l.marquee')} tabIndex={0}>
      <div className="bx-mq-track">
        <div className="bx-mq-row">{row}</div>
        <div className="bx-mq-row" aria-hidden="true">{row}</div>
      </div>
    </section>
  )
}

const STEPS = [['claim', FileText], ['evidence', FlaskConical], ['credential', ShieldCheck], ['job', BriefcaseBusiness]]

// bare: no section or headline (sits under the claims split, S4), with the loop back for people not selected
export function Flow({ bare }) {
  const t = useT()
  const [ref, seen] = useInView(0.3)
  const row = (
    <ol className="bx-flow-row">
      {STEPS.map(([k, I], i) => (
        <li key={k} className="bx-node" style={{ '--i': i }}>
          {i > 0 && <svg className="bx-link" viewBox="0 0 100 24" preserveAspectRatio="none" aria-hidden="true">
            <path d="M2 12 C 30 2, 70 22, 92 12" pathLength="1" /><path d="M86 6 L 94 12 L 86 18" pathLength="1" className="hd" /></svg>}
          <span className="bx-node-ic"><I size={22} aria-hidden="true" /></span>
          <b>{t('vz.l.' + k)}</b>
          <small>{t('vz.l.' + k + 'S')}</small>
        </li>
      ))}
    </ol>
  )
  if (bare) return (
    <div className="bx-flow-bare">
      {row}
      <div className="bx-loop" aria-hidden="true"><svg viewBox="0 0 300 40" preserveAspectRatio="none"><path d="M296 2 C 296 30, 280 34, 260 34 L 120 34 C 100 34, 100 30, 100 2" /><path d="M94 10 L100 2 L106 10" style={{ strokeDasharray: 'none' }} /></svg></div>
      <p className="bx-loop-t">{t('lp2.cl.loop')}</p>
    </div>
  )
  return (
    <section ref={ref} className={'lp-sec bx-flow' + (seen ? ' in' : '')} aria-labelledby="bx-flow-h">
      <div className="lp-head center">
        <p className="lp-eb">{t('vz.l.flowEb')}</p>
        <h2 className="lp-h2" id="bx-flow-h"><Words text={t('vz.l.flowH')} /></h2>
      </div>
      {row}
    </section>
  )
}

const SRC = 'https://github.com/SanskaarUndale21/proofpath/blob/main/docs/RESULTS.md'

export function Results() {
  const t = useT()
  const [ref, seen] = useInView(0.25)
  const pct1 = n => t.num(n, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%'
  // headline numbers, docs/RESULTS.md (one array: update here when the report is regenerated)
  const STATS = [
    { k: 'vz.l.r1', v: <><CountUp value={2} /><span className="bx-of">/2</span></> },
    { k: 'vz.l.r2', v: <><CountUp value={54} />%</>, sim: true },
    { k: 'vz.l.r3', v: <CountUp value={0.4} format={pct1} />, sim: true },
    { k: 'lp2.res.r4', v: <><CountUp value={3} /><span className="bx-of">/3</span></> },
  ]
  const MORE = [['7 / 8', 'lp2.res.m1'], ['100%', 'lp2.res.m2', true], ['100% / 94%', 'lp2.res.m3']]
  const N = 47
  const race = [['raceKw', 1], ['raceProof', 18]]
  return (
    <section ref={ref} className={'bx-ember' + (seen ? ' in' : '')} id="results" aria-labelledby="bx-res-h">
      <div className="bx-ember-in">
        <p className="lp-eb">{t('vz.l.resEb')}</p>
        <h2 className="lp-h2" id="bx-res-h"><Words text={t('vz.l.resH')} /></h2>
        <dl className="bx-stats">
          {STATS.map((s, i) => <div key={s.k} className="bx-stat" style={{ '--i': i }}><dt>{s.v}</dt><dd>{t(s.k)}{s.sim && <em className="bx-sim">{t('lp2.res.sim')}</em>}</dd></div>)}
        </dl>
        <div className="bx-race">
          <h3>{t('vz.l.raceH')}</h3>
          {race.map(([k, r], i) => (
            <div key={k} className={'bx-lane ' + k} style={{ '--p': (r - 1) / (N - 1), '--i': i }}>
              <span className="bx-lane-l">{t('vz.l.' + k)}</span>
              <span className="bx-lane-t" aria-hidden="true"><i /><s><b /></s></span>
              <span className="bx-lane-v">{seen ? t('vz.l.rank', { n: r }) : t('vz.l.rank', { n: 1 })}</span>
            </div>
          ))}
          <p className="bx-note">{t('vz.l.raceNote')}</p>
        </div>
        <ul className="bx-more">
          {MORE.map(([n, k, sim], i) => <li key={k} style={{ '--i': i }}><b>{n}</b><span>{t(k)}{sim && <em className="bx-sim">{t('lp2.res.sim')}</em>}</span></li>)}
        </ul>
        <p className="bx-cav">{t('lp2.res.cav')} <Link href={SRC} target="_blank" rel="noopener noreferrer">{t('vz.l.method')} <span aria-hidden="true">{'\u2192'}</span></Link></p>
      </div>
    </section>
  )
}
