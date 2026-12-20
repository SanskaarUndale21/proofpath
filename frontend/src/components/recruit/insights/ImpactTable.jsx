'use client'
// One stage transition for one dimension: selection rate per group with its 95% band, the four-fifths line,
// impact ratio vs the highest group, and a status. A plain sentence explains the worst row.
import { useT } from '@/lib/i18n'
import { Icon } from '@/components/ui'
import { RateBand, Status, gLabel, pctOf } from './parts'

export function plainLine(t, dim, tr, guard) {
  const ref = tr.groups.find(g => g.ref)
  const rev = tr.groups.filter(g => g.status === 'review').sort((a, b) => a.ratio - b.ratio)[0]
  if (rev && ref) return { tone: 'bad', text: t('ri.fx.lineReview', { g: gLabel(t, dim, rev.g), r: pctOf(t, rev.rate), ref: gLabel(t, dim, ref.g), rr: pctOf(t, ref.rate), x: t.num(rev.ratio, { maximumFractionDigits: 2 }) }) }
  if (tr.status === 'pass') return { tone: 'ok', text: t('ri.fx.linePass', { x: t.num(tr.worst_ratio ?? 1, { maximumFractionDigits: 2 }) }) }
  return { tone: 'na', text: t('ri.fx.lineNone', { n: guard.min_n }) }
}

export default function ImpactTable({ dim, tr, guard }) {
  const t = useT()
  const ref = tr.groups.find(g => g.ref)
  const line = ref ? ref.rate * guard.threshold : null
  const pl = plainLine(t, dim, tr, guard)
  return (
    <div className="pi-impact">
      <div className="pi-imp-h">
        <div style={{ minWidth: 0 }}>
          <b>{t('ri.tr.' + tr.key)}</b>
          <div className="pi-sub">{t('ri.trw.' + tr.key, { n: tr.n, s: tr.selected })}</div>
        </div>
        <span className={'pi-driver ' + tr.driver}><Icon n={tr.driver === 'ai' ? 'bolt' : 'people'} size={13} /> {t('ri.driver.' + tr.driver)}</span>
      </div>
      <div className="pi-itable" role="table" aria-label={t('ri.tr.' + tr.key)}>
        <div className="pi-irow pi-ith" role="row">
          <span role="columnheader">{t('ri.fx.group')}</span><span role="columnheader">{t('ri.fx.n')}</span>
          <span role="columnheader">{t('ri.fx.rate')}</span><span role="columnheader" className="pi-ibandh">{t('ri.fx.band')}</span>
          <span role="columnheader">{t('ri.fx.ratio')}</span><span role="columnheader">{t('ri.fx.status')}</span>
        </div>
        {tr.groups.map(g => {
          const label = g.rate == null ? t('ri.lt5') : t('ri.fx.bandLabel', { g: gLabel(t, dim, g.g), r: pctOf(t, g.rate), lo: pctOf(t, g.lo), hi: pctOf(t, g.hi) })
          return (
            <div key={g.g} className={'pi-irow' + (g.status === 'review' ? ' rev' : '')} role="row">
              <span role="cell" className="pi-ig"><b>{gLabel(t, dim, g.g)}</b>{g.ref && <small className="pi-ref">{t('ri.fx.ref')}</small>}</span>
              <span role="cell" className="pi-in">{g.n === '<5' ? '<5' : t.num(g.n)}</span>
              <span role="cell" className="pi-ir">{g.rate == null ? '-' : pctOf(t, g.rate)}
                {g.lo != null && <small>{t('ri.fx.ci', { lo: pctOf(t, g.lo), hi: pctOf(t, g.hi) })}</small>}</span>
              <span role="cell" className="pi-iband"><RateBand rate={g.rate} lo={g.lo} hi={g.hi} line={line} status={g.status} label={label} /></span>
              <span role="cell" className="pi-ix"><i className="pi-mlbl">{t('ri.fx.ratio')} </i>{g.ratio == null ? '-' : t.num(g.ratio, { maximumFractionDigits: 2 })}</span>
              <span role="cell"><Status s={g.status} reason={g.reason} /></span>
            </div>
          )
        })}
      </div>
      <p className={'pi-plain ' + pl.tone}>{pl.text}</p>
    </div>
  )
}
