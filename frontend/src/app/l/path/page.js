'use client'
// Path: your main track's Duolingo-style pathway first; the skill map and "your road to the job"
// (where you stand, the one thing to learn next, the week by week plan) are one tap away on the same page.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { api, getMeta } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { useT } from '@/lib/i18n'
import { Empty, Icon, SkelCard, useUI } from '@/components/ui'
import { GraphLegend, SkillGraph } from '@/components/Viz'
import { Bar, Pathway, TrackIcon, trackName } from '@/components/Tracks'
import { getRoad } from '@/components/path/road'
import { GapList, NextUp, RolePicker, Step, Summary, WeekPlan } from '@/components/path/PathViews'
import JourneyStepper from '@/components/journey/Journey'

export default function PathPage() {
  const t = useT()
  const { user } = useAuth()
  const { openSkill, toast } = useUI()
  const q = useSearchParams()
  const lid = user.learner_id
  const [view, setView] = useState(q.get('view') || 'pathway'), [tracks, setTracks] = useState(null), [p, setP] = useState(null)
  const [g, setG] = useState(null), [all, setAll] = useState(false)
  const [d, setD] = useState(null), [meta, setMeta] = useState(null), [err, setErr] = useState(false), [busy, setBusy] = useState(false)
  const load = () => { setErr(false); return getRoad(lid).then(setD).catch(() => setErr(true)) }
  useEffect(() => { load(); getMeta().then(setMeta); api.graph(lid).then(setG).catch(() => {})
    api.tracks(lid).then(ts => { setTracks(ts); const a = ts.find(x => x.active); if (a) api.track(lid, a.id).then(setP).catch(() => {}) }).catch(() => setTracks([])); if (q.get('skill')) openSkill(q.get('skill')) }, [lid])

  async function changeRole(role_id) {
    setBusy(true)
    try { await api.patchLearner(lid, { target_role: role_id }); await load(); toast(t('path.updated')) }
    catch { toast(t('path.roleFail')) }
    setBusy(false)
  }
  async function setFocus(sid) {
    try {
      await api.setFocus(lid, sid); setP(await api.track(lid, p.track.id))
      const u = p.units.find(x => x.skill_id === sid)
      toast(sid ? t('trk.focus.set', { s: t.p(u?.skill || '') }) : t('trk.focus.cleared'))
    } catch (e) { toast(e.message) }
  }
  async function markDone(i) {
    setBusy(true)
    try { await api.progress(lid, { kind: 'lesson', ref: i.resource_id, skill_id: i.skill_id, minutes: Math.min(i.minutes, 240) }); await load(); toast(t('path.marked')) }
    catch { toast(t('path.saveFail')) }
    setBusy(false)
  }

  if (err) return <Empty title={t('path.loadFail')} body={t('c.checkConn')} action={<button className="btn" onClick={load}>{t('c.retry')}</button>} />
  if (!d) return <><SkelCard /><SkelCard /><SkelCard /></>
  const s = d.summary, allUntested = s.total > 0 && s.untested === s.total
  const others = (tracks || []).filter(x => x.joined && !x.active)
  const tabs = [['pathway', t('trk_pathway')], ['map', t('trk_map')], ['plan', t('trk_plan')]]
  return (
    <>
      <div className="kicker">{t('path.roadTo')}</div>
      <div className="pp-head"><h1>{t.p(d.learner.role)}</h1></div>
      <JourneyStepper />
      <div className="tabs" role="tablist" aria-label={t('path.viewsAria')} style={{ display: 'flex', margin: '6px 0 14px' }}>
        {tabs.map(([k, l]) =>
          <button key={k} role="tab" aria-selected={view === k} className={view === k ? 'on' : ''} style={{ flex: 1 }} onClick={() => setView(k)}>{l}</button>)}
      </div>

      {view === 'pathway' && (tracks && !p ? (tracks.some(x => x.active) ? <SkelCard /> : <Empty title={t('trk.allTitle')} body={t('trk.allLede')} action={<Link className="btn" href="/l/track">{t('trk.allTracksLink')}</Link>} />)
        : !p ? <SkelCard /> : <div className="split">
        <aside className="split-side stick">
          <Link href={`/l/track?id=${p.track.id}`} className="card plain" style={{ display: 'flex', gap: 12, alignItems: 'center', color: 'inherit', textDecoration: 'none' }}>
            <TrackIcon icon={p.track.icon} />
            <span style={{ flex: 1, minWidth: 0 }}><b>{trackName(t, p.track)}</b><span className="mini" style={{ display: 'block', margin: '2px 0 6px' }}>{t('path.trkReady', { a: p.met, b: p.total, role: t.p(p.role || '') })}</span><Bar pct={p.ready_pct} /></span>
            <Icon n="arrow" size={18} />
          </Link>
          {others.length > 0 && <div className="row" style={{ margin: '10px 0 0' }}><span className="note">{t('path.otherTracks')}</span>
            {others.map(x => <Link key={x.id} className="chip" href={`/l/track?id=${x.id}`}>{trackName(t, x)}</Link>)}</div>}
        </aside>
        <div className="split-main"><Pathway path={p} track={p.track.id} onFocus={setFocus} /></div>
      </div>)}

      {view === 'map' && (!g ? <SkelCard /> : <div className="card" style={{ padding: 12 }}>
        <div className="graphwrap"><SkillGraph graph={g} showAll={all} onPick={n => openSkill(n.id)} /></div>
        <div className="spread" style={{ marginTop: 6 }}><GraphLegend />
          <button className="chip" onClick={() => setAll(!all)}>{all ? t('path.roleSkills') : t('path.allSkills')}</button></div>
      </div>)}

      {view === 'plan' && <>
      <p className="pp-explain">{t('path.explain')}</p>
      <Summary s={s} skills={d.skills} />
      {allUntested && (
        <div className="pp-banner">
          <p><b>{t('path.noneProved')}</b> {t('path.noneProvedB')}</p>
          <Link className="btn" href="/l/challenge"><Icon n="bolt" size={18} /> {t('path.takeCheck')}</Link>
        </div>
      )}
      <RolePicker meta={meta} value={d.learner.role_id} onChange={changeRole} busy={busy} />

      <Step n="1" title={t('path.s1')} sub={t('path.s1d')} right={<Link className="note" href="/l/feedback">{t('path.seeFeedback')}</Link>} />
      <GapList skills={d.skills} onOpen={openSkill} />

      <Step n="2" title={t('path.s2')} sub={t('path.s2d')} />
      {d.next ? <NextUp n={d.next} onDone={markDone} busy={busy} />
        : <div className="pp-banner"><p><b>{t('path.nothingLeft')}</b> {t('path.nothingLeftB')}</p>
          <Link className="btn" href="/l/proof?issue=1"><Icon n="shield" size={18} /> {t('path.signProof')}</Link>
          <Link className="btn ghost" href="/l/feed"><Icon n="brief" size={18} /> {t('path.seeJobs')}</Link></div>}

      {d.weeks.length > 0 && <>
        <Step n="3" title={t('path.s3')} sub={t('path.s3d', { weeks: t('c.weeks', { n: d.weeks.length }), h: s.hours })} />
        <WeekPlan weeks={d.weeks} onDone={markDone} busy={busy} />
      </>}
      </>}
    </>
  )
}
