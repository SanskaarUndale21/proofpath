'use client'
// Public fairness report: what we measured, what we found, what we can't claim.
import { useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { useT } from '@/lib/i18n'

export default function Fairness() {
  const t = useT()
  const [r, setR] = useState(null)
  useEffect(() => { api.fairness().then(setR) }, [])
  if (!r) return <p className="muted">{t('loading')}</p>
  const a = r.agreement, cvp = r.claimed_vs_proven
  const flagged = r.dif.filter(d => d.flagged)
  return (
    <>
      <div className="kicker">{t('fairness')}</div>
      <h1>We check our own bias. <em style={{ color: 'var(--mut)' }}>Here is everything.</em></h1>
      <p className="muted">We do not claim to remove bias. We measure where it could enter and show the numbers.</p>

      <div className="grid">
        <div className="card stat"><div className="big">{Math.round(a.exact * 100)}%</div><div className="muted">scorer = human exactly</div></div>
        <div className="card stat"><div className="big">{Math.round(a.within_1 * 100)}%</div><div className="muted">within 1 level</div></div>
        <div className="card stat"><div className="big">{cvp.claimed_and_proven_pct}%</div><div className="muted">claimed skills actually proven</div></div>
        <div className="card stat"><div className="big">{cvp.marks_vs_ability_r}</div><div className="muted">marks vs ability (r)</div></div>
      </div>

      <h2>1. Same answer, different person</h2>
      <p className="muted">Identical answers sent with different names, tiers and languages. Spread must be 0. The scorer never sees identity at all.</p>
      <div className="card"><table><thead><tr><th>Probe</th><th>Scores</th><th>Spread</th></tr></thead><tbody>
        {r.probes.map(p => <tr key={p.set}><td>{p.set}</td><td>{Object.entries(p.scores).map(([k, v]) => <div key={k} className="note" style={{ fontSize: 11 }}>{k}: {v}</div>)}</td>
          <td className={p.spread ? 'bad-t' : 'ok-t'}><b>{p.spread}</b></td></tr>)}</tbody></table></div>

      <h2>2. Scorer agreement by language</h2>
      <div className="card">{Object.entries(a.by_lang_exact).map(([l, v]) => <div key={l} className="row" style={{ margin: '6px 0' }}>
        <b style={{ width: 30 }}>{l}</b><div className="meter" style={{ flex: 1 }}><i style={{ width: v * 100 + '%' }} /></div><span style={{ width: 44 }}>{Math.round(v * 100)}%</span></div>)}
        <div className="note">on {a.n} human-scored sample answers. small samples per language: treat as a smoke check, not proof</div></div>

      <h2>3. Item bias (Mantel-Haenszel DIF)</h2>
      <p className="muted">Do Tier 3 learners of the same ability get an item wrong more often than Tier 1 and 2? |log odds| above 0.64 is flagged for review.</p>
      <div className="card" style={{ overflowX: 'auto' }}><table><thead><tr><th>Item</th><th>Skill</th><th>log OR</th><th>n ref / focal</th><th>Status</th></tr></thead><tbody>
        {r.dif.slice(0, 12).map(d => <tr key={d.item_id}><td>{d.item_id}</td><td>{d.skill_id}</td><td>{d.log_odds_ratio}</td><td>{d.n_reference} / {d.n_focal}</td>
          <td>{d.flagged ? <span className="tag bad">review</span> : !d.reliable ? <span className="tag">small sample</span> : <span className="tag ok">ok</span>}</td></tr>)}</tbody></table>
        <div className="note">{flagged.length} of {r.dif.length} items flagged. flagged items are reviewed, not silently dropped</div></div>

      <h2>4. Do marks and college predict ability?</h2>
      <div className="card">
        <p>Correlation between marks and measured ability: <b className="ac-t">r = {cvp.marks_vs_ability_r}</b>. Mean ability by tier:</p>
        {Object.entries(cvp.mean_ability_by_tier).map(([k, v]) => <div key={k} className="spread"><span>{k}</span><span style={{ fontFamily: 'var(--mono)' }}>{v}</span></div>)}
        <div className="note">{cvp.note}</div>
      </div>
      <div className="note">all data here is the fictional organiser mock kit</div>
    </>
  )
}
