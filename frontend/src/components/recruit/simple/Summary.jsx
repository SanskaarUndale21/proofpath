'use client'
// Applicant summary card, first thing on the applicant page: the proof score with one plain sentence, the
// recommendation with its top 3 reasons. SummaryActions: the big next actions (the decision bar: next step, message,
// reject with a reason; plus Move to and Technical round). Props: { d (dossier), go(tab), onChange(), mover }
import { useT } from '@/lib/i18n'
import { Icon } from '@/components/ui'
import DecisionBar from '@/components/recruit/comms/DecisionBar'
import { RecBadge, Tip } from './plain'
import Dial from '@/components/viz/Dial'
import './simple.css'

export function openFlags(d) {
  return (d.trust?.flags || []).filter(f => !['cleared', 'confirmed'].includes(f.status)).length
}

export function sentence(t, d) {
  const a = d.app
  const proj = (d.projects || []).filter(p => p.band === 'verified').length
  const fl = openFlags(d)
  const risky = d.interview?.done && d.interview.risk && d.interview.risk !== 'clear'
  return [
    t('rs.s.skills', { a: a.skills_met, b: a.skills_total }),
    proj ? t('rs.s.projects', { n: proj }) : t('rs.s.noProject'),
    fl ? t('rs.s.flags', { n: fl }) : risky ? t('rs.s.ivRisk') : t('rs.s.clear'),
  ].join('; ')
}

export function reasons(t, d) {
  const a = d.app, p = d.proof || {}, out = []
  const must = p.must || { met: a.must_met, total: a.must_total }
  if (must.total) out.push(must.met === must.total ? [1, t('rs.r.mustAll', { n: must.total })] : [0, t('rs.r.mustSome', { a: must.met, b: must.total })])
  if (a.skills_total) out.push(a.skills_met / a.skills_total >= 0.7 ? [1, t('rs.r.skillsGood', { a: a.skills_met, b: a.skills_total })]
    : [0, t('rs.r.skillsLow', { a: a.skills_met, b: a.skills_total })])
  const proj = (d.projects || []).filter(x => x.band === 'verified')
  out.push(proj.length ? [1, t('rs.r.project', { n: Math.max(...proj.map(x => x.score || 0)) })] : [0, t('rs.r.noProject')])
  if (a.interview?.done) out.push(a.interview.score >= 60 ? [1, t('rs.r.ivGood', { n: a.interview.score })] : [0, t('rs.r.ivLow', { n: a.interview.score })])
  else out.push([0, a.interview?.invited ? t('rs.r.ivWait') : t('rs.r.ivNone')])
  const fl = openFlags(d)
  out.push(fl ? [0, t('rs.r.flags', { n: fl })] : [1, t('rs.r.clear')])
  if ((a.keyword_rank || 0) > (a.proof_rank || 0) + 5) out.push([1, t('rs.r.keywordMiss')])
  const rec = p.recommendation || a.recommendation
  // a shortlist leads with what is good, "not yet" with what is missing, a review with one of each first
  const good = out.filter(x => x[0]), bad = out.filter(x => !x[0])
  const list = rec === 'shortlist' ? [...good, ...bad] : rec === 'not_yet' ? [...bad, ...good] : [bad[0], ...good, ...bad.slice(1)].filter(Boolean)
  return list.slice(0, 3)
}

export default function Summary({ d }) {
  const t = useT()
  const a = d.app, p = d.proof || {}
  const rec = p.recommendation || a.recommendation || 'not_yet'
  const kwText = t('rs.def.keywordsN', { k: t.pct(d.ats?.score ?? a.keyword ?? 0), p: d.rank?.proof, kr: d.rank?.keyword, of: d.rank?.of })
  return (
    <section className={'rs-sum rec-' + rec} aria-label={t('rs.s.aria')}>
      <div className="rs-sumgrid">
        <div className="rs-pscore">
          <div className="vz-sumdials">
            <Dial value={p.score} size={112} label={t('rs.s.proof')} tip={<Tip k="proof" />}
              sub={d.rank?.of > 1 ? <>{t('vz.proofSub', { n: d.rank.proof, m: d.rank.of })} <Tip k="keywords" text={kwText} label={t('rs.s.whyNotKw')} /></> : null} />
            {typeof a.trust?.score === 'number' && <Dial value={a.trust.score} size={112} tone="ink" label={t('vz.trustScore')}
              sub={a.trust.of ? t('vz.trustSub', { n: a.trust.coverage, m: a.trust.of }) : null} />}
          </div>
        </div>
        <div className="rs-sumtx">
          <p className="rs-oneline">{sentence(t, d)}</p>
          <div className="rs-recrow"><span className="rs-reclbl">{t('rs.s.recLbl')}</span><RecBadge rec={rec} big /><Tip k="rec" /></div>
          <ul className="rs-reasons">
            {reasons(t, d).map(([ok, s], i) => <li key={i} className={ok ? 'ok' : 'no'}><Icon n={ok ? 'tick' : 'alert'} size={15} />{s}</li>)}
          </ul>
        </div>
      </div>
    </section>
  )
}

// The big next actions, rendered right under the summary as a sibling (so on a phone the decision bar can stay stuck to
// the bottom of the screen while the details scroll).
export function SummaryActions({ d, go, onChange, mover }) {
  const t = useT()
  const a = d.app
  if (a.read_only) return null
  return (
    <div className="rs-sumact">
      <DecisionBar app={a} onChange={onChange} />
      <div className="rs-extra">
        <button className="btn ghost sm" onClick={() => mover.menu(a)}><Icon n="arrow" size={15} /> {t('rs.l.move')}</button>
        <button className="btn ghost sm" onClick={() => go('technical')}><Icon n="code" size={15} /> {t('rs.s.tech')}</button>
      </div>
    </div>
  )
}
