'use client'
// Leaderboard: ranked by proof toward the role, blind codes, opt-out, weekly movers, badges. Formula shown on the page.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { api } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { Empty, Icon, SkelCard, useUI } from '@/components/ui'
import '@/components/rank/rank.css'

const PART = [['skills', 'Skills', 60], ['projects', 'Projects', 25], ['interview', 'Interview', 15]]

function Parts({ p }) {
  return <div className="rk-parts">{PART.map(([k, l, m]) => (
    <div key={k} className="rk-part"><span>{l}</span><span className="t"><i style={{ width: `${100 * (p[k] || 0) / m}%` }} /></span><b>{Math.round(p[k] || 0)}/{m}</b></div>))}</div>
}

function Row({ r, n, showRole }) {
  return (
    <div className={'rk-row' + (r.you ? ' you' : '')}>
      <span className="n">{n ?? r.rank}</span>
      <span className="who"><b>{r.code}</b><small>{r.met}/{r.required} skills · {r.badges.length} badge{r.badges.length === 1 ? '' : 's'}{showRole && !r.you ? ` · ${r.role}` : ''}</small></span>
      <span className="sc">{r.score}{r.gain > 0 && <small>+{r.gain} this week</small>}</span>
    </div>
  )
}

export default function Rank() {
  const { user } = useAuth()
  const { toast } = useUI()
  const lid = user.learner_id
  const [scope, setScope] = useState({}), [d, setD] = useState(null), [err, setErr] = useState('')
  const load = () => api.leaderboard(scope).then(setD).catch(e => setErr(e.message))
  useEffect(() => { setD(null); load() }, [scope.field])  // eslint-disable-line react-hooks/exhaustive-deps

  async function hide(v) {
    await api.rankVisibility(lid, v)
    toast(v ? 'Hidden from others' : 'Visible to others (as a code)')
    load()
  }
  if (err) return <Empty title="Could not load the leaderboard" body={err} action={<button className="btn" onClick={load}>Try again</button>} />
  if (!d) return <div className="rk"><SkelCard /><SkelCard /></div>
  const y = d.you
  const inTop = d.rows.some(r => r.you), field = !!scope.field
  const shown = d.rows.filter(r => r.score > 0 || r.you), zero = d.rows.length - shown.length
  return (
    <div className="rk">
      <div>
        <div className="kicker">Leaderboard</div>
        <h1 style={{ margin: '2px 0 0' }}>{d.scope.title}</h1>
        <p className="muted" style={{ margin: '4px 0 0' }}>Ranked by proof, not by college or marks. Others see a code, not your name.</p>
      </div>

      <div className="rk-scope" role="tablist">
        <button className={'chip' + (!scope.field ? ' on' : '')} onClick={() => setScope({})}>My role</button>
        {d.fields.map(f => <button key={f.id} className={'chip' + (scope.field === f.id ? ' on' : '')} onClick={() => setScope({ field: f.id })}>{f.name}</button>)}
      </div>

      <div className="card hot rk-hero">
        <div className="top">
          <div className="rk-place">#{y.rank}<small> of {d.total}</small></div>
          <div>
            <div className="rk-pct">{d.total > 1 ? `Ahead of ${y.percentile}% of learners` : 'You are the first here'}</div>
            <div className="muted">Score {y.score}/100{y.to_next > 0 ? `, ${y.to_next} point${y.to_next === 1 ? '' : 's'} to the next place` : ', top place'}{y.gain > 0 ? `, +${y.gain} this week` : ''}</div>
          </div>
        </div>
        <Parts p={y.parts} />
        <label className="rk-toggle"><input type="checkbox" checked={y.hidden} onChange={e => hide(e.target.checked)} />Hide me from other learners (you still see your place)</label>
        <div className="row"><Link className="btn sm" href="/l/feedback">How to climb: your feedback</Link></div>
      </div>

      <section>
        <h2>Your badges</h2>
        <div className="rk-badges">{y.all_badges.map(b => <span key={b.id} className={'rk-badge' + (b.earned ? '' : ' off')}><Icon n={b.earned ? 'star' : 'lock'} size={15} />{b.name}</span>)}</div>
      </section>

      <section>
        <h2>Weekly movers</h2>
        {d.movers.length ? <div className="rk-list">{d.movers.map((r, i) => <Row key={r.code + r.rank} r={r} n={i + 1} showRole={field} />)}</div>
          : <div className="note">No one gained points this week yet. Prove a skill or finish an interview to be the first.</div>}
      </section>

      <section>
        <h2>Ranking</h2>
        <div className="rk-list">
          {shown.map(r => <Row key={r.code + r.rank} r={r} showRole={field} />)}
          {!inTop && <Row r={y} />}
          {zero > 0 && <div className="rk-row"><span className="n">{shown.length + 1}</span><span className="who"><b>{zero} more learner{zero === 1 ? '' : 's'}</b><small>no proof toward this role yet</small></span><span className="sc">0</span></div>}
        </div>
      </section>

      <section className="card" style={{ padding: 16 }}>
        <h2 style={{ marginTop: 0 }}>How the ranking works</h2>
        <ul className="rk-formula">{d.formula.map(f => <li key={f.part}><b>{f.part} (up to {f.max}):</b> {f.how}</li>)}</ul>
        <p className="note" style={{ margin: '6px 0 0' }}>{d.never} Ties share a place. Weekly movers compare your score now with the evidence you had 7 days ago.</p>
      </section>
    </div>
  )
}
