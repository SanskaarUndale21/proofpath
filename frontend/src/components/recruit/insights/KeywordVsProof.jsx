'use client'
// "Who keyword filters would have dropped": keyword ATS top N vs proof top N for one job, the share of Tier 2/3,
// basic phone and non-English applicants in each set, a scatter of everyone (keyword x, proof y, with confidence band),
// and the aliases a keyword filter would drop that proof keeps. Blind: aliases only.
import { useState } from 'react'
import Link from 'next/link'
import { useT } from '@/lib/i18n'
import { useLoad, ErrorState } from '@/components/recruit/kit'
import { insights } from '@/lib/api_insights'
import { Bar, Card, Loading, pctOf } from './parts'

function Shares({ k, p }) {
  const t = useT()
  const keys = [['tier23_share', 'ri.kp.tier23'], ['basic_phone_share', 'ri.kp.basic'], ['non_english_share', 'ri.kp.nonEn']]
  return (
    <div className="pi-shares">
      <div className="pi-sh-h"><span /><b>{t('ri.kp.kwSet')}</b><b className="pi-mkt">{t('ri.kp.pfSet')}</b></div>
      {keys.map(([key, lbl]) => (
        <div key={key} className="pi-sh-r">
          <span>{t(lbl)}</span>
          <span className="pi-cellbar"><Bar value={k[key] ?? 0} max={1} tone="mut" label={t(lbl) + ', ' + t('ri.kp.kwSet') + ': ' + pctOf(t, k[key])} /><b>{pctOf(t, k[key])}</b></span>
          <span className="pi-cellbar"><Bar value={p[key] ?? 0} max={1} tone="mk" label={t(lbl) + ', ' + t('ri.kp.pfSet') + ': ' + pctOf(t, p[key])} /><b>{pctOf(t, p[key])}</b></span>
        </div>
      ))}
    </div>
  )
}

function Scatter({ d }) {
  const t = useT()
  const W = 320, H = 210, L = 30, B = 26, T = 8, R = 8
  const x = v => L + (v / 100) * (W - L - R), y = v => H - B - (v / 100) * (H - B - T)
  const kind = p => (p.in_proof && !p.in_keyword ? 'drop' : p.in_keyword && !p.in_proof ? 'kwonly' : p.in_proof ? 'both' : 'none')
  const pts = [...d.points].sort((a, b) => ['none', 'kwonly', 'both', 'drop'].indexOf(kind(a)) - ['none', 'kwonly', 'both', 'drop'].indexOf(kind(b)))
  return (
    <figure className="pi-scatter">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t('ri.kp.scatterLabel', { n: d.n, c: d.cut })}>
        {[0, 25, 50, 75, 100].map(v => <g key={v}>
          <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} className="pi-grid-l" />
          <text x={L - 4} y={y(v) + 3} textAnchor="end" className="pi-tick">{v}</text>
          <text x={x(v)} y={H - B + 12} textAnchor="middle" className="pi-tick">{v}</text>
        </g>)}
        <line x1={L} x2={W - R} y1={y(d.cut)} y2={y(d.cut)} className="pi-cut" />
        <text x={W - R} y={y(d.cut) - 4} textAnchor="end" className="pi-tick b">{t('ri.kp.cutLine', { c: d.cut })}</text>
        {pts.map(p => (
          <g key={p.alias} className={'pi-pt ' + kind(p)}>
            <title>{t('ri.kp.pt', { a: p.alias, p: p.proof, lo: p.lo, hi: p.hi, k: p.keyword })}</title>
            <line x1={x(p.keyword)} x2={x(p.keyword)} y1={y(p.lo)} y2={y(p.hi)} className="pi-whisk" />
            <circle cx={x(p.keyword)} cy={y(p.proof)} r={kind(p) === 'none' ? 3.2 : 4.4} />
          </g>
        ))}
        <text x={(W + L) / 2} y={H - 2} textAnchor="middle" className="pi-tick b">{t('ri.kp.xAxis')}</text>
        <text x={10} y={(H - B) / 2} textAnchor="middle" className="pi-tick b" transform={`rotate(-90 10 ${(H - B) / 2})`}>{t('ri.kp.yAxis')}</text>
      </svg>
      <figcaption className="pi-legend">
        <span><i className="sw dot drop" /> {t('ri.kp.lDrop')}</span>
        <span><i className="sw dot kwonly" /> {t('ri.kp.lKw')}</span>
        <span><i className="sw dot both" /> {t('ri.kp.lBoth')}</span>
        <span><i className="sw dot none" /> {t('ri.kp.lNone')}</span>
        <span><i className="sw whisk" /> {t('ri.kp.lBand')}</span>
      </figcaption>
    </figure>
  )
}

