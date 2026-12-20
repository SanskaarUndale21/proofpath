'use client'
// Path: your main track's Duolingo-style pathway first (P3); the skill map and the week-by-week plan
// are one tap away on the same page. Everything taps into the Skill sheet, a lesson or a learning mode.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { api, getMeta, roleTitle } from '@/lib/api'
import { useT } from '@/lib/i18n'
import { useAuth } from '@/lib/auth'
import { GraphLegend, SkillGraph } from '@/components/Viz'
import { Icon, SkelCard, useUI } from '@/components/ui'
import { Bar, Pathway, TrackIcon } from '@/components/Tracks'

export default function PathPage() {
  const t = useT()
  const { user } = useAuth()
  const { openSkill } = useUI()
  const q = useSearchParams()
  const lid = user.learner_id
  const [g, setG] = useState(null), [rm, setRm] = useState(null), [all, setAll] = useState(false), [meta, setMeta] = useState(null)
  const [view, setView] = useState(q.get('view') || 'pathway'), [tracks, setTracks] = useState(null), [p, setP] = useState(null)
  useEffect(() => {
    api.graph(lid).then(setG); getMeta().then(setMeta); api.roadmap(lid).then(setRm); if (q.get('skill')) openSkill(q.get('skill'))
    api.tracks(lid).then(ts => { setTracks(ts); const a = ts.find(x => x.active); if (a) api.track(lid, a.id).then(setP) }).catch(() => setTracks([]))
  }, [lid])
  if (!g || !rm) return <><SkelCard /><SkelCard /></>
  const others = (tracks || []).filter(x => x.joined && !x.active)
  return (
    <>
      <div className="kicker">{roleTitle(meta, rm.role_id)}</div>
      <h1>{t('yourPath')}</h1>
      <div className="tabs" role="tablist" style={{ display: 'flex', margin: '6px 0 14px' }}>
        {[['pathway', t('trk_pathway')], ['map', t('trk_map')], ['plan', t('trk_plan')]].map(([k, l]) =>
          <button key={k} role="tab" aria-selected={view === k} className={view === k ? 'on' : ''} style={{ flex: 1 }} onClick={() => setView(k)}>{l}</button>)}
      </div>

      {view === 'pathway' && (!p ? <SkelCard /> : <div className="split">
        <aside className="split-side stick">
        <Link href={`/l/track?id=${p.track.id}`} className="card plain" style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          <TrackIcon icon={p.track.icon} />
          <span style={{ flex: 1, minWidth: 0 }}><b>{p.track.name}</b><span className="mini" style={{ display: 'block', margin: '2px 0 6px' }}>{p.met}/{p.total} skills ready for {p.role}</span><Bar pct={p.ready_pct} /></span>
          <Icon n="arrow" size={18} />
        </Link>
        {others.length > 0 && <div className="row" style={{ margin: '10px 0 0' }}><span className="note">Other tracks:</span>
          {others.map(x => <Link key={x.id} className="chip" href={`/l/track?id=${x.id}`}>{x.name}</Link>)}</div>}
        </aside>
        <div className="split-main"><Pathway path={p} track={p.track.id} /></div>
      </div>)}

      {view === 'map' && <div className="card" style={{ padding: 12 }}>
        <div className="graphwrap"><SkillGraph graph={g} showAll={all} onPick={n => openSkill(n.id)} /></div>
        <div className="spread" style={{ marginTop: 6 }}><GraphLegend />
          <button className="chip" onClick={() => setAll(!all)}>{all ? 'role skills' : 'all skills'}</button></div>
      </div>}

      {view === 'plan' && rm.weeks.length === 0 && <div className="empty"><b>{t('ready')}</b><Link className="btn" href="/l/proof?issue=1">{t('ns_credential_b')}</Link></div>}
      {view === 'plan' && <div className="wlist">{rm.weeks.map((w, wi) => {
        const doneN = w.items.filter(i => i.done).length
        const skills = [...new Set(w.items.map(i => i.skill_id))]
        return (
          <div key={w.week} className={'card' + (wi === 0 ? ' hot' : '')}>
            <div className="spread"><h3 style={{ margin: 0, fontFamily: 'var(--serif)', fontSize: 20 }}>{t('week')} {w.week}</h3>
              <span className="note">{doneN}/{w.items.length}, {Math.round(w.minutes / 6) / 10} h</span></div>
            {w.items.map((i, k) => (
              <Link key={k} href={i.resource_id.startsWith('check:') ? `/l/challenge?skill=${i.skill_id}` : `/l/lesson?ref=${encodeURIComponent(i.resource_id)}&skill=${i.skill_id}`} className="linkrow" style={{ textDecoration: 'none' }}>
                <span style={{ flex: 1 }}>
                  <span style={{ opacity: i.done ? .55 : 1 }}>{i.title}</span>
                  {i.requested_by && <span className="tag ac" style={{ marginLeft: 6 }}>{t('askedBy', { org: i.requested_by })}</span>}
                  <span className="meta">{i.language}, {i.minutes} {t('min')}, {i.data_use} data</span>
                </span>
                {i.done ? <span className="ok-t"><Icon n="check" size={20} /></span> : <Icon n="arrow" size={16} />}
              </Link>
            ))}
            {wi === 0 && <Link className={'btn ' + (doneN === w.items.length ? '' : 'ghost') + ' block'} style={{ marginTop: 10 }}
              href={`/l/challenge?skill=${skills.slice(0, 3).join(',')}`}><Icon n="bolt" size={18} /> {t('checkpoint')}: {t('reprove').toLowerCase()}</Link>}
          </div>
        )
      })}</div>}
    </>
  )
}
