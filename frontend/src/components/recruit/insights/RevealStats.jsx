'use client'
// Reveal analytics: of shortlisted people, how often they moved on while blind vs after their name was shown, by group.
import { useT } from '@/lib/i18n'
import { gLabel, pctOf } from './parts'

const cell = (t, s) => (s.rate == null ? (s.n === '<5' ? '<5' : '-') : t('ri.rv.cell', { r: pctOf(t, s.rate), a: s.advanced, n: s.n }))

export default function RevealStats({ r }) {
  const t = useT()
  return (
    <div>
      <div className="pi-kpi">
        <div><b className="pi-big">{t.num(r.shortlisted)}</b><span>{t('ri.rv.short')}</span></div>
        <div><b className="pi-big">{t.num(r.revealed)}</b><span>{t('ri.rv.revealed')}</span></div>
        <div><b className="pi-big">{r.after.rate == null ? '-' : pctOf(t, r.after.rate)}</b><span>{t('ri.rv.afterRate')}</span></div>
      </div>
      {r.by.map(b => (
        <div key={b.dim} className="pi-rv">
          <div className="pi-rv-r pi-ith"><span>{t('ri.dim.' + b.dim)}</span><span>{t('ri.rv.before')}</span><span>{t('ri.rv.after')}</span></div>
          {b.groups.map(g => (
            <div key={g.g} className="pi-rv-r"><b>{gLabel(t, b.dim, g.g)}</b><span>{cell(t, g.before)}</span><span>{cell(t, g.after)}</span></div>
          ))}
        </div>
      ))}
      <p className="pi-sub">{t('ri.rv.note')}</p>
    </div>
  )
}
