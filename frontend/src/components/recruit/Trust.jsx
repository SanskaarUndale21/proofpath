'use client'
// Trust: is the evidence itself honest? Five factors, each with points, a max and a plain reason. Never rejects anyone.
import { Icon } from '@/components/ui'
import './recruit.css'

export const BANDS = {
  verified: ['ok', 'Verified'], needs_defense: ['ac', 'Needs defense'], unverified: ['bad', 'Not verified'],
}

export const STAGE_NAMES = { applied: 'Applied', review: 'In review', interview: 'AI interview', shortlisted: 'Shortlisted', panel: 'Team interview', offer: 'Offer', hired: 'Hired', not_now: 'Not now', withdrawn: 'Withdrew' }

export function TrustChip({ t }) {
  if (!t || t.score == null) return <span className="rx-trust none" title="Not enough evidence to judge yet">no data</span>
  return <span className={'rx-trust ' + t.band} title={`Trust ${t.score}/100, based on ${t.coverage} of ${t.of} checks`}>{t.score}<small>{t.band}</small></span>
}

export function Meter({ value, max = 100 }) {
  return <div className="rx-meter" aria-hidden="true"><i style={{ width: `${Math.max(0, Math.min(100, (value / max) * 100))}%` }} /></div>
}

export default function Trust({ t, hot, learner }) {
  if (!t) return null
  return (
    <div className={'rx-tcard' + (hot ? ' hot' : '')}>
      <div className="rx-ttop">
        <div>
          <div className="big2">{t.score ?? '?'}<span className="muted" style={{ fontSize: 18, fontWeight: 600 }}>{t.score != null ? ' /100' : ''}</span></div>
          <div className="muted" style={{ fontSize: 13 }}>{learner ? 'How much your evidence can be trusted' : 'Trust in this evidence'}</div>
        </div>
        <TrustChip t={t} />
        <span className="muted" style={{ fontSize: 13, flex: '1 1 200px' }}>Based on {t.coverage} of {t.of} checks. {t.formula}</span>
      </div>
      <div style={{ marginTop: 6 }}>
        {t.factors.map(f => (
          <div key={f.key} className={'rx-factor' + (f.points == null ? ' nodata' : '')}>
            <b>{f.name}</b>
            <span className="pts">{f.points == null ? 'no data' : <>{f.points}<small> / {f.max}</small></>}</span>
            {f.points != null && <Meter value={f.points} max={f.max} />}
            <div className="why">{f.reason}</div>
            {f.signals?.length > 0 && <ul>{f.signals.map(s => <li key={s}>{s}</li>)}</ul>}
          </div>))}
      </div>
      <div className="rx-decides"><Icon n="scale" size={18} />{t.note}</div>
    </div>
  )
}
