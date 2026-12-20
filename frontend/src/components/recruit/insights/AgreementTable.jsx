'use client'
// Human and AI agreement: how often reviewers agreed with, disagreed with or adjusted each part of the score.
import { useT } from '@/lib/i18n'
import { pctOf } from './parts'

export default function AgreementTable({ rows }) {
  const t = useT()
  if (!rows?.length) return <p className="pi-sub">{t('ri.ag.empty')}</p>
  return (
    <div className="pi-ag">
      {rows.map(r => {
        const tot = r.agree + r.disagree + r.adjusted || 1
        const seg = [['agree', r.agree], ['disagree', r.disagree], ['adjusted', r.adjusted]]
        let x = 0
        const label = t('ri.ag.row', { a: r.agree, d: r.disagree, j: r.adjusted })
        return (
          <div key={r.target} className="pi-ag-r">
            <span className="pi-fname">{t.has('ri.ag.t.' + r.label) ? t('ri.ag.t.' + r.label) : t.p(r.label)}</span>
            <svg className="pi-stack" viewBox="0 0 100 10" preserveAspectRatio="none" role="img" aria-label={label}>
              <title>{label}</title>
              {seg.map(([k, v]) => { const w = (v / tot) * 100; const el = w > 0 ? <rect key={k} x={x} y="0" width={Math.max(0, w - 0.6)} height="10" className={'pi-seg ' + k} /> : null; x += w; return el })}
            </svg>
            <span className="pi-tval">{r.rate == null ? '-' : t('ri.ag.rate', { p: pctOf(t, r.rate) })}<small>{label}</small></span>
          </div>
        )
      })}
      <div className="pi-legend" aria-hidden="true">
        <span><i className="sw seg agree" /> {t('ri.ag.agree')}</span>
        <span><i className="sw seg disagree" /> {t('ri.ag.disagree')}</span>
        <span><i className="sw seg adjusted" /> {t('ri.ag.adjusted')}</span>
      </div>
    </div>
  )
}
