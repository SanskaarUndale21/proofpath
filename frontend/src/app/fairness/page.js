'use client'
// Public fairness report: what we measured, what we found, what we can't claim.
import { useEffect, useState } from 'react'
import { api } from '@/lib/api'
import Link from 'next/link'
import { useT } from '@/lib/i18n'
import { useAuth } from '@/lib/auth'

export default function Fairness() {
  const t = useT()
  const [r, setR] = useState(null)
  const { user } = useAuth()
  useEffect(() => { api.fairness().then(setR) }, [])
  if (!r) return <p className="muted">{t('loading')}</p>
  const a = r.agreement, cvp = r.claimed_vs_proven
  const flagged = r.dif.filter(d => d.flagged)
  return (
    <>
      <div className="kicker">{t('fairness')}</div>
      <h1>{t('fair.h1a')} <em style={{ color: 'var(--mut)' }}>{t('fair.h1b')}</em></h1>
      <p className="muted">{t('fair.lede')}</p>
      {user?.role === 'recruiter' && <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <span>{t('ri.pub.hiring')}</span>
        <Link className="btn sm" href={r.hiring_link || '/r/insights?tab=fairness'}>{t('ri.pub.open')}</Link>
      </div>}

      <div className="grid">
        <div className="card stat"><div className="big">{t.pct(a.exact * 100)}</div><div className="muted">{t('fair.exact')}</div></div>
        <div className="card stat"><div className="big">{t.pct(a.within_1 * 100)}</div><div className="muted">{t('fair.within1')}</div></div>
        <div className="card stat"><div className="big">{t.pct(cvp.claimed_and_proven_pct)}</div><div className="muted">{t('fair.claimed')}</div></div>
        <div className="card stat"><div className="big">{t.num(cvp.marks_vs_ability_r, { maximumFractionDigits: 2 })}</div><div className="muted">{t('fair.marksR')}</div></div>
      </div>

      <h2>{t('fair.s1')}</h2>
      <p className="muted">{t('fair.s1p')}</p>
      <div className="card"><table><thead><tr><th>{t('fair.probe')}</th><th>{t('fair.scores')}</th><th>{t('fair.spread')}</th></tr></thead><tbody>
        {r.probes.map(p => <tr key={p.set}><td>{p.set}</td><td>{Object.entries(p.scores).map(([k, v]) => <div key={k} className="note" style={{ fontSize: 11 }}>{t.p(k)}: {t.num(v)}</div>)}</td>
          <td className={p.spread ? 'bad-t' : 'ok-t'}><b>{t.num(p.spread)}</b></td></tr>)}</tbody></table></div>

      <h2>{t('fair.s2')}</h2>
      <div className="card">{Object.entries(a.by_lang_exact).map(([l, v]) => <div key={l} className="row" style={{ margin: '6px 0' }}>
        <b style={{ minWidth: 30 }}>{t.has('fair.lang.' + l) ? t('fair.lang.' + l) : l}</b><div className="meter" style={{ flex: 1 }}><i style={{ width: v * 100 + '%' }} /></div><span style={{ width: 44 }}>{t.pct(v * 100)}</span></div>)}
        <div className="note">{t('fair.s2note', { n: a.n })}</div></div>

      <h2>{t('fair.s3')}</h2>
      <p className="muted">{t('fair.s3p')}</p>
      <div className="card" style={{ overflowX: 'auto' }}><table><thead><tr><th>{t('fair.item')}</th><th>{t('fair.skill')}</th><th>{t('fair.logOR')}</th><th>{t('fair.nRef')}</th><th>{t('fair.status')}</th></tr></thead><tbody>
        {r.dif.slice(0, 12).map(d => <tr key={d.item_id}><td>{d.item_id}</td><td>{d.skill_id}</td><td>{t.num(d.log_odds_ratio, { maximumFractionDigits: 2 })}</td><td>{t.num(d.n_reference)} / {t.num(d.n_focal)}</td>
          <td>{d.flagged ? <span className="tag bad">{t('fair.review')}</span> : !d.reliable ? <span className="tag">{t('fair.small')}</span> : <span className="tag ok">{t('fair.ok')}</span>}</td></tr>)}</tbody></table>
        <div className="note">{t('fair.flagged', { a: flagged.length, b: r.dif.length })}</div></div>

      <h2>{t('fair.s4')}</h2>
      <div className="card">
        <p>{t('fair.corr')} <b className="ac-t">r = {t.num(cvp.marks_vs_ability_r, { maximumFractionDigits: 2 })}</b>. {t('fair.meanTier')}</p>
        {Object.entries(cvp.mean_ability_by_tier).map(([k, v]) => <div key={k} className="spread"><span>{t.p(k)}</span><span style={{ fontFamily: 'var(--mono)' }}>{t.num(v, { maximumFractionDigits: 2 })}</span></div>)}
        <div className="note">{t.p(cvp.note)}</div>
      </div>
      <div className="note">{t('fair.mock')}</div>
    </>
  )
}