function PersonRow({ p, kind }) {
  const t = useT()
  return (
    <li className="pi-person">
      <div className="spread">
        <Link href={`/r/applicant?id=${p.id}`} className="rk-alias">{t('r.blind.alias', { a: p.alias })}</Link>
        <span className="pi-sub">{t('ri.kp.ranks', { p: p.proof_rank, k: p.keyword_rank })}</span>
      </div>
      <div className="pi-pnums">
        <span>{t('ri.kp.proof', { n: p.proof, lo: p.lo, hi: p.hi })}</span>
        <span className="pi-dim">{t('ri.kp.kw', { n: p.keyword })}</span>
        {p.near_cut && <span className="pi-st na">{t('ri.kp.near')}</span>}
      </div>
      <p className="pi-sub" style={{ margin: '4px 0 0' }}>
        {kind === 'drop'
          ? (p.proven_not_said.length ? t('ri.kp.whyDrop', { s: t.list(p.proven_not_said.map(t.p)) }) : t('ri.kp.whyDrop0'))
          : (p.said_not_proven.length ? t('ri.kp.whyKw', { s: t.list(p.said_not_proven.map(t.p)) }) : t('ri.kp.whyKw0'))}
      </p>
    </li>
  )
}

export default function KeywordVsProof({ jobId, jobs, onJob }) {
  const t = useT()
  const [top, setTop] = useState(10)
  const { data: d, err, loading, reload } = useLoad(() => jobId ? insights.kvp(jobId, top) : null, [jobId, top])
  const picker = (
    <div className="rk-filters" style={{ margin: 0 }}>
      {jobs && onJob && <select value={jobId || ''} onChange={e => onJob(e.target.value)} aria-label={t('ri.kp.job')}>
        {jobs.map(j => <option key={j.id} value={j.id}>{j.title}</option>)}</select>}
      <select value={top} onChange={e => setTop(+e.target.value)} aria-label={t('ri.kp.topN')}>
        {[5, 10, 15, 20].map(n => <option key={n} value={n}>{t('ri.kp.top', { n })}</option>)}</select>
    </div>
  )
  return (
    <Card id="kvp" title={t('ri.kp.title')} sub={t('ri.kp.sub')} right={picker}>
      {!jobId ? <p className="pi-sub">{t('ri.kp.pick')}</p> : err ? <ErrorState err={err} onRetry={reload} /> : loading && !d ? <Loading /> : !d?.n ? <p className="pi-sub">{t('ri.kp.empty')}</p> : <>
        <div className="pi-kpi">
          <div><b className="pi-big">{t.num(d.overlap)}</b><span>{t('ri.kp.overlap', { n: d.top })}</span></div>
          <div><b className="pi-big pi-mkt">{t.num(d.dropped_by_keywords.length)}</b><span>{t('ri.kp.dropped')}</span></div>
          <div><b className="pi-big">{t.num(d.near_cut)}</b><span>{t('ri.kp.nearN', { n: d.n })}</span></div>
        </div>
        <div className="pi-grid">
          <div><Shares k={d.keyword} p={d.proof} />
            {d.keyword.tier23_share == null && <p className="pi-sub">{t('ri.kp.smallSet')}</p>}
            <div className="pi-explain">
              <b>{t('ri.kp.howTitle')}</b>
              <p>{t('ri.kp.howKw')}</p>
              <p>{t('ri.kp.howProof', { s: d.weights.skills, p: d.weights.projects, c: d.weights.certificates, i: d.weights.interview })}</p>
              <p>{t('ri.kp.howBand')}</p>
            </div>
          </div>
          <Scatter d={d} />
        </div>
        <div className="pi-grid">
          <div>
            <h3 className="pi-h3">{t('ri.kp.dropTitle', { n: d.dropped_by_keywords.length })}</h3>
            {d.dropped_by_keywords.length ? <ul className="pi-people">{d.dropped_by_keywords.map(p => <PersonRow key={p.id} p={p} kind="drop" />)}</ul>
              : <p className="pi-sub">{t('ri.kp.dropNone')}</p>}
          </div>
          <div>
            <h3 className="pi-h3">{t('ri.kp.kwTitle', { n: d.kept_by_keywords_only.length })}</h3>
            {d.kept_by_keywords_only.length ? <ul className="pi-people">{d.kept_by_keywords_only.map(p => <PersonRow key={p.id} p={p} kind="kw" />)}</ul>
              : <p className="pi-sub">{t('ri.kp.kwNone')}</p>}
          </div>
        </div>
      </>}
    </Card>
  )
}
