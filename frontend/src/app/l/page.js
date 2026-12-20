'use client'
// Learner Home (Coursera / Brilliant style, Marker theme): XP strip, interview invites, one Continue card, your tracks,
// recommendations, explore all tracks. Side panel: XP, badges, readiness for the job, feedback, applications,
// recruiter signals and the credential. One primary action per screen (Continue); everything else is a card you can scan and skip.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { api } from '@/lib/api'
import { useT } from '@/lib/i18n'
import { useAuth } from '@/lib/auth'
import NextStep from '@/components/NextStep'
import { FeedbackSummary } from '@/components/feedback/Feedback'
import { Ring } from '@/components/Viz'
import { Empty, Icon, useUI } from '@/components/ui'
import { Bar, ExploreTile, FocusSheet, Ledger, MODE, RecCard, TrackCard, TrackIcon, modeHref, tkOf, trackName } from '@/components/Tracks'
import '@/components/path/path.css'
import TechInvites from '@/components/technical/TechInvites'
import JourneyStepper from '@/components/journey/Journey'
import Dial from '@/components/viz/Dial'
import Radar from '@/components/viz/Radar'
import SkillBars from '@/components/viz/SkillBars'
import Seal from '@/components/viz/Seal'
import { SkelHome } from '@/components/viz/Skeleton'

