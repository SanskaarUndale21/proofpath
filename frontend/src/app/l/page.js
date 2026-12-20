'use client'
// Learner Home (Coursera / Brilliant style, Marker theme): XP strip, one Continue card, your tracks,
// recommendations, explore all tracks; recruiter signals and the credential stay below.
// One primary action per screen (Continue); everything else is a card you can scan and skip.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { api } from '@/lib/api'
import { useT } from '@/lib/i18n'
import { useAuth } from '@/lib/auth'
import NextStep from '@/components/NextStep'
import { Empty, Icon, SkelCard, useUI } from '@/components/ui'
import { Badges, Bar, ExploreTile, MODE, RecCard, TrackCard, TrackIcon, XpStrip, modeHref } from '@/components/Tracks'

export default function Home() {
  const t = useT()
  const { user } = useAuth()
  const { openSkill } = useUI()
  const [h, setH] = useState(null), [err, setErr] = useState(false)
  const load = () => { setErr(false); api.hub(user.learner_id).then(setH).catch(() => setErr(true)) }
  useEffect(load, [user.learner_id])
  if (err) return <Empty title="Can't reach ProofPath" body="Check your connection." action={<button className="btn" onClick={load}>Retry</button>} />
  if (!h) return <><SkelCard /><SkelCard /><SkelCard /></>
  const c = h.continue, tr = c?.track, nx = c?.next
  const others = h.mine.filter(x => !x.active)

  return (
    <div className="homewide">
     <div className="homemain">
      <div className="hello">
        <div style={{ flex: 1 }}><div className="kicker">{h.learner.role}</div><h1>{h.learner.name}</h1></div>
      </div>

      <div className="xp-top"><XpStrip xp={h.xp} /></div>

      {tr && nx ? (
        <section className="nexthero levelup">
          <div className="cont">
            <TrackIcon icon={tr.icon} lg />
            <div style={{ minWidth: 0 }}>
              <div className="kicker">{t('trk_continue')}: {tr.name}</div>
              <h2>{nx.kind === 'interview' ? 'AI interview' : nx.skill}</h2>
              <div className="muted">{nx.kind === 'interview' ? MODE.interview.sub : `${t(MODE[nx.kind].key)}: ${nx.title}`}{nx.minutes ? `, ${nx.minutes} min` : ''}</div>
              <Bar pct={c.ready_pct} />
              <div className="mini">{c.met} of {c.total} skills ready for {tr.role}, {c.ready_pct}%</div>
            </div>
          </div>
          <Link className="btn block" href={modeHref(nx.kind, { skill: nx.skill_id, track: tr.id, role: nx.role_id })}>
            <Icon n={MODE[nx.kind].icon} size={20} /> {nx.kind === 'check' ? 'Take the checkpoint' : nx.kind === 'interview' ? 'Start interview' : `${t(MODE[nx.kind].key)} now`}
          </Link>
          <Link className="alt" href={`/l/track?id=${tr.id}`}>{t('trk_open')}: see the whole pathway</Link>
        </section>
      ) : <NextStep n={h.next} />}

      {h.mine.length > 0 && <>
        <div className="sec"><h3>{t('trk_yours')}</h3>{others.length > 0 && <Link href="/l/path">{t('tPath')}</Link>}</div>
        <div className="tcards">{h.mine.map(x => <TrackCard key={x.id} tr={x} />)}</div>
      </>}

      {h.recommended.length > 0 && <>
        <div className="sec"><h3>{t('trk_rec')}</h3></div>
        <div className="recs">{h.recommended.map((r, i) => <RecCard key={i} r={r} track={tr?.id} />)}</div>
      </>}

      <div className="sec"><h3>{t('trk_explore')}</h3><span className="note">{h.explore.length} tracks</span></div>
      <div className="tgrid">{h.explore.map(x => <ExploreTile key={x.id} tr={x} />)}</div>
     </div>

     <aside className="homeside" aria-label="Your progress">
      <XpStrip xp={h.xp} />
      {h.xp?.badges && <>
        <div className="sec"><h3>{t('xp_badges')}</h3><span className="note">{h.xp.badges.filter(b => b.earned).length}/{h.xp.badges.length}</span></div>
        <Badges list={h.xp.badges} />
      </>}

      {h.signals.length > 0 && <>
        <div className="sec"><h3>{t('signals')}</h3></div>
        {h.signals.map((g, i) => (
          <div key={i} className="card" style={{ margin: '8px 0' }}>
            <div className="spread"><b>{g.org}</b><span className={'tag ' + (g.decision === 'not_now' ? 'bad' : 'ok')}>{g.decision.replace('_', ' ')}</span></div>
            {g.note && <div className="quote">{g.note}</div>}
            {g.reasons.map((r, ri) => <button key={r.skill_id + ri} className="linkrow" onClick={() => openSkill(r.skill_id)}>
              <span>{r.skill} <span className="tag ac">{t('addedToPlan')}</span></span><Icon n="arrow" size={16} /></button>)}
          </div>
        ))}
      </>}

      <div className="sec"><h3>{t('credential')}</h3></div>
      <Link href="/l/proof" className="card" style={{ display: 'flex', gap: 12, alignItems: 'center', color: 'inherit', textDecoration: 'none' }}>
        <span className="ic" style={{ color: h.credential ? 'var(--ok)' : 'var(--dim)' }}><Icon n="shield" size={28} /></span>
        <span style={{ flex: 1 }}>
          <b>{h.credential ? t('credSigned', { date: h.credential.issued_at.slice(0, 10) }) : t('credNone')}</b>
          {h.credential?.stale && <div className="ac-t" style={{ fontSize: 13 }}>{t('improvedSince', { n: h.credential.improved.length })}</div>}
        </span>
        <Icon n="arrow" size={18} />
      </Link>
     </aside>
    </div>
  )
}
