'use client'
// Trust: is the evidence itself honest? Five factors, each with points, a max and a plain reason. Never rejects anyone.
import { Icon } from '@/components/ui'
import { useT } from '@/lib/i18n'
import { tps } from '@/components/feedback/Feedback'
import './recruit.css'

export const BANDS = {
  verified: ['ok', 'Verified'], needs_defense: ['ac', 'Needs defense'], unverified: ['bad', 'Not verified'],
}

export const STAGE_NAMES = { applied: 'Applied', review: 'In review', interview: 'AI interview', shortlisted: 'Shortlisted', panel: 'Team interview', offer: 'Offer', hired: 'Hired', not_now: 'Not now', withdrawn: 'Withdrew' }

export function TrustChip({ t }) {
  const T = useT()
  if (!t || t.score == null) return <span className="rx-trust none" title={T('rd.tr.noDataTip')}>{T('rd.tr.noData')}</span>
  return <span className={'rx-trust ' + t.band} title={T('rd.tr.chipTip', { s: t.score, n: t.coverage, of: t.of })}>{t.score}<small>{T('rd.tr.band.' + t.band)}</small></span>
}

export function Meter({ value, max = 100 }) {
  return <div className="rx-meter" aria-hidden="true"><i style={{ width: `${Math.max(0, Math.min(100, (value / max) * 100))}%` }} /></div>
}

export default function Trust({ t, hot, learner }) {
  const T = useT()
  if (!t) return null
  return (
    <div className={'rx-tcard' + (hot ? ' hot' : '')}>
      <div className="rx-ttop">
        <div>
          <div className="big2">{t.score ?? '?'}<span className="muted" style={{ fontSize: 18, fontWeight: 600 }}>{t.score != null ? ' /100' : ''}</span></div>
          <div className="muted" style={{ fontSize: 13 }}>{learner ? T('rd.tr.learner') : T('rd.tr.recruiter')}</div>
        </div>
        <TrustChip t={t} />
        <span className="muted" style={{ fontSize: 13, flex: '1 1 200px' }}>{T('rd.tr.based', { n: t.coverage, of: t.of })} {tps(T, t.formula)}</span>
      </div>
      <div style={{ marginTop: 6 }}>
        {t.factors.map(f => (
          <div key={f.key} className={'rx-factor' + (f.points == null ? ' nodata' : '')}>
            <b>{T.p(f.name)}</b>
            <span className="pts">{f.points == null ? T('rd.tr.noData') : <>{f.points}<small> / {f.max}</small></>}</span>
            {f.points != null && <Meter value={f.points} max={f.max} />}
            <div className="why">{tps(T, f.reason)}</div>
            {f.signals?.length > 0 && <ul>{f.signals.map(s => <li key={s}>{tps(T, s)}</li>)}</ul>}
          </div>))}
      </div>
      <div className="rx-decides"><Icon n="scale" size={18} />{tps(T, t.note)}</div>
    </div>
  )
}
