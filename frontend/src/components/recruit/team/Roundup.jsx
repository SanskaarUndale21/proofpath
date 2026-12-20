'use client'
// Scorecard roundup (package D): skill x interviewer, "mixed" when ratings are 2 or more apart, "missing" when
// someone gave no rating. Shown only when everyone assigned is in, or a job admin closed scorecards.
import { useT } from '@/lib/i18n'
import { Icon } from '@/components/ui'
import { RecTag } from './ScorecardForm'

export default function Roundup({ r, closed }) {
  const t = useT()
  if (!r) return null
  const grid = { gridTemplateColumns: `minmax(110px, 1.4fr) repeat(${r.people.length}, minmax(64px, 1fr)) 70px` }
  return (
    <div className="pt-round">
      {closed && <p className="note"><Icon n="lock" size={14} /> {t('rt.round.closed', { who: closed.by, d: t.date(closed.at) })}</p>}
      {(r.mixed > 0 || r.split) && (
        <div className="pt-mixed"><Icon n="scale" size={18} />
          <span><b>{r.split ? t('rt.round.splitT') : t('rt.round.mixedT', { n: r.mixed })}</b><small>{t('rt.round.mixedB')}</small></span></div>
      )}
      <div className="pt-rtable" role="table" aria-label={t('rt.round.title')}>
        <div className="pt-rtr pt-rth" role="row" style={grid}>
          <span role="columnheader">{t('rt.round.skill')}</span>
          {r.people.map(p => <span key={p.user_id} role="columnheader">{p.name}</span>)}
          <span role="columnheader">{t('rt.round.avg')}</span>
        </div>
        {r.rows.map(row => (
          <div key={row.skill_id} className={'pt-rtr' + (row.mixed ? ' mixed' : '')} role="row" style={grid}>
            <span role="cell" className="pt-rsk"><b>{row.name}</b>
              {row.mixed && <em className="pt-flag">{t('rt.round.mixed')}</em>}
              {row.missing.length > 0 && <em className="pt-flag miss">{t('rt.round.missing', { who: t.list(row.missing) })}</em>}</span>
            {row.cells.map(c => <span key={c.user_id} role="cell" className={'pt-rc' + (c.rating ? ' v' + c.rating : ' none')}>{c.rating ?? '-'}</span>)}
            <span role="cell" className="pt-ravg">{row.avg ?? '-'}</span>
          </div>
        ))}
        <div className="pt-rtr pt-rrec" role="row" style={grid}>
          <span role="cell"><b>{t('rt.round.rec')}</b></span>
          {r.people.map(p => <span key={p.user_id} role="cell"><RecTag rec={p.recommendation} /></span>)}
          <span />
        </div>
      </div>
      <p className="note">{t('rt.round.note')}</p>
    </div>
  )
}
