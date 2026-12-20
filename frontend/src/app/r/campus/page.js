'use client'
// INTERIM (Foundation): moved from /r/cohort. Package E replaces this page (Students).
// Institution view for a placement cell: cohort readiness per target role, skills most often missing,
// growth over recent weeks, and which learners are ready for which open jobs. Blind: codes only.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { api } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { Empty, SkelCard } from '@/components/ui'
import { Meter } from '@/components/recruit/Trust'
import { LineChart } from '@/components/recruit/Growth'
import '@/components/recruit/recruit.css'

const wk = s => new Date(s).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })

export default function Cohort() {
  const { user } = useAuth()
  const [c, setC] = useState(null), [err, setErr] = useState('')
  useEffect(() => { api.cohort().then(setC).catch(e => setErr(e.message)) }, [])
  if (!c) return err ? <Empty title="Could not load" body={err} /> : <><SkelCard /><SkelCard /><SkelCard /></>
  const s = c.growth.series, first = s.find(x => x.avg_total != null), last = s[s.length - 1]
  return (
    <div className="rx-wide">
      <div className="kicker">{user?.org || 'Placement cell'}</div>
      <h1>Cohort readiness</h1>
      <p className="rx-sub">Who is ready for which job, what the cohort is missing, and how it is growing. Blind: learner codes only, never names, colleges or marks.</p>

      <div className="rx-stat">
        <div><b>{c.size}</b><small>learners in the cohort</small></div>
        <div><b>{c.ready}</b><small>ready for their target role today</small></div>
        <div><b>{c.growth.grew}</b><small>of {c.growth.with_history} with history improved</small></div>
        <div><b>{c.growth.avg_gain >= 0 ? '+' : ''}{c.growth.avg_gain}</b><small>average gain in total level</small></div>
      </div>
      <p className="rx-how">{c.how.cohort} {c.how.ready}</p>

      <section className="rx-sec">
        <h2>Ready for open jobs<span className="muted">tap a code for the blind profile</span></h2>
        {c.jobs.length === 0 && <Empty title="No open jobs" body="When recruiters post jobs, ready learners show here." />}
        <div className="rx-cols">{c.jobs.map(j => (
          <div key={j.id} className="card" style={{ marginTop: 0 }}>
            <b style={{ fontFamily: 'var(--display)', fontSize: 17 }}>{j.title}</b>
            <div className="muted" style={{ fontSize: 13 }}>{j.org}. Needs {j.skills.join(', ')}.</div>
            <div style={{ marginTop: 8, fontSize: 14 }}><b>{j.ready_count}</b> ready, <b>{j.near_count}</b> one skill short</div>
            <div className="rx-codes">
              {j.ready.map(r => <Link key={r.learner_id} className="ready" href={`/r/talent/profile?id=${r.learner_id}`} title={`Fit ${r.fit}%`}>{r.code}</Link>)}
              {j.near.map(r => <Link key={r.learner_id} href={`/r/talent/profile?id=${r.learner_id}`} title={`Missing ${r.missing.join(', ')}`}>{r.code}, needs {r.missing[0]}</Link>)}
              {!j.ready.length && !j.near.length && <span className="muted" style={{ fontSize: 13, width: '100%' }}>No one ready yet. Closest:</span>}
              {(j.closest || []).map(r => <Link key={r.learner_id} href={`/r/talent/profile?id=${r.learner_id}`} title={`Missing ${r.missing.join(', ')}`}>{r.code}, fit {r.fit}%, {r.missing.length} short</Link>)}
            </div>
          </div>))}</div>
      </section>

      <section className="rx-sec">
        <h2>Readiness by target role<span className="muted">average fit, 100 = every skill at the needed level</span></h2>
        <div className="card">{c.roles.map(r => (
          <div key={r.role_id} className="rx-hbar">
            <span><b>{r.title}</b><div className="muted" style={{ fontSize: 12.5 }}>{r.learners} learners, {r.ready} ready, {r.near} one skill short</div></span>
            <Meter value={r.readiness} />
            <b style={{ fontFamily: 'var(--display)' }}>{r.readiness}%</b>
          </div>))}
          <p className="rx-how">{c.how.readiness}</p></div>
      </section>

      <section className="rx-sec">
        <h2>Skills most often missing<span className="muted">what to teach next</span></h2>
        <div className="card">{c.missing.map(m => (
          <div key={m.skill_id} className="rx-hbar">
            <span><b>{m.skill}</b><div className="muted" style={{ fontSize: 12.5 }}>for {m.roles.join(', ')}</div></span>
            <Meter value={m.share} />
            <b style={{ fontFamily: 'var(--display)' }}>{m.learners}</b>
          </div>))}
          <p className="rx-how">{c.how.missing} The number is how many learners are short on it ({c.missing[0]?.share ?? 0}% of the cohort for the top one).</p></div>
      </section>

      <section className="rx-sec">
        <h2>Growth over the last weeks<span className="muted">{first && last ? `average total level ${first.avg_total} to ${last.avg_total}` : ''}</span></h2>
        <div className="card">
          <LineChart points={s.map(x => ({ x: wk(x.week_end), y: x.avg_total }))} label={y => `average total level ${y}`} />
          <p className="rx-how">{c.how.growth}</p>
        </div>
      </section>
    </div>
  )
}
