'use client'
// Time in stage: median (solid bar) and p90 (thin line to a tick) on one shared day axis; people waiting now below.
import { useT } from '@/lib/i18n'
import { daysOf } from './parts'

export default function StageTimes({ rows }) {
  const t = useT()
  const max = Math.max(1, ...rows.map(r => Math.max(r.p90_days || 0, r.waiting_median_days || 0)))
  const x = v => (v / max) * 100
  return (
    <div className="pi-times">
      {rows.map(r => {
        const slow = r.waiting && r.p90_days != null && r.waiting_median_days > r.p90_days
        const label = t('ri.ts.row', { stage: t('r.stage.' + r.stage), m: daysOf(t, r.median_days), p: daysOf(t, r.p90_days), n: r.n })
        return (
          <div key={r.stage} className="pi-trow">
            <span className="pi-fname">{t('r.stage.' + r.stage)}</span>
            <svg className="pi-tsvg" viewBox="0 0 100 14" preserveAspectRatio="none" role="img" aria-label={label}>
              <title>{label}</title>
              <rect x="0" y="6" width="100" height="2" className="pi-axis" />
              {r.median_days != null && <rect x="0" y="3" width={Math.max(0.8, x(r.median_days))} height="8" className="pi-fill" />}
              {r.p90_days != null && <>
                <rect x={x(r.median_days || 0)} y="6.3" width={Math.max(0, x(r.p90_days) - x(r.median_days || 0))} height="1.4" className="pi-fill" />
                <rect x={Math.min(99.2, x(r.p90_days))} y="2" width="0.8" height="10" className="pi-fill" />
              </>}
              {r.waiting > 0 && r.waiting_median_days != null &&
                <rect x={Math.min(98.6, x(r.waiting_median_days))} y="0" width="1.4" height="14" className={'pi-wait' + (slow ? ' slow' : '')} />}
            </svg>
            <span className="pi-tval">{r.n ? t('ri.ts.val', { m: daysOf(t, r.median_days), p: daysOf(t, r.p90_days) }) : t('ri.ts.noDone')}</span>
            {r.waiting > 0 && <small className={'pi-twait' + (slow ? ' warn-t' : '')}>{t('ri.ts.waiting', { n: r.waiting, d: daysOf(t, r.waiting_median_days) })}</small>}
          </div>
        )
      })}
      <div className="pi-legend" aria-hidden="true">
        <span><i className="sw fill" /> {t('ri.ts.lMedian')}</span>
        <span><i className="sw tick" /> {t('ri.ts.lP90')}</span>
        <span><i className="sw wait" /> {t('ri.ts.lWait')}</span>
      </div>
    </div>
  )
}