export default function Home() {
  const t = useT()
  const { user } = useAuth()
  const { toast, openSkill } = useUI()
  const [h, setH] = useState(null), [err, setErr] = useState(false), [apps, setApps] = useState([]), [prof, setProf] = useState(null)
  const [fOpen, setFOpen] = useState(false), [fBusy, setFBusy] = useState(false)
  const load = () => {
    setErr(false)
    api.hub(user.learner_id).then(async x => {
      // an older API's hub has no readiness, plan or recent: take them from /home so the cards never show NaN
      if (x && (x.ready_pct == null || x.total == null || !x.plan)) {
        const hm = await api.home(user.learner_id).catch(() => null)
        if (hm) x = { ...x, ready_pct: x.ready_pct ?? hm.ready_pct, met: x.met ?? hm.met, total: x.total ?? hm.total,
          plan: x.plan || hm.plan, recent: x.recent || hm.recent, next: x.next || hm.next }
      }
      setH(x)
    }).catch(() => setErr(true))
    api.myApplications().then(setApps).catch(() => setApps([]))
    api.profile(user.learner_id).then(setProf).catch(() => setProf(null))
  }
  useEffect(load, [user.learner_id])
  async function pickFocus(sid) {
    setFBusy(true)
    try {
      await api.setFocus(user.learner_id, sid)
      const s = h.continue?.skills?.find(x => x.skill_id === sid)
      toast(sid ? t('trk.focus.set', { s: t.p(s?.skill || '') }) : t('trk.focus.cleared'))
      setFOpen(false); load()
    } catch (e) { toast(e.message) } finally { setFBusy(false) }
  }
  if (err) return <Empty title={t('c.cantReach')} body={t('c.checkConn')} action={<button className="btn" onClick={load}>{t('c.retry')}</button>} />
  if (!h) return <SkelHome />
  const c = h.continue, tr = c?.track, nx = c?.next
  const mine = h.mine || [], recommended = h.recommended || [], explore = h.explore || []
  const canFocus = Array.isArray(c?.skills) && c.skills.length > 0  // older API: no focus info, no control
  const fSkill = canFocus && c.focus ? c.skills.find(x => x.skill_id === c.focus) : null
  const hasReady = typeof h.ready_pct === 'number' && typeof h.total === 'number'
  const p = h.plan || {}, s = h.streak || {}
  const invites = apps.filter(a => a.stage === 'interview')
  const otherApps = apps.filter(a => a.stage !== 'interview').slice(0, 3)
  // proof at a glance: the per-job proof score of your open applications (the same number the invite and the
  // application show), else the average proven level of your skills. Closed ones (not selected, withdrawn) do not count.
  const openApps = apps.filter(a => !['not_now', 'withdrawn'].includes(a.stage))
  const scored = openApps.map(a => a.report?.proof_score).filter(x => typeof x === 'number')
  const pskills = (prof?.skills || []).filter(x => typeof x.level === 'number')
  const dial = scored.length ? { v: Math.max(...scored), label: t('vz.proofScore'), sub: t('vz.bestOf', { n: scored.length }) }
    : pskills.length ? { v: Math.round(100 * pskills.reduce((a, x) => a + x.level, 0) / (4 * pskills.length)), label: t('vz.provenLevel'), sub: t('vz.fromSkills') } : null
  const top = pskills.slice().sort((a, b) => b.level - a.level).slice(0, 5)
    .map(x => ({ id: x.skill_id, name: x.skill, level: x.level, verified: x.level >= 2 }))
  const vsJob = (c?.skills || []).map(x => ({ id: x.skill_id, name: x.skill, have: x.have || 0, need: x.need || 0 }))
  const nodeName = n => n.kind === 'sandbox' && n.variant === 'sim' ? n.title : t('trk.node.' + (n.kind === 'sandbox' ? n.variant || 'sim' : n.kind))
  const cta = n => n.kind === 'check' ? t('home.takeCheck') : n.kind === 'interview' ? t('home.startInterview') : t('home.modeNow', { m: t(MODE[n.kind].key) })

  return (
    <div className="homewide">
     <div className="homemain">
      <div className="hello">
        <div style={{ flex: 1 }}><h1>{h.learner.name}</h1><p className="hello-sub">{t('home.target', { role: t.p(h.learner.role) })}</p></div>
        {dial && <Link href="/l/proof" className="vz-hello-dial"><Dial value={dial.v} size={104} label={dial.label} sub={dial.sub} /></Link>}
      </div>

      <JourneyStepper compact />

      <div className="xp-top"><Ledger xp={h.xp} /></div>

      {invites.map(a => (
        <div key={a.id} className="hm-invite">
          <b>{t('home.invited', { org: a.job.org, title: a.job.title })}</b>
          <span style={{ fontSize: 14 }}>{t('home.inviteNote', { s: a.report?.proof_score ?? '-' })}</span>
          <Link className="btn" href={`/l/interview?app=${a.id}`}><Icon n="mic" size={18} /> {t('home.startInterview')}</Link>
        </div>
      ))}

      <TechInvites />

      {tr && nx ? (
        <section className="nexthero levelup">
          <div className="cont">
            <TrackIcon icon={tr.icon} lg />
            <div style={{ minWidth: 0 }}>
              <div className="kicker">{t('trk_continue')}: {trackName(t, tr)}</div>
              <h2>{nx.kind === 'interview' ? t(MODE.interview.key) : t.p(nx.skill)}</h2>
              <div className="muted">{nx.kind === 'interview' ? t(MODE.interview.sub) : `${t(MODE[nx.kind].key)}: ${nodeName(nx)}`}{nx.minutes ? t('home.mins', { n: nx.minutes }) : ''}</div>
              <Bar pct={c.ready_pct} />
              <div className="mini">{t('home.contLine', { met: c.met, total: c.total, role: t.p(tr.role || h.learner.role), pct: c.ready_pct })}</div>
            </div>
          </div>
          <Link className="btn block" href={modeHref(nx.kind, { skill: nx.skill_id, track: tr.id, role: nx.role_id })}>
            <Icon n={MODE[nx.kind].icon} size={20} /> {cta(nx)}
          </Link>
          {canFocus && <div className="focusline">
            <span className="grow"><span className="note">{t('trk.focus.label')}</span> <b>{fSkill ? t.p(fSkill.skill) : t('trk.focus.auto')}</b></span>
            <button className="btn ghost sm" onClick={() => setFOpen(true)}><Icon n="target" size={16} /> {t('trk.focus.change')}</button>
          </div>}
          <span className="focuslinks">
            <Link className="alt" href={`/l/track?id=${tr.id}`}>{t('trk_open')}: {t('home.seeWhole')}</Link>
            <Link className="alt" href="/l/track">{t('trk.switch')}</Link>
          </span>
          {canFocus && <FocusSheet open={fOpen} onClose={() => setFOpen(false)} skills={c.skills} focus={c.focus} busy={fBusy}
            track={trackName(t, tr)} role={t.p(tr.role || h.learner.role)} onPick={pickFocus} />}
        </section>
      ) : h.next ? <NextStep n={h.next} alt={h.next.kind !== 'challenge' && <Link className="alt" href="/l/prove">{t('or')} {t('proveTitle').toLowerCase()}</Link>} />
        : <section className="card"><Link className="btn" href="/l/track"><Icon n="compass" size={18} /> {t('trk_explore')}</Link></section>}

      {(vsJob.length > 0 || top.length > 0) && <section className="vz-snap" aria-label={t('vz.youVsJob')}>
        {vsJob.length > 0 && <div>
          <h3><span>{t('vz.youVsJob')}</span><Link href="/l/path?view=plan">{t('home.seeRoad')}</Link></h3>
          <Radar items={vsJob} />
        </div>}
        {top.length > 0 && <div>
          <h3><span>{t('vz.skillLevels')}</span><Link href="/l/proof">{t('vz.seeAll')}</Link></h3>
          <SkillBars items={top} onPick={openSkill} />
          <p className="vz-snap-note"><Seal size={12} /> {t('vz.snapNote')}</p>
        </div>}
      </section>}

      {mine.length > 0 && <>
        <div className="sec"><h3>{t('trk_yours')}</h3><Link href="/l/track">{t('trk.switch')}</Link></div>
        <div className="tcards">{mine.map(x => <TrackCard key={x.id} tr={x} />)}</div>
      </>}

      {recommended.length > 0 && <>
        <div className="sec"><h3>{t('trk_rec')}</h3></div>
        <div className="recs">{recommended.map((r, i) => <RecCard key={i} r={r} track={tr?.id} />)}</div>
      </>}

      {explore.length > 0 && <>
        <div className="sec"><h3>{t('trk_explore')}</h3><span className="note">{t('trk.nTracks', { n: explore.length })}</span></div>
        <div className="tgrid">{explore.map(x => <ExploreTile key={x.id} tr={x} />)}</div>
      </>}
     </div>

     <aside className="homeside" aria-label={t('home.progressAria')}>
      <Ledger xp={h.xp} />

      {hasReady && <>
      <div className="sec"><h3>{t('home.readyJob')}</h3><span className="row" style={{ gap: 12 }}><Link href="/l/rank">{t('home.leaderboard')}</Link><Link href="/l/path?view=plan">{t('home.seeRoad')}</Link></span></div>
      <Link href="/l/path?view=plan" className="card hm-ready">
        <Ring pct={h.ready_pct} size={56} />
        <span className="b">
          <b>{t('home.skillsReady', { met: h.met, total: h.total })}</b>
          <span className="muted">
            {h.total - h.met === 0 ? t('home.allMet')
              : p.weeks ? t('home.toGoWeeks', { n: h.total - h.met, w: t('c.weeks', { n: p.weeks }), h: p.hours }) : t('home.toGo', { n: h.total - h.met })}
          </span>
          {p.gaps?.length > 0 && <span className="hm-gaps" style={{ '--tk': tkOf(tr?.icon) }}><span className="note">{t('home.nextLearn')}</span>{p.gaps.map(g => <span key={g} className="tag">{g}</span>)}</span>}
          {s.active_days && <span className="hm-week">
            <span className="wdots">{s.active_days.map((d, i) => <i key={i} className={d ? 'on' : ''} />)}</span>
            {t('home.weekMin', { a: s.week_minutes, b: s.goal_minutes })}
          </span>}
        </span>
        <Icon n="arrow" size={18} />
      </Link>
      </>}

      <div id="home-feedback-slot"><FeedbackSummary lid={user.learner_id} /></div>

      {otherApps.length > 0 && <>
        <div className="sec"><h3>{t('home.apps')}</h3><Link href="/l/applications">{t('home.allJobs')}</Link></div>
        <div className="card hm-list">
          {otherApps.map(a => (
            <Link key={a.id} href={`/l/applications?id=${a.id}`}>
              <Icon n="brief" size={18} />
              <span className="grow"><b>{a.job.title}</b><small>{t('home.appSub', { org: a.job.org, s: a.report?.proof_score ?? '-' })}</small></span>
              <span className={'tag ' + (a.stage === 'not_now' ? 'bad' : ['shortlisted', 'offer', 'hired'].includes(a.stage) ? 'ac' : '')}>{t.has('c.stage.' + a.stage) ? t('c.stage.' + a.stage) : a.stage}</span>
            </Link>
          ))}
        </div>
      </>}

      {h.signals?.length > 0 && <>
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

      <div className="sec"><h3>{t('credential')}</h3></div>
      <Link href="/l/proof" className="card hm-list" style={{ display: 'block' }}>
        <div>
          {h.credential ? <Seal size={24} sheen /> : <span style={{ color: 'var(--dim)', display: 'inline-flex' }}><Icon n="shield" size={22} /></span>}
          <span className="grow">
            <b>{h.credential ? t('credSigned', { date: t.date(h.credential.issued_at) }) : t('credNone')}</b>
            {h.credential?.stale && <small>{t('improvedSince', { n: h.credential.improved.length })}</small>}
          </span>
          <Icon n="arrow" size={18} />
        </div>
      </Link>
     </aside>
    </div>
  )
}
