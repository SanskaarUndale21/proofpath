'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { api, getMeta, roleTitle } from '@/lib/api'
import { useT } from '@/lib/i18n'
import { useAuth } from '@/lib/auth'
import { Lvl, NeedMeter, Ring, Spark } from '@/components/Viz'

export default function Dashboard() {
  const t = useT()
  const { user, refresh } = useAuth()
  const lid = user.learner_id
  const [fb, setFb] = useState(null), [prof, setProf] = useState(null), [meta, setMeta] = useState(null)
  useEffect(() => {
    api.feedback(lid).then(setFb); api.profile(lid).then(setProf); getMeta().then(setMeta)
  }, [lid])
  const L = user.learner || {}
  async function changeRole(e) {
    await api.patchLearner(lid, { target_role: e.target.value }); await refresh()
    api.feedback(lid).then(setFb)
  }
  const total = prof?.history.map(h => Object.values(h.levels).reduce((a, b) => a + b, 0)) || []

  return (
    <>
      <div className="kicker">Welcome back</div>
      <h1>{L.display_name}</h1>
      <div className="grid2">
        <div className="card hot">
          <div className="row" style={{ alignItems: 'center' }}>
            <Ring pct={fb?.ready_pct ?? 0} label={t('ready')} />
            <div style={{ flex: 1, minWidth: 180 }}>
              <label>{t('role')}</label>
              <select value={L.target_role} onChange={changeRole}>
                {meta?.roles.map(r => <option key={r.role_id} value={r.role_id}>{r.title}</option>)}
              </select>
              <p style={{ margin: 0 }}>{fb?.headline}</p>
            </div>
          </div>
        </div>
        <div className="card">
          <div className="kicker">Do next</div>
          <Link className="btn block" href="/l/challenge">⚡ {t('challenge')} <span className="muted" style={{ color: '#0B1220' }}>· 10 min</span></Link>
          <Link className="btn ghost block" style={{ marginTop: 8 }} href="/l/interview">🎙 {t('interview')} · 8 min</Link>
          <div className="row" style={{ marginTop: 8 }}>
            <Link className="btn ghost sm" style={{ flex: 1 }} href="/l/learn">{t('learn')}</Link>
            <Link className="btn ghost sm" style={{ flex: 1 }} href="/l/map">{t('map')}</Link>
            <Link className="btn ghost sm" style={{ flex: 1 }} href="/l/credential">{t('credential')}</Link>
          </div>
        </div>
      </div>

      {fb?.from_recruiters?.length > 0 && <>
        <h2>{t('fromRecruiters')}</h2>
        {fb.from_recruiters.map((r, i) => (
          <div className="card" key={i}>
            <div className="spread"><b>{r.org}</b><span className={'tag ' + (r.decision === 'not_now' ? 'bad' : 'ok')}>{r.decision.replace('_', ' ')}</span></div>
            {r.reasons.length > 0 && <div style={{ marginTop: 6 }}>Work on: {r.reasons.map(x => <span key={x.skill_id} className="tag ac">{x.skill}</span>)}</div>}
            {r.note && <p className="quote">{r.note}</p>}
          </div>
        ))}
      </>}

      <div className="spread"><h2>{t('results')}</h2>{total.length > 1 && <div className="row"><span className="muted">{t('growth')}</span><Spark points={total} /></div>}</div>
      {!fb ? <p className="muted">{t('loading')}</p> : fb.skills.length === 0 ? <p className="muted">No evidence yet. Start the challenge.</p> :
        <div className="grid">
          {fb.skills.map(s => (
            <div className="card" key={s.skill_id}>
              <div className="spread"><b>{s.skill}</b><Lvl v={s.level} /></div>
              <NeedMeter have={s.level} need={s.need} />
              <div className="muted" style={{ marginTop: 8 }}>{s.tips[0]}</div>
              {s.tips.slice(1).map(x => <div key={x} className="note" style={{ marginTop: 4 }}>{x}</div>)}
              {s.went_well[0] && <div className="quote">"{s.went_well[0]}"</div>}
            </div>
          ))}
        </div>}
      <p><Link href="/l/results">{t('why')} →</Link></p>
    </>
  )
}
