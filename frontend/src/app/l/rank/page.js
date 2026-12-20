'use client'
// Leaderboard: ranked by proof toward the role, blind codes, opt-out, weekly movers, badges. Formula shown on the page.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { api } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { useT } from '@/lib/i18n'
import { Empty, Icon, SkelCard, useUI } from '@/components/ui'
import '@/components/rank/rank.css'

const PART = [['skills', 'rank.part.skills', 60], ['projects', 'rank.part.projects', 25], ['interview', 'rank.part.interview', 15]]

function Parts({ p }) {
  const t = useT()
  return <div className="rk-parts">{PART.map(([k, l, m]) => (
    <div key={k} className="rk-part"><span>{t(l)}</span><span className="t"><i style={{ width: `${100 * (p[k] || 0) / m}%` }} /></span><b>{Math.round(p[k] || 0)}/{m}</b></div>))}</div>
}

function Row({ r, n, showRole }) {
  const t = useT()
  return (
    <div className={'rk-row' + (r.you ? ' you' : '')}>
      <span className="n">{n ?? r.rank}</span>
      <span className="who"><b>{t.p(r.code)}</b><small>{t('rank.rowSub', { met: r.met, req: r.required })} · {t('rank.badges', { n: r.badges.length })}{showRole && !r.you ? ` · ${r.role}` : ''}</small></span>
      <span className="sc">{r.score}{r.gain > 0 && <small>{t('rank.gainWeek', { n: r.gain })}</small>}</span>
    </div>
  )
}

export default function Rank() {
  const t = useT()
  const { user } = useAuth()
  const { toast } = useUI()
  const lid = user.learner_id
  const [scope, setScope] = useState({}), [d, setD] = useState(null), [err, setErr] = useState('')
  const load = () => api.leaderboard(scope).then(setD).catch(e => setErr(e.message))
  useEffect(() => { setD(null); load() }, [scope.field])  // eslint-disable-line react-hooks/exhaustive-deps

  async function hide(v) {
    await api.rankVisibility(lid, v)
    toast(v ? t('rank.hidden') : t('rank.visible'))
    load()
  }
  if (err) return <Empty title={t('rank.loadFail')} body={err} action={<button className="btn" onClick={load}>{t('c.tryAgain')}</button>} />
  if (!d) return <div className="rk"><SkelCard /><SkelCard /></div>
  const y = d.you
  const inTop = d.rows.some(r => r.you), field = !!scope.field
  const shown = d.rows.filter(r => r.score > 0 || r.you), zero = d.rows.length - shown.length
  return (
    <div className="rk">
      <div>
        <div className="kicker">{t('home.leaderboard')}</div>
        <h1 style={{ margin: '2px 0 0' }}>{t.p(d.scope.title)}</h1>
        <p className="muted" style={{ margin: '4px 0 0' }}>{t('rank.lede')}</p>
      </div>

      <div className="rk-scope" role="tablist">
        <button className={'chip' + (!scope.field ? ' on' : '')} onClick={() => setScope({})}>{t('rank.myRole')}</button>
        {d.fields.map(f => <button key={f.id} className={'chip' + (scope.field === f.id ? ' on' : '')} onClick={() => setScope({ field: f.id })}>{t.p(f.name)}</button>)}
      </div>

      <div className="card hot rk-hero">
        <div className="top">
          <div className="rk-place">#{y.rank}<small>{t('rank.ofTotal', { n: d.total })}</small></div>
          <div>
            <div className="rk-pct">{d.total > 1 ? t('rank.ahead', { p: y.percentile }) : t('rank.first')}</div>
            <div className="muted">{t('rank.score', { s: y.score })}{y.to_next > 0 ? t('rank.toNext', { n: y.to_next }) : t('rank.top')}{y.gain > 0 ? t('rank.gainC', { n: y.gain }) : ''}</div>
          </div>
        </div>
        <Parts p={y.parts} />
        <label className="rk-toggle"><input type="checkbox" checked={y.hidden} onChange={e => hide(e.target.checked)} />{t('rank.hide')}</label>
        <div className="row"><Link className="btn sm" href="/l/feedback">{t('rank.climb')}</Link></div>
      </div>

      <section>
        <h2>{t('rank.yourBadges')}</h2>
        <div className="rk-badges">{y.all_badges.map(b => <span key={b.id} className={'rk-badge' + (b.earned ? '' : ' off')}><Icon n={b.earned ? 'star' : 'lock'} size={15} />{t.p(b.name)}</span>)}</div>
      </section>

      <section>
        <h2>{t('rank.movers')}</h2>
        {d.movers.length ? <div className="rk-list">{d.movers.map((r, i) => <Row key={r.code + r.rank} r={r} n={i + 1} showRole={field} />)}</div>
          : <div className="note">{t('rank.noMovers')}</div>}
      </section>

      <section>
        <h2>{t('rank.ranking')}</h2>
        <div className="rk-list">
          {shown.map(r => <Row key={r.code + r.rank} r={r} showRole={field} />)}
          {!inTop && <Row r={y} />}
          {zero > 0 && <div className="rk-row"><span className="n">{shown.length + 1}</span><span className="who"><b>{t('rank.more', { n: zero })}</b><small>{t('rank.noProof')}</small></span><span className="sc">0</span></div>}
        </div>
      </section>

      <section className="card" style={{ padding: 16 }}>
        <h2 style={{ marginTop: 0 }}>{t('rank.how')}</h2>
        <ul className="rk-formula">{d.formula.map(f => <li key={f.part}><b>{t('rank.upTo', { part: t.p(f.part), n: f.max })}</b> {t.p(f.how)}</li>)}</ul>
        <p className="note" style={{ margin: '6px 0 0' }}>{t.p(d.never)} {t('rank.ties')}</p>
      </section>
    </div>
  )
}
