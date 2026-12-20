'use client'
// Path: "your road to the job". 1) where you stand vs the job, 2) the one thing to learn next, 3) the week by week plan.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { api, getMeta } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { useT } from '@/lib/i18n'
import { Empty, Icon, SkelCard, useUI } from '@/components/ui'
import { getRoad } from '@/components/path/road'
import { GapList, NextUp, RolePicker, Step, Summary, WeekPlan } from '@/components/path/PathViews'

export default function PathPage() {
  const t = useT()
  const { user } = useAuth()
  const { openSkill, toast } = useUI()
  const q = useSearchParams()
  const lid = user.learner_id
  const [trk, setTrk] = useState(null)
  const [d, setD] = useState(null), [meta, setMeta] = useState(null), [err, setErr] = useState(false), [busy, setBusy] = useState(false)
  const load = () => { setErr(false); return getRoad(lid).then(setD).catch(() => setErr(true)) }
  useEffect(() => { load(); getMeta().then(setMeta); api.tracks(lid).then(ts => setTrk(ts.find(x => x.active) || null)).catch(() => {}); if (q.get('skill')) openSkill(q.get('skill')) }, [lid])

  async function changeRole(role_id) {
    setBusy(true)
    try { await api.patchLearner(lid, { target_role: role_id }); await load(); toast(t('path.updated')) }
    catch { toast(t('path.roleFail')) }
    setBusy(false)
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
  return (
    <>
      <div className="kicker">{t('path.roadTo')}</div>
      <div className="pp-head"><h1>{d.learner.role}</h1></div>
      <p className="pp-explain">{t('path.explain')}</p>
      <Summary s={s} skills={d.skills} />
      {allUntested && (
        <div className="pp-banner">
          <p><b>{t('path.noneProved')}</b> {t('path.noneProvedB')}</p>
          <Link className="btn" href="/l/challenge"><Icon n="bolt" size={18} /> {t('path.takeCheck')}</Link>
        </div>
      )}
      {trk && <Link className="pp-banner" href={`/l/track?id=${trk.id}`} style={{ textDecoration: 'none', color: 'inherit' }}>
        <p><b>{t('trk.pathH', { name: t.p(trk.name) })}</b> {t('trk.pathB')}</p><Icon n="arrow" size={18} /></Link>}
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
    </>
  )
}
