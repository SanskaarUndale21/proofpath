'use client'
// Learner Home: what to do now. Greeting, one next action, readiness for the job, invites and applications, recent proof.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { api } from '@/lib/api'
import { useT } from '@/lib/i18n'
import { useAuth } from '@/lib/auth'
import NextStep from '@/components/NextStep'
import { FeedbackSummary } from '@/components/feedback/Feedback'
import { Ring } from '@/components/Viz'
import { Empty, Icon, SkelCard, useUI } from '@/components/ui'
import { Bar, TrackIcon, trackName } from '@/components/Tracks'
import '@/components/path/path.css'

const SRC = { items: 'bolt', sandbox: 'sandbox', task: 'book', interview: 'mic', project: 'brief' }

export default function Home() {
  const t = useT()
  const { user } = useAuth()
  const { openSkill } = useUI()
  const [h, setH] = useState(null), [err, setErr] = useState(false), [apps, setApps] = useState([]), [trk, setTrk] = useState(null), [xp, setXp] = useState(null)
  const load = () => {
    setErr(false)
    api.home(user.learner_id).then(setH).catch(() => setErr(true))
    api.myApplications().then(setApps).catch(() => setApps([]))
    api.tracks(user.learner_id).then(ts => setTrk(ts.find(x => x.active) || null)).catch(() => {})
    api.xp(user.learner_id).then(setXp).catch(() => {})
  }
  useEffect(load, [user.learner_id])
  if (err) return <Empty title={t('c.cantReach')} body={t('c.checkConn')} action={<button className="btn" onClick={load}>{t('c.retry')}</button>} />
  if (!h) return <><SkelCard /><SkelCard /><SkelCard /></>
  const s = h.streak, p = h.plan || {}
  const invites = apps.filter(a => a.stage === 'interview')
  const others = apps.filter(a => a.stage !== 'interview').slice(0, 3)
  return (
    <>
      <div className="hello">
        <div style={{ flex: 1 }}><div className="kicker">{h.learner.role}</div><h1>{t('home.hi', { name: h.learner.name })}</h1></div>
        {s.days > 0 && <span className="streakpill"><Icon n="flame" size={16} />{t('streak', { n: s.days })}</span>}
      </div>

      {invites.map(a => (
        <div key={a.id} className="hm-invite">
          <b>{t('home.invited', { org: a.job.org, title: a.job.title })}</b>
          <span style={{ fontSize: 14 }}>{t('home.inviteNote', { s: a.report?.proof_score ?? '-' })}</span>
          <Link className="btn" href={`/l/interview?app=${a.id}`}><Icon n="mic" size={18} /> {t('home.startInterview')}</Link>
        </div>
      ))}

      <NextStep n={h.next} alt={h.next.kind !== 'challenge' && <Link className="alt" href="/l/prove">{t('or')} {t('proveTitle').toLowerCase()}</Link>} />

      <div className="sec"><h3>{t('home.readyJob')}</h3><span className="row" style={{ gap: 12 }}><Link href="/l/rank">{t('home.leaderboard')}</Link><Link href="/l/path">{t('home.seeRoad')}</Link></span></div>
      <Link href="/l/path" className="card hm-ready">
        <Ring pct={h.ready_pct} size={84} />
        <span className="b">
          <b>{t('home.skillsReady', { met: h.met, total: h.total })}</b>
          <span className="muted">
            {h.total - h.met === 0 ? t('home.allMet')
              : p.weeks ? t('home.toGoWeeks', { n: h.total - h.met, w: t('c.weeks', { n: p.weeks }), h: p.hours }) : t('home.toGo', { n: h.total - h.met })}
          </span>
          {p.gaps?.length > 0 && <span className="hm-gaps"><span className="note">{t('home.nextLearn')}</span>{p.gaps.map(g => <span key={g} className="tag">{g}</span>)}</span>}
          <span className="hm-week">
            <span className="wdots">{s.active_days.map((d, i) => <i key={i} className={d ? 'on' : ''} />)}</span>
            {t('home.weekMin', { a: s.week_minutes, b: s.goal_minutes })}
          </span>
        </span>
        <Icon n="arrow" size={18} />
      </Link>

      {trk && <>
        <div className="sec"><h3>{t('trk.homeH')}</h3><Link href="/l/track">{t('trk.allTracksLink')}</Link></div>
        <div className="card hm-list">
          <Link href={`/l/track?id=${trk.id}`}>
            <TrackIcon icon={trk.icon} />
            <span className="grow"><b>{trackName(t, trk)}</b><small>{t('trk.skillsReady', { a: trk.met ?? 0, b: trk.total ?? 0 })}</small>{trk.ready_pct != null && <Bar pct={trk.ready_pct} />}</span>
            <Icon n="arrow" size={18} />
          </Link>
          <Link href={`/l/sandbox?track=${trk.id}`}>
            <Icon n="sandbox" size={18} />
            <span className="grow"><b>{t('m_sandbox')}</b><small>{t('trk.m.sandbox')}</small></span>
            {xp && <span className="xpchip ghost" title={t('xp.note')}>{t('xp.n', { n: xp.total })}</span>}
          </Link>
        </div>
        <div className="note">{t('xp.note')}</div>
      </>}

      {/* slot: feedback summary (wired separately) */}
      <div id="home-feedback-slot"><FeedbackSummary lid={user.learner_id} /></div>

      {others.length > 0 && <>
        <div className="sec"><h3>{t('home.apps')}</h3><Link href="/l/jobs">{t('home.allJobs')}</Link></div>
        <div className="card hm-list">
          {others.map(a => (
            <Link key={a.id} href="/l/jobs">
              <Icon n="brief" size={18} />
              <span className="grow"><b>{a.job.title}</b><small>{t('home.appSub', { org: a.job.org, s: a.report?.proof_score ?? '-' })}</small></span>
              <span className={'tag ' + (a.stage === 'not_now' ? 'bad' : ['shortlisted', 'offer', 'hired'].includes(a.stage) ? 'ac' : '')}>{t.has('c.stage.' + a.stage) ? t('c.stage.' + a.stage) : a.stage}</span>
            </Link>
          ))}
        </div>
      </>}

      {h.signals.length > 0 && <>
        <div className="sec"><h3>{t('signals')}</h3></div>
        <div className="card hm-list">
          {h.signals.map((g, i) => (
            <div key={i}>
              <span className="grow"><b>{g.org}</b><small>{g.note || (g.reasons.length ? t('home.askedImprove', { skills: t.list(g.reasons.map(r => r.skill)) }) : '')}</small></span>
              <span className={'tag ' + (g.decision === 'not_now' ? 'bad' : 'ok')}>{t.has('c.stage.' + g.decision) ? t('c.stage.' + g.decision) : t.has('home.dec.' + g.decision) ? t('home.dec.' + g.decision) : g.decision.replace('_', ' ')}</span>
            </div>
          ))}
        </div>
      </>}

      {h.recent.length > 0 && <>
        <div className="sec"><h3>{t('recentProof')}</h3><Link href="/l/proof">{t('tProof')}</Link></div>
        <div className="card hm-list">
          {h.recent.slice(0, 3).map((e, i) => (
            <button key={i} className="linkrow" style={{ padding: '12px 14px' }} onClick={() => openSkill(e.skill_id)}>
              <Icon n={SRC[e.source] || 'check'} size={18} />
              <span className="grow" style={{ textAlign: 'left' }}><b>{t('home.recentItem', { skill: e.skill, level: e.level })}</b><small>{t('home.recentSub', { src: t.has('c.src.' + e.source) ? t('c.src.' + e.source) : e.source, date: t.date(e.at) })}</small></span>
              <Icon n="arrow" size={16} />
            </button>
          ))}
        </div>
      </>}

      <Link href="/l/proof" className="card hm-list" style={{ marginTop: 14, display: 'block' }}>
        <div>
          <span style={{ color: h.credential ? 'var(--ok)' : 'var(--dim)', display: 'inline-flex' }}><Icon n="shield" size={22} /></span>
          <span className="grow">
            <b>{h.credential ? t('credSigned', { date: t.date(h.credential.issued_at) }) : t('credNone')}</b>
            {h.credential?.stale && <small>{t('improvedSince', { n: h.credential.improved.length })}</small>}
          </span>
          <Icon n="arrow" size={18} />
        </div>
      </Link>
    </>
  )
}
